#!/usr/bin/env node
/*
 * linkedin-company-posts.mjs
 * ---------------------------------------------------------------------------
 * PREPARED, NOT ACTIVE.
 *
 * What this script does (in plain language):
 *   1. Reads three settings from environment variables (never from a file in
 *      the repo, never from the browser):
 *        LINKEDIN_ACCESS_TOKEN       - the OAuth token a RippleTalks Page admin
 *                                      creates by clicking "Allow" on LinkedIn.
 *        LINKEDIN_ORGANIZATION_URN   - the Company Page id, like
 *                                      urn:li:organization:12345678
 *        LINKEDIN_API_VERSION        - optional, YYYYMM (default below).
 *   2. Asks LinkedIn's official Posts API for the Company Page's latest posts:
 *        GET https://api.linkedin.com/rest/posts?author={URN}&q=author
 *      Docs: https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api
 *   3. Keeps at most 5 ORIGINAL, PUBLISHED, PUBLIC posts by the Page
 *      (reshares and ad-only "dark" posts are skipped).
 *   4. Updates ONLY the LinkedIn data in data/dashboard.json:
 *      - New files (sections.linkedin.trackers is a list): ONLY the Company Page
 *        tracker is replaced. Ricardo's personal-profile tracker (and any other
 *        tracker) is left byte-for-byte as it was. The section heading fields are
 *        then recalculated in a careful way (see updateSectionFromTrackers).
 *      - Old files (no trackers list): the whole sections.linkedin is replaced,
 *        as before.
 *      Every other section, generatedAt, notes, and the history archive stay
 *      exactly as they were. The future daily updater is responsible for
 *      generatedAt and for data/history/ (see README).
 *
 * Safety rules built in:
 *   - Missing or malformed settings  -> clear message, exit code 2, NOTHING written.
 *   - Any network / HTTP / data error -> clear message, exit code 1, NOTHING written.
 *     (So a failure can never wipe out the last good LinkedIn data.)
 *   - The token is never printed.
 *   - Post links are only built where LinkedIn's docs show how (see buildPostUrl).
 *   - Engagement numbers are NOT requested. The Posts API does not return
 *     them, and the endpoints that do need extra permissions. They stay null,
 *     which the page shows as "Unavailable".
 *
 * How to run (only after LinkedIn has approved the app and a Page admin has
 * authorised it - see README section "LinkedIn Community Management API"):
 *     node --env-file=.env scripts/linkedin-company-posts.mjs --dry-run
 *     node --env-file=.env scripts/linkedin-company-posts.mjs
 *
 * Extra options (used for testing; you normally do not need them):
 *     --dry-run          Show what would be written, write nothing.
 *     --data <path>      Use a different dashboard.json (for tests on a copy).
 *     --fixture <path>   Read a saved API response from a file instead of
 *                        calling LinkedIn (no token needed). For tests only.
 *
 * Requires Node.js 18 or newer (for the built-in fetch). No packages needed.
 */

import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ----- 1. Fixed settings ----------------------------------------------------

// Latest Marketing API version listed on
// https://learn.microsoft.com/en-us/linkedin/marketing/versioning (checked 29 Nov 2026).
// Each version is supported for at least one year; override with LINKEDIN_API_VERSION.
const DEFAULT_API_VERSION = '202611';
const API_BASE = 'https://api.linkedin.com/rest/posts';
const MAX_ITEMS = 5;          // the dashboard shows at most 5 posts
const FETCH_COUNT = 20;       // ask for a few extra, because reshares are skipped
const TIMEOUT_MS = 20000;     // give up after 20 seconds

const here = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_FILE = path.join(here, '..', 'data', 'dashboard.json');

// ----- 2. Small helpers -----------------------------------------------------

/** Print a message and stop. Exit code 2 = setup problem, 1 = run problem. */
function stop(message, code = 1) {
  console.error(`\n[linkedin] STOPPED: ${message}`);
  console.error('[linkedin] Nothing was written. data/dashboard.json is unchanged.\n');
  process.exit(code);
}

/** Read "--name value" style options from the command line. */
function readArgs(argv) {
  const args = { dryRun: false, data: DEFAULT_DATA_FILE, fixture: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--data') args.data = path.resolve(argv[++i] || '');
    else if (a === '--fixture') args.fixture = path.resolve(argv[++i] || '');
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node --env-file=.env scripts/linkedin-company-posts.mjs [--dry-run] [--data file] [--fixture file]');
      process.exit(0);
    } else stop(`Unknown option "${a}". Use --help to see the options.`, 2);
  }
  return args;
}

/** Check the environment variables. Returns clean values or stops. */
function readSettings({ needToken }) {
  const token = (process.env.LINKEDIN_ACCESS_TOKEN || '').trim();
  const urn = (process.env.LINKEDIN_ORGANIZATION_URN || '').trim();
  const version = (process.env.LINKEDIN_API_VERSION || '').trim() || DEFAULT_API_VERSION;

  const missing = [];
  if (needToken && !token) missing.push('LINKEDIN_ACCESS_TOKEN');
  if (!urn) missing.push('LINKEDIN_ORGANIZATION_URN');
  if (missing.length) {
    stop(`Missing environment variable(s): ${missing.join(', ')}.\n` +
      '           The LinkedIn integration is prepared but not active. See README,\n' +
      '           section "LinkedIn Community Management API (prepared, not active)".', 2);
  }
  // Organization URNs look like urn:li:organization:{number} (Organization Lookup docs).
  if (!/^urn:li:organization:\d+$/.test(urn)) {
    stop('LINKEDIN_ORGANIZATION_URN must look like urn:li:organization:12345678 (numbers only after the last colon).', 2);
  }
  if (!/^\d{6}$/.test(version)) {
    stop('LINKEDIN_API_VERSION must be six digits in YYYYMM form, for example 202611.', 2);
  }
  return { token, urn, version };
}

/** Milliseconds-since-1970 (what LinkedIn returns) -> ISO text in UTC, or null. */
function toIsoUtc(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return null;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Turn LinkedIn's "little text format" commentary into plain text.
 * Mentions look like @[Name](urn:li:organization:123); we keep just the name.
 * Reserved characters are escaped with a backslash; we remove the backslash.
 */
function plainText(commentary) {
  if (typeof commentary !== 'string') return null;
  const text = commentary
    .replace(/@\[([^\]]*)\]\((urn:li:[^)]+)\)/g, '$1')
    .replace(/\\([\\|{}@[\]()<>#*_~])/g, '$1')
    .trim();
  return text.length ? text : null;
}

/**
 * Build a link to the post ONLY where LinkedIn's docs show the format:
 *   https://www.linkedin.com/feed/update/urn:li:ugcPost:{id}
 * Sources:
 *   - Posts API docs ("an authorized member can view the post using the
 *     follow URL structure: https://www.linkedin.com/feed/update/urn:li:ugcPost:/")
 *     https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api
 *   - Live Events docs ("Append the header value to https://linkedin.com/feed/update/")
 *     https://learn.microsoft.com/en-us/linkedin/consumer/integrations/live-video/
 * The official docs do not show a link format for urn:li:share ids, so for
 * those we return null and the page says "Link unavailable". We never guess.
 */
function buildPostUrl(postUrn) {
  if (typeof postUrn === 'string' && /^urn:li:ugcPost:\d+$/.test(postUrn)) {
    return `https://www.linkedin.com/feed/update/${postUrn}`;
  }
  return null;
}

// ----- 3. Talk to LinkedIn --------------------------------------------------

/** Call the Posts API "find posts by author" finder. Returns the parsed JSON. */
async function fetchPosts({ token, urn, version }) {
  const url = `${API_BASE}?author=${encodeURIComponent(urn)}&q=author&count=${FETCH_COUNT}&sortBy=CREATED`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response;
  try {
    response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,          // never printed
        'Linkedin-Version': version,               // required on every call
        'X-Restli-Protocol-Version': '2.0.0',      // required on every call
        'X-RestLi-Method': 'FINDER',               // as in LinkedIn's sample request
      },
    });
  } catch (err) {
    throw new Error(err && err.name === 'AbortError'
      ? `LinkedIn did not answer within ${TIMEOUT_MS / 1000} seconds.`
      : 'Network error: LinkedIn could not be reached.');
  } finally {
    clearTimeout(timer);
  }

  let body = null;
  try { body = await response.json(); } catch { body = null; }

  if (!response.ok) {
    // Short, human hints for the most common errors (from the Posts API error table).
    const hints = {
      401: 'The access token is missing, wrong or expired (tokens last 60 days). A Page admin must authorise again.',
      403: 'Permission problem: the token needs r_organization_social, and the person who clicked "Allow" needs an ADMINISTRATOR, CONTENT_ADMIN or DIRECT_SPONSORED_CONTENT_POSTER role on the Page.',
      404: 'LinkedIn could not find that organization. Check LINKEDIN_ORGANIZATION_URN.',
      429: 'Rate limit reached (Development tier: 500 calls per app per day). Try again tomorrow.',
    };
    // An old, sunset LINKEDIN_API_VERSION also causes an error; LinkedIn's message will say so.
    const detail = body && (body.message || body.code) ? ` LinkedIn said: ${body.code || ''} ${body.message || ''}`.trimEnd() : '';
    throw new Error(`LinkedIn returned HTTP ${response.status}. ${hints[response.status] || ''}${detail}`);
  }
  return body;
}

// ----- 4. Turn LinkedIn's answer into the dashboard's format ----------------

/**
 * Keep only original, published, public posts written by the Page itself,
 * newest first, at most 5. Exported so it can be unit-tested with a fake answer.
 */
export function selectPosts(apiBody, orgUrn) {
  if (!apiBody || !Array.isArray(apiBody.elements)) {
    throw new Error('LinkedIn\'s answer did not contain a list of posts ("elements").');
  }
  return apiBody.elements
    .filter((p) => p && typeof p === 'object')
    .filter((p) => p.author === orgUrn)                       // written by the Page
    .filter((p) => p.lifecycleState === 'PUBLISHED')          // not drafts
    .filter((p) => p.visibility === 'PUBLIC')                 // visible to everyone
    .filter((p) => !p.reshareContext)                         // not a reshare
    .filter((p) => !(p.adContext && p.adContext.isDsc === true)) // not an ad-only "dark" post
    .filter((p) => !(p.distribution && p.distribution.feedDistribution === 'NONE'))
    .filter((p) => typeof p.id === 'string' && p.id.startsWith('urn:li:'))
    .sort((a, b) => (b.publishedAt || b.createdAt || 0) - (a.publishedAt || a.createdAt || 0))
    .slice(0, MAX_ITEMS);
}

/** One LinkedIn post -> one dashboard item. Unknown values stay null. */
export function mapPost(p) {
  return {
    id: p.id,
    url: buildPostUrl(p.id),
    publishedAt: toIsoUtc(p.publishedAt) || toIsoUtc(p.createdAt),
    summary: null,              // we never write our own summary of the post
    text: plainText(p.commentary),
    metrics: { reactionCount: null, commentCount: null, repostCount: null },
  };
}

/** Build the new sections.linkedin from the old one plus fresh items. */
export function buildSection(oldSection, items, nowIso) {
  const old = oldSection && typeof oldSection === 'object' ? oldSection : {};
  // "Previous" ids only count if the old data came from a successful update.
  const previousIds = old.lastSuccessfulUpdate && Array.isArray(old.items)
    ? old.items.map((i) => String(i.id || i.url)).filter((v) => v && v !== 'undefined')
    : null;
  const newCount = Array.isArray(previousIds)
    ? items.filter((i) => !previousIds.includes(String(i.id))).length
    : null;

  return {
    status: 'live',
    statusReason: items.length
      ? `Latest ${items.length} original post(s) read from LinkedIn's Community Management API (Posts API).`
      : 'LinkedIn\'s Community Management API answered, but it returned no original public posts for this Page.',
    lastSuccessfulUpdate: nowIso,
    lastAttemptAt: nowIso,
    source: {
      name: 'LinkedIn Community Management API (Posts API)',
      method: 'Read server-side with an access token authorised by a RippleTalks Page admin. The browser never contacts LinkedIn.',
      url: old.profileUrl || (old.source && old.source.url) || null,
    },
    profileUrl: old.profileUrl ?? null,
    profileName: old.profileName ?? null,
    profileRole: old.profileRole ?? null,
    accessMode: 'official_api',
    accessExplanation: 'Posts are read from the RippleTalks Company Page through LinkedIn\'s official Community Management API. Only original, public posts by the Page are shown. Engagement numbers are not requested, so they show as Unavailable.',
    previousSuccessfulPostIds: previousIds,
    newPostsSinceLastSuccessfulUpdate: newCount,
    items,
  };
}

/** Find the Company Page tracker in a trackers list. Returns its index, or -1. */
export function findCompanyTracker(trackers) {
  const ok = (t) => t && typeof t === 'object';
  let i = trackers.findIndex((t) => ok(t) && t.id === 'rippletalks-company');
  if (i === -1) i = trackers.findIndex((t) => ok(t) && t.kind === 'company');
  if (i === -1) i = trackers.findIndex((t) => ok(t) && typeof t.profileUrl === 'string' && t.profileUrl.includes('/company/'));
  return i;
}

/** New Company Page tracker = old tracker's id/kind + the usual fresh section fields. */
export function buildCompanyTracker(oldTracker, items, nowIso) {
  return {
    id: oldTracker.id ?? 'rippletalks-company',
    kind: oldTracker.kind ?? 'company',
    ...buildSection(oldTracker, items, nowIso),
  };
}

/** The most recent of several ISO times, or null. */
function latestTime(values) {
  let best = null;
  for (const v of values) {
    const ms = Date.parse(v);
    if (!Number.isNaN(ms) && (best === null || ms > Date.parse(best))) best = v;
  }
  return best;
}

/**
 * Recalculate the section heading after a tracker changed. Careful rules:
 * - status: "live" if any tracker is live; otherwise the old section status stays.
 *   (So it can never mark the section "awaiting" while Ricardo's tracker is live.)
 * - lastSuccessfulUpdate / lastAttemptAt: the most recent value among the trackers.
 * - statusReason: one short sentence per tracker, built from its own data.
 * - items: untouched (stays [] - posts live inside trackers). Nothing else changes.
 */
export function updateSectionFromTrackers(section) {
  const trackers = section.trackers.filter((t) => t && typeof t === 'object');
  if (trackers.some((t) => t.status === 'live')) section.status = 'live';
  section.lastSuccessfulUpdate = latestTime(trackers.map((t) => t.lastSuccessfulUpdate)) ?? section.lastSuccessfulUpdate ?? null;
  section.lastAttemptAt = latestTime(trackers.map((t) => t.lastAttemptAt)) ?? section.lastAttemptAt ?? null;
  section.statusReason = trackers.map((t) => {
    const name = t.profileName || (t.kind === 'company' ? 'The Company Page' : 'The personal profile');
    const n = Array.isArray(t.items) ? t.items.length : 0;
    return t.status === 'live' ? `${name}: ${n} recorded post(s).` : `${name}: no posts recorded yet.`;
  }).join(' ');
  return section;
}

// ----- 5. Main --------------------------------------------------------------

async function main() {
  const args = readArgs(process.argv.slice(2));
  const settings = readSettings({ needToken: !args.fixture });

  // Read the current data file first. If it is broken we stop before calling LinkedIn.
  let raw;
  try { raw = await readFile(args.data, 'utf8'); } catch { stop(`Could not read ${args.data}.`, 2); }
  let data;
  try { data = JSON.parse(raw); } catch { stop(`${args.data} is not valid JSON.`, 2); }
  if (!data || typeof data !== 'object' || !data.sections || typeof data.sections !== 'object' || !('linkedin' in data.sections)) {
    stop(`${args.data} has no sections.linkedin to update.`, 2);
  }
  // Safety: we rewrite the file with 2-space JSON. Make sure that does not
  // change any other bytes. If the file was formatted differently, stop.
  if (JSON.stringify(data, null, 2) + '\n' !== raw) {
    stop('dashboard.json is not in the standard 2-space JSON format, so other sections might change. Fix the formatting first.', 2);
  }

  // Get the posts (from LinkedIn, or from a saved file during tests).
  let apiBody;
  try {
    apiBody = args.fixture ? JSON.parse(await readFile(args.fixture, 'utf8')) : await fetchPosts(settings);
  } catch (err) {
    stop(err && err.message ? err.message : 'Unknown error while reading posts.');
  }

  let items;
  try {
    items = selectPosts(apiBody, settings.urn).map(mapPost);
  } catch (err) {
    stop(err.message);
  }

  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const otherKeysBefore = Object.keys(data.sections).filter((k) => k !== 'linkedin')
    .map((k) => [k, JSON.stringify(data.sections[k])]);
  const topBefore = JSON.stringify({ ...data, sections: undefined });

  const linkedin = data.sections.linkedin;
  const hasTrackers = linkedin && Array.isArray(linkedin.trackers) && linkedin.trackers.length > 0;
  let companyIndex = -1;
  let trackersBefore = [];
  let linkedinExtrasBefore = '';
  if (hasTrackers) {
    // New layout: update ONLY the Company Page tracker.
    companyIndex = findCompanyTracker(linkedin.trackers);
    if (companyIndex === -1) {
      stop('sections.linkedin.trackers has no Company Page tracker (id "rippletalks-company", kind "company", or a /company/ link).', 2);
    }
    trackersBefore = linkedin.trackers.map((t) => JSON.stringify(t));
    linkedinExtrasBefore = JSON.stringify({ ...linkedin, trackers: undefined, status: undefined, statusReason: undefined,
      lastSuccessfulUpdate: undefined, lastAttemptAt: undefined });
    linkedin.trackers[companyIndex] = buildCompanyTracker(linkedin.trackers[companyIndex], items, nowIso);
    updateSectionFromTrackers(linkedin);
  } else {
    // Old layout (no trackers): replace the whole LinkedIn section, as before.
    data.sections.linkedin = buildSection(linkedin, items, nowIso);
  }

  // Double-check that every OTHER tracker, and the other LinkedIn fields, are untouched.
  if (hasTrackers) {
    trackersBefore.forEach((before, i) => {
      if (i !== companyIndex && JSON.stringify(linkedin.trackers[i]) !== before) stop(`Internal check failed: tracker ${i} changed.`);
    });
    const extrasAfter = JSON.stringify({ ...linkedin, trackers: undefined, status: undefined, statusReason: undefined,
      lastSuccessfulUpdate: undefined, lastAttemptAt: undefined });
    if (extrasAfter !== linkedinExtrasBefore) stop('Internal check failed: other LinkedIn section fields changed.');
  }

  // Double-check that nothing else changed before writing.
  for (const [k, before] of otherKeysBefore) {
    if (JSON.stringify(data.sections[k]) !== before) stop(`Internal check failed: section "${k}" changed.`);
  }
  if (JSON.stringify({ ...data, sections: undefined }) !== topBefore) stop('Internal check failed: top-level fields changed.');

  const output = JSON.stringify(data, null, 2) + '\n';
  console.log(`[linkedin] ${items.length} post(s) selected for ${settings.urn} (API version ${settings.version}).`);
  for (const i of items) console.log(`  - ${i.publishedAt || 'date unavailable'}  ${i.id}  ${i.url || '(link unavailable)'}`);

  if (args.dryRun) {
    console.log('[linkedin] Dry run: nothing written.');
    return;
  }

  // Write to a temporary file first, then rename it over the real file in one
  // step, so a crash half-way can never leave a broken dashboard.json.
  const tmp = `${args.data}.tmp-${process.pid}`;
  try {
    await writeFile(tmp, output, 'utf8');
    await rename(tmp, args.data);
  } catch (err) {
    try { await unlink(tmp); } catch { /* nothing to clean up */ }
    stop(`Could not write ${args.data}: ${err.message}`);
  }
  console.log(`[linkedin] Updated ${hasTrackers ? 'the Company Page tracker in' : ''} sections.linkedin in ${args.data}. Other trackers, generatedAt and history were NOT changed (the daily updater handles generatedAt and history).`);
}

// Only run main() when this file is started directly (not when a test imports it).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
