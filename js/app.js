/* =========================================================================
   RippleTalks – Founder & Tech Intelligence Dashboard
   app.js: everything the page DOES.

   How it works, in plain English:
   1. When the page opens, we download data/dashboard.json (the "live" data file).
   2. We check that the file looks right, then draw the four sections from it.
   3. If the download fails, we keep showing the last data that loaded
      successfully (kept in memory and in the browser's localStorage), and we
      show an error message.
   4. The "Demo layout" switch loads data/demo.json instead. That file contains
      only fictional examples, and every demo card is clearly labelled.

   Safety rules followed in this file:
   - The browser never talks to X or LinkedIn. It only reads our own JSON files.
   - Text from the data file is inserted with "textContent", never as raw HTML,
     so nothing in the data can inject code into the page.
   - Only http:// and https:// links are turned into clickable links.
   - Nothing is invented. Missing values are shown as "Unavailable".
   ========================================================================= */

'use strict';

/* ---------- 1. Settings ---------- */
const CONFIG = {
  liveDataUrl: 'data/dashboard.json',
  demoDataUrl: 'data/demo.json',
  historyIndexUrl: 'data/history/index.json', // list of saved days
  historyFolder: 'data/history/',             // one file per day: data/history/YYYY-MM-DD.json
  timeZone: 'America/Bogota',
  timeZoneLabel: 'COT, UTC-5',
  storageKey: 'rippletalks:lastGoodLivePayload:v1', // where the last good data is saved in the browser
  maxItems: 5,                                    // each section shows at most 5 items
};

/* The four sections, in the order they appear on the page. */
const SECTIONS = [
  { key: 'trending', number: '01', title: 'Trending Topics' },
  { key: 'ycombinator', number: '02', title: 'Y Combinator' },
  { key: 'founders', number: '03', title: 'Guest Founders' },
  { key: 'linkedin', number: '04', title: 'LinkedIn Tracker' },
];

/* What each "status" value in the JSON means on screen.
   Anything not in this list is treated as "unknown" (we never assume it is live). */
const STATUS_INFO = {
  live: { label: 'Live', tone: 'ok' },
  unavailable: { label: 'Unavailable', tone: 'warn' },
  awaiting_first_update: { label: 'Awaiting first update', tone: 'neutral' },
  demo: { label: 'Demonstration data', tone: 'demo' },
  unknown: { label: 'Status unknown', tone: 'error' },
};

/* ---------- 2. Page state (what the page currently knows) ---------- */
const state = {
  mode: 'live',            // 'live' or 'demo'
  lastGoodLive: null,      // last live payload that loaded and passed checks
  lastGoodLoadedAt: null,  // when that happened (ISO string)
  lastCheckAt: null,       // when we last tried to load (ISO string)
  isLoading: false,
  view: { kind: 'latest' }, // which briefing is shown: Latest, or one saved day
  loadToken: 0,             // increases on every view change (see section 5)
  latestDate: null,         // Bogotá calendar date of the latest briefing
  history: { days: [], loaded: false, error: null }, // saved days from data/history/index.json
  dayCache: {},             // saved days already downloaded (memory only, never localStorage)
};

/* Shortcut to find elements on the page. */
const $ = (selector) => document.querySelector(selector);

/* ---------- 3. Small helper functions ---------- */

/**
 * Create an HTML element in one line.
 * el('p', { className: 'x' }, 'Hello') -> <p class="x">Hello</p>
 * Strings are added as plain text (safe). null/undefined/false children are skipped.
 */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (name === 'className') node.className = value;
    else if (name === 'dataset') Object.assign(node.dataset, value);
    else node.setAttribute(name, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** True if the value is a non-empty string. */
function hasText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/** Returns the URL only if it is a normal web link (http/https). Otherwise null. */
function safeUrl(value) {
  if (!hasText(value)) return null;
  try {
    const url = new URL(value, window.location.href);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** A link that opens in a new tab, or the word "Unavailable" if the URL is missing/unsafe. */
function externalLink(url, text, className) {
  const href = safeUrl(url);
  if (!href) return unavailableText();
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer', className }, text || href);
}

function unavailableText(text = 'Unavailable') {
  return el('span', { className: 'unavailable' }, text);
}

/**
 * Format an ISO-8601 date for display in Bogotá time.
 * - Full timestamps ("2026-11-29T20:00:00Z") -> "Nov 29, 2026, 3:00 PM (COT, UTC-5)"
 * - Date-only values ("2026-11-29") are shown as that calendar day, without time-zone shifting.
 */
function formatDate(iso, { exampleDate = false } = {}) {
  if (!hasText(iso)) return null;
  const suffix = exampleDate ? ' · example date' : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    const day = new Date(Date.UTC(y, m - 1, d));
    return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(day) + suffix;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const text = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZone: CONFIG.timeZone,
  }).format(date);
  return `${text} (${CONFIG.timeZoneLabel})${suffix}`;
}

/** Date as a text node, or "Unavailable"/"Never" when missing. */
function dateOrUnavailable(iso, options = {}, missingText = 'Unavailable') {
  const text = formatDate(iso, options);
  return text ? document.createTextNode(text) : unavailableText(missingText);
}

/** The calendar date (YYYY-MM-DD) of a timestamp, in Bogotá time. */
function bogotaDate(iso) {
  if (!hasText(iso)) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  // The "en-CA" format happens to be YYYY-MM-DD, which is what we need.
  return new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** True only for a real calendar date written as YYYY-MM-DD (so "2026-02-31" is rejected). */
function isValidDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** "2026-11-29" -> "29 Nov 2026" */
function formatDay(value) {
  if (!isValidDay(value)) return String(value);
  const [y, m, d] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d)));
}

/** Format an engagement number. null/undefined -> "Unavailable" (never a made-up 0). */
function formatMetric(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return new Intl.NumberFormat('en-US').format(value);
}

/** A coloured status badge. */
function statusBadge(status) {
  const info = STATUS_INFO[status] || STATUS_INFO.unknown;
  return el('span', { className: `badge tone-${info.tone}` }, info.label);
}

/** A labelled field: small grey label above the value. */
function field(label, value) {
  const valueNode = value instanceof Node ? value
    : hasText(value) ? document.createTextNode(value)
    : unavailableText();
  return el('div', { className: 'field' },
    el('span', { className: 'field-label' }, label),
    el('div', { className: 'field-value' }, valueNode));
}

/* ---------- 4. Reading and checking the data ---------- */

/** Download a JSON file. "?t=..." makes sure we get a fresh copy, not a cached one. */
async function fetchJson(url) {
  let response;
  try {
    response = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
  } catch {
    throw new Error('Network error: the data file could not be reached.');
  }
  if (!response.ok) throw new Error(`The server answered ${response.status} ${response.statusText || ''}`.trim() + '.');
  try {
    return await response.json();
  } catch {
    throw new Error('The data file is not valid JSON.');
  }
}

/** Basic check that the data file has the shape we expect. */
function validatePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('The data file is empty or has an unexpected format.');
  }
  if (!payload.sections || typeof payload.sections !== 'object') {
    throw new Error('The data file has no "sections" object.');
  }
  return payload;
}

/**
 * Turn one raw section from the JSON into a clean, predictable object.
 * - Unknown or missing status -> "unknown" (we do not trust a missing flag).
 * - Anything shown from the demo file is ALWAYS labelled as demo.
 * - Demo-labelled content found in the live file is also labelled as demo.
 */
function normalizeSection(raw, { fromDemoFile, payloadMode, missingReason }) {
  const section = raw && typeof raw === 'object' ? raw : {};
  let status = Object.prototype.hasOwnProperty.call(STATUS_INFO, section.status) ? section.status : 'unknown';
  if (status === 'unknown' && !raw) status = 'unavailable';
  const isDemo = fromDemoFile || payloadMode === 'demo' || status === 'demo';
  if (isDemo) status = 'demo';
  const items = Array.isArray(section.items) ? section.items.filter((i) => i && typeof i === 'object').slice(0, CONFIG.maxItems) : [];

  // LinkedIn can follow several pages/profiles. Each one is a "tracker" with its own
  // status, dates and posts. Old files (and the 29 Nov archive) have no trackers;
  // then we keep the single-tracker behaviour below.
  const trackers = normalizeTrackers(section.trackers, { isDemo });
  if (trackers) {
    // Combined rule for the section heading (documented here on purpose):
    // - status: "demo" for demo data; otherwise "live" if ANY tracker is live;
    //   otherwise the first non-awaiting problem (unavailable/unknown); otherwise awaiting.
    //   Each tracker still shows its own badge, so an awaiting tracker is never hidden.
    // - lastSuccessfulUpdate / lastAttemptAt: the most recent value among the trackers.
    // - items: [] at section level, so posts are only ever drawn inside their tracker.
    const statuses = trackers.map((t) => t.status);
    const combined = isDemo ? 'demo'
      : statuses.includes('live') ? 'live'
      : statuses.find((st) => st === 'unavailable' || st === 'unknown') || 'awaiting_first_update';
    return {
      raw: section,
      status: combined,
      isDemo,
      statusReason: hasText(section.statusReason) ? section.statusReason : null,
      lastSuccessfulUpdate: latestTime(trackers.map((t) => t.lastSuccessfulUpdate)),
      lastAttemptAt: latestTime(trackers.map((t) => t.lastAttemptAt)),
      source: section.source && typeof section.source === 'object' ? section.source : null,
      items: [],
      trackers,
    };
  }

  return {
    raw: section,
    status,
    isDemo,
    statusReason: hasText(section.statusReason) ? section.statusReason
      : !raw ? (missingReason || 'This section is missing from the data file.')
      : status === 'unknown' ? 'The data file does not say whether this information is live, so it is not treated as live.'
      : null,
    lastSuccessfulUpdate: section.lastSuccessfulUpdate || null,
    lastAttemptAt: section.lastAttemptAt || null,
    source: section.source && typeof section.source === 'object' ? section.source : null,
    items,
    trackers: null,
  };
}

/**
 * Clean up a "trackers" list. Returns null when there is no usable list,
 * so callers fall back to the old single-tracker layout.
 * Each tracker gets the same shape as a section (raw, status, items...).
 */
function normalizeTrackers(list, { isDemo }) {
  if (!Array.isArray(list)) return null;
  const objects = list.filter((t) => t && typeof t === 'object');
  if (!objects.length) return null;
  return objects.map((t) => {
    let status = Object.prototype.hasOwnProperty.call(STATUS_INFO, t.status) ? t.status : 'unknown';
    if (isDemo) status = 'demo';
    return {
      raw: t,
      status,
      isDemo,
      statusReason: hasText(t.statusReason) ? t.statusReason
        : status === 'unknown' ? 'The data file does not say whether this tracker is live, so it is not treated as live.' : null,
      lastSuccessfulUpdate: t.lastSuccessfulUpdate || null,
      lastAttemptAt: t.lastAttemptAt || null,
      source: t.source && typeof t.source === 'object' ? t.source : null,
      items: Array.isArray(t.items) ? t.items.filter((i) => i && typeof i === 'object').slice(0, CONFIG.maxItems) : [],
    };
  });
}

/** The most recent of several ISO times (ignores missing or broken ones). */
function latestTime(values) {
  let best = null;
  for (const v of values) {
    const ms = Date.parse(v);
    if (!Number.isNaN(ms) && (best === null || ms > Date.parse(best))) best = v;
  }
  return best;
}

/** A short name for a tracker, for headings and the overview card. */
function trackerLabel(t) {
  if (hasText(t.raw.profileName)) return t.raw.profileName;
  return isCompanyUrl(t.raw.profileUrl) || t.raw.kind === 'company' ? 'Company Page' : 'Personal profile';
}

/** True when a LinkedIn link points to a Company Page (…/company/…). */
function isCompanyUrl(url) {
  return hasText(url) && String(url).includes('/company/');
}

/* ---------- 5. Loading the data ---------- */

/*
  Which briefing is on screen ("the view"):
  - { kind: 'latest' }               -> data/dashboard.json (the newest briefing)
  - { kind: 'day', date: 'YYYY-MM-DD' } -> data/history/YYYY-MM-DD.json (a saved past day)
  Every time the view changes we increase state.loadToken. A download that finishes
  after the user has already moved on sees an old token and is ignored, so a slow
  file can never paint the wrong day on screen.
*/
function isCurrent(token) {
  return token === state.loadToken;
}

/** Load the live data file (used on page open and by the Refresh button). */
async function loadLive({ userAction = false, quiet = false } = {}) {
  // quiet: only learn the latest date in the background (used when the page opens on a saved day).
  const token = state.loadToken;
  if (!quiet) {
    setLoading(true, { showSkeletons: !state.lastGoodLive });
    state.lastCheckAt = new Date().toISOString();
  }
  try {
    const payload = validatePayload(await fetchJson(CONFIG.liveDataUrl));
    // This is the real latest file, so it is safe to remember it as "last good Latest".
    state.lastGoodLive = payload;
    state.lastGoodLoadedAt = new Date().toISOString();
    state.latestDate = bogotaDate(payload.generatedAt);
    saveLastGood(payload, state.lastGoodLoadedAt);
    if (quiet) return;
    if (!isCurrent(token) || state.mode !== 'live' || state.view.kind !== 'latest') return;
    hideNotice();
    render(payload, { fromDemoFile: false });
    if (userAction) announce('Dashboard data refreshed.');
  } catch (error) {
    if (quiet || !isCurrent(token) || state.mode !== 'live' || state.view.kind !== 'latest') return;
    handleLiveError(error);
  } finally {
    if (!quiet && isCurrent(token)) setLoading(false);
    updateDayBar();
  }
}

/** When the live file cannot be loaded: keep the last good data on screen if we have any. */
function handleLiveError(error) {
  if (!state.lastGoodLive) {
    const saved = readLastGood();
    if (saved) {
      state.lastGoodLive = saved.payload;
      state.lastGoodLoadedAt = saved.loadedAt;
      state.latestDate = bogotaDate(saved.payload.generatedAt);
    }
  }
  const reason = error && error.message ? error.message : 'Unknown error.';
  if (state.lastGoodLive) {
    render(state.lastGoodLive, { fromDemoFile: false });
    showNotice('error', 'Could not load the latest data.',
      `${reason} Showing the last data that loaded successfully (loaded ${formatDate(state.lastGoodLoadedAt) || 'earlier'}). Each section still shows its own last successful update time.`);
  } else {
    renderNoData();
    showNotice('error', 'Could not load the dashboard data.',
      `${reason} No previously loaded data is available on this device, so every section is shown as unavailable.`);
  }
  announce('Could not load the latest data.');
}

/** Load the fictional demonstration file. */
async function loadDemo() {
  const token = state.loadToken;
  setLoading(true, { showSkeletons: true });
  try {
    const payload = validatePayload(await fetchJson(CONFIG.demoDataUrl));
    if (!isCurrent(token) || state.mode !== 'demo') return;
    hideNotice();
    render(payload, { fromDemoFile: true });
    announce('Demonstration layout shown. All content is fictional.');
  } catch (error) {
    if (!isCurrent(token) || state.mode !== 'demo') return;
    renderNoData({ demo: true });
    showNotice('error', 'Could not load the demonstration file.', error.message);
  } finally {
    if (isCurrent(token)) setLoading(false);
  }
}

/* ----- Day archive: data/history/index.json and data/history/YYYY-MM-DD.json ----- */

/**
 * Load the list of saved days. Only entries that look correct are kept:
 * a real calendar date, and a file name that is exactly "<date>.json".
 * (That also stops a broken index from pointing the page at some other file.)
 */
async function loadIndex() {
  try {
    const index = await fetchJson(CONFIG.historyIndexUrl);
    if (!index || !Array.isArray(index.days)) throw new Error('The archive list has an unexpected format.');
    const days = index.days
      .filter((d) => d && isValidDay(d.date) && d.file === `${d.date}.json`)
      .map((d) => ({ date: d.date, generatedAt: hasText(d.generatedAt) ? d.generatedAt : null }));
    const unique = [...new Map(days.map((d) => [d.date, d])).values()];
    unique.sort((a, b) => a.date.localeCompare(b.date)); // oldest first
    state.history = { days: unique, loaded: true, error: null };
  } catch (error) {
    // Keep the list we already had (if any), and remember the problem.
    state.history = { ...state.history, error: error.message || 'Unknown error.' };
  }
  updateDayBar();
  if (typeof onHistoryIndexUpdated === 'function') onHistoryIndexUpdated();
}

function isSavedDay(date) {
  return state.history.days.some((d) => d.date === date);
}

/** Load one saved day. Never shows another day's data in its place. */
async function loadDay(date, { userAction = false } = {}) {
  const token = state.loadToken;
  if (!isValidDay(date)) {
    renderEmptyDay(date, { invalid: true });
    return;
  }
  if (!state.history.loaded) await loadIndex();
  if (!isCurrent(token)) return;
  if (!state.history.loaded) {
    renderEmptyDay(date, { error: `The list of saved days could not be loaded (${state.history.error}).` });
    return;
  }
  if (!isSavedDay(date)) {
    renderEmptyDay(date);
    return;
  }

  setLoading(true, { showSkeletons: !state.dayCache[date] });
  state.lastCheckAt = new Date().toISOString();
  try {
    const payload = validatePayload(await fetchJson(`${CONFIG.historyFolder}${date}.json`));
    // Kept in memory only. It is NEVER written to the "last good Latest" storage.
    state.dayCache[date] = payload;
    if (!isCurrent(token) || state.mode !== 'live') return;
    hideNotice();
    render(payload, { fromDemoFile: false, archiveDate: date });
    announce(userAction ? `Briefing for ${formatDay(date)} refreshed.` : `Showing the briefing saved on ${formatDay(date)}.`);
  } catch (error) {
    if (!isCurrent(token) || state.mode !== 'live') return;
    const reason = error && error.message ? error.message : 'Unknown error.';
    if (state.dayCache[date]) {
      render(state.dayCache[date], { fromDemoFile: false, archiveDate: date });
      showNotice('error', `Could not reload the briefing for ${formatDay(date)}.`,
        `${reason} Showing the copy of that day's briefing that loaded earlier in this session.`);
    } else {
      renderEmptyDay(date, { error: `The saved briefing for this day could not be loaded (${reason}). Nothing is shown in its place.` });
    }
  } finally {
    if (isCurrent(token)) setLoading(false);
  }
}

/**
 * Switch to a view. history: 'push' adds a browser history entry (Back button works),
 * 'replace' just updates the address bar, 'none' leaves it alone.
 */
function showView(view, { history = 'push', userAction = false } = {}) {
  state.loadToken += 1;
  state.view = view;
  if (history !== 'none') writeDayToUrl(view.kind === 'day' ? view.date : null, history);
  updateDayBar();
  if (view.kind === 'latest') {
    if (state.lastGoodLive && !userAction) {
      // Show the copy we already have straight away, then check for a newer one.
      hideNotice();
      render(state.lastGoodLive, { fromDemoFile: false });
    }
    loadLive({ userAction });
  } else {
    loadDay(view.date, { userAction });
  }
}

/* Reading and writing ?day=YYYY-MM-DD in the address bar (so a day can be shared). */
function readDayFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.has('day') && params.get('day') !== '' ? params.get('day') : null;
}

function writeDayToUrl(date, mode = 'push') {
  const url = new URL(window.location.href);
  if (date) url.searchParams.set('day', date);
  else url.searchParams.delete('day');
  if (url.href === window.location.href) return;
  if (mode === 'replace') window.history.replaceState({}, '', url);
  else window.history.pushState({}, '', url);
}

/* Save / read the last good live payload in the browser (localStorage). */
function saveLastGood(payload, loadedAt) {
  try {
    localStorage.setItem(CONFIG.storageKey, JSON.stringify({ loadedAt, payload }));
  } catch { /* storage may be full or blocked; the in-memory copy still works */ }
}

function readLastGood() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG.storageKey));
    if (saved && saved.payload) {
      validatePayload(saved.payload);
      return saved;
    }
  } catch { /* ignore broken saved data */ }
  return null;
}

/* ---------- 6. Drawing the page ---------- */

/** Draw the whole dashboard from a payload. */
function render(payload, { fromDemoFile, missingReason, archiveDate = null }) {
  // We are drawing real sections, so make sure the "no briefing saved" box is gone.
  document.body.classList.remove('is-empty-day');
  $('#day-empty').hidden = true;
  updateViewBanner(fromDemoFile ? null : archiveDate, payload.generatedAt);

  const payloadMode = fromDemoFile ? 'demo' : payload.dataMode;
  const sections = {};
  for (const { key } of SECTIONS) {
    sections[key] = normalizeSection(payload.sections[key], { fromDemoFile, payloadMode, missingReason });
  }

  // Show the big DEMONSTRATION banner if ANY section on screen is demo data.
  const anyDemo = Object.values(sections).some((s) => s.isDemo);
  $('#demo-banner').hidden = !anyDemo;
  document.body.classList.toggle('is-demo', anyDemo);

  renderMeta(payload, { fromDemoFile, archiveDate });
  renderSummary(sections);

  renderSection('trending', sections.trending, renderTrendingCard);
  renderSection('ycombinator', sections.ycombinator, renderYcCard);
  renderSection('founders', sections.founders, renderFounderCard);
  renderLinkedIn(sections.linkedin, { fromDemoFile });

  // Intelligence sections (Brief, Radar, Content Ideas) live in js/intel.js.
  // Files without them (for example the 29 Nov archive) still render; see intel.js.
  if (typeof renderIntelSections === 'function') {
    renderIntelSections(payload, { fromDemoFile, archiveDate, missingReason });
  }
}

/** When there is no data at all (first load failed). */
function renderNoData({ demo = false } = {}) {
  const empty = { sections: {} };
  render(empty, { fromDemoFile: demo, missingReason: 'The data file could not be loaded, so this information is unavailable right now.' });
}

/** The line under the page title: which briefing is shown and when it was saved. */
function renderMeta(payload, { fromDemoFile, archiveDate = null }) {
  const meta = $('#meta-row');
  const showing = fromDemoFile ? 'Demonstration file (fictional)'
    : archiveDate ? `Saved briefing for ${formatDay(archiveDate)} (archive)`
    : 'Latest briefing';
  meta.replaceChildren(
    el('span', { className: 'meta-item' }, 'Showing: ', el('strong', {}, showing)),
    el('span', { className: 'meta-item' }, archiveDate ? 'Snapshot saved: ' : 'Data file generated: ',
      el('strong', {}, formatDate(payload.generatedAt, { exampleDate: fromDemoFile }) || 'Unknown')),
    el('span', { className: 'meta-item' }, 'Updated by: ',
      el('strong', {}, hasText(payload.updatedBy) ? payload.updatedBy : 'Unknown')),
    el('span', { className: 'meta-item' }, 'Page last checked: ',
      el('strong', {}, formatDate(state.lastCheckAt) || 'Not yet')),
  );
}

/** The gradient banner in the header that says "you are looking at a saved day". */
function updateViewBanner(archiveDate, generatedAt, { empty = false } = {}) {
  const banner = $('#view-banner');
  if (!archiveDate) {
    banner.hidden = true;
    return;
  }
  $('#view-banner-title').textContent = `Viewing ${formatDay(archiveDate)}`;
  $('#view-banner-detail').textContent = empty
    ? 'No briefing was saved for this day.'
    : `Briefing saved that day at ${formatDate(generatedAt) || 'an unknown time'}. This is an archive copy, not necessarily the latest.`;
  banner.hidden = false;
}

/** Shown when the chosen day has no saved briefing (or it could not be loaded). Invents nothing. */
function renderEmptyDay(date, { invalid = false, error = null } = {}) {
  const valid = isValidDay(date);
  hideNotice();
  $('#demo-banner').hidden = true;
  document.body.classList.remove('is-demo');
  document.body.classList.add('is-empty-day');
  updateViewBanner(valid ? date : null, null, { empty: true });
  if (!valid) $('#view-banner').hidden = true;

  const { prev, next } = neighbours(valid ? date : null);
  const actions = el('div', { className: 'day-empty-actions' },
    el('button', { type: 'button', className: 'btn btn-primary btn-small', dataset: { go: 'latest' } }, 'Go to Latest briefing'),
    prev ? el('button', { type: 'button', className: 'btn btn-small', dataset: { go: prev } }, `← ${formatDay(prev)}`) : null,
    next ? el('button', { type: 'button', className: 'btn btn-small', dataset: { go: next } }, `${formatDay(next)} →`) : null);

  const title = invalid ? 'That is not a valid date'
    : error ? `Briefing for ${formatDay(date)} unavailable`
    : `No briefing was saved for ${formatDay(date)}`;
  const box = $('#day-empty');
  box.replaceChildren(stateBox(invalid || error ? '⚠' : '○', title,
    invalid ? `"${String(date).slice(0, 40)}" is not a calendar date in the format YYYY-MM-DD.`
      : error || 'The archive has no saved briefing for this date, so nothing is shown. Data from other days is never displayed in its place.',
    state.history.days.length
      ? `Saved days: ${state.history.days.map((d) => formatDay(d.date)).join(', ')}.`
      : 'No saved days are available yet.'));
  box.querySelector('.state-box > div').append(actions);
  box.hidden = false;

  $('#meta-row').replaceChildren(
    el('span', { className: 'meta-item' }, 'Showing: ',
      el('strong', {}, valid ? `No saved briefing for ${formatDay(date)}` : 'Invalid date')));
  announce(title);
}

/** The four overview cards at the top. */
function renderSummary(sections) {
  const container = $('#summary-cards');
  container.replaceChildren(...SECTIONS.map(({ key, number, title }) => {
    const s = sections[key];
    return el('a', { className: 'summary-card', href: `#${key}` },
      el('div', { className: 'summary-top' },
        el('span', { className: 'summary-num' }, number),
        statusBadge(s.status)),
      el('span', { className: 'summary-title' }, title),
      s.trackers
        // One count per tracker, e.g. "Ricardo Garcia-Amaya 5 / 5 · RippleTalks 0 / 5".
        ? el('span', { className: 'summary-count summary-count-split' },
            s.trackers.map((t, i) => el('span', { className: 'summary-tracker' },
              i > 0 ? ' · ' : null, `${trackerLabel(t)} `, el('strong', {}, String(t.items.length)), ` / ${CONFIG.maxItems}`)))
        : el('span', { className: 'summary-count' }, String(s.items.length), el('small', {}, ` / ${CONFIG.maxItems} items`)),
      el('span', { className: 'summary-meta' }, 'Last successful update: ',
        dateOrUnavailable(s.lastSuccessfulUpdate, { exampleDate: s.isDemo }, 'Never')));
  }));
}

/** The status block on the right of each section heading. */
function renderSectionStatus(key, s) {
  const box = document.querySelector(`[data-status-for="${key}"]`);
  box.replaceChildren(
    statusBadge(s.status),
    el('span', {}, 'Last successful update: ', dateOrUnavailable(s.lastSuccessfulUpdate, { exampleDate: s.isDemo }, 'Never')),
    el('span', {}, 'Last attempt: ', dateOrUnavailable(s.lastAttemptAt, { exampleDate: s.isDemo }, 'None yet')),
  );
}

/** A friendly box used for empty, unavailable and error states. */
function stateBox(icon, title, ...lines) {
  return el('div', { className: 'state-box' },
    el('span', { className: 'state-icon', 'aria-hidden': 'true' }, icon),
    el('div', {},
      el('p', { className: 'state-title' }, title),
      ...lines.filter(Boolean).map((line) => el('p', { className: 'state-text' }, line))));
}

/** What to show above (or instead of) the cards, depending on the status. */
function sectionMessage(s) {
  if (s.status === 'awaiting_first_update' && s.items.length === 0) {
    return stateBox('⏳', 'Awaiting first update',
      s.statusReason,
      'Nothing is shown here yet because no information has been retrieved. Nothing on this dashboard is invented.');
  }
  if ((s.status === 'unavailable' || s.status === 'unknown') && s.items.length === 0) {
    return stateBox('⚠', 'Information unavailable', s.statusReason || 'This information could not be retrieved.');
  }
  if ((s.status === 'unavailable' || s.status === 'unknown') && s.items.length > 0) {
    const when = formatDate(s.lastSuccessfulUpdate);
    return el('div', { className: 'notice is-warn' },
      el('span', { className: 'notice-icon', 'aria-hidden': 'true' }, '⚠'),
      el('div', {},
        el('p', { className: 'notice-title' }, 'Latest update unavailable: showing the last successful data'),
        el('p', {}, s.statusReason || 'The most recent update did not succeed.'),
        el('p', {}, when ? `These items are from the last successful update on ${when}.` : 'The date of the last successful update is unknown.')));
  }
  if (s.items.length === 0) {
    return stateBox('○', 'No items', s.statusReason || 'The data file has no items for this section.');
  }
  return null;
}

/** Draw a normal section: status + message + grid of cards. */
function renderSection(key, s, cardRenderer) {
  renderSectionStatus(key, s);
  const body = document.querySelector(`[data-body-for="${key}"]`);
  body.setAttribute('aria-busy', 'false');
  const parts = [];
  const message = sectionMessage(s);
  if (message) parts.push(message);
  if (s.items.length) {
    parts.push(el('div', { className: 'card-grid' },
      s.items.map((item, index) => wrapCard(cardRenderer(item, index, s), s))));
  }
  body.replaceChildren(...parts);
}

/** Adds the demo ribbon to a card when it shows demo data. */
function wrapCard(card, s) {
  if (s.isDemo) {
    card.classList.add('is-demo');
    card.prepend(el('span', { className: 'demo-ribbon' }, 'DEMONSTRATION DATA'));
  }
  return card;
}

/** List of source links: [{label, url, type, publishedAt}] */
function sourcesList(sources, s) {
  const list = Array.isArray(sources) ? sources.filter((x) => x && typeof x === 'object') : [];
  if (!list.length) return unavailableText('No sources listed');
  return el('ul', { className: 'mini-list' }, list.map((src) => {
    const typeLabels = { x_post: 'Post on X', news: 'News article', press_release: 'Press release', official: 'Official page', linkedin_post: 'Public LinkedIn post' }; // friendlier names for source types
    const typeText = typeLabels[src.type] || src.type;
    const hint = [typeText, formatDate(src.publishedAt, { exampleDate: s.isDemo })].filter(hasText).join(' · ');
    return el('li', {},
      externalLink(src.url, hasText(src.label) ? src.label : 'Source'),
      hint ? el('span', { className: 'hint' }, hint) : null);
  }));
}

/**
 * The one source this trending card is mainly about.
 * If the topic id looks like "x-123" (an X post id), use the source whose link
 * contains that post. Otherwise use the first source that has a safe http(s) link.
 * Never invent a URL. If none is usable, return null.
 */
function primaryTrendingSource(item) {
  const list = Array.isArray(item.sources) ? item.sources.filter((x) => x && typeof x === 'object') : [];
  const id = hasText(item.id) ? String(item.id) : '';
  const statusId = id.startsWith('x-') ? id.slice(2) : '';
  if (statusId) {
    const match = list.find((src) => {
      const href = safeUrl(src.url);
      return href && href.includes(`/status/${statusId}`);
    });
    if (match) return match;
  }
  return list.find((src) => safeUrl(src.url)) || null;
}

function trendingOriginalLink(item) {
  const src = primaryTrendingSource(item);
  if (!src) return field('Original post', unavailableText());
  const linkText = src.type === 'x_post' ? 'Open post on X ↗'
    : src.type === 'news' ? 'Read the article ↗'
    : 'Open the original ↗';
  return el('div', { className: 'card-actions' },
    externalLink(src.url, linkText, 'link-btn'));
}

/* ----- Section 1: trending topic card ----- */
function renderTrendingCard(item, index, s) {
  const founders = Array.isArray(item.founders) ? item.founders.filter((f) => f && typeof f === 'object') : [];
  const foundersNode = founders.length
    ? el('ul', { className: 'mini-list' }, founders.map((f) => el('li', {},
        hasText(f.name) ? f.name : 'Name unavailable',
        hasText(f.xHandle) ? ' · ' : null,
        hasText(f.xHandle) ? (safeUrl(f.xProfileUrl) ? externalLink(f.xProfileUrl, f.xHandle) : f.xHandle) : null,
        hasText(f.verificationNote) ? el('span', { className: 'hint' }, f.verificationNote) : null)))
    : unavailableText('No verified founders listed');

  return el('article', { className: 'card' },
    el('div', { className: 'card-head' },
      el('div', {},
        el('p', { className: 'card-rank' }, `TOPIC ${index + 1}`),
        el('h3', {}, hasText(item.headline) ? item.headline : 'Untitled topic')),
      el('span', { className: 'card-date' }, dateOrUnavailable(item.publishedAt, { exampleDate: s.isDemo }))),
    hasText(item.summary) ? el('p', { className: 'card-text' }, item.summary) : unavailableText('Summary unavailable'),
    trendingOriginalLink(item),
    field('Founders discussing it', foundersNode),
    field('Why it matters', item.whyRelevant),
    field('Sources', sourcesList(item.sources, s)));
}

/* ----- Section 2: Y Combinator post card ----- */
function renderYcCard(item, index, s) {
  const type = item.sourceType === 'x' ? 'x' : item.sourceType === 'blog' ? 'blog' : 'unknown';
  const typeBadge = type === 'x'
    ? el('span', { className: 'badge no-dot tone-neutral' }, 'Post on X')
    : type === 'blog'
      ? el('span', { className: 'badge no-dot tone-warn' }, 'YC blog post · not an X post')
      : el('span', { className: 'badge no-dot tone-error' }, 'Source type unknown');

  const m = item.metrics && typeof item.metrics === 'object' ? item.metrics : {};
  const metricDefs = [['Likes', m.likeCount], ['Reposts', m.repostCount], ['Replies', m.replyCount], ['Quotes', m.quoteCount]];
  // Views and bookmarks are optional extras: shown only when the data file includes them.
  if ('impressionCount' in m) metricDefs.push(['Views', m.impressionCount]);
  if ('bookmarkCount' in m) metricDefs.push(['Bookmarks', m.bookmarkCount]);
  const metricsNode = type === 'blog'
    ? unavailableText('Not applicable to blog posts')
    : el('div', { className: 'metrics' }, metricDefs.map(([label, value]) => {
        const shown = formatMetric(value);
        return el('div', { className: 'metric' },
          el('span', { className: 'metric-label' }, label),
          shown ? el('span', { className: 'metric-value' }, shown) : unavailableText());
      }));

  const mainText = hasText(item.summary) ? item.summary : hasText(item.text) ? item.text : null;
  const linkText = type === 'blog' ? 'Read blog post ↗' : type === 'x' ? 'Open post on X ↗' : 'Open source ↗';

  return el('article', { className: 'card' },
    el('div', { className: 'card-head' },
      el('div', { className: 'badge-row' }, typeBadge),
      el('span', { className: 'card-date' }, dateOrUnavailable(item.publishedAt, { exampleDate: s.isDemo }))),
    mainText ? el('p', { className: 'card-text' }, mainText) : unavailableText('Post text unavailable'),
    hasText(item.summary) && hasText(item.text)
      ? el('details', {}, el('summary', {}, 'Full post text'), el('p', {}, item.text))
      : null,
    field(type === 'blog' ? 'Engagement' : 'Engagement (from X, when available)', metricsNode),
    el('div', { className: 'card-actions' },
      safeUrl(item.url) ? externalLink(item.url, linkText, 'link-btn') : field('Link', unavailableText())));
}

/* ----- Section 3: potential guest founder card ----- */
function renderFounderCard(item, index, s) {
  const priority = ['high', 'medium', 'low'].includes(item.priority) ? item.priority : null;
  const priorityTone = { high: 'brand', medium: 'neutral', low: 'neutral' }[priority] || 'error';
  const priorityLabel = priority
    ? `${priority[0].toUpperCase()}${priority.slice(1)} priority · recommendation`
    : 'Priority not set';

  const roleLine = [item.role, item.company].filter(hasText).join(' · ');
  const profileHref = item.profileUrlType !== 'unavailable' ? safeUrl(item.profileUrl) : null;
  const profileLabel = item.profileUrlType === 'linkedin' ? 'LinkedIn profile ↗'
    : item.profileUrlType === 'website' ? 'Official website ↗' : 'Profile ↗';

  return el('article', { className: 'card' },
    el('div', { className: 'card-head' },
      el('div', {},
        el('h3', {}, hasText(item.fullName) ? item.fullName : 'Name unavailable'),
        el('p', { className: 'card-sub' }, roleLine || 'Role and company unavailable'))),
    el('div', { className: 'badge-row' },
      el('span', { className: `badge no-dot tone-${priorityTone}` }, priorityLabel),
      hasText(item.industry) ? el('span', { className: 'badge no-dot tone-neutral' }, item.industry) : null,
      // Always shown, whatever the data says: nobody on this list is confirmed.
      el('span', { className: 'badge no-dot tone-warn' }, 'Not contacted · availability not confirmed')),
    field('Recent achievement or news', item.recentNews),
    field('Why they would be an interesting guest', item.whyInteresting),
    field('Suggested speaking topic', item.suggestedTopic),
    field('Priority reasoning (recommendation only)', item.priorityReason),
    field('LinkedIn or official website', profileHref ? externalLink(profileHref, profileLabel) : unavailableText()),
    field('Supporting sources', sourcesList(item.sources, s)),
    el('p', { className: 'state-text' },
      hasText(item.availabilityNote) ? item.availabilityNote
        : 'Availability and willingness to attend have not been confirmed.'),
    // "Add to outreach shortlist" (js/intel.js). Saved only in this browser.
    typeof shortlistButtonForGuest === 'function' ? shortlistButtonForGuest(item, s) : null);
}

/* ----- Section 4: LinkedIn tracker ----- */
function renderLinkedIn(s, { fromDemoFile }) {
  renderSectionStatus('linkedin', s);
  const body = document.querySelector('[data-body-for="linkedin"]');
  body.setAttribute('aria-busy', 'false');

  // New layout: one subsection per tracker (e.g. Ricardo's profile, then the Company Page).
  if (s.trackers) {
    body.replaceChildren(...s.trackers.map((t, i) => renderTracker(t, i)));
    return;
  }

  // Old layout (files without "trackers", such as the 29 Nov archive): one tracker = the section.
  const parts = [trackerPanel(s)];
  const message = sectionMessage(s);
  if (message) parts.push(message);
  if (s.items.length) parts.push(postList(s));
  body.replaceChildren(...parts);
}

/** One tracker subsection: heading, its own status and dates, panel, message, posts. */
function renderTracker(t, index) {
  const headingId = `linkedin-tracker-${index}`;
  return el('section', { className: 'tracker', 'aria-labelledby': headingId },
    el('div', { className: 'tracker-head' },
      el('div', {},
        el('p', { className: 'card-rank' }, isCompanyUrl(t.raw.profileUrl) || t.raw.kind === 'company' ? 'COMPANY PAGE' : 'PERSONAL PROFILE'),
        el('h3', { id: headingId }, trackerLabel(t)),
        // One short status line for a live tracker (e.g. how recent the latest post is).
        t.status === 'live' && hasText(t.statusReason) ? el('p', { className: 'hint card-sub' }, t.statusReason) : null),
      el('div', { className: 'section-status' },
        statusBadge(t.status),
        el('span', {}, 'Last successful update: ', dateOrUnavailable(t.lastSuccessfulUpdate, { exampleDate: t.isDemo }, 'Never')),
        el('span', {}, 'Last attempt: ', dateOrUnavailable(t.lastAttemptAt, { exampleDate: t.isDemo }, 'None yet')))),
    trackerPanel(t),
    // No empty "Awaiting first update" box for a tracker that has no posts yet;
    // its status badge above already says so. Other notices still show.
    (t.status === 'awaiting_first_update' && t.items.length === 0) ? null : sectionMessage(t),
    t.items.length ? postList(t) : null);
}

/** The posts of one tracker, in a single readable column. */
function postList(t) {
  return el('div', { className: 'card-grid post-list' },
    t.items.map((item, i) => wrapCard(renderLinkedInCard(item, i, t), t)));
}

/** Profile/page box + new-posts counter. Works for a tracker or an old-style section. */
function trackerPanel(t) {
  const raw = t.raw;
  const isPage = isCompanyUrl(raw.profileUrl);
  const profileBox = el('div', { className: 'tracker-box' },
    el('span', { className: 'field-label' }, isPage ? 'Tracked page' : 'Tracked profile'),
    el('strong', {}, hasText(raw.profileName) ? raw.profileName : 'Profile name unavailable'),
    hasText(raw.profileRole) ? el('span', { className: 'card-sub' }, raw.profileRole) : null,
    hasText(raw.profileLocation) ? el('span', { className: 'hint card-sub' }, raw.profileLocation,
      hasText(raw.profileDetailsNote) ? ` · ${raw.profileDetailsNote}` : null) : null,
    externalLink(raw.profileUrl, isPage ? 'View company page on LinkedIn ↗' : 'View profile on LinkedIn ↗'),
    el('span', { className: 'card-sub' }, 'Access mode: ', accessModeLabel(raw.accessMode)),
    hasText(raw.accessExplanation) ? el('span', { className: 'hint card-sub' }, raw.accessExplanation) : null);

  // New-posts counter (compares THIS tracker's post ids with its own previous successful update)
  const counter = countNewPosts(t);
  const counterBox = el('div', { className: 'tracker-box' },
    el('span', { className: 'field-label' }, 'New posts since previous successful update'),
    counter.count === null
      ? el('span', { className: 'tracker-big unavailable' }, '—')
      : el('span', { className: 'tracker-big' }, String(counter.count)),
    el('span', { className: 'card-sub' }, counter.explanation));

  return el('div', { className: 'tracker-panel' }, profileBox, counterBox);
}

/**
 * Plain-language name for the "accessMode" value in the data file.
 * The label only describes what the data file says. The page itself never
 * contacts LinkedIn; "official_api" is written by scripts/linkedin-company-posts.mjs
 * on the server, and only after a successful API read.
 */
function accessModeLabel(mode) {
  if (mode === 'manual') return 'manually maintained data file';
  if (mode === 'official_api') return 'LinkedIn Community Management API (official, read on the server)';
  if (mode === 'buffer') return 'Buffer (read-only)';
  return hasText(mode) ? String(mode) : 'unknown';
}

/**
 * Compare the current post ids with the ids saved at the previous successful update.
 * "s" is one tracker (or an old-style section): its own items, dates and saved ids.
 */
function countNewPosts(s) {
  const previous = s.raw.previousSuccessfulPostIds;
  if (!s.lastSuccessfulUpdate) {
    return { count: null, explanation: 'No successful update has been recorded yet, so there is nothing to compare with.' };
  }
  if (!Array.isArray(previous)) {
    return { count: null, explanation: 'This is the first recorded update, so there is no earlier list of posts to compare with yet.' };
  }
  const known = new Set(previous.map(String));
  const count = s.items.filter((item) => !known.has(String(item.id || item.url))).length;
  const stored = s.raw.newPostsSinceLastSuccessfulUpdate;
  let explanation = `Compared with ${previous.length} post(s) recorded at the previous successful update.`;
  if (typeof stored === 'number' && stored !== count) {
    explanation += ` (The data file says ${stored}; the number shown is recalculated from the post ids.)`;
  }
  return { count, explanation };
}

function renderLinkedInCard(item, index, s) {
  const m = item.metrics && typeof item.metrics === 'object' ? item.metrics : {};
  const fromBuffer = s.raw.accessMode === 'buffer';
  // Buffer cards: reactions / comments / impressions. Older files: reactions / comments / reposts.
  const metricDefs = fromBuffer
    ? [['Reactions', m.reactionCount], ['Comments', m.commentCount], ['Impressions', m.impressionCount]]
    : [['Reactions', m.reactionCount], ['Comments', m.commentCount], ['Reposts', m.repostCount]];
  // Older files (e.g. the 29 Nov archive) carry the post's own words in "text" (shown with
  // line breaks kept). Buffer-fed files carry only our short "summary" of what the post is about.
  const body = hasText(item.text) ? el('p', { className: 'card-text post-text' }, item.text)
    : hasText(item.summary) ? el('p', { className: 'card-text' }, item.summary)
    : unavailableText('Post summary unavailable');
  const metricsLabel = fromBuffer ? 'Engagement'
    : s.raw.accessMode === 'official_api' ? 'Engagement (not requested from the LinkedIn API)'
    : 'Engagement (only if visible to the person who recorded it)';
  return el('article', { className: 'card' },
    el('div', { className: 'card-head' },
      el('p', { className: 'card-rank' }, `POST ${index + 1}`),
      el('span', { className: 'card-date' }, dateOrUnavailable(item.publishedAt, { exampleDate: s.isDemo }))),
    body,
    field(metricsLabel,
      el('div', { className: 'metrics' }, metricDefs.map(([label, value]) => {
        const shown = formatMetric(value);
        return el('div', { className: 'metric' },
          el('span', { className: 'metric-label' }, label),
          shown ? el('span', { className: 'metric-value' }, shown) : unavailableText());
      }))),
    fromBuffer ? el('p', { className: 'hint card-sub' }, 'Metrics via Buffer, updated ',
      dateOrUnavailable(item.metricsUpdatedAt, { exampleDate: s.isDemo })) : null,
    el('div', { className: 'card-actions' },
      safeUrl(item.url) ? externalLink(item.url, fromBuffer ? 'View on LinkedIn ↗' : 'Open post on LinkedIn ↗', 'link-btn') : field('Link', unavailableText())));
}

/* ---------- 7. Loading indicators, notices and announcements ---------- */

function setLoading(isLoading, { showSkeletons = false } = {}) {
  state.isLoading = isLoading;
  const button = $('#refresh-btn');
  button.disabled = isLoading;
  button.classList.toggle('is-loading', isLoading);
  button.querySelector('.btn-label').textContent = isLoading ? 'Refreshing…' : 'Refresh';

  if (isLoading && showSkeletons) {
    for (const { key } of SECTIONS) {
      const body = document.querySelector(`[data-body-for="${key}"]`);
      body.setAttribute('aria-busy', 'true');
      body.replaceChildren(
        el('p', { className: 'visually-hidden' }, 'Loading…'),
        el('div', { className: 'card-grid' }, [1, 2, 3].map(() => el('div', { className: 'skeleton-card', 'aria-hidden': 'true' }))));
      const status = document.querySelector(`[data-status-for="${key}"]`);
      status.replaceChildren(el('span', { className: 'badge tone-neutral' }, 'Loading…'));
    }
    if (typeof intelSkeletons === 'function') intelSkeletons();
  }
}

function showNotice(kind, title, message) {
  const box = $('#global-notice');
  box.className = `notice is-${kind}`;
  box.replaceChildren(
    el('span', { className: 'notice-icon', 'aria-hidden': 'true' }, kind === 'error' ? '⚠' : 'ℹ'),
    el('div', {}, el('p', { className: 'notice-title' }, title), el('p', {}, message)));
  box.hidden = false;
}

function hideNotice() {
  $('#global-notice').hidden = true;
}

/** Tells screen-reader users what happened (invisible on screen). */
function announce(message) {
  let live = $('#sr-announcer');
  if (!live) {
    live = el('div', { id: 'sr-announcer', className: 'visually-hidden', 'aria-live': 'polite' });
    document.body.append(live);
  }
  live.textContent = message;
}

/* ---------- 8. Day picker ---------- */

/**
 * The saved days just before and just after a date.
 * For the Latest view we use the latest briefing's own date, so "Previous"
 * goes to an earlier day (for example, yesterday's saved briefing).
 */
function neighbours(date) {
  const ref = date || state.latestDate;
  const days = state.history.days.map((d) => d.date);
  if (!ref) return { prev: days.length ? days[days.length - 1] : null, next: null };
  const prev = [...days].reverse().find((d) => d < ref) || null;
  const next = date ? (days.find((d) => d > ref) || null) : null; // nothing is "after" Latest
  return { prev, next };
}

/** Keep the day picker buttons, date box and help text in sync with what is on screen. */
function updateDayBar() {
  const bar = $('#day-bar');
  const input = $('#day-input');
  const prevBtn = $('#day-prev');
  const nextBtn = $('#day-next');
  const latestBtn = $('#day-latest');
  const help = $('#day-bar-help');
  const isDemo = state.mode === 'demo';
  const viewDate = state.view.kind === 'day' ? state.view.date : null;

  bar.classList.toggle('is-disabled', isDemo);
  input.disabled = isDemo;
  latestBtn.disabled = isDemo;
  latestBtn.setAttribute('aria-pressed', String(!isDemo && state.view.kind === 'latest'));

  const { prev, next } = neighbours(isValidDay(viewDate) ? viewDate : null);
  prevBtn.disabled = isDemo || !prev;
  nextBtn.disabled = isDemo || !next;
  prevBtn.dataset.go = prev || '';
  nextBtn.dataset.go = next || '';
  prevBtn.title = prev ? `Go to ${formatDay(prev)}` : 'No earlier saved day';
  nextBtn.title = next ? `Go to ${formatDay(next)}` : 'No later saved day (use Latest)';

  // The date box shows the day being viewed (or the latest briefing's date).
  const shownDate = isValidDay(viewDate) ? viewDate : state.latestDate;
  if (document.activeElement !== input) input.value = shownDate || '';

  if (isDemo) {
    help.textContent = 'The day picker is off while the demonstration layout is shown.';
  } else if (state.history.error && !state.history.loaded) {
    help.textContent = `The list of saved days could not be loaded (${state.history.error}). Latest still works.`;
  } else if (!state.history.loaded) {
    help.textContent = 'Loading saved days…';
  } else {
    const count = state.history.days.length;
    const list = state.history.days.map((d) => formatDay(d.date)).join(', ');
    const where = state.view.kind === 'latest'
      ? `Showing the Latest briefing${state.latestDate ? ` (${formatDay(state.latestDate)})` : ''}.`
      : isSavedDay(viewDate) ? `Showing the saved briefing for ${formatDay(viewDate)}.`
      : `${formatDay(viewDate)} has no saved briefing.`;
    help.textContent = count
      ? `${where} Saved days (${count}): ${list}. Previous and Next jump between saved days only.`
      : `${where} No saved days yet.`;
  }
}

/* ---------- 9. Start everything when the page opens ---------- */
function init() {
  // Refresh button: reload whatever is currently shown, plus the list of saved days.
  $('#refresh-btn').addEventListener('click', async () => {
    if (state.isLoading) return;
    if (state.mode === 'demo') {
      loadDemo();
    } else if (state.view.kind === 'latest') {
      loadIndex();
      loadLive({ userAction: true });
    } else {
      const token = state.loadToken;
      await loadIndex();
      if (token === state.loadToken) loadDay(state.view.date, { userAction: true });
    }
  });

  // Demo switch: OFF by default every time the page opens.
  // While it is on, only data/demo.json is shown and the day picker is disabled.
  const toggle = $('#demo-toggle');
  toggle.checked = false;
  toggle.addEventListener('change', () => {
    state.mode = toggle.checked ? 'demo' : 'live';
    if (state.mode === 'demo') {
      state.loadToken += 1;
      state.view = { kind: 'latest' };
      writeDayToUrl(null, 'replace'); // a demo view is never shared as a "day"
      updateViewBanner(null);
      document.body.classList.remove('is-empty-day');
      $('#day-empty').hidden = true;
      updateDayBar();
      loadDemo();
    } else {
      showView({ kind: 'latest' }, { history: 'replace' });
    }
    if (typeof onModeChanged === 'function') onModeChanged();
  });

  // Day picker controls.
  $('#day-latest').addEventListener('click', () => showView({ kind: 'latest' }));
  $('#view-banner-latest').addEventListener('click', () => showView({ kind: 'latest' }));
  for (const id of ['#day-prev', '#day-next']) {
    $(id).addEventListener('click', (event) => {
      const date = event.currentTarget.dataset.go;
      if (date) showView({ kind: 'day', date });
    });
  }
  $('#day-input').addEventListener('change', (event) => {
    const date = event.target.value;
    if (!date) showView({ kind: 'latest' });
    else showView({ kind: 'day', date });
  });
  // Buttons inside the "no briefing saved" box.
  $('#day-empty').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-go]');
    if (!button) return;
    const go = button.dataset.go;
    showView(go === 'latest' ? { kind: 'latest' } : { kind: 'day', date: go });
  });
  // Browser Back / Forward buttons.
  window.addEventListener('popstate', () => {
    if (state.mode === 'demo') return;
    const day = readDayFromUrl();
    showView(day ? { kind: 'day', date: day } : { kind: 'latest' }, { history: 'none' });
  });

  // Highlight the nav link of the section currently on screen.
  if ('IntersectionObserver' in window) {
    const links = [...document.querySelectorAll('.nav-inner a')];
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        links.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === `#${entry.target.id}`));
      }
    }, { rootMargin: '-40% 0px -55% 0px' });
    document.querySelectorAll('.dash-section').forEach((section) => observer.observe(section));
  }

  // Intelligence features (js/intel.js): outreach tracker, history, radar filters.
  if (typeof initIntel === 'function') initIntel();

  // First load: the list of saved days, and either Latest or the day in the address bar.
  loadIndex();
  const dayFromUrl = readDayFromUrl();
  if (dayFromUrl) {
    showView({ kind: 'day', date: dayFromUrl }, { history: 'none' });
    loadLive({ quiet: true }); // also learn the latest date (it is not drawn while a day is shown)
  } else {
    showView({ kind: 'latest' }, { history: 'none' });
  }
}

document.addEventListener('DOMContentLoaded', init);
