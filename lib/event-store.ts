import "server-only";
import { type DB } from "./server";
import { eventDigest, researchEvent } from "./event-search";

import type { Extracted } from "./extraction";
import type { Profile } from "./model";

export async function lookupEvent(
  db: DB,
  scan: Extracted,
  profile: Profile,
) {
  const digest = eventDigest(scan, profile);
  if (!digest) return researchEvent(scan, profile);
  const prior=await db.research(digest).catch(()=>undefined);
 if(prior)return prior;
 const result=await researchEvent(scan,profile);
 return result?.level?db.remember(digest,result).catch(()=>result):result;
}
