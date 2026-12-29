// Turns one posting from a company's own job board into the short record the StudyGarage app shows.
// Only facts found in the posting are kept. Anything the posting does not say stays empty,
// and the app tells the student to check it.

const DAY = 86400000;
export const MAX_AGE_DAYS = 240;
// Experienced openings are many and fill faster, so only recent ones are kept.
const MAX_AGE_EXPERIENCED = 120;
const MAX_YEARS = 15;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "-", mdash: "-", "#x27": "'", bull: " " };
const decode = (text) => text.replace(/&(#?\w+);/g, (all, name) => ENTITIES[name.toLowerCase()] ?? all);
// Greenhouse sends HTML that is itself escaped, so it is decoded before and after the tags go.
export const toText = (html = "") =>
  decode(decode(String(html)).replace(/<(br|\/p|\/li|\/h\d|\/div|\/ul)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " "))
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[\n ]*/g, "\n")
    .trim();

const CITIES = [
  ["Bengaluru", /\b(bengaluru|bangalore)\b/i], ["Hyderabad", /\bhyderabad\b/i], ["Chennai", /\bchennai\b/i], ["Pune", /\bpune\b/i],
  ["Mumbai", /\b(navi )?mumbai\b/i], ["Gurugram", /\b(gurugram|gurgaon)\b/i], ["Noida", /\bnoida\b/i], ["Delhi", /\bdelhi\b/i],
  ["Visakhapatnam", /\b(visakhapatnam|vizag)\b/i], ["Vijayawada", /\bvijayawada\b/i], ["Kolkata", /\bkolkata\b/i], ["Ahmedabad", /\bahmedabad\b/i],
  ["Kochi", /\b(kochi|cochin)\b/i], ["Coimbatore", /\bcoimbatore\b/i], ["Jaipur", /\bjaipur\b/i], ["Indore", /\bindore\b/i], ["Madurai", /\bmadurai\b/i], ["Nagpur", /\bnagpur\b/i], ["Lucknow", /\blucknow\b/i], ["Bhubaneswar", /\bbhubaneswar\b/i], ["Vadodara", /\b(vadodara|baroda)\b/i], ["Thiruvananthapuram", /\b(thiruvananthapuram|trivandrum)\b/i], ["Mysuru", /\b(mysuru|mysore)\b/i],
];
export const indiaPlaces = (places) => {
  const text = places.filter(Boolean).join(" | ");
  if (/pakistan/i.test(text) && !/\bindia\b/i.test(text)) return [];
  const cities = CITIES.filter(([, pattern]) => pattern.test(text)).map(([city]) => city);
  if (cities.length) return cities;
  if (/\bindia\b/i.test(text)) return [/remote/i.test(text) ? "Remote, India" : "India"];
  return [];
};

const SENIOR = /\b(senior|sr|lead|principal|staff|manager|director|head|architect|vp|president|chief|expert|specialist ii|ii|iii|iv|[2-9]|l[3-9])\b/i;
const TOP = /\b(director|head|vp|vice president|president|chief|architect|principal|staff)\b/i;
const INTERN = /\b(intern|interns|internship)\b/i;
const ENTRY = /\b(trainee|fresher|freshers|apprentice|new grad|new graduate|graduate|university grad|campus|early career|entry[- ]level)\b/i;

// The lowest experience the posting asks for, in years, or null when it does not say.
export const experience = (text) => {
  if (/\b(freshers?|no (prior |previous |work )?experience (is )?(required|needed|necessary))\b/i.test(text)) return { min: 0, max: null };
  const found = [];
  const range = /(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)/gi;
  const plus = /(\d{1,2})\s*\+?\s*(?:years?|yrs?)(?:'|\s|\+)[^.\n]{0,40}(?:experience|exp\b)/gi;
  let match;
  while ((match = range.exec(text))) if (Number(match[2]) <= 20) found.push({ min: Number(match[1]), max: Number(match[2]) });
  while ((match = plus.exec(text))) if (Number(match[1]) <= 20 && !found.some((item) => item.max === Number(match[1]))) found.push({ min: Number(match[1]), max: null });
  if (!found.length) return null;
  // The strictest line counts: a posting asking 3 years of Java is not for freshers, even if it also says 0-1 years of AWS.
  return found.sort((a, b) => b.min - a.min)[0];
};

const FIELDS = [
  ["testing", /\b(qa|sdet|test(er|ing)?|quality (assurance|engineer|analyst))\b/i],
  ["data", /\b(data(?! cent)|analytics|machine learning|ml|ai|business intelligence|bi)\b/i],
  ["support", /\b(support|help ?desk|system admin\w*|sysadmin|network (engineer|administrator|support|operations)|noc|infrastructure operations)\b/i],
  ["software", /\b(software|sde|swe|developer|development engineer|front[- ]?end|back[- ]?end|full[- ]?stack|android|ios|web|devops|sre|site reliability|cloud|security engineer|engineering|platform|firmware|embedded|graduate engineer|engineer)\b/i],
  ["business", /\b(business|product|sales|marketing|growth|hr|human resources|talent|recruit\w*|people|finance|account\w*|operations|strategy|customer|partnerships?|consult\w*|program|content|social media|founder'?s office|risk|compliance|audit|project)\b/i],
];
const PEOPLE = /\b(people|hr|human resources|talent|recruit\w*)\b/i;
const NOT_OURS = /\b(delivery (boy|partner)|driver|warehouse|picker|field sales|telecaller|tele caller|talent communit\w*|future opportunit\w*|housekeeping|security guard)\b/i;
const fieldIn = (title) => (NOT_OURS.test(title) ? null : PEOPLE.test(title) ? "business" : (FIELDS.find(([, pattern]) => pattern.test(title)) || [null])[0]);

// "SDE Intern, University Talent Acquisition" is a software job: the part before the comma decides.
export const fieldOf = (title) => (NOT_OURS.test(title) ? null : fieldIn(title.split(",")[0]) || fieldIn(title));

const CS_WORDS = /computer (science|engineering|applications?)|information technology|software engineering/i;
const isCs = (line) => CS_WORDS.test(line) || /\bCSE?\b|\bIT\b/.test(line);
const ABBREVIATION = /\bB\.? ?Tech\b|\bBTech\b|\bB\.?E\b|\bM\.? ?Tech\b|\bM\.?C\.?A\b|\bB\.?C\.?A\b|\bB\.? ?Sc\b|\bM\.?B\.?A\b/;
const COURSE_PATTERNS = [
  ["btech", /\bB\.? ?Tech\b|\bBTech\b|\bB\.E\.?(?=[\s/,.)]|$)|\bBE(?=\s*[/,(]|\s+(or|in|degree)\b)|Bachelor(?:'?s)? (?:of|in|degree in) (?:Engineering|Technology)|engineering (?:degree|graduates?|students?)|degree in engineering/i],
  ["mtech", /\bM\.? ?Tech\b|\bM\.E\.(?=[\s/,)]|$)|\bME ?\/ ?M/i],
  ["mca", /\bM\.?C\.?A\b|Master(?:'?s)? (?:of|in) Computer Applications?/i],
  ["bca", /\bB\.?C\.?A\b|Bachelor(?:'?s)? (?:of|in) Computer Applications?/i],
  ["mba", /\bM\.?B\.?A\b|\bPGDM\b|Master(?:'?s)? (?:of|in) Business/i],
  ["bba", /\bB\.?B\.?A\b|Bachelor(?:'?s)? (?:of|in) Business/i],
  ["bsc", /\bB\.? ?Sc\b|Bachelor(?:'?s)? (?:of|in) Science/i],
  ["bcom", /\bB\.? ?Com\b|Bachelor(?:'?s)? (?:of|in) Commerce/i],
];
const ANY = /\bany (graduate|degree|discipline|stream|specialization|branch)\b|graduates? (?:in|from) any|(?:degree|graduation) in any/i;
const DEGREE_WORD = /\b(degree|bachelor'?s?|graduates?|graduation|graduating|undergraduate|pursuing|final[- ]year|pre-final|batch|qualification|education)\b/i;
// BE and ME are only degrees in capitals; "be" is in every sentence.
const hasCourse = (line, id, pattern) => {
  if (!pattern.test(line)) return false;
  if (id !== "btech" && id !== "mtech") return true;
  return pattern.test(line.replace(/\b(be|Be|me|Me)\b/g, "_"));
};

const COLLEGE = /\b(IITs?|NITs?|IIITs?|IIMs?|ISB|premier (institut\w*|college\w*|mba|b-school\w*|engineering)|tier[- ]?(1|one|i)\b|top[- ]tier (institut\w*|college\w*|universit\w*))/i;
const SOFT = /related|relevant|equivalent|similar|allied|preferred|preferably|ideally|a plus|or any/i;
const BACHELORS = ["btech", "bca", "bsc", "bcom", "bba"];
const POSTGRADUATE = ["mba", "mca", "mtech"];

export const requirements = (text) => {
  const lines = text.split(/\n|(?<=[a-z)]{2}[.;]) (?=[A-Z])/).map((line) => line.replace(/^[\s*•·●▪○.\-]+/, "").trim()).filter(Boolean);
  const named = new Set();
  const fromField = new Set();
  const batch = new Set();
  const degreeLines = [];
  let cs = false;
  let any = false;
  let open = false;
  for (const line of lines) {
    if (line.length > 600) continue;
    const ids = COURSE_PATTERNS.filter(([id, pattern]) => hasCourse(line, id, pattern)).map(([id]) => id);
    if (!ids.length && !DEGREE_WORD.test(line)) continue;
    // "Bachelor's in Computer Science" is the common form without a course name.
    const csDegree = !ABBREVIATION.test(line) && /\b(degree|bachelor'?s?|pursuing|graduat\w+)\b/i.test(line) && isCs(line);
    const bachelor = /\bbachelor'?s?\b/i.test(line) && !isCs(line) && !ids.some((id) => BACHELORS.includes(id));
    // "Bachelor's or Master's degree" with no subject is open to every degree. "Bachelor's degree in Commerce" is not.
    const openBachelor = bachelor && !/\b(bachelor'?s?|master'?s?|degree)( degree)?,? (in|of) /i.test(line);
    if (ids.length || csDegree || bachelor || ANY.test(line)) {
      ids.forEach((id) => named.add(id));
      if (csDegree) ["btech", "bca", "bsc", "mca", "mtech"].forEach((id) => fromField.add(id));
      if (isCs(line)) cs = true;
      if (ANY.test(line)) any = true;
      if (openBachelor) open = true;
      degreeLines.push(line);
    }
    if (/\b(batch|graduat\w+|pass(ing|ed)?[- ]?outs?|class of)\b/i.test(line)) {
      (line.match(/\b20(2[4-9]|30)\b/g) || []).forEach((year) => batch.add(Number(year)));
    }
  }
  // A posting for MBA students may also mention a technical degree; the course it names is the rule.
  if (![...named].some((id) => POSTGRADUATE.includes(id))) fromField.forEach((id) => named.add(id));
  // One line naming Computer Science is the rule, even if another line only says "bachelor's degree".
  if (open && !cs) any = true;
  const asks = degreeLines[0] || null;
  return {
    courses: [...(any ? ["any"] : []), ...named],
    // Other branches are told to check, never told they fit.
    csOnly: cs && !any,
    // "Preferred" or "or related": a different course is told to check, not that it is ruled out.
    flexible: degreeLines.length > 0 && degreeLines.some((line) => SOFT.test(line)),
    batch: [...batch].sort(),
    premier: lines.some((line) => line.length <= 600 && COLLEGE.test(line) && !/\b(found(ed|ers?)|alumni|our team|backed)\b/i.test(line)),
    // The company's own words, short, so the student can see the rule itself.
    asks: asks && asks.length > 180 ? `${asks.slice(0, 177).trim()}...` : asks,
  };
};

const isoDay = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

// raw: { id, company, title, places, text, url, postedAt, deadline, commitment }
export const toJob = (raw, now = new Date()) => {
  const title = String(raw.title || "").replace(/\s+/g, " ").trim();
  const locations = indiaPlaces(raw.places);
  if (!title || !locations.length || !/^https:\/\/\S+$/.test(raw.url || "")) return null;
  const field = fieldOf(title);
  if (!field) return null;

  const intern = INTERN.test(title) || INTERN.test(raw.commitment || "");
  // Some titles carry the years themselves: "Product Manager | Experience: 4-8 yrs".
  const exp = experience(`${title}\n${raw.text}`);
  // The app matches on experience, so a posting that gives neither years nor an entry-level title cannot be used.
  if (!intern && !ENTRY.test(title) && !exp) return null;
  if (exp && exp.min > MAX_YEARS) return null;
  const minYears = intern ? 0 : exp ? exp.min : 0;
  const senior = SENIOR.test(title.replace(/\b20\d\d\b/g, "").split("|")[0]);
  if (senior && !intern && minYears < 2) return null;
  // A director at "2 to 3 years" means the years were about something else in the text.
  if (TOP.test(title.split("|")[0]) && !intern && minYears < 6) return null;

  const postedOn = isoDay(raw.postedAt);
  if (!postedOn || (now - new Date(postedOn)) / DAY > (minYears ? MAX_AGE_EXPERIENCED : MAX_AGE_DAYS)) return null;
  const lastDate = raw.deadline ? isoDay(raw.deadline) : null;
  if (lastDate && lastDate < isoDay(now)) return null;

  return {
    id: raw.id,
    company: raw.company,
    title,
    type: intern ? "internship" : "job",
    field,
    locations,
    ...requirements(raw.text),
    // An internship is for students, whatever years the text mentions.
    minYears,
    maxYears: intern ? 0 : exp ? exp.max : null,
    postedOn,
    lastDate,
    link: raw.url,
  };
};

// The same opening is often posted once per city.
export const mergeJobs = (jobs) => {
  const byKey = new Map();
  for (const job of jobs) {
    const key = `${job.company}|${job.title}`.toLowerCase();
    const seen = byKey.get(key);
    if (!seen) byKey.set(key, { ...job });
    else {
      seen.locations = [...new Set([...seen.locations, ...job.locations])];
      if (job.postedOn > seen.postedOn) Object.assign(seen, { postedOn: job.postedOn, link: job.link });
    }
  }
  return [...byKey.values()].sort((a, b) => b.postedOn.localeCompare(a.postedOn) || a.id.localeCompare(b.id));
};
