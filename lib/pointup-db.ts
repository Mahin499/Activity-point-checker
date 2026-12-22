import {activeEvent,listingExpiry,istTime} from "./event-dates";
import {createHash,randomUUID} from "node:crypto";
import {Query, type TablesDB} from "node-appwrite";
import {databaseId} from "./config";
import {empty, eventSchema,profileSchema,type State,type Command,type Opportunity} from "./model";
import {type Ledger} from "./engine";
import {version} from "./catalog";
import {eventResearch,type Research} from "./research";

import {stageSubmission} from "./sfa-store";

export class Problem extends Error{
 constructor(message:string,public status=400){super(message)}
}
type Table="faculty_applications"|"faculty_ids"|"faculty"|"sfa_codes"|"assignments"|"rosters"|"verifications"|"verification_history"|"sfa_inbox"|"sfa_audit"|"students"|"roles"|"events"|"ledger"|"scans"|"issuers"|"limits"|"research"|"nptel_courses"|"nptel_recommendations"|"nptel_bookmarks"|"nptel_tracking"|"nptel_sync_logs"|"nptel_reminders"|"event_submissions"|"event_assessments"|"event_sources"|"event_uncertain";
export const rowKey=(...parts:string[])=>createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0,36);
export type Job={cid:string;digest:string;time:number;status:"running"|"complete"|"failed";output?:unknown};
export class PointUpDB{
 constructor(private tables:TablesDB,readonly uid:string,private transactionId?:string){}
 async read<T>(tableId:Table,rowId:string):Promise<T|null>{
   try{
    const row=await this.tables.getRow({databaseId,tableId,rowId,transactionId:this.transactionId});
    return JSON.parse(row.payload) as T;
   }catch(error){if((error as {type?:string}).type==="row_not_found" || (error as {type?:string}).type==="document_not_found")return null;throw error}
 }
 async create(tableId:Table,rowId:string,value:unknown){
   await this.tables.createRow({databaseId,tableId,rowId,data:{payload:JSON.stringify(value)},permissions:[],transactionId:this.transactionId});
 }
 async put(tableId:Table,rowId:string,value:unknown){
   await this.tables.upsertRow({databaseId,tableId,rowId,data:{payload:JSON.stringify(value)},permissions:[],transactionId:this.transactionId});
 }
 async remove(tableId:Table,rowId:string){
  await this.tables.deleteRow({databaseId,tableId,rowId,transactionId:this.transactionId})
 }
 async atomic<T>(work:(transaction:PointUpDB)=>Promise<T>){
   const {$id:transactionId}=await this.tables.createTransaction({ttl:60});
   try{
    const value=await work(new PointUpDB(this.tables,this.uid,transactionId));
    await this.tables.updateTransaction({transactionId,commit:true});
    return value;
   }catch(error){
    await this.tables.updateTransaction({transactionId,rollback:true}).catch(()=>{});
    if((error as {code?:number}).code===409)throw new Problem("Records changed. Reload and try again.",409);
    throw error;
   }
 }
 async throttle(key:string,max:number,windowMs:number){
  const id=rowKey("quota",key);
  await this.atomic(async tx=>{
   const now=Date.now();
   const recent=((await tx.read<number[]>("limits",id))||[]).filter(t=>t>now-windowMs);
   if(recent.length>=max)throw new Problem("Too many attempts. Please wait and try again.",429);
   await tx.put("limits",id,[...recent,now]);
  })
 }
 async role(){const role=(await this.read<{role:string}>("roles",this.uid))?.role;return role==="faculty"||role==="admin"||role==="applicant"||role==="faculty_admin"?role:"student"}
 async eventRows<T>(tableId:"events"|"event_assessments"){
   const result:{id:string,value:T}[]=[];
   let cursor="";
   for(;;){
     const page=await this.tables.listRows({databaseId,tableId,queries:[Query.limit(100),...(cursor?[Query.cursorAfter(cursor)]:[])],total:false});
     for(const row of page.rows)result.push({id:row.$id,value:JSON.parse(row.payload)});
     if(page.rows.length<100)break;
     cursor=page.rows[page.rows.length-1].$id;
   }
   return result;
 }
 async allEvents(){
   return (await this.eventRows<Opportunity>("events")).map(r=>eventSchema.parse(r.value));
 }
 async events(now=Date.now()){
   return (await this.allEvents()).filter(e=>activeEvent(e,now));
 }
 async expireEvents(now=Date.now()){
   let expired=0;
   for(const e of await this.allEvents()){
     if(e.expired || listingExpiry(e.start,e.deadline)>now)continue;
     await this.atomic(async tx=>{
       const current=await tx.read<Opportunity>("events",e.id);
       if(!current || current.expired || listingExpiry(current.start,current.deadline)>now)return;
       await tx.put("events",e.id,{...current,expired:true});
       expired++;
     });
   }
   return expired;
 }
 async load():Promise<State>{
   const [student,records]=await Promise.all([this.read<Omit<State,"events">>("students",this.uid),this.allEvents()]);
   // Keep historical references for saved plans and approved course matching only.
   const events=records.filter(e=>activeEvent(e)||student?.plan?.[e.id]||(e.code==="3.17"&&e.list));
   if(records.some(e=>!e.expired&&listingExpiry(e.start,e.deadline)<=Date.now())){
     await this.expireEvents().catch(()=>{}); // Clock filtering still applies if cleanup must retry.
   }
   const state:State={...structuredClone(empty),...student,events};
   if(state.profile)state.profile=profileSchema.parse(state.profile);
   const now=Date.now();
   state.notices=state.notices.filter(n=>!n.opportunity_id);
   for(const e of events){
     if(!activeEvent(e,now))continue;
     const cutoff=listingExpiry(e.start,e.deadline),diff=cutoff-now,closing=istTime(cutoff);
     if(state.plan[e.id]==="Planned"&&diff>=0&&diff<=7*86400000)
       state.notices.push({id:e.id,activity_id:null,opportunity_id:e.id,message:e.title+" listing closes "+closing,seen:!!student?.notices.some(n=>n.opportunity_id===e.id&&n.seen&&n.message.endsWith(closing))});
   }
   return state;
 }
 async markRead(ids:string[]){
   const state=await this.load();
   await this.atomic(async tx=>{
    const stored=await tx.read<Omit<State,"events">>("students",tx.uid);
    if(!stored||stored.revision!==state.revision)throw new Problem("Refresh notifications.",409);
    const notices=state.notices.map(n=>({...n,seen:n.seen||ids.includes(n.id)||stored.notices.some(x=>x.id===n.id&&x.seen)}));
    await tx.put("students",tx.uid,{...stored,notices});
   });
 }
 async commit(state:State,expected:number,rows:Ledger["rows"],cmd?:Command,refresh:Job[]=[]){
  if(cmd?.action==="publish"||cmd?.action==="withdraw"){
    if(await this.role()!=="admin")throw new Problem("Only publishers can change opportunities.",403);
    if(cmd.action==="publish")await this.put("events",cmd.event.id,cmd.event);
    else await this.remove("events",cmd.id);
    return;
  }
  if(cmd?.action==="plan"&&!state.events.some(e=>e.id===cmd.id))throw new Problem("Unknown opportunity.");
  const {profile,entries,plan}=state;
  await this.atomic(async tx=>{
    const prior=await tx.read<Omit<State,"events">>("students",tx.uid);
    if((prior?.revision??0)!==expected)throw new Problem("Records changed. Reload to see the latest version.",409);
    let notices=prior?.notices||[];
    if(cmd?.action==="save"||cmd?.action==="delete"){
      const id=cmd.action==="save"?cmd.claim.id:cmd.id;
      notices=notices.filter(n=>n.activity_id!==id);
      if(cmd.action==="save"){
        const row=rows.find(x=>x.id===id)!;
        notices.unshift({id:randomUUID(),activity_id:id,opportunity_id:null,seen:false,message:cmd.claim.title+" · "+row.status+" · "+(row.provisional||row.points)+" pts"});
      }
    }
    if(cmd?.action==="plan")notices=notices.filter(n=>n.opportunity_id!==cmd.id);
    await stageSubmission(tx,prior,{profile,entries,notices},cmd,rows);
    for(const job of refresh)await tx.put("scans",rowKey(tx.uid,job.digest),job);
    await tx.put("students",tx.uid,{profile,entries,plan,notices,revision:expected+1});
    await tx.put("ledger",tx.uid,{version,revision:expected+1,rows});
  })
 }
 async job(digest:string){
  const job=await this.read<Job>("scans",rowKey(this.uid,digest));
  return job?.status==="complete"&&job.digest===digest?job:null;
 }
 async start(cid:string,digest:string){
   await this.throttle("scan:"+this.uid,10,3600000);
   const key=rowKey(this.uid,digest);
   await this.atomic(async tx=>{
     const old=await tx.read<Job>("scans",key);
     if(old&&(old.status==="complete"||old.status==="running"&&Date.now()-old.time<180000))throw new Problem("Already checked or running. Retry later.",429);
     await tx.put("scans",key,{cid,digest,status:"running",time:Date.now()});
   })
 }
 async finish(cid:string,digest:string,output?:unknown){
   await this.put("scans",rowKey(this.uid,digest),{cid,digest,status:output===undefined?"failed":"complete",time:Date.now(),output});
 }
 async research(digest:string){
   const result=eventResearch.safeParse(await this.read("research",rowKey(digest)));
   if(!result.success)return;
   const r=result.data;
   if(r.level && Date.now()-Date.parse(r.checkedAt)<86400000*(r.status==="authoritative"?7:1))return r;
 }
 async remember(digest:string,result:Research){
   return this.atomic(async tx=>{
     const existing=await tx.research(digest);
     if(existing?.status==="authoritative" && result.status!=="authoritative")return existing;
     await tx.put("research",rowKey(digest),eventResearch.parse(result));
     return result;
   })
 }
}
