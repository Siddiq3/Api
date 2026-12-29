// Rebuilds tech-jobs.json from companies' own public job boards. Runs daily in GitHub Actions.
//   node tools/tech-jobs/fetch.mjs            writes tech-jobs.json
//   node tools/tech-jobs/fetch.mjs --dry-run  only prints what it would write
import { readFileSync, writeFileSync } from "node:fs";
import { indiaPlaces, looksEntry, mergeJobs, toJob, toText } from "./parse.mjs";

const here = (name) => new URL(name, import.meta.url);
const OUT = here("../../tech-jobs.json");
const DRY = process.argv.includes("--dry-run");
const MAX_JOBS = 250;
const KEEP_DAYS = 3;
const WORKDAY_PAUSE_MS = 1200;
const now = new Date();
const today = now.toISOString().slice(0, 10);

const readJson = (url, fallback) => {
  try {
    return JSON.parse(readFileSync(url, "utf8"));
  } catch (_error) {
    return fallback;
  }
};

const AGENT = "StudyGarage-jobs (github.com/Siddiq3/Api)";

// A site that asks robots to stay away from a path is not read.
const robots = new Map();
const allowed = async (url) => {
  const { origin, pathname, search } = new URL(url);
  if (!robots.has(origin)) {
    robots.set(origin, (async () => {
      const response = await fetch(`${origin}/robots.txt`, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(15000) });
      if (response.status >= 500) throw new Error("robots.txt could not be read");
      const text = response.ok ? await response.text() : "";
      const rules = [];
      let ours = false;
      let inRules = false;
      for (const line of text.split(/\r?\n/)) {
        const [, key, value] = line.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) || [];
        if (!key) continue;
        if (/^user-agent$/i.test(key)) {
          ours = (inRules ? false : ours) || value === "*";
          inRules = false;
        } else {
          inRules = true;
          if (ours && value && /^(dis)?allow$/i.test(key)) rules.push({ allow: /^allow$/i.test(key), value, pattern: new RegExp(`^${value.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}`) });
        }
      }
      return rules;
    })());
  }
  const hit = (await robots.get(origin)).filter((rule) => rule.pattern.test(pathname + search)).sort((a, b) => b.value.length - a.value.length || b.allow - a.allow)[0];
  return !hit || hit.allow;
};

const get = async (url, body) => {
  if (!(await allowed(url))) throw new Error("robots.txt does not allow it");
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { "User-Agent": AGENT, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
  return response.json();
};

const ATS = {
  greenhouse: async ({ slug, company }) =>
    (await get(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`)).jobs.map((job) => ({
      id: `gh-${slug}-${job.id}`, company, title: job.title, text: toText(job.content), url: job.absolute_url,
      places: [job.location?.name, ...(job.offices || []).map((office) => office.location || office.name)].slice(0, job.location?.name ? 1 : 5),
      postedAt: job.first_published || job.updated_at, deadline: job.application_deadline,
    })),
  lever: async ({ slug, company }) =>
    (await get(`https://api.lever.co/v0/postings/${slug}?mode=json`)).map((job) => ({
      id: `lv-${slug}-${job.id}`.toLowerCase(), company, title: job.text, url: job.hostedUrl, postedAt: job.createdAt,
      text: [job.descriptionPlain, ...(job.lists || []).map((list) => `${list.text}\n${toText(list.content)}`), job.additionalPlain].filter(Boolean).map(toText).join("\n"),
      places: [job.categories?.location, ...(job.categories?.allLocations || [])], commitment: job.categories?.commitment,
    })),
  ashby: async ({ slug, company }) =>
    (await get(`https://api.ashbyhq.com/posting-api/job-board/${slug}`)).jobs.filter((job) => job.isListed !== false).map((job) => ({
      id: `as-${slug}-${job.id}`, company, title: job.title, url: job.jobUrl, postedAt: job.publishedAt, text: toText(job.descriptionPlain || job.descriptionHtml),
      places: [job.location, job.address?.postalAddress?.addressCountry, ...(job.secondaryLocations || []).map((item) => item.location)], commitment: job.employmentType,
    })),
  // Workday boards hold thousands of jobs, so they are searched, and only entry-level titles are opened.
  workday: async ({ slug, company }) => {
    const [host, site] = slug.split("/");
    const tenant = host.split(".")[0];
    const base = `https://${host}.myworkdayjobs.com/wday/cxs/${tenant}/${site}`;
    const found = new Map();
    for (const searchText of ["intern India", "graduate trainee India", "associate software engineer India"]) {
      await wait(WORKDAY_PAUSE_MS);
      const page = await get(`${base}/jobs`, { appliedFacets: {}, limit: 20, offset: 0, searchText });
      for (const item of page.jobPostings || []) if (item.externalPath) found.set(item.externalPath, item);
    }
    const picked = [...found.values()].filter((item) => looksEntry(item.title) && (/^\d+ locations?$/i.test(item.locationsText || "") || indiaPlaces([item.locationsText, item.externalPath.replace(/-/g, " ")]).length)).slice(0, 12);
    const jobs = [];
    for (const item of picked) {
      await wait(WORKDAY_PAUSE_MS);
      const info = (await get(`${base}${item.externalPath}`)).jobPostingInfo;
      if (!info || info.canApply === false) continue;
      jobs.push({
        id: `wd-${tenant}-${info.jobReqId || info.id}`, company, title: info.title, text: toText(info.jobDescription), url: info.externalUrl, postedAt: info.startDate,
        places: [info.location, ...(info.additionalLocations || []), info.country?.descriptor === "India" ? "India" : null], deadline: info.endDate, commitment: info.timeType,
      });
    }
    return jobs;
  },
  amazon: async ({ company }) => {
    const jobs = new Map();
    for (const query of ["intern", "software development engineer I", "graduate", "associate"]) {
      const page = await get(`https://www.amazon.jobs/en/search.json?base_query=${encodeURIComponent(query)}&normalized_country_code%5B%5D=IND&result_limit=100&sort=recent`);
      for (const job of page.jobs || []) jobs.set(job.id_icims, job);
    }
    return [...jobs.values()].map((job) => ({
      id: `am-${job.id_icims}`, company, title: job.title, url: `https://www.amazon.jobs${job.job_path}`, postedAt: job.posted_date,
      text: [job.basic_qualifications, job.preferred_qualifications, job.description].map(toText).join("\n"), places: [job.normalized_location, job.location],
    }));
  },
};

const { boards } = readJson(here("./boards.json"), { boards: [] });
const old = readJson(OUT, { jobs: [] });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const read = async (board) => {
    try {
      const raw = await ATS[board.ats](board);
      const jobs = raw.map((item) => toJob(item, now)).filter(Boolean);
      return { board, total: raw.length, jobs };
    } catch (error) {
      return { board, error: error.message, status: error.status };
    }
};

// Workday serves every company from the same place and limits how fast it is read:
// one company at a time with a pause between requests, and no more today once it says to slow down twice.
const readWorkday = async (list) => {
  const out = [];
  let refused = 0;
  for (const board of list) {
    if (refused >= 2) {
      out.push({ board, error: "skipped, Workday asked to slow down" });
      continue;
    }
    const result = await read(board);
    if (result.status === 429) {
      refused += 1;
      await wait(60000);
    }
    out.push(result);
  }
  return out;
};

const isWorkday = (board) => board.ats === "workday";
const results = (await Promise.all([Promise.all(boards.filter((board) => !isWorkday(board)).map(read)), readWorkday(boards.filter(isWorkday))])).flat();

for (const { board, total, jobs, error } of results) console.log(`${error ? "FAIL" : "ok  "} ${board.ats}/${board.slug}: ${error || `${jobs.length} fresher openings in India of ${total}`}`);

const good = results.filter((result) => !result.error);
if (!good.length) {
  console.error("No board could be read. tech-jobs.json is left as it was.");
  process.exit(1);
}

// A board that is down for a day must not empty its jobs from the app.
const failed = new Set(results.filter((result) => result.error).map(({ board }) => board.company));
const kept = old.jobs.filter((job) => failed.has(job.company) && job.seenOn && (now - new Date(job.seenOn)) / 86400000 <= KEEP_DAYS);
// Openings added by hand, such as campus drives of companies without a public board. They need a lastDate, so they go away by themselves.
const manual = readJson(here("./manual.json"), []).filter((job) => job.lastDate >= today);

const jobs = mergeJobs([...manual, ...good.flatMap((result) => result.jobs.map((job) => ({ ...job, seenOn: today }))), ...kept]).slice(0, MAX_JOBS);
const data = { schema: 1, updatedOn: today, jobs };

console.log(`\n${jobs.length} openings from ${new Set(jobs.map((job) => job.company)).size} companies, ${failed.size} boards failed`);
if (DRY) console.log(`-----BEGIN-----\n${jobs.map((job) => JSON.stringify(job)).join("\n")}\n-----END-----`);
else writeFileSync(OUT, `${JSON.stringify(data, null, 1)}\n`);
