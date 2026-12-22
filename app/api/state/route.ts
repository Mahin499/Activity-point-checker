import { z } from "zod";
import { session, Problem, failure, loadState } from "@/lib/server";
import { hasGroqKey } from "@/lib/groq-manager";
import { command, update, today, semesterLimit } from "@/lib/model";
import { byCode, maximum } from "@/lib/catalog";
import { assess, isOcrCorrection } from "@/lib/assessment";
import { cachedScan } from "@/lib/scan-cache";
import { classify } from "@/lib/classifier";
import { eventDigest } from "@/lib/event-search";
import {removeDocument} from "@/lib/remove-document";
import { calculateLedger, categoryRemaining } from "@/lib/engine";
import {queue} from "@/lib/review";
import { readDocument } from "@/lib/documents";

export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const { db, uid, role, hasPassword } = await session(req);
    if (new URL(req.url).searchParams.has("student"))
      throw new Problem("Private student records.", 403);
    const state = await loadState(db, uid);
    return Response.json(
      {
        state,
        uid,
        role,
        ai: hasGroqKey(),
        ready: !!process.env.APPWRITE_API_KEY,
        hasPassword,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: Request) {
  try {
    const {db,uid,email}=await session(req,"student",{activity:true});
    const parsed=z
      .object({ cmd: command, revision: z.int() })
      .safeParse(await req.json());
    if (!parsed.success)
      throw new Problem(
        parsed.error.issues[0].path.join(" ") +
          " · " +
          parsed.error.issues[0].message,
      );
    const { cmd, revision } = parsed.data;
    if (cmd.action === "profile") {
      cmd.profile.email = z.email().parse(email);
    }
    const s = uid;
    const state = await loadState(db, s);
    if (!state.profile && cmd.action !== "profile")
      throw new Problem("Profile unavailable", 403);
    if (state.revision !== revision)
      throw new Problem(
        "Records changed. Reload to see the latest version.",
        409,
      );
    if (cmd.action === "publish") {
      const e = cmd.event;
      if (
        e.points > maximum(byCode[e.code]) ||
        e.checked > today() ||
        e.deadline < today() ||
        e.start < e.deadline ||
        (e.code === "3.17" && (!e.list || e.points > e.hours))
      )
        throw new Problem("Check points, approval list and event dates.");
    }
    const old = state.entries.find(
      (e) =>
        e.id ===
        ("id" in cmd ? cmd.id : cmd.action === "save" ? cmd.claim.id : null),
    );
    if (cmd.action === "save") {
      if (cmd.claim.semester > semesterLimit(state.profile!.programme))
        throw new Problem("Select S1 through S8 for B.Tech.");
      const docs = [];
      const hashes = new Set(
        state.entries
          .filter((e) => e !== old)
          .flatMap((e) => e.files.map((f) => f.hash)),
      );
      for (const f of cmd.claim.files) {
        const doc = await readDocument(db, uid, f.id);
        if (f.type !== doc.type || f.hash !== doc.hash)
          throw new Problem("File verification failed");
        if (hashes.has(doc.hash))
          throw new Problem(
            "Duplicate Certificate. Edit the original activity to add evidence.",
          );
        hashes.add(doc.hash);
        const scan = await cachedScan(db, uid, doc.hash);
        if (scan) docs.push(scan);
      }
      if (docs.length > 0) {
        const primary = docs[0];
        const evidenceBlob = [
          primary.evidence,
          primary.scopeProof,
          primary.certificateTitle,
          primary.parentEvent,
        ]
          .filter(Boolean)
          .join(" ");
        const editedTitle =
          cmd.claim.title &&
          cmd.claim.title !== primary.title &&
          isOcrCorrection(
            "title",
            primary.title,
            cmd.claim.title,
            evidenceBlob,
          );
        const editedParent =
          cmd.claim.parentEvent &&
          cmd.claim.parentEvent !== (primary.parentEvent || "") &&
          isOcrCorrection(
            "parentEvent",
            primary.parentEvent || "",
            cmd.claim.parentEvent,
            evidenceBlob,
          );
        const editedOrg =
          cmd.claim.organizer &&
          cmd.claim.organizer !== primary.organizer &&
          isOcrCorrection(
            "organizer",
            primary.organizer,
            cmd.claim.organizer,
            evidenceBlob,
          );
        if (editedTitle || editedParent || editedOrg) {
          const {
            classification: _c,
            research: _r,
            references: _refs,
            authority: _a,
            ...base
          } = primary;
          void _c;
          void _r;
          void _refs;
          void _a;
          const refreshed = await classify(
            {
              ...base,
              title: editedTitle ? cmd.claim.title : primary.title,
              parentEvent: editedParent
                ? cmd.claim.parentEvent
                : primary.parentEvent,
              organizer: editedOrg ? cmd.claim.organizer : primary.organizer,
            },
            async (e) => {
              const digest = eventDigest(e, state.profile!);
              if (!digest) return undefined;
              return db.research(digest);
            },
            state.profile!,
          );
          docs[0] = {
            ...primary,
            ...refreshed,
            research:
              refreshed.research ||
              (!editedOrg &&
              !editedParent &&
              refreshed.classification?.subject ===
                primary.classification?.subject
                ? primary.research
                : undefined),
            references: primary.references,
            authority: primary.authority,
          };
        }
      }
      cmd.claim = assess(cmd.claim, docs, state.events, state.profile!);
    }
    const next = update(state, cmd);
    if(cmd.action==="save")queue(next.profile!,next.entries,next.entries[0],old);
    const ledger = calculateLedger(next.profile!, next.entries).rows;
    if (cmd.action === "save") {
      const assessment = next.entries[0].assessment;
      if (assessment) {
        assessment.before = categoryRemaining(
          state.profile!,
          state.entries.filter((e) => e !== old),
          cmd.claim.code,
        );
        assessment.after = ledger[0].remaining;
      }
    }
    await db.commit(next,revision,ledger,cmd);
    let warning = "";
    if (old && (cmd.action === "save" || cmd.action === "delete")) {
      for (const f of old.files.filter(
        (f) =>
          cmd.action === "delete" ||
          !cmd.claim.files.some((n) => n.id === f.id),
      )) {
        try{await removeDocument(db,f.id)}catch{warning="Activity updated. One file could not be removed."}
      }
    }
    return Response.json({
      state: ["publish", "withdraw", "plan", "delete", "save"].includes(
        cmd.action,
      )
        ? await loadState(db, s)
        : next,
      warning,
    });
  } catch (e) {
    return failure(e);
  }
}
