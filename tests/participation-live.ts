import assert from "node:assert/strict";
import { researchEvent } from "../lib/event-search";
import { assessmentFixture } from "./fixtures/flowvision";

// Public event lookup only. No claims, student data, or fixed expected level.
async function run() {
  const result = await researchEvent(
    {
      ...assessmentFixture,
      title: "PROBLEMATHON 1.0",
      organizer: "IEEE SB CE Kidangoor in collaboration with KTU HUB",
      edition: "1.0",
      date: "",
      end: "",
      holder: "",
      issuer: "",
      location: "",
      parentEvent: "",
      parentType: "",
      certificateTitle: "",
      levelTarget: "",
      level: "",
      scopeProof: "",
      evidence: "",
      code: "2.3",
      outcome: "unknown",
    },
    { name: "", register: "" },
  );
  assert.ok(result?.searched, result?.reason);
  assert.doesNotMatch(result.reason, /LinkedIn search unavailable/i);
  const posts = result.sources.filter((s) => s.kind === "participation");
  for (const post of posts)
    assert.match(
      post.url,
      /^https:\/\/www\.linkedin\.com\/feed\/update\/urn:li:activity:\d+\/$/,
    );
  console.log(
    "Indexed post search executed. Matched colleges",
    result.distribution?.colleges.length,
    "scope",
    result.level || "unconfirmed",
    "status",
    result.status,
    result.reason,
  );
}
run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
