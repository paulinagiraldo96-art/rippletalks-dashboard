# RippleTalks – Founder & Tech Intelligence Dashboard

A simple, professional web dashboard for **RippleTalks** that gathers founder and technology information in one place:

1. **Daily Trending Tech Topics**: five topics tech founders are discussing on X.
2. **Y Combinator Updates**: the five latest posts from [@ycombinator](https://x.com/ycombinator).
3. **Potential Guest Founders (February 2027)**: five research-based founder suggestions for a future RippleTalks event.
4. **LinkedIn Activity Tracker**: two trackers, each with the five latest posts read from Buffer (read-only): [Ricardo Garcia-Amaya's personal profile](https://www.linkedin.com/in/ricardogarciaamaya/) and the [RippleTalks LinkedIn Company Page](https://www.linkedin.com/company/rippletalks-inc/posts/?feedView=all). Each card shows a short summary we write, the date, a link to the post on LinkedIn, and reactions, comments and impressions from Buffer.
5. **Daily Intelligence Brief**: a short executive summary of each briefing: key insights, emerging trends, business opportunities and exactly three recommended actions. Every point links to the item or source it is based on.
6. **Startup & Founder Radar**: verified funding rounds, founders to watch, exits/IPOs, emerging trends, possible partnership leads (ideas only, nobody contacted) and future event topics, each with sources.
7. **LinkedIn Content Ideas**: post ideas for RippleTalks based on the day's data, each with a draft post to edit and copy.
8. **Founder Outreach Tracker**: a private shortlist kept **only in the visitor's own browser** (status, priority, notes and an invitation draft to copy). It never sends anything.
9. **Historical Intelligence**: recurring themes, founders, radar items and topics across saved days (Today, Last 7 days, Last 30 days or a custom range).

It is built with plain **HTML, CSS and JavaScript**: no framework, no build step, no database and no API keys. It was built as a learning project with Grok (an AI agent) acting as developer, researcher and project manager.

---

## 1. Key ideas in plain language

| Term | Meaning |
|---|---|
| **Static site** | A website made only of files (HTML, CSS, JavaScript, JSON). There is no server program running in the background. |
| **JSON** | A text format for storing data, like a very strict list or table. Our data lives in `data/dashboard.json`. |
| **Repository (repo)** | The project folder stored on GitHub, with the history of every change. |
| **Commit** | A saved snapshot of changes in the repository. |
| **Deploy** | Publish the site on the internet. Netlify does this automatically every time the GitHub repo changes. |
| **API** | An official "doorway" a service (X, LinkedIn) provides so software can request its data. |
| **Cache** | A saved copy of a file kept by the browser or a server so pages load faster. We tell it not to keep the data file stale. |

---

## 2. How the data flows

```
 Grok Bot daily routine (runs in the cloud, your computer can be off)
        │  collects posts and news with authorised access
        │  writes a new data/dashboard.json ONLY if the update succeeded
        ▼
 GitHub repository  ──(new commit)──►  Netlify notices the change and republishes the site
                                                │
                                                ▼
                                Visitor opens the dashboard in a browser
                                The page reads data/dashboard.json and draws all the sections
```

- The **browser only reads our own JSON file**. It never contacts X or LinkedIn, so no keys or passwords can leak.
- If an update fails, the old data stays in the file. The section is marked **Unavailable**, and the page explains that it is showing the last successful data and gives its date.
- If the page cannot download the data file at all (for example, a network error), it keeps showing the last data that loaded successfully on that device and displays an error message.

> A Grok Bot routine now runs every morning around 9:00 AM Pacific Time (`America/Los_Angeles`), including weekends. It can start up to 15 minutes early or late. It refreshes the trending topics, the Y Combinator posts and the guest founders using authorised public X reads, and it writes `data/dashboard.json` only if that update succeeded. It then saves that Bogotá day’s copy under `data/history/`. It does not change the LinkedIn trackers. The briefing currently in `data/dashboard.json` is still the one-off fill from 29 Nov 2026 (`updatedBy: grok-bot-manual`), not a routine run. Until Netlify is connected, a successful run updates the files but does not change a public site.

---

## 3. Live, unavailable and demonstration data

Every section in the data file has a `status`. The page uses it to choose the label. It **never assumes** data is live if the status is missing.

| Status | What you see | Meaning |
|---|---|---|
| `live` | Green **Live** badge | Real information from the last successful update. |
| `awaiting_first_update` | Grey **Awaiting first update** | No information retrieved yet. Nothing is shown, and nothing is invented. |
| `unavailable` | Amber **Unavailable** | The latest update failed. If older data exists, it is shown with the date of the last successful update. |
| `demo` | Yellow **Demonstration data** | Fictional example content. |
| missing or unknown | Red **Status unknown** | The file did not say what the data is, so it is not treated as live. |

**Demonstration mode.** The **Demo layout** switch in the header (OFF by default) loads `data/demo.json` instead of the live file. That file contains only fictional content ("Example Founder", "Example Startup", example.com links, dates marked "example date"). While it is on, a striped **DEMONSTRATION DATA** banner stays at the top of the screen and every card has a **DEMONSTRATION DATA** label. Demo content is never mixed into the live sections.

Current state: the first live fill was done by Grok Bot on request on 29 Nov 2026 (`updatedBy: grok-bot-manual`). Trending topics, Y Combinator and guest founders are `live`. LinkedIn has two trackers, both `live` and read from Buffer (read-only) on 30 Nov 2026 in the preview: Ricardo Garcia-Amaya's personal profile and the RippleTalks Company Page (its latest post is from 20 Oct 2026). A daily routine now runs every morning around 9:00 AM Pacific Time. It has not yet replaced this 29 Nov 2026 fill. LinkedIn changes only when the Buffer read is run (section 7).

---

## 3b. Past days: the day archive

The dashboard keeps **one saved briefing per day**, so you can look back at earlier days after new updates arrive.

### How to use it on the page
- Below the page title there is a **Briefing day** bar with **← Previous**, a **date box**, **Next →** and **Latest**.
- **Latest** (the default) shows `data/dashboard.json`, the newest briefing. The meta line says "Showing: Latest briefing" and gives its date and time.
- **Pick a date** in the date box, or use **Previous / Next**, to open a saved day. Previous and Next only jump between days that have a saved briefing, and skip empty days.
- While you are on a saved day, a coloured banner at the top says **"Viewing 29 Nov 2026"**, gives the time the briefing was saved (Bogotá time), and explains that it is an archive copy, not necessarily the latest. **Back to Latest** is always one click away.
- If you pick a date with **no saved briefing** (for example a day before the archive started, or a day the update did not run), the page says **"No briefing was saved for …"** and shows nothing else. It never shows another day's data in its place.
- **Shareable link:** a saved day has its own address, e.g. `…/?day=2026-11-29`. Removing `?day=` goes back to Latest. A wrong or empty date in the link shows the "no briefing saved" or "not a valid date" message.
- **Refresh** reloads what you are looking at (Latest, or the saved day) and the list of saved days.
- The **Demo layout** switch turns the day picker off. Demo mode only ever shows `data/demo.json`.

### Where the files are
```
data/dashboard.json            the LATEST briefing (always the newest)
data/history/index.json        the list of days that have a saved briefing
data/history/2026-11-29.json   the briefing saved on 29 Nov 2026 (an exact copy of dashboard.json from that day)
```

**Current archive:** only **29 Nov 2026** exists. It is the first live briefing, saved at 3:58 PM COT. No other day has been saved yet, and no day is ever created by hand with made-up content.

### The archive rule (for the daily updater, and for anyone updating by hand)
1. Run the update. Write a new `data/dashboard.json` **only if the update succeeded** (the existing rule in section 8).
2. **Only when a new `dashboard.json` was written**, also save an exact copy as `data/history/YYYY-MM-DD.json`. `YYYY-MM-DD` is the **Bogotá calendar date** of that file's `generatedAt` (for example, `2026-11-30T02:00:00Z` is 9:00 PM on 29 Nov in Bogotá, so it is saved as `2026-11-29.json`).
3. **One file per day.** If that day already has a file, replace it with the later successful snapshot. The `generatedAt` inside shows the exact time.
4. **A failed run writes nothing.** If the update failed and `dashboard.json` was not replaced, do not create or overwrite that day's history file.
5. Add the date to `data/history/index.json` (`date`, `file` = `"YYYY-MM-DD.json"`, `generatedAt`), keeping the list sorted. **Never list a date whose file does not exist**, and never invent a day.
6. A day with no file is simply shown as "no briefing saved".
7. **LinkedIn:** it changes only when the Buffer read is run (section 7). A past day shows whatever LinkedIn data was in that day's snapshot.

> **Important:** a daily routine now runs every morning around 9:00 AM Pacific Time. On a successful update of the three research sections it writes that Bogotá day’s history file and updates `index.json`. A failed run writes no history file. LinkedIn-only edits do not rewrite history. Netlify is not connected yet, so a new day is saved in the project but is not on a public site until this repository is imported in Netlify.

### Notes for maintenance
- The page only opens history files that appear in `index.json`, and only when the file name is exactly `<date>.json`.
- History files use the same format as `dashboard.json` (section 8).
- Viewing a past day never replaces the "last good Latest" copy that the browser keeps for when the network fails.
- The archive grows by about one small JSON file per day. If it ever gets large, old days can be moved out of the repository. Remove each one from `index.json` at the same time.

---

## 4. Folder and file map

```
rippletalks-dashboard/
├── index.html                       The page structure (header, navigation, all sections, footer)
├── css/styles.css                   All the visual design: colours, fonts, layout, mobile version
├── js/app.js                        Loads the JSON, draws the cards, Refresh button, demo switch, day picker, error handling
├── js/intel.js                      Brief, Radar, Content Ideas, Outreach Tracker (browser storage only) and History
├── data/dashboard.json              THE LIVE DATA FILE: the only file the daily update changes
├── data/history/index.json          List of days that have a saved briefing (day archive)
├── data/history/YYYY-MM-DD.json     One saved briefing per Bogotá day (exact copy of dashboard.json that day)
├── data/demo.json                   Fictional demonstration data (only used by the Demo layout switch)
├── data/linkedin-posts.example.json Example + instructions for adding LinkedIn posts by hand (never displayed)
├── assets/favicon.png               RippleTalks icon from rippletalks.com (stored locally, not hotlinked)
├── preview/                         Local screenshots only. Listed in .gitignore, so they are not in the GitHub repo
├── scripts/linkedin-company-posts.mjs PREPARED, NOT ACTIVE: server-side reader for the Company Page tracker only (section 7b)
├── .env.example                     Empty template for the LinkedIn settings (copy to .env; .env is never uploaded)
├── netlify.toml                     Netlify settings: publish folder, caching rules, security headers
├── .gitignore                       Files Git must never upload (for example, .env files with secrets)
└── README.md                        This guide
```

---

## 5. Open it on your own computer

Browsers block a page from reading JSON files when you double-click `index.html` (a `file://` address). You need a tiny local web server. Choose one option:

**Option A (Python, already installed on most Macs and Linux):**
```bash
cd rippletalks-dashboard
python3 -m http.server 8080
```

**Option B (Node.js):**
```bash
cd rippletalks-dashboard
npx serve .
```

Then open **http://localhost:8080** (Option A) or the address `serve` prints (Option B). Press `Ctrl + C` in the terminal to stop the server.

---

## 6. Deploying

**GitHub:** the source is in the public repository [paulinagiraldo96-art/rippletalks-dashboard](https://github.com/paulinagiraldo96-art/rippletalks-dashboard).

**Netlify** is not connected yet. When you are ready:

1. In Netlify, choose **Add new project → Import an existing project → GitHub**, and pick `rippletalks-dashboard`.
2. Keep these settings:
   - Build command: *(leave empty)*
   - Publish directory: `.` (already set in `netlify.toml`)
3. Click **Deploy**. Netlify gives you a public address such as `https://something.netlify.app`. Every new commit to GitHub then republishes the site automatically.

Newer Netlify teams may publish the site as private at first. If the address asks for a password, or does not load for other people, set the project’s visitor access to **Public** and save.

Do not commit the `preview/` folder. It is listed in `.gitignore`. Netlify publishes the whole repository folder, so those screenshots would otherwise become public pages.

No environment variables or API keys are needed for the site itself.

---

## 7. Updating the LinkedIn tracker

**Since 30 Nov 2026 (preview): Buffer, read-only.** Both trackers are filled from the Buffer account where Ricardo's profile and the RippleTalks Page are connected. Only read tools are used (`list_posts`, `get_post`); nothing is posted or changed in Buffer. For each tracker the 5 latest sent posts are saved with: `id`, `url` (Buffer's `externalLink`), `publishedAt` (Buffer's `createdAt`), `summary` (one neutral line written by Grok Bot about what the post covers), `metrics` (`reactionCount`, `commentCount`, `impressionCount`) and `metricsUpdatedAt`. `accessMode` is `"buffer"`.

**Why a summary and a link, not the full post:** Buffer's [API Terms](https://buffer.com/legal#api) §4.2(d) say not to "use any content available through the API to populate any other sites". So the public files never store the full post text or media links (LinkedIn media links are signed and expire). Older files, such as the 29 Nov archive, still render their `text` as before.

**Analytics (js/linkedin.js).** Each card also shows a category, key takeaway, topics and a repurposing idea (written by Grok Bot), reposts where Buffer has them (Page only; profile reposts are shown as Unavailable), and calculated values: total interactions (available numbers only, marked "partial" if one is missing) and a rank by interaction rate (interactions ÷ impressions; posts under 3 days old are marked "early numbers"). Video posts get a "Show video preview" button that loads LinkedIn's own embed (`www.linkedin.com/embed/...`), so no Buffer media links are stored; `netlify.toml` allows only that frame (`frame-src https://www.linkedin.com`). Below each tracker's posts, "LinkedIn Content Insights" separates observed facts (calculated in the browser) from labelled AI hypotheses and recommendations (`insights` in the tracker), shows the posting rhythm and a "time to post" reminder from `cadence.postDays` (publish dates only), and sums interactions per saved day in `data/history/` (only our numbers; a trend appears after more days). Every field is optional, so a hand-made file with only `summary`, `publishedAt`, `url` and some `metrics` still renders.

The manual method below is the fallback if Buffer is unavailable.


Since 29 Nov 2026 the LinkedIn section follows **two trackers**, each shown as its own block inside section 04:

| Tracker (`id`) | What it follows | How it is updated |
|---|---|---|
| `ricardo-garcia-amaya` (`kind: "person"`) | [Ricardo Garcia-Amaya's personal profile](https://www.linkedin.com/in/ricardogarciaamaya/) | By hand, always (no official API can read a personal profile's posts). |
| `rippletalks-company` (`kind: "company"`) | [RippleTalks Company Page posts](https://www.linkedin.com/company/rippletalks-inc/posts/?feedView=all) | By hand for now. The prepared API script (section 7b) could update **only** this tracker, if it is ever turned on. |

The two are recorded **separately**. A post on Ricardo's profile is not assumed to be on the Company Page (even if it says "con RippleTalks"), and posts are never copied from one tracker to the other.

### Why it is manual
- Reading a person's posts with LinkedIn's official API requires the **`r_member_social`** permission. LinkedIn has **closed** this permission and is not accepting new requests.
- Company Page posts *can* be read with LinkedIn's **Community Management API**, but only after LinkedIn approves an app and a Page admin authorises it. That is **not set up** (a script is prepared, see section 7b).
- Scraping LinkedIn (automatically copying its pages) is against LinkedIn's terms, so we **do not** do it. This website never contacts LinkedIn.

### How to add posts to one tracker (about 5 minutes)
1. Open the profile or page you are updating (links in the table above).
2. Open `data/linkedin-posts.example.json` to see the format and instructions.
3. Open `data/dashboard.json`, find `"linkedin"` → `"trackers"`, and find the tracker you are updating by its `id`. **Do not touch the other tracker.**
4. **Before replacing anything:** copy the `id` of every post currently in that tracker's `items` into that tracker's `previousSuccessfulPostIds`. This is how the dashboard counts new posts.
5. Replace that tracker's `items` with up to 5 latest posts, newest first. For each post:
   - `id`: a stable id. The post's link (or the `urn:li:…` inside it) is fine.
   - `url`: the post's link (on the post, click **⋯ → Copy link to post**).
   - `publishedAt`: date in UTC, for example `2026-11-29T15:00:00Z`, or just `2026-11-29` if you only know the day.
   - `text`: **the actual post, word for word**, with its line breaks (`\n` in JSON). This is what the card shows. Do **not** write a summary or a retelling such as "The post says…".
   - `summary`: leave `null`. It is not shown when `text` is present. If you do not have the post text, leave `text` as `null`; the card then says "Post text unavailable".
   - `metrics`: only numbers you can actually see. Otherwise leave `null` (shown as Unavailable, never 0). **Never guess.**
6. In that tracker, set `"status": "live"` and set `lastSuccessfulUpdate` and `lastAttemptAt` to the current time in UTC.
7. Update the section-level fields: `status` is `live` if any tracker is live; `lastSuccessfulUpdate` / `lastAttemptAt` are the most recent tracker values; `statusReason` has one short sentence per tracker. Keep the section-level `items` as `[]`.
8. Check the file is valid JSON (paste it into https://jsonlint.com, or run `python3 -m json.tool data/dashboard.json`), then commit it to GitHub. Netlify republishes in about a minute.

**Limitations:** it only updates when someone records new posts, and engagement only includes what that person could see.

There is deliberately **no public form** on the website for adding posts, because anyone on the internet could misuse it.

---

## 7b. LinkedIn Community Management API (prepared, not active)

> **Status on 29 Nov 2026: prepared, NOT active.** No LinkedIn app exists, nothing has been requested from LinkedIn, no one has signed in, and no token exists. The website still shows hand-recorded LinkedIn data (section 7), and that stays the method until every step below is done. All facts below come from LinkedIn's official documentation (links given), checked on 29 Nov 2026.

### Read this first: LinkedIn may not approve this use
LinkedIn's own list of unapproved uses says, word for word:

> "**No Social Feeds:** Under our Marketing API Terms, none of the data provided via our Community Management APIs can be used in a social feed use case (e.g. to display a feed of LinkedIn company updates on the company's website or intranet)."
> ([Restricted Uses of LinkedIn Marketing APIs and Data](https://learn.microsoft.com/en-us/linkedin/marketing/restricted-use-cases))

Showing the Page's latest posts on a dashboard is close to that example. LinkedIn decides; it may reject the request or remove access later ("Failure to comply with the terms will result in loss of API access", same page). The approved use cases LinkedIn lists include **Page Analytics** (showing how the Page's posts perform to the Page's own team). The request must describe what the dashboard really does. Do not describe it as something else.

Two more official rules that affect this project:
- **Storage limit.** The Page's own posts and their details may be stored for **six weeks**, or **six months** if the Page has authorised the app ([Data Storage Requirements](https://learn.microsoft.com/en-us/linkedin/marketing/data-storage-requirements)). The day archive (`data/history/`) keeps old files forever, so once API data is used, LinkedIn post text in history files older than six months must be removed (keep the date, empty the LinkedIn `items`).
- **Member data.** Comments, reactions and profiles of *other people* may only be kept for 48 hours / 24 hours. The script never requests them.

### What the API can and cannot do
- **Can:** read the Company Page's posts with the Posts API:
  `GET https://api.linkedin.com/rest/posts?author={URL-encoded urn:li:organization:ID}&q=author`
  with headers `Linkedin-Version: YYYYMM` and `X-Restli-Protocol-Version: 2.0.0`, and permission **`r_organization_social`**. The person who authorises must have the Page role **ADMINISTRATOR**, **CONTENT_ADMIN** or **DIRECT_SPONSORED_CONTENT_POSTER** ([Posts API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api)).
- **Cannot:** read a **personal profile's** posts (`/in/...`). That needs `r_member_social`, which "is a closed permission. We're not accepting access requests at this time" ([Community Management overview](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/community-management-overview)).
- **Engagement numbers are not included.** The Posts API does not return reaction/comment counts. They need other permissions (`r_organization_social_feed` for [Social Metadata](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/social-metadata-api), or `rw_organization_admin` for [Share Statistics](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/organizations/share-statistics)), so the script leaves them `null` (shown as Unavailable).
- **Post links:** LinkedIn's docs show the link format `https://www.linkedin.com/feed/update/urn:li:ugcPost:{id}` for `ugcPost` posts, so the script builds that. They show no format for `urn:li:share:` posts, so those get no link ("Link unavailable") rather than a guessed one.

### Steps for a RippleTalks Page super admin (Ricardo, if he is one, or any other super admin)
LinkedIn requires the **Page super admin** for one step (verifying the app). Whoever creates the app must have authority to accept LinkedIn's API terms for RippleTalks ([API Terms of Use §1.1](https://www.linkedin.com/legal/l/api-terms-of-use)).
1. Read the [Community Management App Review](https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review) requirements. CMA is "only available to registered legal organizations for commercial use cases only". Have ready: a **business email** on the company domain (personal emails fail), the organization's **legal name, registered address, website and privacy policy** URL.
2. At [linkedin.com/developers](https://www.linkedin.com/developers/) → **My apps → Create app**, and associate it with the **RippleTalks** Page. The app name and logo must not use LinkedIn or Microsoft names/logos.
3. **Verify the app:** app → **Settings → Verify → Generate URL**, and the Page **super admin** opens that link and approves. The link is valid for 30 days ([LinkedIn Help: app verification](https://www.linkedin.com/help/linkedin/answer/a1665329)).
4. **Products tab → Community Management API → Request access.** It must be the **only product** on that app; the button is grey if any other product is added or pending ([API Partner Support guide](https://learn.microsoft.com/en-us/linkedin/shared/linkedin-api-partner-support-guide)).
5. Complete the **vetting survey** in the Developer Portal **within 21 days**, and confirm the business email (same guide). If it is rejected you must create a new app to reapply.
6. If approved (Development tier), on the app's **Auth** tab add an HTTPS redirect URL, then a person with an allowed Page role signs in and clicks **Allow** for `r_organization_social` ([3-legged OAuth](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow)). The Developer Portal also has a **Token Generator** for creating a token by hand.
7. Find the Page's numeric id: with a token, `GET https://api.linkedin.com/rest/organizations?q=vanityName&vanityName=rippletalks-inc` (or `GET /rest/organizationAcls?q=roleAssignee` to list Pages the signed-in admin manages) ([Organization Lookup](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/organizations/organization-lookup-api), [Organization Access Control](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/organizations/organization-access-control-by-role)). Lookups need the `rw_organization_admin` scope. We have **not** looked this id up; it is not in this project.
8. Give the token and URN to whoever runs the updater **privately** (never in chat logs, the repo or the website).

### What Paulina can and cannot do
- **Can:** prepare the business details for the form, review the use-case wording, keep the manual LinkedIn updates going, and (if RippleTalks authorises her to act for the company) create the app herself and send the verification link to a super admin.
- **Cannot (unless she has the role):** approve the app verification (needs a Page **super admin**), or authorise the token (needs ADMINISTRATOR, CONTENT_ADMIN or DIRECT_SPONSORED_CONTENT_POSTER on the Page).

### Costs and limits
- **Money:** $0 today. LinkedIn API Terms §8.2: "LinkedIn currently does not charge a fee for use of the APIs, but may choose to in the future." ([API Terms of Use](https://www.linkedin.com/legal/l/api-terms-of-use)). No app-creation fee is documented.
- **Development tier** (where everyone starts): **500 calls per app per 24 h**, 100 per member, no BATCH_GET; you are expected to finish building "within twelve (12) months". **Standard tier** has no restrictions but needs a separate request with a screen recording ([Increasing Access](https://learn.microsoft.com/en-us/linkedin/marketing/increasing-access)). This script makes **1 call per run**.
- **Tokens:** access tokens last **60 days**. Refresh tokens (365 days) are offered to approved Marketing partners; after that a Page admin must click Allow again ([Refresh tokens](https://learn.microsoft.com/en-us/linkedin/shared/authentication/programmatic-refresh-tokens)). Changing scopes invalidates earlier tokens.
- **API version:** every call needs `Linkedin-Version`. Versions are supported for at least one year; the script defaults to `202611` (latest on 29 Nov 2026) ([Versioning](https://learn.microsoft.com/en-us/linkedin/marketing/versioning)).

### The prepared script
- File: `scripts/linkedin-company-posts.mjs` (Node.js 18+, no packages). Template: `.env.example`.
- Settings come **only** from environment variables: `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_ORGANIZATION_URN` (like `urn:li:organization:12345678`), optional `LINKEDIN_API_VERSION`.
- Missing or malformed settings → it stops with a message (exit code 2) and **writes nothing**.
- Any API, network or data error → stops (exit code 1) and **writes nothing**, so the last good LinkedIn data is never lost.
- On success it updates **only the Company Page tracker** (`id: "rippletalks-company"`, or `kind: "company"`, or a `/company/` link) inside `sections.linkedin.trackers`: max 5 original, public posts by the Page; reshares and ad-only posts skipped; `accessMode: "official_api"`. It **never replaces or clears Ricardo's tracker** (checked byte-for-byte before writing). If there is no Company Page tracker it stops (exit code 2) and writes nothing. It then recalculates the section heading carefully: `live` if any tracker is live (otherwise the old status stays), the most recent tracker dates, and one sentence per tracker. Section-level `items` stay `[]`.
- Old files without `trackers` still work: there it replaces the whole `sections.linkedin`, as before.
- All other sections, `notes` and `generatedAt` stay byte-for-byte the same. It does **not** write `data/history/`. The future daily updater does that (and sets `generatedAt`, and marks the section `unavailable` after a failure as in section 8).

### How to turn it on (later, only after approval)
1. On the machine that runs the daily update (never in the browser or Netlify site files): `cp .env.example .env` and fill in the values. `.env` is blocked by `.gitignore`.
2. Test without writing: `node --env-file=.env scripts/linkedin-company-posts.mjs --dry-run`
3. Real run: `node --env-file=.env scripts/linkedin-company-posts.mjs`, then follow the archive rule (section 3b) and commit.
4. Update the note in `index.html` ("A script for this is prepared but switched off") and section 7 here.
5. The GitHub repository and the daily routine now exist. This still needs the Netlify site (not connected yet), plus a safe place for the token. Do not turn this script on unless LinkedIn has approved the app and you have explicitly decided to use it. LinkedIn’s Restricted Uses include “No Social Feeds,” which likely covers showing the Page’s posts on this dashboard.

### How to turn it off
Delete the token from `.env` (or the updater's secret settings) and stop running the script. To withdraw access fully, the person who clicked **Allow** can revoke the app's permission on LinkedIn (LinkedIn's OAuth docs describe a grant being "manually revoked by the member"). The page keeps showing the last saved data; switch `accessMode` back to `"manual"` when posts are recorded by hand again.

---

## 8. The data file format (`data/dashboard.json`)

Times are stored in **ISO-8601 UTC** (ending in `Z`) and displayed in **Bogotá time (COT, UTC−5)**.

**Top level**

| Field | Meaning |
|---|---|
| `schemaVersion` | Format version (currently `2`; files with `1` still open, and their missing sections show "Not in this briefing"). |
| `generatedAt` | When the file was last written. |
| `updatedBy` | Who wrote it: `grok-bot-routine` (daily routine), `grok-bot-manual` (Grok Bot, run by hand on request) or `manual` (a person). |
| `dataMode` | `live` for this file (`demo` only in `demo.json`). |
| `sections` | `trending`, `ycombinator`, `founders`, `linkedin`, and since 30 Nov 2026 `brief`, `radar`, `contentIdeas`. |

**Every section**

| Field | Meaning |
|---|---|
| `status` | `live`, `unavailable`, `awaiting_first_update` (or `demo` in the demo file). |
| `statusReason` | A sentence explaining the status, shown on the page. |
| `lastSuccessfulUpdate` | When real data was last retrieved successfully (`null` = never). |
| `lastAttemptAt` | When the last update was attempted, successful or not. |
| `source` | Where the data comes from (`name`, `method`, `url`). |
| `items` | The list of items (at most 5 are shown). |

**Item fields per section**

- **trending:** `id`, `headline`, `summary`, `founders` [`name`, `xHandle`, `xProfileUrl`, `verificationNote`], `whyRelevant`, `sources` [`label`, `url`, `type`, `publishedAt`], `publishedAt`.
- **ycombinator:** `id`, `sourceType` (`x` or `blog`), `text`, `summary`, `url`, `publishedAt`, `metrics` {`likeCount`, `repostCount`, `replyCount`, `quoteCount`, optional `impressionCount` and `bookmarkCount`}. These are the public counts at the moment of collection. A metric set to `null` is shown as **Unavailable**, never as 0. Items with `sourceType: "blog"` (from the [YC blog RSS feed](https://www.ycombinator.com/blog/feed)) are clearly labelled **"YC blog post · not an X post"**.
- **founders:** `id`, `fullName`, `role`, `company`, `industry`, `recentNews`, `whyInteresting`, `suggestedTopic`, `profileUrl`, `profileUrlType` (`linkedin`, `website` or `unavailable`), `sources` [`label`, `url`, `publishedAt`], `priority` (`high`, `medium`, `low`), `priorityReason`, `availabilityNote`. The page always adds the label **"Not contacted · availability not confirmed"**, and priority is always labelled as a recommendation.
- **linkedin** (current format, since 29 Nov 2026): the section has `status`, `statusReason`, `lastSuccessfulUpdate`, `lastAttemptAt`, `source`, `items: []` and a **`trackers`** list. Section-level `items` stay empty; posts live only inside trackers, so nothing is shown twice. The page derives the section heading from the trackers: **Live** if any tracker is live, and the most recent tracker dates.
  - Each **tracker**: `id` (`ricardo-garcia-amaya`, `rippletalks-company`), `kind` (`person` or `company`), `profileUrl`, `profileName`, `profileRole` (for Ricardo: the headline shown on his profile), optional `profileLocation` and `profileDetailsNote` (where the headline/location came from), `status`, `statusReason`, `lastSuccessfulUpdate`, `lastAttemptAt`, `accessMode` (`manual`, or `official_api` when written by the prepared script in section 7b, Company Page only), `accessExplanation`, `source`, `previousSuccessfulPostIds` (that tracker's ids at its previous successful update, `null` if none), `newPostsSinceLastSuccessfulUpdate`, `items` (max 5).
  - Each **post** (item): `id`, `url`, `publishedAt`, `text` (**the actual post wording**, shown on the card with its line breaks), `summary` (`null`; never shown when `text` exists), `metrics` {`reactionCount`, `commentCount`, `repostCount`}. Ricardo's 29 Nov posts also keep `relativeAgeOnScreenshot` and `editedBadgeOnScreenshot` (recording notes, not shown).
  - **Older files** (such as `data/history/2026-11-29.json`) have no `trackers`; the profile fields and `items` sit directly in the section, and the page shows them as one tracker.
- **brief** (no `items`): `headline`, `summary`, `insights`, `trends`, `opportunities` and `actions` (exactly 3). Each point is {`text`, `refs` [`label`, `href`]}; actions also have `title`. An `href` is either an in-page link to a card (`#radar-…`, `#trending-…`, `#founder-…`, `#idea-…`) or a source URL. Optional `basisNote`.
- **radar:** `categories` [`id`, `label`, `note`] and `items` (not limited to 5). Item: `id`, `category` (`funding`, `founders`, `exits`, `trends`, `partnerships`, `eventTopics`), `title`, `summary`, `whyRelevant`, `themes` (short tags used by History), `company`, `amount`, `stage`, `investors`, `valuation`, `announcedAt`, `sources`. Unknown values are `null`. Items in `founders` also have a `founder` object {`id`, `name`, `role`, `company`, `background`, `achievement`, `inviteHook`, `suggestedTopic`, `profileUrl`, `sources`}; `id` must stay the same across days. Partnership items are ideas only.
- **contentIdeas:** `items` [`id`, `title`, `angle`, `whyRelevant`, `themes`, `sources`, `draftPost`]. Drafts are suggestions to edit, never posted automatically.
- **Outreach data is never stored in these files.** The tracker lives only in the browser (`localStorage` key `rippletalks:outreach:v1`). Use **Export backup** / **Import backup** (a JSON file) to keep a copy or move it to another browser; clearing browser data deletes it.

### Rules for whoever updates the file (people or the Grok routine)
- **Never invent** posts, people, numbers, news or links. If something cannot be verified, leave it `null` (shown as Unavailable).
- **If an update fails:** keep the old `items` and `lastSuccessfulUpdate`, set `status` to `unavailable`, write a `statusReason`, and update `lastAttemptAt`.
- **If it succeeds:** replace `items`, set `status` to `live`, and set both `lastSuccessfulUpdate` and `lastAttemptAt` to now.
- **After writing a new `dashboard.json`:** save the day's archive copy and update `data/history/index.json` (see section 3b).
- Never put demo content in `dashboard.json`.
- For `brief`, `radar` and `contentIdeas`: use only verified, linked sources; keep founder `id`s stable; add `themes` tags; never include outreach notes or contact details.

---

## 9. Maintenance and costs

- **GitHub:** free.
- **Netlify Free plan:** $0 for this site, with a hard usage limit instead of surprise charges.
- **X (Twitter) data:** collected by the Grok Bot routine using its authorised X access. We are **not** using the paid **official X API** (pay-per-use, roughly **$0.005 per post read**, and credits must be bought in advance). It will only be considered if you explicitly agree later.
- **LinkedIn:** manual, free (see section 7). The official Community Management API is prepared but not active; LinkedIn charges no fee today but may in the future (section 7b).
- **Refresh button:** downloads the latest `data/dashboard.json` again. It does not collect new posts from X. That happens in the daily routine.
- **Caching:** `netlify.toml` tells browsers to always re-check the HTML and JSON files, so a new daily update appears immediately.
- **Security:** no API keys or passwords anywhere in this project. If a secret is ever needed, it goes into Netlify's **Environment variables** settings, never into the code. `.gitignore` blocks `.env` files from being uploaded.

### Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| Every section says "Could not load the dashboard data" when opened locally | You opened `index.html` by double-clicking. Use a local server (section 5). |
| The page shows an error after editing the JSON | The JSON has a typo (often a missing comma or quote). Validate it with `python3 -m json.tool data/dashboard.json`. |
| A section says "Status unknown" | Its `status` is missing or misspelled. |
| A past day says "No briefing was saved" | That date has no file in `data/history/`, or it is missing from `data/history/index.json`. This is expected for days when no update ran. |
| An update doesn't appear online | Check that the commit reached GitHub and the Netlify deploy finished (Netlify → **Deploys**), then click **Refresh**. |
