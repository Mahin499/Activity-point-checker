import {writeFileSync,mkdirSync} from "node:fs";
import {dataset} from "./rule-dataset";
import {listings} from "../lib/listings";
mkdirSync("tmp",{recursive:true});
writeFileSync("ml/rules.json",JSON.stringify(dataset,null,2)+"\n");
writeFileSync("tmp/appwrite-public.json", JSON.stringify({
 rules:dataset.map(r=>({$id:r.code,payload:JSON.stringify(r)})),
 events:listings.map(e=>({$id:e.id,payload:JSON.stringify(e)}))
}));
