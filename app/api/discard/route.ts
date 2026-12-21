import {z} from "zod";
import {session,failure} from "@/lib/server";
import {removeDocument} from "@/lib/remove-document";
export async function POST(req:Request){
 try{
 const {db}=await session(req);
 const {id}=z.object({id:z.uuid()}).parse(await req.json());
 await removeDocument(db,id);
 return Response.json({ok:true});
 }catch(e){return failure(e)}
}