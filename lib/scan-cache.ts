import { searchModel } from "./event-search";
import "server-only";
import { createHash } from "node:crypto";
import { version } from "./catalog";
import { model } from "./groq";
import { scanResult, type ScanResult } from "./extraction";
import {rowKey} from "./pointup-db";
import { type DB, Problem } from "./server";

export const scanKey = (hash: string, generation = 6) =>
  createHash("sha256")
    .update(
      "assessment-v" + generation + ":" + version + model + searchModel + hash,
    )
    .digest("hex");

export async function matchIssuer(
  db: DB,
  hash: string,
  result: ScanResult,
): Promise<ScanResult> {
  const { issuer, holder, serial, title, date, references } = result;
  if (!issuer || !holder || !serial || !title || !date || !references.length)
    return { ...result, authority: "unconfirmed" };
  let authority:ScanResult["authority"]="unconfirmed";
  for(const reference of references){
   const record=await db.read<{reference:string;issuer:string;holder:string;title:string;serial:string;activity_date:string;file_hash:string;valid_until:string;confirmed_at:string;revoked:boolean;source_record:string}>("issuers",rowKey(reference));
   if(!record||record.reference!==reference||!record.source_record)continue;
   if(record.revoked)return {...result,authority:"conflict"};
   if(!(Date.parse(record.valid_until)>Date.now()&&Date.parse(record.confirmed_at)<=Date.now()))continue;
   const clean=(s:string)=>s.trim().toLowerCase();
   if(clean(record.holder)!==clean(holder)||clean(record.issuer)!==clean(issuer)||clean(record.title)!==clean(title)||record.serial!==serial||record.activity_date!==date)return {...result,authority:"conflict"};
   if(record.file_hash===hash)authority="confirmed";
  }
  return {...result,authority};
}
export async function cachedScan(
  db: DB,
  uid: string,
  hash: string,
) {
  if(db.uid!==uid)throw new Problem("Private scan.",403);
  const job=await db.job(scanKey(hash));
  if(!job)return null;
  const parsed=scanResult.parse(job.output);

  if (parsed.research?.level)
    parsed.level =
      parsed.research.status === "inferred"
        ? parsed.classification?.reported || parsed.research.level
        : parsed.research.level;
  return matchIssuer(db, hash, parsed);
}
