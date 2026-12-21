import { today } from "./model";
import { nptelCourseSchema, type NptelCourse } from "./nptel";

const UA = "PointUp-KTU/1.0 (+https://pointup-ktu.vercel.app)";
const ALLOWED_REG_HOSTS = new Set([
  "onlinecourses.nptel.ac.in",
  "nptel.ac.in",
  "swayam.gov.in",
  "onlinecourses.swayam2.ac.in",
]);

const MONTHS: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

export function parseNptelDate(raw: string): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const iso = clean.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) return iso[0];
  const dmy = clean.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const mon = dmy[2].padStart(2, "0");
    if (+mon >= 1 && +mon <= 12 && +day >= 1 && +day <= 31) {
      return `${dmy[3]}-${mon}-${day}`;
    }
  }
  const monDayYear = clean.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*(20\d{2})\b/i,
  );
  if (monDayYear) {
    const m = MONTHS[monDayYear[1].toLowerCase()];
    if (m) return `${monDayYear[3]}-${m}-${monDayYear[2].padStart(2, "0")}`;
  }
  const dayMonYear = clean.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*(20\d{2})\b/i,
  );
  if (dayMonYear) {
    const m = MONTHS[dayMonYear[2].toLowerCase()];
    if (m) return `${dayMonYear[3]}-${m}-${dayMonYear[1].padStart(2, "0")}`;
  }
  return "";
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:div|p|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function verifiedUrl(raw: string, fallback: string): string {
  for (const candidate of [raw, fallback]) {
    if (!candidate) continue;
    try {
      const u = new URL(candidate.trim());
      if (u.protocol === "https:" && ALLOWED_REG_HOSTS.has(u.hostname)) {
        return u.toString();
      }
    } catch {
      continue;
    }
  }
  return "";
}

async function fetchText(url: string, timeoutMs = 12000): Promise<string> {
  const res = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
  }
  return res.text();
}

function sheetToCsvUrl(pubHtmlUrl: string): string {
  const clean = pubHtmlUrl.split("?")[0];
  return clean.replace(/\/pubhtml$/i, "/pub") + "?output=csv";
}

function extractTimelineDefaults(rows: string[][]) {
  let enrollmentStartDate = "";
  let examRegistrationStartDate = "";
  for (const row of rows.slice(0, 32)) {
    const label = (row[0] || "").toLowerCase();
    if (label.includes("open enrollment to the course")) {
      for (const cell of row.slice(1)) {
        const d = parseNptelDate(cell);
        if (d) {
          enrollmentStartDate = d;
          break;
        }
      }
    }
    if (label.includes("open exam registration")) {
      for (const cell of row.slice(1)) {
        const d = parseNptelDate(cell);
        if (d) {
          examRegistrationStartDate = d;
          break;
        }
      }
    }
  }
  return { enrollmentStartDate, examRegistrationStartDate };
}

function extractDocTimeline(docText: string) {
  const enrollOpenMatch = docText.match(
    /Open enrollment to the course\s+([A-Za-z]+\s+\d{1,2},?\s+20\d{2})/i,
  );
  const examOpenMatch = docText.match(
    /Open exam registration form\s+([A-Za-z]+\s+\d{1,2}\s*,?\s*20\s*\d{2})/i,
  );
  return {
    enrollmentStartDate: enrollOpenMatch
      ? parseNptelDate(enrollOpenMatch[1].replace(/\s+/g, " "))
      : "",
    examRegistrationStartDate: examOpenMatch
      ? parseNptelDate(examOpenMatch[1].replace(/20\s+(\d{2})/, "20$1"))
      : "",
  };
}

function normalizeCourseId(rawCode: string, previewUrl: string): string {
  const fromUrl = previewUrl.match(/\b(noc\d+_[a-z]+\d+)\b/i)?.[1];
  if (fromUrl) return fromUrl.toLowerCase();
  const normalized = rawCode.trim().toLowerCase().replace(/-/g, "_");
  if (/^noc\d+_[a-z]+\d+$/.test(normalized)) return normalized;
  return normalized.replace(/[^a-z0-9_]/g, "");
}

function parseCatalogueProps(html: string): {
  courses: Map<
    string,
    {
      catalogId: string;
      title: string;
      instructor: string;
      institute: string;
      discipline: string;
      durationWeeks: number;
      level: string;
      nocId: string;
    }
  >;
} {
  const map = new Map<
    string,
    {
      catalogId: string;
      title: string;
      instructor: string;
      institute: string;
      discipline: string;
      durationWeeks: number;
      level: string;
      nocId: string;
    }
  >();
  try {
    const islandMatch = html.match(
      /<astro-island[^>]*component-url="[^"]*Catalogue[^"]*"[^>]*props="([^"]*)"/i,
    );
    const dataMatch = html.match(
      /<script[^>]*id="catalogue-data"[^>]*>([\s\S]*?)<\/script>/i,
    );
    if (!islandMatch) return { courses: map };
    const decodedProps = islandMatch[1]
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&")
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
    const props = JSON.parse(decodedProps) as {
      discNames?: [number, Record<string, [number, string]>];
      instNames?: [number, Record<string, [number, string]>];
    };
    const instNames = new Map<number, string>();
    const discNames = new Map<number, string>();
    const rawInst = props.instNames?.[1];
    if (rawInst) {
      for (const [k, v] of Object.entries(rawInst)) {
        if (Array.isArray(v) && typeof v[1] === "string") instNames.set(Number(k), v[1]);
      }
    }
    const rawDisc = props.discNames?.[1];
    if (rawDisc) {
      for (const [k, v] of Object.entries(rawDisc)) {
        if (Array.isArray(v) && typeof v[1] === "string") discNames.set(Number(k), v[1]);
      }
    }
    if (!dataMatch) return { courses: map };
    const rawList = JSON.parse(dataMatch[1]) as unknown[];
    for (const item of rawList) {
      if (!Array.isArray(item)) continue;
      const row = (Array.isArray(item[13]) ? item[13] : item) as unknown[];
      const catalogId = String(row[0] ?? "");
      const title = String(row[1] ?? "").trim();
      const instructor = String(row[2] ?? "").trim();
      const instIdx = Number(row[3] ?? 0);
      const discIdx = Number(row[4] ?? 0);
      const weeks = Number(row[6] ?? 0);
      const level = String(row[7] ?? "").trim();
      const nocId = String(row[12] ?? "").trim().toLowerCase();
      if (!nocId || !title) continue;
      map.set(nocId, {
        catalogId,
        title,
        instructor,
        institute: instNames.get(instIdx) || "",
        discipline: discNames.get(discIdx) || "",
        durationWeeks: Number.isFinite(weeks) ? weeks : 0,
        level,
        nocId,
      });
    }
  } catch {
    return { courses: map };
  }
  return { courses: map };
}

export async function enrichNptelCourse(
  course: NptelCourse,
): Promise<NptelCourse> {
  const url = `https://onlinecourses.nptel.ac.in/e-learning/api/coursepreview?course_id=${encodeURIComponent(course.id)}`;
  const rawJson = await fetchText(url, 9000);
  const parsed = JSON.parse(rawJson) as {
    status?: number;
    payload?: string | Record<string, unknown>;
  };
  const payload = (
    typeof parsed.payload === "string"
      ? JSON.parse(parsed.payload)
      : parsed.payload
  ) as {
    course_info?: {
      course?: Record<string, unknown>;
    };
    sw_course_summary?: {
      credits?: number;
      startDate?: string;
      endDate?: string;
      enrollmentEndDate?: string;
      examDate?: string;
      examRegistrationEndDate?: string;
      weeks?: number;
      instructor_name?: string;
      instructor_institute?: string;
      url?: string;
    };
  };
  const info = payload.course_info?.course || {};
  const summary = payload.sw_course_summary || {};
  const aboutText = stripHtml(String(info.about || ""));
  const prereqMatch = aboutText.match(
    /PREREQUISITES\s*:\s*([^\n]+(?:\n(?!INTENDED|INDUSTRY)[^\n]+)*)/i,
  );
  const audienceMatch = aboutText.match(
    /INTENDED AUDIENCE\s*:\s*([^\n]+)/i,
  );
  const description = aboutText
    .replace(/^ABOUT THE COURSE\s*:?\s*/i, "")
    .split(/\n(?:INTENDED AUDIENCE|PREREQUISITES|INDUSTRY SUPPORT)\s*:/i)[0]
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2500);

  const certHtml = String(info.course_certificate || "");
  const certText = stripHtml(certHtml);
  const feeMatch = certText.match(
    /(?:fee\s+of\s+)?((?:Rs\.?|INR|₹)\s*[\d,]+(?:\s*\/-)?)/i,
  );
  const criteriaIdx = certText.search(/CRITERIA TO GET A CERTIFICATE/i);
  const certSummary =
    criteriaIdx >= 0
      ? certText
          .slice(criteriaIdx)
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 900)
      : certText.replace(/\s+/g, " ").trim().slice(0, 700);

  const nowIso = new Date().toISOString();
  const next: NptelCourse = nptelCourseSchema.parse({
    ...course,
    description: description || course.description,
    prerequisites: prereqMatch
      ? prereqMatch[1].replace(/\s+/g, " ").trim().slice(0, 800)
      : course.prerequisites,
    intendedAudience: audienceMatch
      ? audienceMatch[1].replace(/\s+/g, " ").trim().slice(0, 800)
      : course.intendedAudience,
    examFee: feeMatch ? feeMatch[1].replace(/\s+/g, " ").trim() : course.examFee,
    certificationRequirements: certSummary || course.certificationRequirements,
    credits: Number(summary.credits || course.credits || 0),
    durationWeeks: Number(summary.weeks || course.durationWeeks || 0),
    startDate: parseNptelDate(String(summary.startDate || "")) || course.startDate,
    endDate: parseNptelDate(String(summary.endDate || "")) || course.endDate,
    enrollmentEndDate:
      parseNptelDate(String(summary.enrollmentEndDate || "")) ||
      course.enrollmentEndDate,
    examRegistrationEndDate:
      parseNptelDate(String(summary.examRegistrationEndDate || "")) ||
      course.examRegistrationEndDate,
    examDate: parseNptelDate(String(summary.examDate || "")) || course.examDate,
    instructor:
      String(summary.instructor_name || "").trim() || course.instructor,
    institute:
      String(summary.instructor_institute || "").trim() || course.institute,
    registrationUrl: verifiedUrl(
      `https://onlinecourses.nptel.ac.in/e-learning/preview/${course.id}`,
      course.registrationUrl,
    ),
    lastVerifiedAt: nowIso,
    detailsLoaded: true,
  });
  return next;
}

export async function syncOfficialNptelCourses(options?: {
  enrichTopIds?: string[];
  existingDetails?: Map<string, NptelCourse>;
}): Promise<{
  courses: NptelCourse[];
  semester: string;
  sourcesChecked: string[];
  status: "ok" | "partial";
  error?: string;
}> {
  const sourcesChecked: string[] = [];
  const syncedAt = new Date().toISOString();
  const byId = new Map<string, NptelCourse>();
  let semesterName = "";
  const errors: string[] = [];

  // 1. Check nptel.ac.in/courses catalog first for fast enrichment metadata & fallback
  let catalogCourses = new Map<
    string,
    {
      catalogId: string;
      title: string;
      instructor: string;
      institute: string;
      discipline: string;
      durationWeeks: number;
      level: string;
      nocId: string;
    }
  >();
  try {
    const coursesHtml = await fetchText("https://nptel.ac.in/courses", 14000);
    sourcesChecked.push("https://nptel.ac.in/courses");
    catalogCourses = parseCatalogueProps(coursesHtml).courses;
  } catch (err) {
    errors.push(`nptel.ac.in/courses: ${(err as Error).message}`);
  }

  // 2. Discover active/upcoming semesters from nptel.ac.in/semester
  try {
    const semHtml = await fetchText("https://nptel.ac.in/semester", 12000);
    sourcesChecked.push("https://nptel.ac.in/semester");
    const rowMatches = [
      ...semHtml.matchAll(
        /<tr>\s*<td[^>]*>([^<]+)<\/td>\s*<td><a[^>]+href="([^"]+)"[^>]*>[^<]*<\/a><\/td>\s*<td><a[^>]+href="([^"]+)"[^>]*>[^<]*<\/a><\/td>/gi,
      ),
    ];
    // Sync top 2 semester tables so upcoming (e.g. Jan-Apr 2027) and any current semester remain covered
    for (const m of rowMatches.slice(0, 2)) {
      const semLabel = m[1].replace(/\s+/g, " ").trim();
      const docUrl = m[2].replace(/&amp;/g, "&");
      const sheetUrl = m[3].replace(/&amp;/g, "&");
      if (!semesterName) semesterName = semLabel;

      let docTimes = {
        enrollmentStartDate: "",
        examRegistrationStartDate: "",
      };
      try {
        const docHtml = await fetchText(docUrl, 10000);
        docTimes = extractDocTimeline(stripHtml(docHtml));
        sourcesChecked.push(docUrl.split("?")[0]);
      } catch {
        // Sheet also carries timeline rows
      }

      const csvUrl = sheetToCsvUrl(sheetUrl);
      const csvText = await fetchText(csvUrl, 15000);
      sourcesChecked.push(csvUrl);
      const rows = parseCsv(csvText);
      const sheetTimes = extractTimelineDefaults(rows);
      const enrollStart =
        docTimes.enrollmentStartDate || sheetTimes.enrollmentStartDate;
      const examRegStart =
        docTimes.examRegistrationStartDate ||
        sheetTimes.examRegistrationStartDate;

      const headerIdx = rows.findIndex(
        (r) =>
          r.some((c) => /course\s*id/i.test(c)) &&
          r.some((c) => /course\s*name/i.test(c)),
      );
      if (headerIdx < 0) continue;
      const header = rows[headerIdx].map((h) => h.trim().toLowerCase());
      const col = (re: RegExp) => header.findIndex((h) => re.test(h));
      const idxUrl = col(/join|url|click/i);
      const idxId = col(/^course\s*id$/i);
      const idxDisc = col(/^discipline$/i);
      const idxTitle = col(/^course\s*name$/i);
      const idxProf = col(/sme|instructor/i);
      const idxInst = col(/^institute$/i);
      const idxCoord = col(/coordinating/i);
      const idxDur = col(/duration/i);
      const idxType = col(/^type$/i);
      const idxStart = col(/start\s*date/i);
      const idxEnd = col(/^end\s*date$/i);
      const idxExam = col(/^exam\s*date$/i);
      const idxEnrollEnd = col(/enrollment\s*end/i);
      const idxExamRegEnd = col(/exam\s*registration\s*end/i);
      const idxLevel = col(/ug\/pg|level/i);
      const idxCore = col(/core\/elective/i);
      const idxDomain = col(/domain/i);
      const idxNptelUrl = col(/nptel\s*url/i);

      for (const r of rows.slice(headerIdx + 1)) {
        const rawUrl = (idxUrl >= 0 ? r[idxUrl] : "")?.trim() || "";
        const rawCode = (idxId >= 0 ? r[idxId] : "")?.trim() || "";
        const title = (idxTitle >= 0 ? r[idxTitle] : "")
          ?.replace(/\s+/g, " ")
          .trim();
        if (!title || (!rawCode && !rawUrl)) continue;
        const id = normalizeCourseId(rawCode, rawUrl);
        if (!id || byId.has(id)) continue;

        const durLabel = (idxDur >= 0 ? r[idxDur] : "")?.trim() || "";
        const weeks = Number(durLabel.match(/\d+/)?.[0] || 0);
        const registrationUrl = verifiedUrl(
          rawUrl,
          `https://onlinecourses.nptel.ac.in/e-learning/preview/${id}`,
        );
        if (!registrationUrl) continue;

        const catalogFallback = catalogCourses.get(id);
        const prevDetailed = options?.existingDetails?.get(id);
        const startDate = parseNptelDate((idxStart >= 0 ? r[idxStart] : "") || "");
        const endDate = parseNptelDate((idxEnd >= 0 ? r[idxEnd] : "") || "");
        const examDate = parseNptelDate((idxExam >= 0 ? r[idxExam] : "") || "");
        const enrollmentEndDate = parseNptelDate(
          (idxEnrollEnd >= 0 ? r[idxEnrollEnd] : "") || "",
        );
        const examRegistrationEndDate = parseNptelDate(
          (idxExamRegEnd >= 0 ? r[idxExamRegEnd] : "") || "",
        );

        const course = nptelCourseSchema.parse({
          id,
          code: rawCode || id.replace(/_/g, "-"),
          title,
          description:
            prevDetailed?.description ||
            `${title}${durLabel ? ` (${durLabel})` : ""} offered through NPTEL (${semLabel}).`,
          discipline:
            (idxDisc >= 0 ? r[idxDisc] : "")?.replace(/\s+/g, " ").trim() ||
            catalogFallback?.discipline ||
            "",
          domain:
            (idxDomain >= 0 ? r[idxDomain] : "")?.replace(/\s+/g, " ").trim() ||
            "",
          institute:
            (idxInst >= 0 ? r[idxInst] : "")?.trim() ||
            catalogFallback?.institute ||
            "",
          coordinatingInstitute:
            (idxCoord >= 0 ? r[idxCoord] : "")?.trim() || "",
          instructor:
            (idxProf >= 0 ? r[idxProf] : "")
              ?.replace(/\s+/g, " ")
              .trim() ||
            catalogFallback?.instructor ||
            "",
          durationWeeks: weeks || catalogFallback?.durationWeeks || 0,
          durationLabel:
            durLabel ||
            (catalogFallback?.durationWeeks
              ? `${catalogFallback.durationWeeks} Weeks`
              : ""),
          courseType: (idxType >= 0 ? r[idxType] : "")?.trim() || "",
          semester: semLabel,
          startDate,
          endDate,
          enrollmentStartDate: enrollStart,
          enrollmentEndDate,
          examRegistrationStartDate: examRegStart,
          examRegistrationEndDate,
          examDate,
          level:
            (idxLevel >= 0 ? r[idxLevel] : "")?.trim() ||
            catalogFallback?.level ||
            "",
          coreOrElective: (idxCore >= 0 ? r[idxCore] : "")?.trim() || "",
          prerequisites: prevDetailed?.prerequisites || "",
          intendedAudience: prevDetailed?.intendedAudience || "",
          certificationRequirements:
            prevDetailed?.certificationRequirements || "",
          examFee: prevDetailed?.examFee || "",
          credits: prevDetailed?.credits || 0,
          registrationUrl,
          catalogUrl:
            verifiedUrl(
              (idxNptelUrl >= 0 ? r[idxNptelUrl] : "") || "",
              catalogFallback?.catalogId
                ? `https://nptel.ac.in/courses/${catalogFallback.catalogId}`
                : "",
            ) || "",
          lastVerifiedAt: syncedAt,
          detailsLoaded: !!prevDetailed?.detailsLoaded,
        });
        byId.set(id, course);
      }
      // If primary upcoming semester yielded active courses (>100) whose dates are still relevant, stop here unless needed
      if (byId.size > 100) break;
    }
  } catch (err) {
    errors.push(`nptel.ac.in/semester: ${(err as Error).message}`);
  }

  // 3. Fallback to nptel.ac.in/courses catalogue if semester sheet failed completely
  if (byId.size === 0 && catalogCourses.size > 0) {
    semesterName = "Active NPTEL Semester";
    for (const [id, c] of catalogCourses) {
      const regUrl = verifiedUrl(
        `https://onlinecourses.nptel.ac.in/e-learning/preview/${id}`,
        "",
      );
      if (!regUrl) continue;
      const prevDetailed = options?.existingDetails?.get(id);
      byId.set(
        id,
        nptelCourseSchema.parse({
          id,
          code: id.replace(/_/g, "-"),
          title: c.title,
          description:
            prevDetailed?.description ||
            `${c.title} offered via NPTEL (${c.durationWeeks || ""} Weeks).`,
          discipline: c.discipline,
          domain: "",
          institute: c.institute,
          coordinatingInstitute: "",
          instructor: c.instructor,
          durationWeeks: c.durationWeeks,
          durationLabel: c.durationWeeks ? `${c.durationWeeks} Weeks` : "",
          courseType: "",
          semester: semesterName,
          startDate: prevDetailed?.startDate || "",
          endDate: prevDetailed?.endDate || "",
          enrollmentStartDate: prevDetailed?.enrollmentStartDate || "",
          enrollmentEndDate: prevDetailed?.enrollmentEndDate || "",
          examRegistrationStartDate:
            prevDetailed?.examRegistrationStartDate || "",
          examRegistrationEndDate: prevDetailed?.examRegistrationEndDate || "",
          examDate: prevDetailed?.examDate || "",
          level: c.level,
          coreOrElective: "",
          prerequisites: prevDetailed?.prerequisites || "",
          intendedAudience: prevDetailed?.intendedAudience || "",
          certificationRequirements:
            prevDetailed?.certificationRequirements || "",
          examFee: prevDetailed?.examFee || "",
          credits: prevDetailed?.credits || 0,
          registrationUrl: regUrl,
          catalogUrl: `https://nptel.ac.in/courses/${c.catalogId}`,
          lastVerifiedAt: syncedAt,
          detailsLoaded: !!prevDetailed?.detailsLoaded,
        }),
      );
    }
  }

  // Verify onlinecourses.nptel.ac.in/e-learning portal availability & optionally enrich top IDs
  try {
    const res = await fetch("https://onlinecourses.nptel.ac.in/e-learning", {
      method: "HEAD",
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      sourcesChecked.push("https://onlinecourses.nptel.ac.in/e-learning");
    }
  } catch (err) {
    errors.push(`onlinecourses.nptel.ac.in/e-learning: ${(err as Error).message}`);
  }

  if (options?.enrichTopIds?.length) {
    const targets = options.enrichTopIds
      .filter((id) => byId.has(id) && !byId.get(id)!.detailsLoaded)
      .slice(0, 8);
    const results = await Promise.allSettled(
      targets.map((id) => enrichNptelCourse(byId.get(id)!)),
    );
    for (const r of results) {
      if (r.status === "fulfilled") {
        byId.set(r.value.id, r.value);
      }
    }
  }

  if (byId.size === 0) {
    throw new Error(
      errors.join(" · ") ||
        "No official NPTEL courses could be retrieved right now.",
    );
  }

  // Remove expired courses whose end & exam dates already passed prior to today
  const now = today();
  const activeCourses = Array.from(byId.values()).filter(
    (c) => !c.endDate || c.endDate >= now || (!!c.examDate && c.examDate >= now),
  );

  return {
    courses: activeCourses.length ? activeCourses : Array.from(byId.values()),
    semester: semesterName || "Upcoming NPTEL Semester",
    sourcesChecked: Array.from(new Set(sourcesChecked)),
    status: errors.length ? "partial" : "ok",
    ...(errors.length ? { error: errors.join(" · ") } : {}),
  };
}
