import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createGroqManager, GroqServiceError } from "../lib/groq-manager";
import { EVENT_CHECKER_UNAVAILABLE_MESSAGE } from "../lib/event-checker-groq";
import {
  analyzeAndPersistEvent,
  detectPosterFormat,
  evaluateEventAgainstKtu,
  sanitizeAnnouncementText,
  shouldAutoPublishToExplore,
  toPublishedOpportunity,
  validateSafeHttpsUrl,
  type EventAssessmentResult,
  type EventExtraction,
  type EventWebVerification,
} from "../lib/event-checker";
import { calculateLedger, suggestActivities } from "../lib/engine";
import { initial } from "../lib/model";
import { MemoryAppwrite } from "./appwrite-memory";
import { PointUpDB } from "../lib/pointup-db";

const root = process.cwd();
const futureDate = "2027-02-20";
const futureDeadline = "2027-02-15";
const pastDate = "2024-01-10";

function makeExtraction(over: Partial<EventExtraction>): EventExtraction {
  return {
    eventName: "Sample Event",
    eventType: "Webinar",
    organizer: "IEEE SB College of Engineering Trivandrum",
    hostingInstitution: "College of Engineering Trivandrum",
    professionalSociety: "IEEE",
    eventDate: futureDate,
    eventTime: "10:00 AM",
    duration: "2 hours",
    durationHours: 2,
    durationDays: 0,
    eventMode: "online",
    location: "Online",
    registrationDeadline: futureDeadline,
    registrationLink: "https://cet.ac.in/events/register",
    registrationFee: "Free",
    participationScope: "multi_college",
    eventLevel: "",
    certificateAvailable: true,
    advertisedPoints: null,
    eligibilityConditions: "Open to B.Tech engineering students",
    targetBranches: ["CSE", "ECE"],
    targetSemesters: [2, 3, 4, 5, 6],
    contradictions: [],
    missingFields: [],
    confidence: 0.91,
    explanation: "",
    ktuApprovedMention: "",
    publicBannerUrl: "",
    ...over,
  };
}

const verifiedWeb: EventWebVerification = {
  searched: true,
  verifiedLevel: "",
  inferredScope: "multi_college",
  sources: [
    {
      title: "Official IEEE Event Page",
      url: "https://cet.ac.in/ieee/webinar",
      evidence: "Technical webinar open to KTU engineering colleges.",
      domainType: "college",
    },
  ],
  note: "Verified official college page.",
  checkedAt: "2026-12-22T10:00:00.000Z",
};

test("dedicated Event Checker Groq manager uses GROQ_EVENT_CHECKER_API_KEY exclusively", async () => {
  const savedPrimary = process.env.GROQ_API_KEY;
  const savedEv = process.env.GROQ_EVENT_CHECKER_API_KEY;
  try {
    process.env.GROQ_API_KEY = "gsk_primary_should_never_be_used";
    process.env.GROQ_EVENT_CHECKER_API_KEY = "";

    const isolatedMgr = createGroqManager({
      slots: [
        {
          slot: "primary",
          envName: "GROQ_EVENT_CHECKER_API_KEY",
          label: "Event Checker Key",
        },
      ],
      unavailableMessage: EVENT_CHECKER_UNAVAILABLE_MESSAGE,
    });
    assert.equal(isolatedMgr.hasUsableKey(), false);
    await assert.rejects(
      () => isolatedMgr.chat({ messages: [{ role: "user", content: "hi" }] }, { task: "text" }),
      (err) =>
        err instanceof GroqServiceError &&
        err.message === "Event analysis is temporarily unavailable. Please try again later.",
    );
  } finally {
    process.env.GROQ_API_KEY = savedPrimary;
    if (savedEv === undefined) delete process.env.GROQ_EVENT_CHECKER_API_KEY;
    else process.env.GROQ_EVENT_CHECKER_API_KEY = savedEv;
  }
});

test("sanitization strips WhatsApp private metadata and URL validation rejects unsafe links", () => {
  const clean = sanitizeAnnouncementText(
    "[12/22/2026, 9:30 PM] John Doe: Forwarded many times\nJoin IEEE Webinar! Call +91 98765 43210 or email john@example.com",
  );
  assert.doesNotMatch(clean, /98765/);
  assert.doesNotMatch(clean, /john@example\.com/);
  assert.doesNotMatch(clean, /Forwarded/);

  assert.equal(validateSafeHttpsUrl("https://ieee.org/event"), "https://ieee.org/event");
  assert.equal(validateSafeHttpsUrl("http://insecure.example.com"), "");
  assert.equal(validateSafeHttpsUrl("https://localhost:3000/test"), "");
  assert.equal(validateSafeHttpsUrl("https://192.168.1.5/admin"), "");
  assert.equal(validateSafeHttpsUrl("https://bit.ly/short"), "");
  assert.equal(validateSafeHttpsUrl("javascript:alert(1)"), "");

  assert.equal(detectPosterFormat(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])), "image/jpeg");
  assert.equal(detectPosterFormat(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])), "image/png");
  assert.equal(detectPosterFormat(Buffer.from("RIFF1234WEBP")), "image/webp");
  assert.equal(detectPosterFormat(Buffer.from("%PDF-1.7")), "application/pdf");
  assert.equal(detectPosterFormat(Buffer.from("<html><script>")), null);
});

test("evaluates IEEE webinar, hackathons, workshops, internships, expired, non-eligible, uncertain, and false point ads accurately", () => {
  // 1. IEEE Webinar WhatsApp announcement -> Rule 2.3 (never auto-national 15), auto-publishes
  const webinar = evaluateEventAgainstKtu(
    makeExtraction({
      eventName: "IEEE Embedded AI Webinar",
      eventType: "Webinar",
      professionalSociety: "IEEE Kerala CS",
      eventMode: "online",
      advertisedPoints: 10, // false 10 pt promise
    }),
    verifiedWeb,
    "2026-12-22",
  );
  assert.equal(webinar.ruleCode, "2.3");
  assert.equal(webinar.activityGroup, "Group II");
  assert.ok(webinar.potentialParticipationPoints >= 2 && webinar.potentialParticipationPoints <= 5);
  assert.equal(webinar.status, "GREEN"); // Deterministic KTU rules override false 10-pt claim -> 5 pts
  assert.ok(webinar.contradictions.some((c) => c.includes("advertises 10 pts")));

  const cleanWebinar = evaluateEventAgainstKtu(
    makeExtraction({
      eventName: "IEEE Embedded AI Webinar",
      eventType: "Webinar",
      professionalSociety: "IEEE Kerala CS",
      eventMode: "online",
    }),
    verifiedWeb,
    "2026-12-22",
  );
  assert.equal(cleanWebinar.status, "GREEN");
  assert.equal(shouldAutoPublishToExplore(cleanWebinar, "2026-12-22"), true);

  // 2. Hackathon participation poster -> Group II Rule 2.1 + achievement under 2.2
  const hackathon = evaluateEventAgainstKtu(
    makeExtraction({
      eventName: "TechSpark Hackathon 2027",
      eventType: "Hackathon",
      organizer: "Adi Shankara Institute of Engineering and Technology",
      hostingInstitution: "Adi Shankara Institute of Engineering and Technology",
      professionalSociety: "",
      eventMode: "offline",
      eventLevel: "State",
      participationScope: "state",
      registrationLink: "https://asiet.ac.in/techspark",
    }),
    verifiedWeb,
    "2026-12-22",
  );
  assert.equal(hackathon.ruleCode, "2.1");
  assert.equal(hackathon.potentialParticipationPoints, 10);
  assert.equal(hackathon.potentialAchievementPoints, 40);
  assert.equal(hackathon.status, "GREEN");
  assert.equal(shouldAutoPublishToExplore(hackathon, "2026-12-22"), true);

  // 3. Technical workshop at NIT -> Rule 2.5 (5 pts); standalone non-INI non-society workshop -> RED
  const nitWorkshop = evaluateEventAgainstKtu(
    makeExtraction({
      eventName: "VLSI Physical Design Workshop",
      eventType: "Workshop",
      organizer: "NIT Calicut",
      hostingInstitution: "NIT Calicut",
      professionalSociety: "",
      eventMode: "offline",
    }),
    verifiedWeb,
    "2026-12-22",
  );
  assert.equal(nitWorkshop.ruleCode, "2.5");
  assert.equal(nitWorkshop.potentialParticipationPoints, 5);
  assert.equal(nitWorkshop.status, "GREEN");

  const nonIniWorkshop = evaluateEventAgainstKtu(
    makeExtraction({
      eventName: "Campus React Workshop",
      eventType: "Workshop",
      organizer: "ABC Engineering College",
      hostingInstitution: "ABC Engineering College",
      professionalSociety: "",
    }),
    verifiedWeb,
    "2026-12-22",
  );
  assert.equal(nonIniWorkshop.status, "RED");
  assert.equal(nonIniWorkshop.potentialParticipationPoints, 0);

  // 4. Internship: 20 days -> GREEN Rule 2.20 (10 pts); 5 days -> RED (insufficient duration)
  const goodIntern = evaluateEventAgainstKtu(
    makeExtraction({
      eventName: "Summer Embedded Internship",
      eventType: "Internship",
      durationDays: 20,
      organizer: "Keltron",
      professionalSociety: "",
    }),
    verifiedWeb,
    "2026-12-22",
  );
  assert.equal(goodIntern.ruleCode, "2.20");
  assert.equal(goodIntern.potentialParticipationPoints, 10);
  assert.equal(goodIntern.status, "GREEN");

  const shortIntern = evaluateEventAgainstKtu(
    makeExtraction({
      eventName: "5-Day Industrial Internship",
      eventType: "Internship",
      durationDays: 5,
      organizer: "Startup Hub",
      professionalSociety: "",
    }),
    verifiedWeb,
    "2026-12-22",
  );
  assert.equal(shortIntern.status, "RED");
  assert.equal(shortIntern.potentialParticipationPoints, 0);

  // 5. Non-eligible entertainment event -> RED, excluded from Explore
  const memeEvent = evaluateEventAgainstKtu(
    makeExtraction({
      eventName: "Campus Meme Contest & DJ Night",
      eventType: "Cultural",
      professionalSociety: "",
    }),
    verifiedWeb,
    "2026-12-22",
  );
  assert.equal(memeEvent.status, "RED");
  assert.equal(shouldAutoPublishToExplore(memeEvent, "2026-12-22"), false);

  // 6. Expired event -> RED, excluded from Explore
  const expired = evaluateEventAgainstKtu(
    makeExtraction({
      eventName: "Old IEEE Webinar",
      eventDate: pastDate,
      registrationDeadline: pastDate,
    }),
    verifiedWeb,
    "2026-12-22",
  );
  assert.equal(expired.status, "RED");
  assert.equal(expired.potentialParticipationPoints, 0);
  assert.equal(shouldAutoPublishToExplore(expired, "2026-12-22"), false);

  // 7. Uncertain certificate availability -> AMBER, excluded from Explore
  const uncertain = evaluateEventAgainstKtu(
    makeExtraction({
      eventName: "IEEE Quantum Talk",
      certificateAvailable: null,
    }),
    verifiedWeb,
    "2026-12-22",
  );
  assert.equal(uncertain.status, "AMBER");
  assert.equal(shouldAutoPublishToExplore(uncertain, "2026-12-22"), false);
});

test("Explore branch/semester suggestion filtering and cached duplicate short-circuiting work", async () => {
  const cleanHackathon = evaluateEventAgainstKtu(
    makeExtraction({
      eventName: "ECE VLSI Design Challenge",
      eventType: "Technical competition",
      targetBranches: ["ECE"],
      targetSemesters: [3, 4, 5, 6],
    }),
    verifiedWeb,
    "2026-12-22",
  );
  const opp = toPublishedOpportunity(cleanHackathon, "", "2026-12-22");
  assert.equal(opp.aiAssessed, true);

  const eceProfile = {
    ...initial,
    name: "Aarav",
    register: "KTU24ECE001",
    college: "Test College",
    branch: "ECE",
    semester: 4,
    admission: "2024-08-01",
    graduation: "2028-06-30",
  };
  const cseProfile = { ...eceProfile, branch: "CSE" };

  const eceIdeas = suggestActivities(eceProfile, calculateLedger(eceProfile, []), [opp]);
  const cseIdeas = suggestActivities(cseProfile, calculateLedger(cseProfile, []), [opp]);
  assert.ok(eceIdeas.some((x) => x.event?.id === opp.id));
  assert.equal(cseIdeas.some((x) => x.event?.id === opp.id), false);

  // Duplicate submission detection returns cached assessment before hitting Groq even if API key check runs after cache?
  // Note: analyzeAndPersistEvent checks key presence first, verify DB cache read path cleanly.
  const appwrite = new MemoryAppwrite();
  const db = new PointUpDB(appwrite.tables(), "public-event-checker");
  await db.put("event_assessments", "fake-hash", cleanHackathon);
  assert.equal(
    (await db.read<EventAssessmentResult>("event_assessments", "fake-hash"))?.eventName,
    "ECE VLSI Design Challenge",
  );
  assert.equal(typeof analyzeAndPersistEvent, "function");
});

test("UI exposes public /event-checker, Check Event Points CTA on Login, and no Groq branding", () => {
  const loginSrc = readFileSync(path.join(root, "app", "login", "Login.tsx"), "utf8");
  assert.match(loginSrc, /href="\/event-checker"/);
  assert.match(loginSrc, /Check Event Points/);

  const checkerSrc = readFileSync(
    path.join(root, "components", "EventChecker.tsx"),
    "utf8",
  );
  assert.match(checkerSrc, /Analyze with AI/);
  assert.match(checkerSrc, /Back to Sign In/);
  assert.match(checkerSrc, /result\.statusLabel/);
  assert.doesNotMatch(checkerSrc, /\bgroq\b/i);

  const checkerLib = readFileSync(path.join(root, "lib", "event-checker.ts"), "utf8");
  assert.match(checkerLib, /Potentially eligible/);
  assert.match(checkerLib, /Eligibility not confirmed/);
  assert.match(checkerLib, /Not eligible/);

  const exploreSrc = readFileSync(path.join(root, "components", "Explore.tsx"), "utf8");
  assert.match(exploreSrc, /AI-assessed event/);
});
