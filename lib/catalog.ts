export const version = "ktu-2024.2";
export const groups = ["I", "II", "III"];
export const levels = [
  "College",
  "Zonal",
  "State",
  "National",
  "International",
];
export const targets = { Regular: 40, "Lateral entry": 30, PwD: 20 };
const sports =
  "KTU organized or approved. Certificate from host college, University, Dean (Student Affairs), Union Advisor, staff in charge or recognized professional body.";
const service =
  "Pandemic or disaster relief including collections. Certificate from NSS officer, faculty coordinator, government, local body or NGO involved.";
const nss = "University or State NSS Cell or NCC Directorate certificate.";
const technical =
  "Host, society staff, Dean (Student Affairs) or Union Advisor certificate with SFA verification.";
const hosts =
  "IIT, IIIT, NIT, central university, institution of national importance or NIRF top 100";
const scores =
  "Official original or downloadable scorecard with candidate, score and test date during programme.";
const kd = "K-DISC or authorized programme certificate.";
const iv =
  "S5/S6 individual report for at least four relevant industries with observations, processes, outcomes and photos, certified by accompanying faculty and SFA. ASIET (IV p.1) allows up to 6 calendar and 4 working days. Nonparticipants need same-period training proof and report.";
export const conflict =
  "ASIET IV p.1 prints Group III like handbook PDF p.16, but its text layer says Group II. The personal tracker uses the printed Group III once. University credit remains separate.";
export type Rule = {
  code: string;
  group: number;
  page: number;
  pdf: number;
  name: string;
  scope: string;
  cap: number | null;
  evidence: string;
  options: Record<string, number>;
  kind: "fixed" | "level" | "choice" | "test" | "hours";
  repeat: string;
  review: string;
};
type Score = number | number[] | Record<string, number>;
const list: Rule[] = [];
function row(
  code: string,
  page: number,
  name: string,
  score: Score,
  cap: number | null,
  evidence: string,
  scope = code,
  repeat = "Per distinct activity",
) {
  const kind =
    code === "3.17"
      ? "hours"
      : ["2.21", "2.22"].includes(code)
        ? "test"
        : Array.isArray(score)
          ? "level"
          : typeof score === "number"
            ? "fixed"
            : "choice";
  const options = Array.isArray(score)
    ? Object.fromEntries(levels.map((l, i) => [l, score[i]]))
    : typeof score === "number"
      ? { Completed: score }
      : score;
  list.push({
    code,
    group: Number(code[0]),
    page,
    pdf: page + 3,
    name,
    options,
    scope,
    cap,
    evidence,
    kind,
    repeat,
    review:
      cap === null
        ? "No explicit sports segment cap. A published limit is needed."
        : code === "3.1"
          ? conflict
          : code === "1.11"
            ? "Printed as 1.1.11. Check NSS continuation."
            : scope.includes("–")
              ? "Shared category cap."
              : "KTU 2024 handbook",
  });
}
row(
  "1.1",
  3,
  "Sports, games or arts participation",
  [1, 5, 10, 20, 40],
  null,
  sports,
  "1.1–1.3",
);
row(
  "1.2",
  3,
  "Individual sports or arts win",
  [5, 10, 20, 40, 40],
  null,
  "Top three. " + sports,
  "1.1–1.3",
);
row(
  "1.3",
  3,
  "Team sports or arts win",
  [3, 5, 15, 30, 40],
  null,
  "Top three. " + sports,
  "1.1–1.3",
);
row(
  "1.4",
  3,
  "College magazine publication",
  5,
  20,
  "Official release approved by editorial board or staff advisor. Published copy or editorial certificate.",
  "1.4",
  "Per magazine per academic year",
);
row(
  "1.5",
  3,
  "Four-wheeler driving licence",
  5,
  5,
  "Copy of licence showing issue date within programme.",
);
row("1.6", 4, "Two-day relief service", 5, 10, service, "1.6–1.7");
row(
  "1.7",
  4,
  "Relief service up to a week",
  10,
  10,
  service + " Confirm applicable duration tier.",
  "1.6–1.7",
);
row(
  "1.8",
  4,
  "Blood donation",
  5,
  10,
  "Government, medical college, district hospital blood bank or state-licensed hospital certificate and NSS officer or University NSS Cell recommendation.",
);
row(
  "1.9",
  4,
  "THRIVE project",
  10,
  20,
  "Government THRIVE project, five days minimum in a semester. Authorized service certificate.",
  "1.9",
  "Per semester",
);
row(
  "1.10",
  4,
  "Tree planting",
  5,
  5,
  "University NSS Cell geotagging certificate.",
);
const ns = (id: number, name: string, score: Score, proof = nss) =>
  row("1." + id, id === 11 ? 4 : 5, name, score, 40, proof, "1.11–1.19");
ns(
  11,
  "NSS volunteership",
  30,
  "Two completed years as per manual. University NSS Cell certificate.",
);
ns(
  12,
  "University leadership camp",
  20,
  "100-hour camp. University NSS Cell certificate.",
);
ns(
  13,
  "State NSS competition win",
  15,
  "First or second at state festival, meet or state government or NSS Cell contest. " +
    nss,
);
ns(
  14,
  "Exceptional NSS or NCC service",
  15,
  "State government, State NSS Cell or NCC Directorate special service or appreciation certificate.",
);
ns(15, "NSS or NCC award", { State: 15, National: 25 });
ns(
  16,
  "Approved national camp",
  15,
  "Approved national camp, NIC, NYF or Pre-RDC. " + nss,
);
ns(
  17,
  "State volunteer project",
  15,
  "Official state, NSS or NCC project for 10 days and 50 hours. " + nss,
);
ns(
  18,
  "RDC, IDC or international event",
  25,
  "RDC, IDC or international participation approved by state cell or directorate. " +
    nss,
);
ns(
  19,
  "NCC certificate",
  {
    "B certificate": 20,
    "C certificate": 30,
    "One year with parade attendance": 10,
  },
  "University or NCC Directorate proof including minimum attendance for one-year option.",
);
row(
  "1.20",
  6,
  "First aid or safety training",
  5,
  10,
  "College level, at least half a day of emergency response, first aid, CPR, BLS or fire safety. Government, approved agency, Fire & Rescue or registered hospital certificate. Faculty or NSS officer signature if unavailable.",
  "1.20–1.21",
);
row(
  "1.21",
  6,
  "Swimming proficiency",
  5,
  10,
  "Local government instructor, Kerala Sports Council coach, registered academy or formal college PE test certificate.",
  "1.20–1.21",
);
row(
  "1.22",
  7,
  "Student union",
  {
    "College officer": 20,
    "College executive": 15,
    "University officer": 30,
    "University member": 25,
  },
  30,
  "Non-officer members exclude officers. Union Advisor or Dean Academics certificate.",
);
row(
  "1.23",
  7,
  "Magazine editorial board",
  5,
  10,
  "Excludes editor. Up to eight per academic year. Editorial staff or Union Advisor certificate.",
  "1.23–1.24",
  "Per academic year",
);
row(
  "1.24",
  7,
  "Hobby club leadership",
  5,
  10,
  "College Union club executive or convenor. Club staff and Union Advisor certification.",
  "1.23–1.24",
  "Per academic year",
);
const comp = "2.1–2.4";
row(
  "2.1",
  8,
  "Tech fest participation",
  [2, 5, 10, 20, 30],
  40,
  "KTU organized or approved. " + technical,
  comp,
);
row(
  "2.2",
  8,
  "Tech fest winner",
  [5, 10, 20, 40, 40],
  40,
  "KTU organized or approved. " + technical,
  comp,
);
row(
  "2.3",
  8,
  "Professional society event",
  [2, 5, 10, 15, 20],
  40,
  "Technical event by IEEE, IET, ASME, SAE or similar society. " + technical,
  comp,
);
row(
  "2.4",
  8,
  "Professional society win",
  [3, 7, 15, 25, 35],
  40,
  "Top three in a society technical competition. " + technical,
  comp,
);
row(
  "2.5",
  8,
  "Workshop, seminar or conference",
  5,
  15,
  "Full-time conference, seminar, webinar, workshop or STTP at " +
    hosts +
    ". Excludes college fest workshops. " +
    technical,
);
const pr = "2.6–2.10";
row(
  "2.6",
  8,
  "Poster presentation",
  5,
  40,
  "KTU organized or approved, or " + hosts + ". " + technical,
  pr,
);
row(
  "2.7",
  9,
  "Paper presentation",
  10,
  40,
  "Organized by KTU or " + hosts + ". " + technical,
  pr,
);
row(
  "2.8",
  9,
  "Paper presentation prize",
  { First: 20, Second: 15, Third: 15 },
  40,
  "KTU organized or approved, or " + hosts + ". " + technical,
  pr,
);
row(
  "2.9",
  9,
  "Affiliated college paper presentation",
  5,
  40,
  "KTU-affiliated host. " + technical,
  pr,
);
row(
  "2.10",
  9,
  "Affiliated college paper prize",
  { First: 10, Second: 7, Third: 7 },
  40,
  "KTU-affiliated host. " + technical,
  pr,
);
row(
  "2.11",
  9,
  "Professional society membership",
  {
    Member: 5,
    Executive: 10,
    "Secretary, lead or chair": 15,
    "Event coordinator": 5,
  },
  15,
  "Student professional society for two academic years minimum. " + technical,
  "2.11",
  "Membership or per coordinated event",
);
const roles = { "Executive or officer": 5, "Event coordinator": 5 };
row(
  "2.12",
  9,
  "Department association",
  roles,
  10,
  "HoD certificate.",
  "2.12",
  "Per academic year or coordinated event",
);
row(
  "2.13",
  9,
  "Class representative",
  5,
  10,
  "One per class. SFA certificate.",
  "2.13",
  "Per academic year",
);
row(
  "2.14",
  9,
  "Industrial visit coordinator",
  5,
  5,
  "Six days minimum, maximum two coordinators per class. SFA proof.",
);
row(
  "2.15",
  10,
  "Placement cell",
  { Executive: 5, "Coordinator or convenor": 10 },
  10,
  "One academic year. One executive per class or up to two coordinators including at least one female student. CGPU staff certificate.",
);
row(
  "2.16",
  10,
  "IEDC leadership",
  roles,
  10,
  "One academic year. IEDC staff certificate.",
  "2.16",
  "Per academic year or coordinated event",
);
row("2.17", 10, "YIP coordinator", 5, 10, "One academic year. " + kd);
row(
  "2.18",
  10,
  "STRIDE membership or leadership",
  {
    Volunteer: 5,
    Member: 5,
    Leadership: 10,
    "Project L1": 10,
    "Project L2": 15,
    "Project L5": 20,
  },
  20,
  "One academic year. Projects require verified high impact leadership. " + kd,
);
row(
  "2.19",
  11,
  "ICFOSS and open source",
  {
    Member: 5,
    "Lead or ambassador": 10,
    "Workshop or bootcamp": 5,
    "Hackathon or FOSS event": 5,
    "Validated contributions": 10,
    "Project or internship": 10,
  },
  20,
  "One academic year. Member needs two activities, approved workshop two days, project or internship 15 days. Substantial contributions validated by ICFOSS. ICFOSS, approved host or FOSS faculty proof.",
);
row(
  "2.20",
  11,
  "Short-term internship",
  10,
  10,
  "Internship or clinical exposure of two weeks or ten working days. Host certificate.",
);
export const bands: Record<string, number[]> = {
  "TOEFL iBT": [105, 95, 80, 120],
  "IELTS Academic": [7.5, 7, 6.5, 9],
  "PTE Academic": [76, 65, 58, 90],
  GRE: [320, 310, 300, 340],
  CAT: [95, 90, 85, 100],
  GMAT: [700, 650, 600, 805],
};
row(
  "2.21",
  11,
  "English proficiency",
  {
    "TOEFL iBT": 30,
    "IELTS Academic": 30,
    "PTE Academic": 30,
    "BEC C1": 25,
    "BEC B2": 20,
    "BEC B1": 15,
  },
  30,
  scores,
);
row(
  "2.22",
  12,
  "Aptitude proficiency",
  { GRE: 30, "GATE AIR": 30, "GATE qualified": 20, CAT: 30, GMAT: 30 },
  30,
  scores + " GATE requires qualification and a valid score.",
);
const industry = "3.1–3.3";
row(
  "3.1",
  13,
  "Industrial visit or training report",
  { Visit: 5, Training: 5 },
  20,
  iv,
  industry,
);
row(
  "3.2",
  13,
  "Best class project or seminar",
  5,
  20,
  "Best mini project, project or seminar in a class of at least 30. Evaluation coordinator and SFA certificate approved by HoD.",
  industry,
);
row(
  "3.3",
  14,
  "Long-term internship",
  15,
  20,
  "At least 3.5 months under KTU guidelines. Completion certificate with start and end dates.",
  industry,
);
row(
  "3.4",
  14,
  "IIT Madras LEAP",
  { "LPB01 & LPB02": 10, "LP1XX, LP2XX or LP3XX": 15, "Mentor project": 20 },
  30,
  "IITMIC or partner completion certificate, or LEAP mentor project or prototype letter.",
);
row(
  "3.5",
  14,
  "YIP innovation challenge",
  {
    "Accepted idea": 5,
    "District shortlist": 10,
    "District winner or finalist": 20,
    "State winner": 35,
  },
  35,
  kd,
);
row(
  "3.6",
  14,
  "STRIDE challenge",
  {
    "Phase 1 accepted": 5,
    "Phase 2 top 100+": 10,
    "Phase 3 top 30+": 20,
    "State winner": 35,
  },
  35,
  kd,
);
row(
  "3.7",
  14,
  "GDC AI Workforce internship",
  {
    "Grading test": 5,
    "Learning track": 15,
    "Fellowship coursework": 25,
    "Six-month internship": 35,
  },
  35,
  "AICTE, official executor or NHM completion certificate.",
);
row(
  "3.8",
  14,
  "Working FOSS innovation",
  25,
  25,
  "Working solution certified by ICFOSS.",
);
const ip = "3.9–3.13";
row(
  "3.9",
  15,
  "Registered startup",
  30,
  40,
  "Legal registration by MSME, DPIIT, ROC, Kerala Startup Mission or recognized government authority.",
  ip,
);
row(
  "3.10",
  15,
  "Patent",
  { Filed: 20, Published: 30, Granted: 40, Licensed: 40 },
  40,
  "Official IPO or WIPO filing, Patent Journal publication, legal grant or licensing documentation.",
  ip,
);
row(
  "3.11",
  15,
  "Prototype or technology adoption",
  { "Tested prototype": 40, "Industry adoption": 40 },
  40,
  "Working tested innovative model validated by government-approved innovation agency or formal adoption by reputed industry with letter, certification, agreement or implementation report.",
  ip,
);
row(
  "3.12",
  16,
  "Venture or angel funding",
  40,
  40,
  "Official investor agreement, sanction or funding letter for student innovation.",
  ip,
);
row(
  "3.13",
  16,
  "Societal innovation",
  40,
  40,
  "Implemented through IEDC, local bodies or approved agencies. Authorized validation letter confirming implementation and measurable impact.",
  ip,
);
row(
  "3.14",
  16,
  "Indexed journal publication",
  { "Q1 or Q2": 40, "Q3 or Q4": 25 },
  40,
  "SCI, SCIE or Scopus journal with verified quartile. Paper or editor acceptance.",
);
row(
  "3.15",
  17,
  "National hackathon",
  { First: 40, Second: 35, Third: 30 },
  40,
  "Official organizer proof of eligible national scope and prize, such as SIH or KAVACH. Participation alone has no numeric score here.",
);
row(
  "3.16",
  17,
  "International hackathon",
  { First: 40, Second: 35, Third: 35, Participation: 30 },
  40,
  "Official proof of recognized international scope and organizer such as NASA Space Apps or Microsoft Imagine Cup.",
);
row(
  "3.17",
  17,
  "Approved skilling course",
  1,
  40,
  "Issuer certificate with completed hours and published KTU list version checked by SFA. NPTEL, SWAYAM and Spoken Tutorial require specific approval.",
  "3.17",
  "One point per approved hour",
);
export const rules = list;
export const byCode = Object.fromEntries(
  list.map((r) => [r.code, r]),
) as Record<string, Rule>;
export function maximum(r: Rule) {
  return r.kind === "hours" ? 40 : Math.max(...Object.values(r.options));
}
