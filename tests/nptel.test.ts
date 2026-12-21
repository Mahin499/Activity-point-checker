import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { readFileSync } from "node:fs";
import { MemoryAppwrite } from "./appwrite-memory";
import { PointUpDB } from "../lib/pointup-db";
import { blank, eventSchema, initial, today, type Profile } from "../lib/model";
import { calculateLedger } from "../lib/engine";
import {
  buildStudentNptelReminders,
  evaluateNptelEligibility,
  nptelCoursePhase,
  type NptelCourse,
  type NptelDetailResponse,
  type NptelViewData,
} from "../lib/nptel";
import { getCurriculumContext } from "../lib/ktu-curriculum";
import { generateNptelRecommendations } from "../lib/nptel-recommend";
import { enrichNptelCourse, parseCsv, parseNptelDate, syncOfficialNptelCourses } from "../lib/nptel-sync";
import {
  dismissStudentReminders,
  readDismissedReminders,
  readNptelCatalog,
  readStudentBookmarks,
  readStudentTracking,
  setStudentBookmark,
  updateStudentTracking,
  writeNptelCatalog,
} from "../lib/nptel-store";
import { runNptelSync } from "../lib/nptel-service";

function makeProfile(branch: string, semester: number): Profile {
  return {
    ...initial,
    name: "Test Student",
    register: "KTU24TEST01",
    college: "ASIET, Kalady",
    branch,
    semester,
    admission: "2024-08-01",
    graduation: "2028-06-30",
    email: "student@example.org",
  };
}

const dayOffset = (offsetDays: number) =>
  new Date(Date.now() + 19800000 + offsetDays * 86400000).toISOString().slice(0, 10);

const syntheticCatalog: NptelCourse[] = [
  {
    id: "noc27_cs01",
    code: "noc27-cs01",
    title: "The Joy of Computing using Python",
    description: "Beginner-friendly foundational Python programming and algorithmic problem solving.",
    discipline: "Computer Science and Engineering",
    domain: "Programming",
    institute: "IIT Madras",
    coordinatingInstitute: "IIT Madras",
    instructor: "Prof. Sudarshan Iyengar",
    durationWeeks: 12,
    durationLabel: "12 Weeks",
    courseType: "Rerun",
    semester: "Jan-Apr 2027",
    startDate: dayOffset(25),
    endDate: dayOffset(109),
    enrollmentStartDate: dayOffset(-5),
    enrollmentEndDate: dayOffset(10),
    examRegistrationStartDate: dayOffset(12),
    examRegistrationEndDate: dayOffset(45),
    examDate: dayOffset(115),
    level: "UG",
    coreOrElective: "Core",
    prerequisites: "None",
    intendedAudience: "First year engineering students, CSE, ECE, EEE",
    certificationRequirements: "Assignment >= 10/25 and Exam >= 30/75",
    examFee: "Rs 1000/-",
    credits: 3,
    registrationUrl: "https://onlinecourses.nptel.ac.in/e-learning/preview/noc27_cs01",
    catalogUrl: "https://nptel.ac.in/courses/106106182",
    lastVerifiedAt: new Date().toISOString(),
    detailsLoaded: true,
  },
  {
    id: "noc27_ee01",
    code: "noc27-ee01",
    title: "Embedded Systems Design with ARM Microcontrollers",
    description: "Hands-on microcontrollers, digital interfacing, peripherals, and embedded C.",
    discipline: "Electrical, Electronics and Communications Engineering",
    domain: "Embedded Systems",
    institute: "IIT Kharagpur",
    coordinatingInstitute: "IIT Kharagpur",
    instructor: "Prof. Anupam Basu",
    durationWeeks: 8,
    durationLabel: "8 Weeks",
    courseType: "Rerun",
    semester: "Jan-Apr 2027",
    startDate: dayOffset(20),
    endDate: dayOffset(76),
    enrollmentStartDate: dayOffset(-5),
    enrollmentEndDate: dayOffset(7),
    examRegistrationStartDate: dayOffset(10),
    examRegistrationEndDate: dayOffset(35),
    examDate: dayOffset(85),
    level: "UG",
    coreOrElective: "Core",
    prerequisites: "Basic electronics and C programming",
    intendedAudience: "ECE, EEE, EIE undergraduate students",
    certificationRequirements: "Assignment >= 10/25 and Exam >= 30/75",
    examFee: "Rs 1000/-",
    credits: 2,
    registrationUrl: "https://onlinecourses.nptel.ac.in/e-learning/preview/noc27_ee01",
    catalogUrl: "",
    lastVerifiedAt: new Date().toISOString(),
    detailsLoaded: true,
  },
  {
    id: "noc27_ee02",
    code: "noc27-ee02",
    title: "Microwave Engineering and CMOS VLSI Frontiers",
    description: "Advanced graduate study of microwave planar resonators and nanoscale CMOS analog circuits.",
    discipline: "Electrical, Electronics and Communications Engineering",
    domain: "VLSI",
    institute: "IIT Bombay",
    coordinatingInstitute: "IIT Bombay",
    instructor: "Prof. Test",
    durationWeeks: 12,
    durationLabel: "12 Weeks",
    courseType: "New",
    semester: "Jan-Apr 2027",
    startDate: dayOffset(25),
    endDate: dayOffset(109),
    enrollmentStartDate: dayOffset(-5),
    enrollmentEndDate: dayOffset(20),
    examRegistrationStartDate: dayOffset(12),
    examRegistrationEndDate: dayOffset(45),
    examDate: dayOffset(115),
    level: "PG",
    coreOrElective: "Elective",
    prerequisites: "Signals and Systems, Electromagnetic Field Theory, Solid State Devices",
    intendedAudience: "Senior UG / PG ECE students",
    certificationRequirements: "Assignment >= 10/25 and Exam >= 30/75",
    examFee: "Rs 1000/-",
    credits: 3,
    registrationUrl: "https://onlinecourses.nptel.ac.in/e-learning/preview/noc27_ee02",
    catalogUrl: "",
    lastVerifiedAt: new Date().toISOString(),
    detailsLoaded: true,
  },
  {
    id: "noc27_cs02",
    code: "noc27-cs02",
    title: "Machine Learning, Computer Networks & Cybersecurity",
    description: "Applied machine learning, network security protocols, and cloud systems.",
    discipline: "Computer Science and Engineering",
    domain: "AI & Security",
    institute: "IIT Kanpur",
    coordinatingInstitute: "IIT Kanpur",
    instructor: "Prof. Sandeep Shukla",
    durationWeeks: 12,
    durationLabel: "12 Weeks",
    courseType: "Rerun",
    semester: "Jan-Apr 2027",
    startDate: dayOffset(25),
    endDate: dayOffset(109),
    enrollmentStartDate: dayOffset(-5),
    enrollmentEndDate: dayOffset(22),
    examRegistrationStartDate: dayOffset(12),
    examRegistrationEndDate: dayOffset(45),
    examDate: dayOffset(115),
    level: "UG/PG",
    coreOrElective: "Elective",
    prerequisites: "Data Structures and Operating Systems",
    intendedAudience: "CSE, IT",
    certificationRequirements: "Assignment >= 10/25 and Exam >= 30/75",
    examFee: "Rs 1000/-",
    credits: 3,
    registrationUrl: "https://onlinecourses.nptel.ac.in/e-learning/preview/noc27_cs02",
    catalogUrl: "",
    lastVerifiedAt: new Date().toISOString(),
    detailsLoaded: true,
  },
  {
    id: "noc27_me01",
    code: "noc27-me01",
    title: "Robotics, Mechatronics and CAD/CAM Systems",
    description: "Kinematics, robot manipulators, CNC machining, and mechatronic actuators.",
    discipline: "Mechanical Engineering",
    domain: "Robotics",
    institute: "IIT Roorkee",
    coordinatingInstitute: "IIT Roorkee",
    instructor: "Prof. P. M. Pathak",
    durationWeeks: 8,
    durationLabel: "8 Weeks",
    courseType: "Rerun",
    semester: "Jan-Apr 2027",
    startDate: dayOffset(25),
    endDate: dayOffset(81),
    enrollmentStartDate: dayOffset(-5),
    enrollmentEndDate: dayOffset(18),
    examRegistrationStartDate: dayOffset(12),
    examRegistrationEndDate: dayOffset(45),
    examDate: dayOffset(90),
    level: "UG/PG",
    coreOrElective: "Core",
    prerequisites: "Kinematics of Machinery",
    intendedAudience: "Mechanical Engineering",
    certificationRequirements: "Assignment >= 10/25 and Exam >= 30/75",
    examFee: "Rs 1000/-",
    credits: 2,
    registrationUrl: "https://onlinecourses.nptel.ac.in/e-learning/preview/noc27_me01",
    catalogUrl: "",
    lastVerifiedAt: new Date().toISOString(),
    detailsLoaded: true,
  },
  {
    id: "noc27_ee03",
    code: "noc27-ee03",
    title: "Smart Grid, Electric Vehicles & Power System Protection",
    description: "Advanced smart grid integration, renewable energy storage, and grid protection.",
    discipline: "Electrical, Electronics and Communications Engineering",
    domain: "Power & Smart Grid",
    institute: "IIT Delhi",
    coordinatingInstitute: "IIT Delhi",
    instructor: "Prof. B. K. Panigrahi",
    durationWeeks: 12,
    durationLabel: "12 Weeks",
    courseType: "Rerun",
    semester: "Jan-Apr 2027",
    startDate: dayOffset(25),
    endDate: dayOffset(109),
    enrollmentStartDate: dayOffset(-5),
    enrollmentEndDate: dayOffset(20),
    examRegistrationStartDate: dayOffset(12),
    examRegistrationEndDate: dayOffset(45),
    examDate: dayOffset(115),
    level: "UG/PG",
    coreOrElective: "Elective",
    prerequisites: "Power Systems and Power Electronics",
    intendedAudience: "Senior EEE students",
    certificationRequirements: "Assignment >= 10/25 and Exam >= 30/75",
    examFee: "Rs 1000/-",
    credits: 3,
    registrationUrl: "https://onlinecourses.nptel.ac.in/e-learning/preview/noc27_ee03",
    catalogUrl: "",
    lastVerifiedAt: new Date().toISOString(),
    detailsLoaded: true,
  },
];

test("CSV parser, date normalization, and official NPTEL live discovery retrieve real upcoming courses", async () => {
  assert.equal(parseNptelDate("Jan 25, 2027"), "2027-01-25");
  assert.equal(parseNptelDate("15-12-2026"), "2026-12-15");
  const rows = parseCsv('a,"hello\nworld",c\n1,"x""y",3');
  assert.equal(rows.length, 2);
  assert.equal(rows[0][1], "hello\nworld");
  assert.equal(rows[1][1], 'x"y');

  const synced = await syncOfficialNptelCourses();
  assert.ok(synced.courses.length >= 100, `Expected >=100 real NPTEL courses, got ${synced.courses.length}`);
  assert.ok(synced.sourcesChecked.some((u) => u.includes("nptel.ac.in")));
  const sample = synced.courses.find((c) => c.id === "noc27_cs50") || synced.courses[0];
  assert.match(sample.registrationUrl, /^https:\/\/(?:onlinecourses\.nptel\.ac\.in|nptel\.ac\.in)/);
  assert.ok(sample.title.length > 3);
  assert.ok(sample.lastVerifiedAt);

  const enriched = await enrichNptelCourse(sample);
  assert.equal(enriched.detailsLoaded, true);
  assert.ok(enriched.description.length > 30);
  assert.ok(enriched.certificationRequirements.length > 20);
});

test("Branch and semester curriculum recommendations adapt accurately for S2 ECE, S4 ECE, S5 CSE, S6 ME, and S8 EEE", async () => {
  const rankTop = async (branch: string, sem: number) =>
    (
      await generateNptelRecommendations(
        syntheticCatalog,
        makeProfile(branch, sem),
        [],
        [],
        [],
        false,
      )
    )[0];

  const s2Ece = await rankTop("ECE", 2);
  assert.notEqual(s2Ece.courseId, "noc27_ee02", "S2 ECE should not top-rank advanced PG CMOS/microwave");
  assert.match(s2Ece.reason, /S2 ECE/);

  const s4Ece = await rankTop("Electronics and Communication Engineering", 4);
  assert.equal(s4Ece.courseId, "noc27_ee01");
  assert.match(s4Ece.reason, /S4 ECE/);

  const s5Cse = await rankTop("CSE", 5);
  assert.equal(s5Cse.courseId, "noc27_cs02");
  assert.match(s5Cse.reason, /S5 CSE/);

  const s6Me = await rankTop("Mechanical Engineering", 6);
  assert.equal(s6Me.courseId, "noc27_me01");
  assert.match(s6Me.reason, /S6 ME/);

  const s8Eee = await rankTop("EEE", 8);
  assert.equal(s8Eee.courseId, "noc27_ee03");
  assert.match(s8Eee.reason, /S8 EEE/);
});

test("KTU Rule 3.17 eligibility shows Eligibility not confirmed without approved list and never awards points for enrollment", () => {
  const p = makeProfile("CSE", 5);
  const course = syntheticCatalog[0];
  const unconfirmed = evaluateNptelEligibility(course, p, [], []);
  assert.equal(unconfirmed.group, 3);
  assert.equal(unconfirmed.ruleCode, "3.17");
  assert.equal(unconfirmed.approvedListMatched, false);
  assert.equal(unconfirmed.potentialPoints, null);
  assert.equal(unconfirmed.eligibilityLabel, "Eligibility not confirmed");
  assert.equal(unconfirmed.earnedPoints, 0);
  assert.equal(unconfirmed.sfaRequired, true);

  // Enrolling alone never adds ledger points
  assert.equal(calculateLedger(p, []).progress, 0);

  const approvedListing = eventSchema.parse({
    id: crypto.randomUUID(),
    title: course.title,
    organizer: course.institute,
    code: "3.17",
    points: 30,
    place: "Online",
    mode: "Online",
    fee: "Rs 1000/-",
    source: course.registrationUrl,
    link: course.registrationUrl,
    deadline: today(),
    start: today(),
    checked: today(),
    conditions: "Approved KTU 2024 skilling course",
    list: "KTU-2024-NPTEL-v1",
    hours: 30,
    district: "Statewide",
  });
  const confirmed = evaluateNptelEligibility(course, p, [], [approvedListing]);
  assert.equal(confirmed.approvedListMatched, true);
  assert.equal(confirmed.potentialPoints, 30);
  assert.match(confirmed.eligibilityLabel, /Up to 30 pts/);

  // Existing submitted pending SFA entry distinguishes earned/pending points
  const pendingEntry = {
    ...blank(5),
    code: "3.17",
    title: course.title,
    organizer: course.institute,
    hours: 30,
    date: "2026-01-10",
    approval: "KTU-2024-NPTEL-v1",
    proof: true,
    approved: true,
    assessment: {
      version: 6,
      missing: [],
      flags: [],
      issuerVerified: false,
      referenceNote: "",
    },
    sfa: {
      requestId: crypto.randomUUID(),
      submittedAt: new Date().toISOString(),
      status: "Pending" as const,
      ruleVersion: "ktu-2024.2",
      originalCode: "3.17",
      originalLevel: "",
      estimated: 30,
      confirmed: 0,
      requirement: "Approved list",
    },
  };
  const withPending = evaluateNptelEligibility(course, p, [pendingEntry], [approvedListing]);
  assert.equal(withPending.pendingSfaPoints, 30);
  assert.equal(withPending.confirmedSfaPoints, 0);
});

test("Appwrite store deduplicates catalog, isolates student tracking/bookmarks/reminders, and logs sync failures honestly", async () => {
  const mem = new MemoryAppwrite();
  const uidA = crypto.randomUUID();
  const uidB = crypto.randomUUID();
  const dbA = new PointUpDB(mem.tables("admin"), uidA);
  const dbB = new PointUpDB(mem.tables("admin"), uidB);

  await writeNptelCatalog(
    dbA,
    [...syntheticCatalog, syntheticCatalog[0]],
    "Jan-Apr 2027",
    new Date().toISOString(),
  );
  const loaded = await readNptelCatalog(dbA);
  assert.equal(loaded.length, syntheticCatalog.length);

  await setStudentBookmark(dbA, "noc27_ee01", true);
  assert.deepEqual(await readStudentBookmarks(dbA), ["noc27_ee01"]);
  assert.deepEqual(await readStudentBookmarks(dbB), []);

  const tr = await updateStudentTracking(dbA, "noc27_ee01", "Enrolled");
  assert.equal(tr[0].studentReported, true);
  assert.equal((await readStudentTracking(dbB)).length, 0);

  const byId = new Map(loaded.map((c) => [c.id, c]));
  const reminders = buildStudentNptelReminders(byId, tr, new Set());
  assert.ok(reminders.some((r) => r.kind === "enrollment_deadline"));

  await dismissStudentReminders(
    dbA,
    reminders.map((r) => r.id),
  );
  const afterDismiss = buildStudentNptelReminders(
    byId,
    tr,
    await readDismissedReminders(dbA),
  );
  assert.ok(afterDismiss.every((r) => r.dismissed));

  // Simulate network failure cleanly during runNptelSync when fetch is stubbed to throw
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("Simulated upstream restriction");
  };
  try {
    const failed = await runNptelSync(dbA);
    assert.equal(failed.ok, false);
    assert.equal(failed.sync.status, "error");
    assert.match(failed.error || "", /Simulated upstream/);
    assert.equal(failed.courses.length, syntheticCatalog.length);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Dashboard Recommended NPTEL section, Explore filters, View Details modal, tracking, and Certificate Upload work in Chrome", async () => {
  const profile = makeProfile("ECE", 4);
  const byId = new Map(syntheticCatalog.map((c) => [c.id, c]));
  const recs = await generateNptelRecommendations(syntheticCatalog, profile, [], [], [], false);
  const eligibilities = Object.fromEntries(
    syntheticCatalog.map((c) => [c.id, evaluateNptelEligibility(c, profile, [], [])]),
  );
  let bookmarks: string[] = [];
  let tracking: NptelViewData["tracking"] = [];
  const makeViewData = (): NptelViewData => ({
    courses: syntheticCatalog,
    recommendations: recs,
    topThree: recs.slice(0, 3).map((r) => ({
      course: byId.get(r.courseId)!,
      recommendation: r,
      eligibility: eligibilities[r.courseId],
    })),
    eligibilities,
    bookmarks,
    tracking,
    reminders: buildStudentNptelReminders(byId, tracking, new Set()),
    sync: {
      id: "sync-1",
      status: "ok",
      syncedAt: new Date().toISOString(),
      semester: "Jan-Apr 2027",
      sourcesChecked: ["https://nptel.ac.in/semester"],
      courseCount: syntheticCatalog.length,
      upcomingCount: syntheticCatalog.length,
      openCount: syntheticCatalog.length,
    },
    curriculum: getCurriculumContext(profile.branch, profile.semester),
    aiAvailable: true,
  });

  const source = "app/style.css";
  const { css } = await postcss([tailwind()]).process(
    readFileSync(source, "utf8"),
    { from: source },
  );
  const { outputFiles } = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
import { createRoot } from "react-dom/client";
import { useState } from "react";
import Home from "./components/Home";
import Explore from "./components/Explore";
import Scanner from "./components/Scanner";
import { empty } from "./lib/model";
import { calculateLedger } from "./lib/engine";
import { request } from "./lib/browser";

function App() {
  const [state] = useState({ ...empty, profile: window.profile, revision: 1 });
  const [tab, setTab] = useState("Home");
  const [filter, setFilter] = useState("");
  const [nptel, setNptel] = useState(window.initialNptel);
  const [uploadCourse, setUploadCourse] = useState(null);
  const l = calculateLedger(state.profile, state.entries);
  const go = (page, f = "") => { setTab(page); setFilter(f); if (page !== "Scan") setUploadCourse(null); };
  const onBookmark = async (courseId, saved) => {
    const res = await request("nptel/track", { action: "bookmark", courseId, saved });
    setNptel((cur) => ({ ...cur, ...res }));
  };
  const onTrack = async (courseId, status) => {
    const res = await request("nptel/track", { action: "track", courseId, status });
    setNptel((cur) => ({ ...cur, ...res }));
  };
  return (
    <div className="shell">
      <nav>
        <button onClick={() => go("Home")}>Home</button>
        <button onClick={() => go("Explore")}>Explore</button>
      </nav>
      {tab === "Home" && <Home state={state} l={l} go={go} view={() => {}} info={() => {}} nptelData={nptel} />}
      {tab === "Explore" && (
        <Explore
          state={state}
          l={l}
          go={go}
          save={async () => {}}
          filter={filter}
          book={false}
          ai
          nptelData={nptel}
          onNptelBookmark={onBookmark}
          onNptelTrack={onTrack}
          onNptelUpload={(c) => { setUploadCourse(c); setTab("Scan"); setFilter("nptel:" + c.id); }}
        />
      )}
      {tab === "Scan" && <Scanner state={state} uid="u1" save={async () => {}} go={go} ai={false} filter={filter} nptelCourse={uploadCourse} />}
    </div>
  );
}
createRoot(document.getElementById("test")).render(<App />);
`,
    },
    bundle: true,
    write: false,
    jsx: "automatic",
    tsconfig: "tsconfig.json",
    platform: "browser",
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT": '""',
      "process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID": '""',
      "process.env.NEXT_PUBLIC_SITE_URL": '""',
      "process.env": "{}",
    },
    plugins: [
      {
        name: "nptel-browser-transport",
        setup(b) {
          b.onResolve({ filter: /(?:^|\/)browser$/ }, () => ({
            path: "test",
            namespace: "transport",
          }));
          b.onLoad({ filter: /.*/, namespace: "transport" }, () => ({
            contents: `export const client = () => ({}); export const request = (route, body) => window.apiCall(route, body);`,
          }));
        },
      },
    ],
  });

  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.setDefaultTimeout(15000);
    await page.exposeFunction("apiCall", async (route: string, body?: Record<string, unknown>) => {
      if (route.startsWith("nptel/course?id=")) {
        const id = route.split("id=")[1];
        const c = byId.get(id)!;
        return {
          course: c,
          eligibility: eligibilities[id],
          recommendation: recs.find((r) => r.courseId === id),
          phase: nptelCoursePhase(c),
        } satisfies NptelDetailResponse;
      }
      if (route === "nptel/track" && body) {
        if (body.action === "bookmark") {
          bookmarks = body.saved
            ? Array.from(new Set([String(body.courseId), ...bookmarks]))
            : bookmarks.filter((x) => x !== body.courseId);
        }
        if (body.action === "track") {
          const id = String(body.courseId);
          const status = String(body.status);
          tracking = status
            ? [
                {
                  courseId: id,
                  status: status as NptelViewData["tracking"][number]["status"],
                  studentReported: true,
                  updatedAt: new Date().toISOString(),
                },
                ...tracking.filter((x) => x.courseId !== id),
              ]
            : tracking.filter((x) => x.courseId !== id);
        }
        return {
          bookmarks,
          tracking,
          reminders: buildStudentNptelReminders(byId, tracking, new Set()),
        };
      }
      return {};
    });

    await page.route("https://nptel.test/**", (r) =>
      r.fulfill({
        contentType: r.request().url().endsWith("/") ? "text/html" : "image/png",
        body: r.request().url().endsWith("/") ? '<main id="test"></main>' : "",
      }),
    );
    await page.goto("https://nptel.test/");
    await page.addStyleTag({ content: css });
    await page.evaluate(
      (data) => Object.assign(window, data) && true,
      { profile, initialNptel: makeViewData() },
    );
    await page.addScriptTag({ content: outputFiles[0].text });

    // Dashboard shows Recommended NPTEL Courses with top 3 for S4 ECE
    await page.getByText("Recommended NPTEL Courses").waitFor();
    await page.getByText(/Embedded Systems Design with ARM Microcontrollers/).waitFor();
    assert.match(await page.locator("body").innerText(), /Eligibility not confirmed/);

    // View all opens Explore -> NPTEL Courses tab
    await page.getByRole("button", { name: "View all" }).last().click();
    await page.getByRole("button", { name: "Recommended for You" }).waitFor();

    // Enroll link points to official NPTEL page
    const enrollHref = await page
      .getByRole("link", { name: /Enroll Now/i })
      .first()
      .getAttribute("href");
    assert.match(enrollHref || "", /^https:\/\/onlinecourses\.nptel\.ac\.in\/e-learning\/preview\//);

    // Bookmark first course and open View Details modal
    await page.getByRole("button", { name: "Bookmark course" }).first().click();
    await page.getByRole("button", { name: /Bookmarked Courses \(1\)/ }).waitFor();
    await page.getByRole("button", { name: "View Details" }).first().click();
    await page.getByRole("dialog").getByText(/KTU 2024 Activity Point Analysis · Group III · Rule 3\.17/).waitFor();
    await page.getByRole("button", { name: "Close" }).click();

    // Mark course Completed and launch Upload Certificate connected to Rule 3.17 Scanner
    await page.getByLabel("Tracking (student-reported)").first().selectOption("Completed");
    await page.getByRole("button", { name: /My Learning \(1\)/ }).waitFor();
    await page.getByRole("button", { name: "Upload Certificate" }).first().click();
    await page.getByLabel("KTU activity category").waitFor();
    assert.equal(await page.getByLabel("KTU activity category").inputValue(), "3.17");
    assert.match(await page.getByLabel("Activity name").inputValue(), /Embedded Systems Design/);
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
  }
});
