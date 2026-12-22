// Reconcile historical Event Checker assessments with Explore. Dry-run by default.
import { Client, TablesDB } from "node-appwrite";
import { endpoint, projectId } from "../lib/config";
import { PointUpDB } from "../lib/pointup-db";
import {
  shouldAutoPublishToExplore,
  syncAssessment,
  type EventAssessmentResult,
} from "../lib/event-checker";

async function run() {
  const key = process.env.APPWRITE_API_KEY;
  if (!key || !projectId || !endpoint)
    throw Error("Appwrite configuration required.");
  const db = new PointUpDB(
    new TablesDB(
      new Client().setEndpoint(endpoint).setProject(projectId).setKey(key),
    ),
    "event-sync",
  );
  const apply = process.argv.includes("--apply");
  for (const { id, value } of await db.eventRows<EventAssessmentResult>(
    "event_assessments",
  )) {
    if (value.publicationBlocked || value.status === "RED") {
      console.log(id, "Excluded");
      continue;
    }
    if (!apply) {
      console.log(
        id,
        value.eventName,
        shouldAutoPublishToExplore(value) ? "Candidate" : "Check",
      );
      continue;
    }
    const result = await syncAssessment(db, id, value);
    console.log(
      id,
      result.status,
      result.publishedToExplore ? "Listed" : "Withheld",
    );
  }
  if (apply) console.log("Expired", await db.expireEvents());
}
run().catch((err) => {
  console.error(err.type || err.message);
  process.exitCode = 1;
});
