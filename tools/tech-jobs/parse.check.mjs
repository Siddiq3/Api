// Run: node tools/tech-jobs/parse.check.mjs
import assert from "node:assert/strict";
import { experience, fieldOf, indiaPlaces, mergeJobs, requirements, toJob, toText } from "./parse.mjs";

const now = new Date("2026-12-29T00:00:00Z");
const raw = (over) => ({ id: "x-1", company: "Acme", title: "Software Engineer Intern", places: ["Bengaluru, India"], text: "", url: "https://jobs.lever.co/acme/1", postedAt: "2026-12-20", ...over });

assert.equal(toText("&lt;p&gt;R&amp;amp;D&lt;/p&gt;&lt;li&gt;0 – 1 years&lt;/li&gt;"), "R&D\n0 - 1 years");
assert.deepEqual(indiaPlaces(["Bangalore / Hyderabad"]), ["Bengaluru", "Hyderabad"]);
assert.deepEqual(indiaPlaces(["Indianapolis, Indiana"]), []);
assert.deepEqual(indiaPlaces(["Hyderabad, Pakistan"]), []);
assert.deepEqual(indiaPlaces(["Remote - India"]), ["Remote, India"]);

assert.deepEqual(experience("0-2 years of experience"), { min: 0, max: 2 });
assert.equal(experience("0-1 years of AWS\n3+ years of experience in Java").min, 3);
assert.equal(experience("Freshers can apply").min, 0);
assert.equal(experience("We are 10 years old"), null);

assert.equal(fieldOf("QA Engineer"), "testing");
assert.equal(fieldOf("Data Analyst"), "data");
assert.equal(fieldOf("HR Intern"), "business");
assert.equal(fieldOf("Warehouse Associate"), null);

const named = requirements("Must be a team player.\nB.Tech/B.E/MCA from 2026 or 2027 batch.\nYou will be working with others.");
assert.deepEqual(named.courses, ["btech", "mca"]);
assert.deepEqual(named.batch, [2026, 2027]);
assert.equal(named.csOnly, false);
assert.deepEqual(requirements("You will be in the team. It will be, or be in, ours.").courses, []);
const cs = requirements("Bachelor's degree in Computer Science or a related field");
assert.ok(cs.csOnly && cs.flexible && cs.courses.includes("mca") && cs.courses.includes("btech") && !cs.courses.includes("mba"));
assert.deepEqual(requirements("Any graduate can apply").courses, ["any"]);
assert.deepEqual(requirements("Founded in 2024, we grew fast").batch, []);
assert.ok(requirements("Final year (graduating 2027) B.Tech students\nFrom IIT / NIT / IIIT only").premier);

const hr = requirements("Bachelor's or Master's degree (MBA/PGDM in HR preferred)");
assert.deepEqual([hr.courses, hr.flexible], [["any", "mba"], true]);
const pm = requirements("Enrolled in a premier MBA program (IIM, ISB)\nA bachelor's degree in Computer Science helps");
assert.deepEqual([pm.courses, pm.premier], [["mba"], true]);
assert.deepEqual(requirements("Bachelor's degree in Commerce, Accounting or Finance").courses, []);
assert.deepEqual(requirements("Bachelor's degree").courses, ["any"]);
assert.ok(!requirements("Bachelor's degree in Computer Science\nA bachelor's degree").courses.includes("any"));
assert.equal(requirements("Founded by IIT graduates").premier, false);
assert.equal(fieldOf("SDE I Intern, Amazon University Talent Acquisition"), "software");
assert.equal(fieldOf("People Support Associate"), "business");

assert.equal(toJob(raw(), now).type, "internship");
assert.equal(toJob(raw({ title: "Senior Software Engineer", text: "0-1 years" }), now), null);
const senior = toJob(raw({ title: "Senior Software Engineer", text: "5+ years of experience in Java" }), now);
assert.deepEqual([senior.minYears, senior.maxYears], [5, null]);
assert.equal(toJob(raw({ title: "Product Management | Experience : 4 -8 yrs" }), now).minYears, 4);
assert.equal(toJob(raw({ title: "Senior Software Engineer" }), now), null);
assert.equal(toJob(raw({ title: "Software Engineer", text: "3-5 years", postedAt: "2026-08-01" }), now), null);
assert.equal(toJob(raw({ title: "Software Engineer" }), now), null);
assert.equal(toJob(raw({ title: "Software Engineer", text: "0-1 years of experience" }), now).maxYears, 1);
assert.deepEqual([toJob(raw(), now).minYears, toJob(raw(), now).maxYears], [0, 0]);
assert.equal(toJob(raw({ title: "Graduate Engineer Trainee", text: "2+ years of experience" }), now).minYears, 2);
assert.equal(toJob(raw({ places: ["London"] }), now), null);
assert.equal(toJob(raw({ postedAt: "2026-02-01" }), now), null);
assert.equal(toJob(raw({ deadline: "2026-12-01" }), now), null);
assert.equal(toJob(raw({ url: "http://x.com" }), now), null);

const merged = mergeJobs([toJob(raw(), now), toJob(raw({ id: "x-2", places: ["Pune"], postedAt: "2026-12-25" }), now)]);
assert.equal(merged.length, 1);
assert.deepEqual([merged[0].locations, merged[0].postedOn], [["Bengaluru", "Pune"], "2026-12-25"]);
assert.equal(toJob(raw({ title: "Senior Director, IT", text: "2-3 years" }), now), null);
console.log("tech jobs checks passed");
