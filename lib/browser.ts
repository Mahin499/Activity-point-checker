import {webClient} from "./appwrite";
import {Permission,Role} from "appwrite";
import {projectId} from "./config";
// A short-lived JWT enables direct uploads over the serverless request limit.
// Never persist it or expose the server key to the web client.
export const client=()=>({storage:{from:(bucketId:string)=>({
 async upload(path:string,file:File){
  const [uid,fileId]=path.split("/");
  const {jwt}=await request<{jwt:string}>("auth/refresh",{});
  const {storage}=webClient(jwt);
  const extension=file.type==="application/pdf"?"pdf":file.type==="image/png"?"png":"jpg";
  const object=await storage.createFile({bucketId,fileId,file:new File([file],fileId+"."+extension,{type:file.type}),permissions:[Permission.read(Role.user(uid))]});
  return {data:{key:uid+"/"+object.$id,url:storage.getFileDownload({bucketId,fileId})},error:null};
 },
 async download(path:string){
   const fileId=path.split("/")[1];
   const {jwt}=await request<{jwt:string}>("auth/refresh",{});
   const res=await fetch(webClient().storage.getFileDownload({bucketId,fileId}),{headers:{"X-Appwrite-Project":projectId,"X-Appwrite-JWT":jwt},cache:"no-store"});
   if(!res.ok)throw Error("Download failed.");
   return {data:await res.blob(),error:null as Error|null};
 }
})}});
export async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (response.status === 401) {
    let timedOut = false;
    try {
      const data = (await response.json()) as { error?: string; timeout?: boolean };
      timedOut = Boolean(data.timeout || /inactivity/i.test(data.error || ""));
    } catch {
      // Ignore parse error
    }
    const target = timedOut ? "/login?reason=timeout" : "/login";
    location.replace(new URL(target, location.origin).href);
    throw Error(timedOut ? "Signed out due to inactivity." : "Sign in again.");
  }
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Please retry.");
  return result;
}
