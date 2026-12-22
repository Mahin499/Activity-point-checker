import { lookup } from "node:dns/promises";
import { get } from "node:https";
import ipaddr from "ipaddr.js";
import { Parser } from "htmlparser2";
import { normalize } from "./participation";
import type { EventAssessmentResult, EventSourceLink } from "./event-checker";

export function validateSafeHttpsUrl(raw: string): string {
  if (!raw || raw.length > 800 || /[\s\\\u0000-\u001f]/.test(raw)) return "";
  try {
    const u = new URL(raw);
    const h = u.hostname;
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(h) ||
      /(?:^|\.)(?:xn--|localhost$|local$|internal$|invalid$|test$|example$|bit\.ly$|tinyurl\.com$|t\.co$|goo\.gl$|ow\.ly$|is\.gd$|tiny\.cc$|rb\.gy$|shorturl\.at$)/.test(
        h,
      ) ||
      /(?:^|\.)(?:google\.com|forms\.gle|unstop\.com|ieee\.org)\./.test(h) ||
      /\.(?:exe|apk|bat|zip|scr|msi|js|dmg)$/i.test(u.pathname) ||
      [...u.searchParams].some(
        ([k, v]) =>
          /^(?:redirect(?:_?uri|_?url)?|url|continue|return_?url|next|dest(?:ination)?)$/i.test(
            k,
          ) && /^(?:https?:|\/\/)/i.test(v),
      )
    )
      return "";
    return u.href;
  } catch {
    return "";
  }
}

const register =
  /\b(?:register|registration|apply|enrol(?:l)?|sign up|book (?:your )?(?:seat|slot|ticket))\b/i;
const social =
  /(^|\.)(?:wa\.me|whatsapp\.com|instagram\.com|linkedin\.com|facebook\.com|youtube\.com|youtu\.be|t\.me|maps\.google\.com|maps\.app\.goo\.gl)$/;
export function textUrls(text: string) {
  return [...text.matchAll(/(?:https?|javascript|data|ftp):[^\s<>"']+/gi)].map(
    (m) => m[0].replace(/[),.;*]+$/, ""),
  );
}

type Identity = Pick<
  EventAssessmentResult,
  "eventName" | "organizer" | "hostingInstitution" | "eventDate"
>;
export function matchesEvent(event: Identity, text: string) {
  const hay = normalize(text);
  const words = normalize(event.eventName)
    .split(" ")
    .filter(
      (w) =>
        w.length >= 2 &&
        !/^(?:the|in|of|and|for|to|on|by|workshop|webinar|seminar|event|technical|ieee|20\d\d)$/.test(
          w,
        ),
    );
  const org = normalize(event.organizer + " " + event.hostingInstitution)
    .split(" ")
    .filter(
      (w) =>
        w.length >= 3 &&
        !/^(?:the|and|for|student|branch|college|institute|university|engineering|technology|society|chapter|section)$/.test(
          w,
        ),
    );
  const years: string[] = hay.match(/\b20\d\d\b/g) || [];
  const distinct = org.filter(
    (w) => !["ieee", "iet", "acm", "asme", "csi", "iste"].includes(w),
  );
  const tokens = new Set(hay.split(" "));
  return (
    !!words.length &&
    words.every((w) => tokens.has(w)) &&
    (distinct.length ? distinct : org).some((w) => hay.includes(w)) &&
    (!event.eventDate ||
      !years.length ||
      years.includes(event.eventDate.slice(0, 4)))
  );
}

type Page = {
  url: string;
  text: string;
  actions: string[];
  form: boolean;
  status: number;
};
function parsePage(url: string, html: string, status: number): Page {
  let text = "",
    hidden = false,
    href = "",
    label = "",
    form = false;
  const actions = new Set<string>();
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (["script", "style", "noscript", "svg"].includes(tag)) hidden = true;
      if (tag === "form") form = true;
      if (tag === "a") {
        href = attrs.href || "";
        label = attrs["aria-label"] || "";
      }
    },
    ontext(value) {
      if (!hidden) {
        text += " " + value;
        if (href) label += " " + value;
      }
    },
    onclosetag(tag) {
      if (["script", "style", "noscript", "svg"].includes(tag)) hidden = false;
      if (tag === "a") {
        if (href && !href.startsWith("#") && register.test(label)) {
          try {
            actions.add(new URL(href, url).href);
          } catch {
            /* invalid anchor */
          }
        }
        href = "";
      }
    },
  });
  parser.end(html);
  return { url, text, actions: [...actions], form, status };
}

class Unsafe extends Error {}
// Resolve once per hop, connect to that public IPv4 address with hostname TLS,
// never forward cookies, and bound redirects, bytes, concurrency and elapsed time.
async function readPage(
  raw: string,
  signal: AbortSignal,
  hops = 0,
): Promise<Page | null> {
  const safe = validateSafeHttpsUrl(raw);
  if (!safe) throw new Unsafe();
  const u = new URL(safe);
  if (social.test(u.hostname) || hops > 4 || signal.aborted) return null;
  const { address } = await lookup(u.hostname, { family: 4 });
  if (ipaddr.parse(address).range() !== "unicast") throw new Unsafe();
  const response = await new Promise<{
    status: number;
    location?: string;
    html: string;
  }>((resolve, reject) => {
    get(
      u,
      {
        signal,
        agent: false,
        family: 4,
        lookup: (_host, _opts, cb) => cb(null, address, 4),
        headers: {
          Accept: "text/html",
          "Accept-Encoding": "identity",
          "User-Agent": "PointUp-Event-Link-Check/1.0",
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        if (
          status !== 200 ||
          !res.headers["content-type"]?.includes("text/html")
        ) {
          resolve({ status, location: res.headers.location, html: "" });
          res.destroy();
          return;
        }
        let html = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          html += chunk;
          if (html.length > 800000) {
            resolve({ status, html: html.slice(0, 800000) });
            res.destroy();
          }
        });
        res.on("end", () => resolve({ status, html }));
        res.on("error", reject);
      },
    ).on("error", reject);
  });
  if (response.status >= 300 && response.status < 400 && response.location)
    return readPage(new URL(response.location, safe).href, signal, hops + 1);
  return parsePage(safe, response.html, response.status);
}

function platform(url: string) {
  const { hostname: h, pathname: p } = new URL(url);
  return (
    (h === "docs.google.com" && p.startsWith("/forms/")) ||
    /(^|\.)(?:unstop\.com|vtools\.ieee\.org|devfolio\.co|eventbrite\.com|makemypass\.com|konfhub\.com|townscript\.com|lu\.ma)$/.test(
      h,
    )
  );
}
export async function findRegistration(
  event: Identity,
  links: string[],
  preferred: string,
  qr: string[],
  sources: EventSourceLink[],
) {
  const observed = new Set(
    [...links, ...qr].map(validateSafeHttpsUrl).filter(Boolean),
  );
  // Model output may rank observed links, never introduce a URL.
  const choice = validateSafeHttpsUrl(preferred);
  const ordered = [
    ...new Set([
      ...(observed.has(choice) ? [choice] : []),
      ...[...observed].slice(0, 8),
      ...sources.map((s) => s.url).slice(0, 4),
    ]),
  ];
  let suspicious = [...links, ...qr].some(
    (raw) => raw && !validateSafeHttpsUrl(raw),
  );
  const signal = AbortSignal.timeout(8500);
  async function inspect(url: string) {
    try {
      return await readPage(url, signal);
    } catch (err) {
      if (err instanceof Unsafe) suspicious = true;
      return null;
    }
  }
  const candidates = await Promise.all(
    ordered.map(async (raw) => {
      const page = await inspect(raw);
      if (!page || page.status !== 200) return;
      if (!matchesEvent(event, page.text + " " + new URL(page.url).hostname)) {
        if (
          raw === choice &&
          observed.has(raw) &&
          platform(page.url) &&
          page.text.trim().length > 100
        )
          suspicious = true;
        return;
      }
      let link = "";
      if (page.actions.length === 1) {
        const target = page.actions[0];
        const action = await inspect(target);
        if (action) {
          const form = platform(action.url);
          const sameSite =
            new URL(action.url).hostname === new URL(page.url).hostname;
          // A sign-in protected Google Form is usable when linked by the
          // matching organiser page. Never infer a private form's contents.
          if (
            (action.status === 401 &&
              form &&
              new URL(action.url).hostname === "docs.google.com") ||
            (action.status === 200 &&
              (form || sameSite || matchesEvent(event, action.text)))
          )
            link = target;
        }
      }
      if (
        !link &&
        (platform(page.url) ||
          (register.test(page.text) &&
            (page.form ||
              page.actions.length > 1 ||
              /register|apply/i.test(page.url))))
      )
        link = page.url;
      if (!link) return;
      return { link, qrUrl: qr.includes(raw) ? raw : "", page: page.url };
    }),
  );
  const match = candidates.find(Boolean);
  return {
    link: suspicious ? "" : match?.link || "",
    qrUrl: suspicious ? "" : match?.qrUrl || "",
    page: suspicious ? "" : match?.page || "",
    suspicious,
  };
}
