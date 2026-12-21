import type { Research, EventLevel } from "./research";
export type Page = { url?: string; title?: string; content?: string };
export type PublicEvent = {
  event: string;
  organizer: string;
  date: string;
  kind: string;
  edition?: string;
  alias?: string;
  society?: string;
};
export const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/student branch/g, "sb")
    .replace(/college of engineering/g, "ce")
    .replace(/\bcomputer society\b/g, "cs")
    .replace(/\b(?:power and energy society|power & energy society)\b/g, "pes")
    .replace(/\bwomen in engineering\b/g, "wie")
    .replace(/\bengineering in medicine and biology society\b/g, "embs")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function eventIdentity(e: PublicEvent) {
  const year = e.date.slice(0, 4) || e.event.match(/\b20\d{2}\b/)?.[0] || "";
  const edition =
    e.edition || e.event.match(/\b\d{1,2}\.\d{1,2}\b/)?.[0] || year;
  return { name: e.event, organizer: e.organizer, year, edition };
}
export function searchQueries(e: PublicEvent) {
  const { year, edition } = eventIdentity(e);
  const host = e.organizer
    .split(
      /\b(?:in collaboration with|in association with|in partnership with)\b/,
    )[0]
    .trim();
  const title = e.event;
  const version = title.includes(edition) || edition === year ? "" : edition;
  const terms = ['"' + title.trim() + '"', version, host, year]
    .filter(Boolean)
    .join(" ");
  const alternate =
    e.alias ||
    e.event
      .replace(/\btechfest\b/g, "tech fest")
      .replace(/\bhackathon\b/g, "hack-a-thon");
  return [
    terms + " registration eligibility official announcement",
    "site:linkedin.com/posts/ " + terms + " participated college",
    "site:linkedin.com/feed/update/ " + terms + " representing",
    "site:linkedin.com/posts/ " +
      [
        alternate,
        version,
        e.society,
        host.replace(/\bsb\b/g, "student branch"),
        year,
      ]
        .filter(Boolean)
        .join(" ") +
      " took part",
    [
      alternate,
      e.society,
      e.organizer.replace(/\bsb\b/g, "student branch"),
      edition,
      e.date,
    ]
      .filter(Boolean)
      .join(" ") + " brochure",
  ];
}
const districtNames =
  "Thiruvananthapuram|Kollam|Pathanamthitta|Alappuzha|Kottayam|Idukki|Ernakulam|Thrissur|Palakkad|Malappuram|Kozhikode|Wayanad|Kannur|Kasaragod";
const states =
  "Kerala|Tamil Nadu|Karnataka|Telangana|Andhra Pradesh|Goa|Delhi|Maharashtra|Rajasthan|Haryana|Punjab|Gujarat|Bihar|Odisha|Uttar Pradesh|Madhya Pradesh|West Bengal|Assam|Jharkhand|Manipur|Meghalaya|Mizoram|Nagaland|Sikkim|Tripura|Arunachal Pradesh|Uttarakhand|Himachal Pradesh|Chhattisgarh";
const countries = new Intl.DisplayNames("en", { type: "region" });
const countryNames = Array.from({ length: 676 }, (_, i) =>
  String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)),
)
  .map((c) => countries.of(c))
  .filter((s) => s && s.length > 3 && /^[\p{L} ]+$/u.test(s))
  .join("|");
function location(text: string, names: string) {
  const value = text.match(new RegExp("\\b(" + names + ")\\b", "i"))?.[1];
  return value
    ? names.split("|").find((s) => s.toLowerCase() === value.toLowerCase())
    : undefined;
}
function checkedPost(raw: string) {
  try {
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      !/(^|\.)linkedin\.com$/i.test(url.hostname) ||
      url.port ||
      url.username ||
      url.password
    )
      return;
    const id = url.pathname.match(
      /^\/(?:posts\/[^/]*?-activity-|feed\/update\/urn:li:activity:)(\d{12,22})(?:-|\/|$)/i,
    )?.[1];
    if (id)
      return "https://www.linkedin.com/feed/update/urn:li:activity:" + id + "/";
  } catch {}
}
// Require the same event, organizing chapter and edition in each public result.
// Without a year or edition the search can still run but cannot link strangers' posts.
export function matchesEdition(e: PublicEvent, text: string) {
  const { year, edition } = eventIdentity(e);
  const dated = text.replace(/[’'](\d{2})\b/g, "20$1");
  const plain = " " + normalize(dated) + " ";
  const name = normalize(e.event.replace(/\b\d{1,2}\.\d{1,2}\b/g, ""))
    .replace(/\b20\d\d\b/g, "")
    .trim();
  const host = normalize(
    e.organizer.split(
      /\b(?:in collaboration with|in association with|in partnership with)\b/,
    )[0],
  );
  if (!name || !host || !plain.includes(" " + host + " ")) return false;
  // A name and a version in unrelated parts of a recap are insufficient.
  const names = [name, e.alias && normalize(e.alias)].filter(
    (v): v is string => !!v && v.length >= 3,
  );
  if (
    !names.some((n) => {
      const at = plain.indexOf(" " + n + " ");
      if (at < 0) return false;
      const nearby = plain.slice(Math.max(0, at - 240), at + n.length + 240);
      const editionText = plain.slice(Math.max(0, at - 48), at + n.length + 48);
      return (
        nearby.includes(" " + host + " ") &&
        editionText.includes(" " + normalize(edition) + " ")
      );
    })
  )
    return false;
  if (!edition) return false;
  if (year && [...dated.matchAll(/\b20\d{2}\b/g)].some((x) => x[0] !== year))
    return false;
  if (edition === year)
    return (
      !/\b\d{1,2}\.\d{1,2}\b/.test(text) && plain.includes(" " + year + " ")
    );
  const versions: string[] =
    text
      .toLowerCase()
      .match(/\b(?:\d{1,2}\.\d{1,2}|\d{1,2}(?:st|nd|rd|th)(?= edition))\b/g) ||
    [];
  return versions.includes(edition) && versions.every((v) => v === edition);
}
export function participationScope(event: PublicEvent, pages: Page[]) {
  const sources: Research["sources"] = [];
  const colleges = new Map<string, string>(),
    districts = new Set<string>(),
    regions = new Set<string>(),
    nations = new Set<string>();
  for (const page of pages) {
    const url = checkedPost(page.url || "");
    if (!url || sources.some((x) => x.url === url) || sources.length >= 9)
      continue;
    const year = eventIdentity(event).year;
    if (
      year &&
      (page.title?.match(/\b20\d\d\b/g) || []).some((value) => value !== year)
    )
      continue;
    const text = (
      page.content ||
      page.title?.split(/\s+\|\s+/)[0] ||
      ""
    ).replace(/\s+/g, " ");
    if (
      text.length > 2400 ||
      /\b(?:did not|didn.t|couldn.t|unable to|could not|never|not able to|hope to|looking forward to)\b/i.test(
        text,
      )
    )
      continue;
    if (
      !matchesEdition(event, text) ||
      !/\b(?:participated|took part|participation in|competed|attended|represented)\b/i.test(
        text,
      )
    )
      continue;
    // Only retain explicit institutional affiliations, never author names, biographies or handles.
    const affiliation = text.match(
      /\b(?:represent(?:ing|ed)|students? (?:of|from)|on behalf of|our team from|team from|participant from)\s+(?:the )?([^.;|#\n]{4,160})/i,
    )?.[1];
    if (!affiliation) continue;
    const [campus, ...rest] = affiliation
      .split(
        /\s+(?:in|at|during|for|organi[sz]ed by|participated|attended|took part|and I|we|where|with|alongside|under|hosted by)\s+/i,
      )[0]
      .trim()
      .split(/,\s*/);
    if (
      !/\b(?:college|university|institute|polytechnic|IIT|NIT|IIIT|school of engineering)\b/i.test(
        campus,
      ) ||
      !/^[-\p{L} &']{5,110}$/u.test(campus) ||
      /\b(?:my|email|contact|student|name|mentor|mr|ms|dr|prof|joined|teammate|thanks|grateful|team|participant|winner|along|led|by|i|who)\b/i.test(
        campus,
      ) ||
      /\band\b(?!\s+(?:technology|engineering|science|management|arts|research|design)\b)/i.test(
        campus,
      )
    )
      continue;
    const key = normalize(campus);
    if (colleges.has(key)) continue;
    const nearby = [
      campus,
      ...rest.slice(0, 3).filter((chunk) => chunk.split(" ").length <= 3),
    ]
      .join(", ")
      .split(/\b(?:at|for|during|organised|organized|hosted|IEEE)\b/i)[0]
      .replace(/\bTrivandrum\b/i, "Thiruvananthapuram")
      .replace(/\bCalicut\b/i, "Kozhikode")
      .replace(/\bCochin\b|\bKochi\b/i, "Ernakulam")
      .replace(/\bAlleppey\b/i, "Alappuzha");
    const district = location(nearby, districtNames);
    const state = location(nearby, states) || (district ? "Kerala" : undefined);
    const country = state
      ? "India"
      : location(
          nearby
            .replace(/\bUSA\b/g, "United States")
            .replace(/\bUAE\b/g, "United Arab Emirates")
            .replace(/\bUK\b/g, "United Kingdom"),
          countryNames,
        );
    colleges.set(key, campus);
    if (district) districts.add(district);
    if (state) regions.add(state);
    if (country) nations.add(country);
    sources.push({
      url,
      title: "Public LinkedIn participation post",
      kind: "participation",
      evidence: [campus, district, state, country].filter(Boolean).join(" · "),
    });
  }
  const distribution = {
    colleges: [...colleges.values()],
    districts: [...districts],
    states: [...regions],
    countries: [...nations],
  };
  let level: EventLevel | "" = "";
  if (nations.size >= 2 && colleges.size >= 2) level = "International";
  else if (regions.size >= 3 && colleges.size >= 3) level = "National";
  else if (districts.size >= 3 && colleges.size >= 3) level = "State";
  return { sources, distribution, level };
}
