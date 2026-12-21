import {cookies} from "next/headers";
import {NextResponse, type NextRequest} from "next/server";
import {admin,signIn} from "@/lib/appwrite-server";
import {site} from "@/lib/config";
export async function GET(req:NextRequest){
 const params=req.nextUrl.searchParams;
 const jar=await cookies();
 const flow=jar.get("pointup_flow")?.value;
 jar.delete("pointup_flow");
 const secret=params.get("secret"),tokenId=params.get("tokenId");
 if(flow&&flow===params.get("flow")&&secret&&tokenId){
   try{
     const session=await admin().account.createSession({tokenId,secret});
     if(await signIn(session))return NextResponse.redirect(new URL("/",site));
   }catch{}
 }
 return NextResponse.redirect(new URL("/login?error=oauth",site));
}