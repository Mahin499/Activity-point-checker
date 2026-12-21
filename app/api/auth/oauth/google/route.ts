import {cookies} from "next/headers";
import {NextResponse} from "next/server";
import {OAuthProvider} from "node-appwrite";
import {admin,cookieOptions} from "@/lib/appwrite-server";
import {site} from "@/lib/config";
export async function GET(){
 const failure=new URL("/login?error=google",site);
 if(process.env.NEXT_PUBLIC_APPWRITE_GOOGLE!=="true")return NextResponse.redirect(failure);
 try{
 const state=crypto.randomUUID();
 const success=new URL("/api/auth/callback",site);
 success.searchParams.set("flow",state);
 const url=await admin().account.createOAuth2Token({provider:OAuthProvider.Google,success:success.href,failure:failure.href});
 (await cookies()).set("pointup_flow",state,{...cookieOptions,maxAge:600});
 return NextResponse.redirect(url);
 }catch{return NextResponse.redirect(failure)}
}