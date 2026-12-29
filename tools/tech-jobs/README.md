# Tech jobs for StudyGarage

`tech-jobs.json` holds fresher and experienced company jobs in India for the app's Company jobs tab.
The "Update tech jobs" workflow rebuilds it every morning (about 6:13 am) from companies' own public job boards. To run it now: Actions > Update tech jobs > Run workflow.

- **Add a company:** add a line to `boards.json`. It works when the company's jobs open at `jobs.lever.co/NAME`, `job-boards.greenhouse.io/NAME` or `jobs.ashbyhq.com/NAME`.
- **Add one drive by hand:** add it to `manual.json` with a `lastDate`, so it goes away by itself:
  `{ "id": "infosys-se-2027", "company": "Infosys", "title": "Systems Engineer", "type": "job", "field": "software", "locations": ["India"], "courses": ["btech", "mca"], "csOnly": false, "flexible": false, "batch": [2027], "premier": false, "asks": null, "minYears": 0, "maxYears": 1, "postedOn": "2026-12-29", "lastDate": "2027-01-15", "link": "https://..." }`
  Use only the company's own page as the link, and copy the rules from that page.
- **Fresher pages of big recruiters:** `programs.json`.

Only openings that say how many years of experience they need, or that say intern, trainee, graduate or fresher, are kept, because the app matches on experience. A site whose robots.txt says no is not read.
Check the rules with `node tools/tech-jobs/parse.check.mjs`.
