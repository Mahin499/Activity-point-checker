import { classifyActivity } from "./engine";
import { resolveEventMode, resolveIssuingCollege } from "./event-context";
export async function pdfPages(
  file: Blob,
  visit?: (text: string, canvas?: HTMLCanvasElement) => Promise<void>,
  thumbnail = false,
  previewPage = 0,
) {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc = "/ocr/pdf.worker.min.mjs";
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    maxImageSize: 25000000,
    stopAtErrors: true,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages < 1 || doc.numPages > 12)
      throw Error("Please select a PDF with 1 to 12 pages.");
    if (visit)
      for (
        let n = previewPage || 1;
        n <= (previewPage || (thumbnail ? 1 : doc.numPages));
        n++
      ) {
        const page = await doc.getPage(n);
        const text = (await page.getTextContent()).items
          .map((x) => ("str" in x ? x.str : ""))
          .join(" ")
          .trim();
        if (!previewPage && !thumbnail && text.length > 100) await visit(text);
        else {
          const base = page.getViewport({ scale: 1 }),
            viewport = page.getViewport({
              scale:
                (thumbnail ? 220 : 1550) / Math.max(base.width, base.height),
            });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvas, viewport }).promise;
          await visit(text, canvas);
          canvas.width = 0;
        }
        page.cleanup();
      }
    return doc.numPages;
  } finally {
    await task.destroy();
  }
}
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

function parseDateMatch(raw: string): string {
  const iso = raw.match(/\b(20\d\d)-(\d{2})-(\d{2})\b/);
  if (iso) return iso[0];
  const dmy = raw.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d\d)\b/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const month = dmy[2].padStart(2, "0");
    if (+month >= 1 && +month <= 12 && +day >= 1 && +day <= 31)
      return `${dmy[3]}-${month}-${day}`;
  }
  const dMonY = raw.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*(20\d\d)\b/i,
  );
  if (dMonY) {
    const m = MONTHS[dMonY[2].toLowerCase()];
    if (m) return `${dMonY[3]}-${m}-${dMonY[1].padStart(2, "0")}`;
  }
  const monDY = raw.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*(20\d\d)\b/i,
  );
  if (monDY) {
    const m = MONTHS[monDY[1].toLowerCase()];
    if (m) return `${monDY[3]}-${m}-${monDY[2].padStart(2, "0")}`;
  }
  return "";
}

function cleanHolderName(raw: string) {
  return raw
    .replace(
      /^(?:mr\.?|mrs\.?|ms\.?|miss|shri|smt\.?|kum\.?|dr\.?)\s+/i,
      "",
    )
    .split(
      /\s+(?:of\s+(?:s\d|semester|b\.?\s*tech|m\.?\s*tech|b\.?\s*des|bba|bca|cse|ece|eee|me|ce|it|dept|department)|bearing|register|reg\.?\s*no|has\s+(?:participated|completed|secured|won|attended|successfully)|for\s+(?:participating|completing|winning|securing|attending|his|her|their)|in\s+recognition|from\s+|who\s+)/i,
    )[0]
    .replace(/[,:;\-]+$/, "")
    .trim()
    .slice(0, 200);
}

function cleanEventPhrase(raw: string) {
  return raw
    .split(
      /\s+(?:held\s+(?:on|at|from)|during\s+|as\s+part\s+of\s+|under\s+|organi[sz]ed\s+by\s+|conducted\s+by\s+|hosted\s+by\s+|on\s+\d)/i,
    )[0]
    .replace(/^["'“”]+|["'“”.,:;]+$/g, "")
    .trim()
    .slice(0, 200);
}

export function extractFromOcrText(rawText: string) {
  const text = rawText
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim();
  const match = (re: RegExp) => text.match(re)?.[1]?.trim().slice(0, 200) || "";
  const holderRaw =
    match(
      /(?:this\s+is\s+to\s+certify\s+that|certify\s+that|proudly\s+presented\s+to|hereby\s+presented\s+to|presented\s+to|awarded\s+to|conferred\s+(?:on|upon)|recogni[sz]es\s+that)\s*[:\-–]?\s*\n?\s*([^\n]{2,110})/i,
    ) ||
    match(
      /\n([A-Z][A-Za-z.\s]{2,60})\s+(?:has\s+participated|has\s+completed|won\s+(?:first|second|third|1st|2nd|3rd))/i,
    );
  const holder = cleanHolderName(holderRaw);

  const titleRaw =
    match(
      /(?:secured|won)\s+(?:the\s+)?(?:first|second|third|1st|2nd|3rd)\s+(?:prize|place|position)\s+in\s+(?:the\s+)?([^\n]{3,140})/i,
    ) ||
    match(
      /(?:workshop\s+on|seminar\s+on|course\s+(?:in|on|titled)|participated\s+in|attended|completed)\s+(?:the\s+)?([^\n]{3,140})/i,
    );
  const title = cleanEventPhrase(titleRaw);

  const parentEvent = cleanEventPhrase(
    match(
      /(?:during|as\s+part\s+of|under)\s+(?:the\s+)?([^\n,]{3,100})/i,
    ) ||
      match(
        /\b([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,2}\s*[’']\d{2})\b/,
      ),
  );

  const organizer =
    match(/(?:organi[sz]ed|conducted|hosted|issued)\s+by\s*[:\-–]?\s*([^\n.;]{2,100})/i) ||
    match(
      /^([^\n]{4,100}(?:Institute\s+of|College\s+of|University|ASIET|IIT|NIT|IIIT|IEEE)[^\n]{0,40})$/im,
    );

  const dates = Array.from(
    text.matchAll(
      /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}-20\d\d|\d{1,2}[/-]\d{1,2}\/20\d\d|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*20\d\d|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?\s*,?\s*20\d\d)\b/gi,
    ),
  )
    .map((m) => parseDateMatch(m[0]))
    .filter(Boolean);

  const levelHit = text.match(
    /\b(College|Zonal|State|National|International)\b(?:\s*[-–]?\s*level)?/i,
  )?.[1];
  const level = levelHit
    ? levelHit[0].toUpperCase() + levelHit.slice(1).toLowerCase()
    : "";

  const serial = match(
    /(?:certificate\s*(?:id|no\.?|number)|cert\.?\s*(?:id|no\.?)|serial\s*(?:no\.?)?)\s*[:#\-–]?\s*([A-Z0-9][A-Z0-9/_-]{1,40})/i,
  );

  const cleanOrganizer = organizer.replace(/[.,;:\-]+$/, "").trim();
  const issuing_college = resolveIssuingCollege({
    organizer: cleanOrganizer,
    evidence: text,
  });
  const event_mode = resolveEventMode({
    title,
    parentEvent,
    evidence: text,
  });

  return {
    title,
    parentEvent,
    holder,
    organizer: cleanOrganizer,
    issuing_college,
    event_mode,
    date: dates[0] || "",
    end: dates[1] && dates[1] >= (dates[0] || "") ? dates[1] : "",
    hours: Number(match(/(\d+)\s*hours?/i)) || undefined,
    days: Number(match(/(\d+)\s*days?/i)) || undefined,
    serial,
    level,
    code: classifyActivity(text),
    notes: text.slice(0, 2000),
    uncertain: true,
  };
}

export async function recognize(
  file: Blob,
  progress: (message: string) => void,
) {
  let worker: import("tesseract.js").Worker | undefined;
  let text = "";
  async function read(image: Blob | HTMLCanvasElement) {
    if (!worker) {
      const { createWorker } = await import("tesseract.js");
      worker = await createWorker("eng", 1, {
        workerPath: "/ocr/worker.min.js",
        langPath: "/ocr",
        corePath: "/ocr",
        logger: (m) =>
          progress(m.status + " " + Math.round(m.progress * 100) + "%"),
      });
    }
    const result = await worker.recognize(image);
    text += result.data.text + "\n";
  }
  try {
    if (file.type === "application/pdf")
      await pdfPages(file, async (t, c) => {
        if (c) await read(c);
        else text += t + "\n";
      });
    else await read(file);
  } finally {
    await worker?.terminate();
  }
  if (!text.trim())
    throw Error(
      "No readable text. Try a clearer image or enter details manually.",
    );
  return extractFromOcrText(text);
}
