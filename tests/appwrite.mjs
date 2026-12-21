import assert from "node:assert/strict";
import { Client, TablesDB, Storage } from "node-appwrite";
import { existsSync, readFileSync } from "node:fs";
const localCfg = existsSync("appwrite.config.json")
  ? JSON.parse(readFileSync("appwrite.config.json", "utf8"))
  : {};
const project = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID || localCfg.projectId || "";
const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT || "";
assert.ok(project && endpoint, "Set NEXT_PUBLIC_APPWRITE_ENDPOINT and NEXT_PUBLIC_APPWRITE_PROJECT_ID.");
const client=new Client().setEndpoint(endpoint).setProject(project);
const tables=new TablesDB(client);
for(const tableId of ["students","ledger","events","scans","issuers","research","limits","roles","rules","faculty","sfa_codes","assignments","rosters","verifications","verification_history","sfa_inbox","sfa_audit","faculty_applications","faculty_ids","nptel_courses","nptel_recommendations","nptel_bookmarks","nptel_tracking","nptel_sync_logs","nptel_reminders"]){
 try{
  const result=await tables.listRows({databaseId:"pointup",tableId});
  assert.equal(result.total,0);
  assert.equal(result.rows.length,0);
 }catch(error){assert.ok([401,403].includes(error.code),tableId+" - "+error.type)}
}
try{
 const result=await new Storage(client).listFiles({bucketId:"certificates"});
 assert.equal(result.files.length,0);
}catch(error){assert.ok([401,403].includes(error.code),error.type)}
console.log("No rows or certificate files exposed to an anonymous client.");
