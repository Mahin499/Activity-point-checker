import { Client, Query, TablesDB } from "node-appwrite";

// Read-only aggregate summary across Appwrite `pointup.ledger` rows (no student IDs or PII).
const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT || "";
const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID || "";
if (!endpoint || !projectId) {
  throw Error("Missing NEXT_PUBLIC_APPWRITE_ENDPOINT or NEXT_PUBLIC_APPWRITE_PROJECT_ID in environment.");
}
const databaseId = "pointup";

async function run() {
  const key = process.env.APPWRITE_API_KEY;
  if (!key) throw Error("Missing APPWRITE_API_KEY in environment.");
  const client = new Client()
    .setEndpoint(endpoint)
    .setProject(projectId)
    .setKey(key);
  const tables = new TablesDB(client);
  const buckets = new Map();
  let cursor = "";
  for (;;) {
    const page = await tables.listRows({
      databaseId,
      tableId: "ledger",
      queries: [
        Query.limit(100),
        ...(cursor ? [Query.cursorAfter(cursor)] : []),
      ],
      total: false,
    });
    for (const row of page.rows) {
      const ledger = JSON.parse(String(row.payload));
      for (const item of ledger.rows || []) {
        const key = `${item.group}\0${item.status}`;
        const acc = buckets.get(key) || {
          group: item.group,
          status: item.status,
          activities: 0,
          points: 0,
          provisional: 0,
        };
        acc.activities += 1;
        acc.points += item.points || 0;
        acc.provisional += item.provisional || 0;
        buckets.set(key, acc);
      }
    }
    if (page.rows.length < 100) break;
    cursor = page.rows[page.rows.length - 1].$id;
  }
  const summary = Array.from(buckets.values()).sort(
    (a, b) => a.group - b.group || a.status.localeCompare(b.status),
  );
  console.log(JSON.stringify(summary, null, 2));
}

run().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
