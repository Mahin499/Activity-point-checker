import "server-only";
import {bucketId} from "./config";
import {type DB,ownedFile,Problem} from "./server";
import {rowKey} from "./pointup-db";
import {scanKey} from "./scan-cache";
import {createHash} from "node:crypto";
import type {State} from "./model";
export async function removeDocument(db:DB,fileId:string){
 const state=await db.read<State>("students",db.uid);
 if(state?.entries.some(e=>e.files.some(f=>f.id===fileId)))throw new Problem("This file is already linked.");
 const {storage}=await ownedFile(db.uid,fileId);
 const bytes=await storage.getFileDownload({bucketId,fileId});
 const digest=scanKey(createHash("sha256").update(Buffer.from(bytes)).digest("hex"));
 const job=await db.job(digest);
 if(job?.cid===fileId)await db.remove("scans",rowKey(db.uid,digest));
 await storage.deleteFile({bucketId,fileId});
}