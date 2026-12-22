import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();

test("user-facing components and explainer subtitles contain no Groq branding outside privacy notice", () => {
  const componentFiles = readdirSync(path.join(root, "components")).filter((f) =>
    f.endsWith(".tsx"),
  );
  for (const file of componentFiles) {
    const src = readFileSync(path.join(root, "components", file), "utf8");
    if (file === "Profile.tsx") {
      // Privacy disclosure is permitted; ensure nothing outside the Privacy block mentions Groq
      const withoutPrivacy = src.split("<h3>Privacy</h3>")[0];
      assert.doesNotMatch(
        withoutPrivacy,
        /\bgroq\b/i,
        `Unexpected user-facing Groq text in components/${file}`,
      );
      continue;
    }
    if (file === "Publish.tsx") {
      // Internal admin endpoint path / type imports allowed; rendered headings & text must be generic AI
      const visibleStrings = src.match(/>[^<{]*\bgroq\b[^<}]*</gi) || [];
      assert.deepEqual(
        visibleStrings,
        [],
        `Unexpected Groq text in components/Publish.tsx: ${visibleStrings.join(", ")}`,
      );
      continue;
    }
    assert.doesNotMatch(
      src,
      /\bgroq\b/i,
      `Unexpected user-facing Groq text in components/${file}`,
    );
  }

  const vtt = readFileSync(
    path.join(root, "public", "media", "pointup-subtitles.vtt"),
    "utf8",
  );
  assert.doesNotMatch(vtt, /\bgroq\b/i);

  const scanner = readFileSync(path.join(root, "components", "Scanner.tsx"), "utf8");
  assert.match(scanner, /Analyze with AI/);
  assert.match(scanner, /Analyzing certificate with AI/);
});

test("user-facing API errors use generic AI messages while preserving internal Groq integration", () => {
  const aiSrc = readFileSync(path.join(root, "lib", "ai.ts"), "utf8");
  assert.doesNotMatch(aiSrc, /"Groq is not configured/);
  assert.match(aiSrc, /AI analysis failed\. Please try again\./);

  const searchSrc = readFileSync(path.join(root, "lib", "event-search.ts"), "utf8");
  assert.doesNotMatch(searchSrc, /Groq search/i);
  assert.match(searchSrc, /AI service is temporarily busy/);

  const mgrSrc = readFileSync(path.join(root, "lib", "groq-manager.ts"), "utf8");
  assert.match(mgrSrc, /from "groq-sdk"/);
  assert.doesNotMatch(mgrSrc, /No valid Groq API key/);
  assert.doesNotMatch(mgrSrc, /Groq API key was rejected/);
  assert.doesNotMatch(mgrSrc, /Configured Groq model/);
});
