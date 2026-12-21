import "server-only";
import {Account,Client, Storage,TablesDB, Users, type Models} from "node-appwrite";
import {cookies} from "next/headers";
import {endpoint,projectId,site} from "./config";

export const sessionCookie="pointup_appwrite";
export const cookieOptions={httpOnly:true, secure:site.startsWith("https:"),sameSite:"lax",path:"/"} as const;
function client(){return new Client().setEndpoint(endpoint).setProject(projectId)}
export function admin(){
 const key=process.env.APPWRITE_API_KEY;
 if(!key)throw Error("Missing APPWRITE_API_KEY");
 const c=client().setKey(key);
 return {account:new Account(c),tables:new TablesDB(c),storage:new Storage(c),users:new Users(c)};
}
export async function account(){
 const secret=(await cookies()).get(sessionCookie)?.value;
 return secret?new Account(client().setSession(secret)):null;
}
export async function currentUser(){
 const session=await account();
 if(!session)return null;
 try{return await session.get()}catch(error){if((error as {code?:number}).code===401)return null;throw error}
}
export async function signIn(s:Models.Session,initialPassword?:string){
 if(!s.secret)throw Error("No session secret");
 const signedIn=new Account(client().setSession(s.secret));
 const user=await signedIn.get();
 if(!user.emailVerification){await signedIn.deleteSession({sessionId:"current"});return false}
 // The first OTP verification can clear the password on an unverified account.
 // Only the new verified session can complete setup. Never replace an existing password.
 if(initialPassword&&!user.passwordUpdate)await signedIn.updatePassword({password:initialPassword});
 ;(await cookies()).set(sessionCookie,s.secret,{...cookieOptions,expires:new Date(s.expire)});
 return true;
}
