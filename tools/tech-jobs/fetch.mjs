// Rebuilds tech-jobs.json from companies' own public job boards. Runs daily in GitHub Actions.
//   node tools/tech-jobs/fetch.mjs            writes tech-jobs.json
//   node tools/tech-jobs/fetch.mjs --dry-run  only prints what it would write
import { readFileSync, writeFileSync } from "node:fs";
import { mergeJobs, toJob, toText } from "./parse.mjs";

const here = (name) => new URL(name, import.meta.url);
const OUT = here("../../tech-jobs.json");
const DRY = process.argv.includes("--dry-run");
const MAX_JOBS = 250;
const KEEP_DAYS = 3;
const now = new Date();
const today = now.toISOString().slice(0, 10);

const readJson = (url, fallback) => {
  try {
    return JSON.parse(readFileSync(url, "utf8"));
  } catch (_error) {
    return fallback;
  }
};

const get = async (url) => {
  const response = await fetch(url, { headers: { "User-Agent": "StudyGarage-jobs (github.com/Siddiq3/Api)" }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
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
};

const { boards } = readJson(here("./boards.json"), { boards: [] });
const old = readJson(OUT, { jobs: [] });
const results = await Promise.all(
  boards.map(async (board) => {
    try {
      const raw = await ATS[board.ats](board);
      const jobs = raw.map((item) => toJob(item, now)).filter(Boolean);
      return { board, total: raw.length, jobs };
    } catch (error) {
      return { board, error: error.message };
    }
  })
);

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
