import { failure, loadState, session } from "@/lib/server";
import {queue} from "@/lib/review";
import { needsReassessment } from "@/lib/model";
import { classify } from "@/lib/classifier";
import { assess, fillFromScans } from "@/lib/assessment";
import { calculateLedger,counts,evaluateRules } from "@/lib/engine";
import { eventDigest } from "@/lib/event-search";

import { scanResult, type ScanResult } from "@/lib/extraction";
import { scanKey, matchIssuer } from "@/lib/scan-cache";
import type {Job} from "@/lib/pointup-db";

// On sign-in use only previously consented scans and existing public evidence.
// New browser searches and vision requests stay behind the scanner consent step.
export async function POST(req: Request) {
  try {
    const {db,uid}=await session(req);
    const state=await loadState(db, uid);
    const profile = state.profile;
    const candidates = state.entries.filter(needsReassessment);
    if (!profile || !candidates.length) return Response.json(state);
    const changes:Job[]=[];
    for (const old of candidates) {
      const documents = [];
      let newEvidence = false;
      for (const file of old.files) {
        const job =
          (await db.job(scanKey(file.hash))) ||
          (await db.job(scanKey(file.hash, 5)));
        if (!job) break;
        const parsed=scanResult.safeParse(job.output);
        if (!parsed.success) break;
        const {
          classification: info,
          research: prior,
          authority,
          references,
          ...base
        } = parsed.data;
        const result = await classify(
          base,
          async (input) => {
            const digest = eventDigest(input, profile);
            if (!digest) return;
            const shared = await db.research(digest);
            if (shared?.level) {
              if (shared.checkedAt !== prior?.checkedAt) newEvidence = true;
              return shared;
            }
            if (prior?.status && info?.subject === input.title) return prior;
          },
          profile,
        );
        const scan: ScanResult = { ...result, references, authority };
        documents.push({
          id: file.id,
          scan,
          
          digest: scanKey(file.hash),
        });
      }
      if (documents.length !== old.files.length) continue;
      if (old.assessment?.version === 6 && !newEvidence) continue;
      for (const [i, doc] of documents.entries())
        doc.scan = await matchIssuer(db, old.files[i].hash, doc.scan);
      const current = documents.map((d) => d.scan);
      const filled = fillFromScans(old, current, state.events, profile);
      if (!filled.code) continue;
      const entry = assess(
        {
          ...old,
          code: filled.code,
          level: filled.level,
          issuing_college: filled.issuing_college,
          event_mode: filled.event_mode,
          registration_reach: filled.registration_reach,
          result: filled.result,
        },
        current,
        state.events,
        profile,
      );
      if(counts(evaluateRules(profile,old).status))continue;
      state.entries[state.entries.indexOf(old)] = entry;
      queue(profile,state.entries,entry,old);
      for(const doc of documents)changes.push({cid:doc.id,digest:doc.digest,time:Date.now(),status:"complete",output:doc.scan});
      if(changes.length>=50)break;
    }
    if (changes.length) {
      const ledger = calculateLedger(profile, state.entries).rows;
      await db.commit(state,state.revision,ledger,undefined,changes);
      state.revision++;
    }
    return Response.json(state, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
