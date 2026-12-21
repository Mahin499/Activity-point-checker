import {account,admin} from "@/lib/appwrite-server";
import {session,failure,Problem} from "@/lib/server";
export async function POST(req:Request){
 try{
  const {uid}=await session(req);
  const auth=await account();
  if(!auth)throw new Problem("Sign in first.",401);
  const current=await auth.getSession({sessionId:"current"});
  if(current.userId!==uid)throw new Problem("Invalid session.",401);
  const {jwt}=await admin().users.createJWT({userId:uid,sessionId:current.$id,duration:120});
  return Response.json({jwt},{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){return failure(error)}
}