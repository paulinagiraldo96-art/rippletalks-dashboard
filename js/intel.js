/* =========================================================================
   RippleTalks – Founder & Tech Intelligence Dashboard
   intel.js: the intelligence features, added on top of app.js.

   1. Daily Intelligence Brief      (sections.brief in the data file)
   2. Startup & Founder Radar       (sections.radar)
   3. LinkedIn Content Opportunities (sections.contentIdeas)
   4. Founder Outreach Tracker      (ONLY in this browser's localStorage)
   5. Historical Intelligence       (reads data/history/index.json + day files)

   Same safety rules as app.js: text is inserted with textContent (via el()),
   only http(s) links become external links, nothing is invented, and older
   data files without these sections still render (they show a calm
   "not in this briefing" note).

   Outreach data is private to the browser it was saved in. It is never sent
   anywhere, never written to the data files, and nothing on this page sends
   messages: invitation drafts can only be copied by a person.
   ========================================================================= */

'use strict';

const INTEL = {
  outreachKey: 'rippletalks:outreach:v1',
  maxIdeas: 3,
  maxActions: 3,
};

const INTEL_SECTIONS = ['brief', 'radar', 'contentIdeas'];

const RADAR_CATEGORY_DEFAULTS = [
  { key: 'funding', title: 'Funding rounds' },
  { key: 'founders', title: 'Founders to watch' },
  { key: 'exits', title: 'Acquisitions & IPOs' },
  { key: 'trends', title: 'Emerging tech trends' },
  { key: 'partnerships', title: 'Sponsorship & partnership ideas' },
  { key: 'eventTopics', title: 'Future event topics' },
];

const OUTREACH_STATUSES = [
  { key: 'to_review', label: 'To review' },
  { key: 'shortlisted', label: 'Shortlisted' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'awaiting_reply', label: 'Awaiting reply' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'declined', label: 'Declined' },
];
const OUTREACH_PRIORITIES = [
  { key: 'high', label: 'High' },
  { key: 'medium', label: 'Medium' },
  { key: 'low', label: 'Low' },
];

const intel = {
  radarFilter: 'all',
  outreachFilter: 'all',
  history: { mode: '7d', from: null, to: null, token: 0 },
  lastPayloadContext: null, // { fromDemoFile, archiveDate }
};

STATUS_INFO.not_in_briefing = { label: 'Not in this briefing', tone: 'neutral' };

/* ---------- Small helpers ---------- */

/** A reference chip: in-page links ("#radar-...") stay in this tab, others open a new tab. */
function refLink(ref) {
  if (!ref || typeof ref !== 'object') return null;
  const label = hasText(ref.label) ? ref.label : 'Source';
  if (typeof ref.url === 'string' && /^#[A-Za-z][\w-]*$/.test(ref.url)) {
    return el('a', { href: ref.url, className: 'ref-chip' }, label);
  }
  const href = safeUrl(ref.url);
  if (!href) return null;
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer', className: 'ref-chip' }, `${label} ↗`);
}

function refRow(refs) {
  const list = Array.isArray(refs) ? refs.map(refLink).filter(Boolean) : [];
  return list.length ? el('div', { className: 'ref-row' }, list) : null;
}

/** Safe element id for anchors (only letters, digits, dashes). */
function anchorId(value) {
  return hasText(value) && /^[A-Za-z][\w-]{0,80}$/.test(value) ? value : null;
}

function todayBogota() {
  return bogotaDate(new Date().toISOString());
}

function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + n));
  return date.toISOString().slice(0, 10);
}

/** Copy text to the clipboard. Returns true when it worked. */
async function copyText(text, fallbackField) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  try {
    const area = fallbackField || el('textarea', { className: 'visually-hidden' });
    if (!fallbackField) { area.value = text; document.body.append(area); }
    area.select();
    const ok = document.execCommand('copy');
    if (!fallbackField) area.remove();
    return ok;
  } catch {
    return false;
  }
}

function copyButton(getText, label = 'Copy', field = null) {
  const button = el('button', { type: 'button', className: 'btn btn-small' }, label);
  button.addEventListener('click', async () => {
    const ok = await copyText(getText(), field);
    button.textContent = ok ? 'Copied ✓' : 'Copy failed: select the text and copy it by hand';
    announce(ok ? 'Copied to the clipboard.' : 'Copy failed.');
    setTimeout(() => { button.textContent = label; }, 2500);
  });
  return button;
}

/* ---------- Reading the new sections ---------- */

function normalizeIntelSection(key, raw, { fromDemoFile, payloadMode, archiveDate, missingReason }) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    const reason = missingReason
      || (fromDemoFile ? 'The demonstration file has no example for this section.'
        : archiveDate ? `The briefing saved for ${formatDay(archiveDate)} was recorded before this feature existed, so it has no ${intelTitle(key)}. Nothing is filled in for it.`
          : `The data file has no ${intelTitle(key)} yet. It will appear after the next update that includes it.`);
    return { key, raw: {}, missing: true, status: 'not_in_briefing', isDemo: false, statusReason: reason, lastSuccessfulUpdate: null, lastAttemptAt: null };
  }
  let status = Object.prototype.hasOwnProperty.call(STATUS_INFO, raw.status) ? raw.status : 'unknown';
  const isDemo = fromDemoFile || payloadMode === 'demo' || status === 'demo';
  if (isDemo) status = 'demo';
  return {
    key, raw, missing: false, status, isDemo,
    statusReason: hasText(raw.statusReason) ? raw.statusReason
      : status === 'unknown' ? 'The data file does not say whether this information is live, so it is not treated as live.' : null,
    lastSuccessfulUpdate: raw.lastSuccessfulUpdate || null,
    lastAttemptAt: raw.lastAttemptAt || null,
  };
}

function intelTitle(key) {
  return { brief: 'Daily Intelligence Brief', radar: 'Startup & Founder Radar', contentIdeas: 'LinkedIn content ideas' }[key] || key;
}

function objects(list) {
  return Array.isArray(list) ? list.filter((x) => x && typeof x === 'object') : [];
}

/** Message above (or instead of) a new section's content. */
function intelMessage(s, count) {
  if (s.missing) return stateBox('○', 'Not in this briefing', s.statusReason);
  if (s.status === 'awaiting_first_update' && count === 0) return stateBox('⏳', 'Awaiting first update', s.statusReason);
  if ((s.status === 'unavailable' || s.status === 'unknown') && count === 0) {
    return stateBox('⚠', 'Information unavailable', s.statusReason || 'This information could not be retrieved.');
  }
  if ((s.status === 'unavailable' || s.status === 'unknown') && count > 0) {
    const when = formatDate(s.lastSuccessfulUpdate);
    return el('div', { className: 'notice is-warn' },
      el('span', { className: 'notice-icon', 'aria-hidden': 'true' }, '⚠'),
      el('div', {},
        el('p', { className: 'notice-title' }, 'Latest update unavailable: showing the last successful data'),
        el('p', {}, s.statusReason || 'The most recent update did not succeed.'),
        el('p', {}, when ? `These items are from the last successful update on ${when}.` : 'The date of the last successful update is unknown.')));
  }
  if (count === 0) return stateBox('○', 'No items', s.statusReason || 'The data file has no items for this section.');
  return null;
}

function intelStatus(key, s) {
  const box = document.querySelector(`[data-status-for="${key}"]`);
  if (!box) return;
  box.replaceChildren(
    statusBadge(s.status),
    s.missing ? null : el('span', {}, 'Last successful update: ', dateOrUnavailable(s.lastSuccessfulUpdate, { exampleDate: s.isDemo }, 'Never')),
    s.missing ? null : el('span', {}, 'Last attempt: ', dateOrUnavailable(s.lastAttemptAt, { exampleDate: s.isDemo }, 'None yet')));
}

/* ---------- Entry point called by app.js render() ---------- */

function renderIntelSections(payload, { fromDemoFile, archiveDate, missingReason }) {
  const payloadMode = fromDemoFile ? 'demo' : payload.dataMode;
  const ctx = { fromDemoFile, payloadMode, archiveDate, missingReason };
  intel.lastPayloadContext = { fromDemoFile, archiveDate };
  const raw = payload.sections || {};
  const s = {};
  for (const key of INTEL_SECTIONS) s[key] = normalizeIntelSection(key, raw[key], ctx);

  renderBrief(s.brief);
  renderRadar(s.radar);
  renderContentIdeas(s.contentIdeas);
  renderIntelSummary(s);
  refreshShortlistButtons();
  // Outreach and History do not depend on the briefing on screen; they are drawn
  // by initIntel(), by the archive list loading, and when the demo switch changes.
}

/** Skeleton placeholders while loading (called by app.js setLoading). */
function intelSkeletons() {
  for (const key of INTEL_SECTIONS) {
    const body = document.querySelector(`[data-body-for="${key}"]`);
    if (!body) continue;
    body.setAttribute('aria-busy', 'true');
    body.replaceChildren(el('p', { className: 'visually-hidden' }, 'Loading…'),
      el('div', { className: 'card-grid' }, [1, 2].map(() => el('div', { className: 'skeleton-card', 'aria-hidden': 'true' }))));
  }
}

/** Four extra overview cards, appended after the four original ones. */
function renderIntelSummary(s) {
  const container = $('#summary-cards');
  if (!container) return;
  const radarCount = s.radar.missing ? 0 : objects(s.radar.raw.items).length;
  const ideasCount = s.contentIdeas.missing ? 0 : Math.min(objects(s.contentIdeas.raw.items).length, INTEL.maxIdeas);
  const actionsCount = s.brief.missing ? 0 : Math.min(objects(s.brief.raw.actions).length, INTEL.maxActions);
  const outreachCount = Object.keys(readOutreach().founders).length;
  const card = (href, number, title, badge, countNode, metaNode) => el('a', { className: 'summary-card is-intel', href },
    el('div', { className: 'summary-top' }, el('span', { className: 'summary-num' }, number), badge),
    el('span', { className: 'summary-title' }, title), countNode, el('span', { className: 'summary-meta' }, metaNode));
  const updated = (sec) => (sec.missing ? 'Not in this briefing'
    : ['Last successful update: ', dateOrUnavailable(sec.lastSuccessfulUpdate, { exampleDate: sec.isDemo }, 'Never')]);
  container.append(
    card('#brief', 'BRIEF', 'Intelligence Brief', statusBadge(s.brief.status),
      el('span', { className: 'summary-count' }, String(actionsCount), el('small', {}, ` / ${INTEL.maxActions} actions`)), updated(s.brief)),
    card('#radar', '05', 'Founder Radar', statusBadge(s.radar.status),
      el('span', { className: 'summary-count' }, String(radarCount), el('small', {}, ' items')), updated(s.radar)),
    card('#content-ideas', '06', 'Content Ideas', statusBadge(s.contentIdeas.status),
      el('span', { className: 'summary-count' }, String(ideasCount), el('small', {}, ` / ${INTEL.maxIdeas} ideas`)), updated(s.contentIdeas)),
    card('#outreach', '07', 'Outreach Tracker', el('span', { className: 'badge no-dot tone-neutral' }, 'Private · this browser'),
      el('span', { className: 'summary-count', id: 'summary-outreach-count' }, String(outreachCount), el('small', {}, ' founders')),
      'Saved only in this browser'),
  );
}

/* ---------- 1. Daily Intelligence Brief ---------- */

function renderBrief(s) {
  intelStatus('brief', s);
  const body = document.querySelector('[data-body-for="brief"]');
  body.setAttribute('aria-busy', 'false');
  const raw = s.raw;
  const insights = objects(raw.insights);
  const trends = objects(raw.trends);
  const opportunities = objects(raw.opportunities);
  const actions = objects(raw.actions).slice(0, INTEL.maxActions);
  const count = insights.length + trends.length + opportunities.length + actions.length + (hasText(raw.headline) ? 1 : 0);
  const message = intelMessage(s, count);
  if (s.missing || count === 0) { body.replaceChildren(message); return; }

  const pointList = (items) => (items.length
    ? el('ul', { className: 'brief-list' }, items.map((p) => el('li', {},
        el('span', {}, hasText(p.text) ? p.text : 'Text unavailable'), refRow(p.refs))))
    : unavailableText('None listed today'));

  const column = (title, items) => el('div', { className: 'brief-col' }, el('h3', { className: 'brief-col-title' }, title), pointList(items));

  const actionsNode = el('ol', { className: 'action-list' }, actions.map((a, i) => el('li', { className: 'action-item' },
    el('span', { className: 'action-num', 'aria-hidden': 'true' }, String(i + 1)),
    el('div', {},
      el('p', { className: 'action-title' }, hasText(a.title) ? a.title : 'Action'),
      hasText(a.detail) ? el('p', { className: 'card-text' }, a.detail) : null,
      refRow(a.refs)))));

  const panel = el('article', { className: 'brief-panel' + (s.isDemo ? ' is-demo' : '') },
    s.isDemo ? el('span', { className: 'demo-ribbon' }, 'DEMONSTRATION DATA') : null,
    el('p', { className: 'card-rank' }, 'EXECUTIVE SUMMARY'),
    hasText(raw.headline) ? el('h3', { className: 'brief-headline' }, raw.headline) : null,
    hasText(raw.summary) ? el('p', { className: 'lede brief-summary' }, raw.summary) : null,
    el('div', { className: 'brief-grid' },
      column('Key insights', insights), column('Emerging trends', trends), column('Business opportunities', opportunities)),
    el('div', { className: 'brief-actions' },
      el('h3', { className: 'brief-col-title' }, 'Three recommended actions for RippleTalks'),
      actions.length ? actionsNode : unavailableText('No actions in this briefing'),
      actions.length && actions.length < INTEL.maxActions
        ? el('p', { className: 'state-text' }, `Only ${actions.length} action(s) were written for this day.`) : null),
    s.statusReason ? el('p', { className: 'state-text' }, s.statusReason) : null);

  body.replaceChildren(...[message, panel].filter(Boolean));
}

/* ---------- 2. Startup & Founder Radar ---------- */

function radarCategories(raw) {
  const fromData = objects(raw.categories).filter((c) => hasText(c.key));
  const known = new Map(RADAR_CATEGORY_DEFAULTS.map((c) => [c.key, c]));
  const list = fromData.length ? fromData.map((c) => ({ ...known.get(c.key), ...c })) : RADAR_CATEGORY_DEFAULTS;
  return list.map((c) => ({ key: c.key, title: hasText(c.title) ? c.title : c.key, note: hasText(c.note) ? c.note : null }));
}

function renderRadar(s) {
  intelStatus('radar', s);
  const body = document.querySelector('[data-body-for="radar"]');
  body.setAttribute('aria-busy', 'false');
  const items = objects(s.raw.items);
  const message = intelMessage(s, items.length);
  if (s.missing || items.length === 0) { body.replaceChildren(message); return; }

  const categories = radarCategories(s.raw);
  const byCat = new Map(categories.map((c) => [c.key, []]));
  for (const item of items) {
    if (!byCat.has(item.category)) continue; // unknown category: not shown rather than guessed
    byCat.get(item.category).push(item);
  }
  if (intel.radarFilter !== 'all' && !byCat.has(intel.radarFilter)) intel.radarFilter = 'all';

  const chips = el('div', { className: 'chip-row', role: 'group', 'aria-label': 'Filter the radar by category' },
    [{ key: 'all', title: 'All', count: items.filter((i) => byCat.has(i.category)).length },
      ...categories.map((c) => ({ key: c.key, title: c.title, count: byCat.get(c.key).length }))]
      .map((c) => el('button', {
        type: 'button', className: 'chip', dataset: { radarFilter: c.key },
        'aria-pressed': String(intel.radarFilter === c.key), disabled: c.count === 0 && c.key !== 'all' ? true : null,
      }, c.title, el('span', { className: 'chip-count' }, String(c.count)))));

  const groups = categories.map((c) => {
    const list = byCat.get(c.key);
    const hidden = intel.radarFilter !== 'all' && intel.radarFilter !== c.key;
    return el('section', { className: 'radar-group', dataset: { radarGroup: c.key }, hidden: hidden ? true : null, 'aria-label': c.title },
      el('div', { className: 'radar-group-head' },
        el('h3', {}, c.title, el('span', { className: 'chip-count' }, String(list.length))),
        c.note ? el('p', { className: 'state-text' }, c.note) : null),
      list.length
        ? el('div', { className: 'card-grid' }, list.map((item) => renderRadarCard(item, c, s)))
        : el('p', { className: 'state-text' }, 'No verified items in this category for this day.'));
  });

  body.replaceChildren(...[message, chips, ...groups].filter(Boolean));
}

function renderRadarCard(item, category, s) {
  const facts = objects(item.facts).filter((f) => hasText(f.label) && hasText(f.value));
  const founders = objects(item.founders).filter((f) => hasText(f.name));
  const card = el('article', { className: 'card radar-card', id: anchorId(item.id) },
    el('div', { className: 'card-head' },
      el('p', { className: 'card-rank' }, category.title.toUpperCase()),
      el('h3', {}, hasText(item.title) ? item.title : 'Untitled item'),
      el('span', { className: 'card-date' }, dateOrUnavailable(item.date, { exampleDate: s.isDemo }))),
    hasText(item.summary) ? el('p', { className: 'card-text' }, item.summary) : unavailableText('Summary unavailable'),
    facts.length ? el('div', { className: 'metrics facts' }, facts.map((f) => el('div', { className: 'metric' },
      el('span', { className: 'metric-label' }, f.label), el('span', { className: 'metric-value fact-value' }, f.value)))) : null,
    field('Why it matters to RippleTalks', item.whyItMatters),
    founders.length ? field(founders.length > 1 ? 'Founders' : 'Founder', el('ul', { className: 'mini-list' }, founders.map((f) => el('li', { className: 'founder-row' },
      el('span', {}, el('strong', {}, f.name), [f.role, f.company].filter(hasText).length ? ` · ${[f.role, f.company].filter(hasText).join(', ')}` : ''),
      shortlistButton(founderFromRadar(f, item), s))))) : null,
    field('Sources', sourcesList(item.sources, s)));
  return wrapCard(card, s);
}

/* ---------- 3. LinkedIn Content Opportunities ---------- */

function renderContentIdeas(s) {
  intelStatus('contentIdeas', s);
  const body = document.querySelector('[data-body-for="contentIdeas"]');
  body.setAttribute('aria-busy', 'false');
  const items = objects(s.raw.items).slice(0, INTEL.maxIdeas);
  const message = intelMessage(s, items.length);
  if (s.missing || items.length === 0) { body.replaceChildren(message); return; }

  const cards = items.map((item, i) => {
    const draft = hasText(item.draftPost) ? item.draftPost : null;
    const draftBox = draft ? el('details', { className: 'draft-box' },
      el('summary', {}, 'Optional draft post (suggestion)'),
      el('p', { className: 'draft-label' }, 'Draft for Ricardo to review, edit and post himself. Nothing is posted from this page.'),
      el('p', { className: 'post-text draft-text' }, draft),
      el('div', { className: 'card-actions' }, copyButton(() => draft, 'Copy draft'))) : null;
    return wrapCard(el('article', { className: 'card idea-card', id: anchorId(item.id) },
      el('div', { className: 'card-head' },
        el('p', { className: 'card-rank' }, `IDEA ${i + 1}`),
        el('h3', {}, hasText(item.title) ? item.title : 'Untitled idea')),
      field('Suggested angle', item.angle),
      field('Why it is relevant', item.whyRelevant),
      field('Supporting sources', sourcesList(item.sources, s)),
      draftBox || field('Draft post', unavailableText('No draft for this idea'))), s);
  });

  body.replaceChildren(...[message,
    items.length < INTEL.maxIdeas ? el('p', { className: 'state-text' }, `Only ${items.length} idea(s) were written for this day.`) : null,
    el('div', { className: 'card-grid idea-grid' }, cards)].filter(Boolean));
}

/* ---------- 4. Founder Outreach Tracker (browser-only) ---------- */

function readOutreach() {
  try {
    const saved = JSON.parse(localStorage.getItem(INTEL.outreachKey));
    if (saved && typeof saved === 'object' && saved.founders && typeof saved.founders === 'object') return saved;
  } catch { /* broken or blocked storage */ }
  return { version: 1, founders: {} };
}

function writeOutreach(store) {
  try {
    localStorage.setItem(INTEL.outreachKey, JSON.stringify(store));
    return true;
  } catch {
    showNotice('error', 'Could not save the outreach tracker.', 'This browser blocked or ran out of local storage, so the last change was not saved.');
    return false;
  }
}

function cleanText(value, max = 2000) {
  return hasText(value) ? String(value).slice(0, max) : null;
}

/** Turn any founder-like record into a tracker entry (public facts only). */
function makeEntry(info) {
  return {
    id: info.id,
    name: cleanText(info.name, 200),
    role: cleanText(info.role, 200),
    company: cleanText(info.company, 200),
    background: cleanText(info.background),
    achievement: cleanText(info.achievement),
    inviteHook: cleanText(info.inviteHook),
    suggestedTopic: cleanText(info.suggestedTopic, 300),
    profileUrl: safeUrl(info.profileUrl),
    sourceUrl: safeUrl(info.sourceUrl),
    origin: cleanText(info.origin, 100),
    status: 'to_review',
    priority: ['high', 'medium', 'low'].includes(info.priority) ? info.priority : 'medium',
    notes: '',
    draft: null,
    addedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function founderKey(id, name) {
  if (hasText(id) && /^[\w-]{1,120}$/.test(id)) return id;
  return hasText(name) ? `founder-${name.toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')}` : null;
}

function firstSentence(text) {
  if (!hasText(text)) return null;
  const match = String(text).match(/^.*?[.!?](\s|$)/);
  return (match ? match[0] : String(text)).trim();
}

function founderFromGuest(item) {
  return {
    id: founderKey(item.id, item.fullName), name: item.fullName, role: item.role, company: item.company,
    background: item.whyInteresting, achievement: firstSentence(item.recentNews), inviteHook: null,
    suggestedTopic: item.suggestedTopic, profileUrl: item.profileUrl,
    sourceUrl: objects(item.sources).map((x) => safeUrl(x.url)).find(Boolean) || null,
    origin: 'Guest Founders', priority: item.priority,
  };
}

function founderFromRadar(f, item) {
  return {
    id: founderKey(f.id, f.name), name: f.name, role: f.role, company: f.company,
    background: f.background, achievement: f.achievement, inviteHook: f.inviteHook,
    suggestedTopic: f.suggestedTopic, profileUrl: f.profileUrl,
    sourceUrl: objects(f.sources).map((x) => safeUrl(x.url)).find(Boolean)
      || objects(item.sources).map((x) => safeUrl(x.url)).find(Boolean) || null,
    origin: 'Founder Radar', priority: null,
  };
}

function shortlistButton(info, s) {
  if (!info || !info.id || !hasText(info.name)) return null;
  const button = el('button', { type: 'button', className: 'btn btn-small shortlist-btn', dataset: { shortlistId: info.id } });
  button.addEventListener('click', () => {
    if (state.mode === 'demo' || s.isDemo) return;
    const store = readOutreach();
    if (store.founders[info.id]) {
      document.getElementById(`outreach-${info.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    store.founders[info.id] = makeEntry(info);
    if (writeOutreach(store)) {
      announce(`${info.name} was added to the outreach tracker in this browser.`);
      renderOutreach();
    }
  });
  updateShortlistButton(button, s.isDemo);
  return button;
}

function shortlistButtonForGuest(item, s) {
  return shortlistButton(founderFromGuest(item), s);
}

function updateShortlistButton(button, isDemo) {
  const inList = Boolean(readOutreach().founders[button.dataset.shortlistId]);
  if (isDemo || state.mode === 'demo') {
    button.disabled = true;
    button.textContent = 'Shortlist (off in demo)';
    return;
  }
  button.disabled = false;
  button.classList.toggle('is-added', inList);
  button.textContent = inList ? '✓ In outreach tracker' : '+ Add to outreach shortlist';
  button.setAttribute('aria-label', inList ? 'Already in the outreach tracker. Go to it.' : 'Add to the outreach shortlist (saved only in this browser)');
}

function refreshShortlistButtons() {
  document.querySelectorAll('button[data-shortlist-id]').forEach((b) => updateShortlistButton(b, b.closest('.is-demo') !== null));
  const count = $('#summary-outreach-count');
  if (count) count.replaceChildren(String(Object.keys(readOutreach().founders).length), el('small', {}, ' founders'));
}

/** Drops a trailing source note such as "(TechCrunch, 30 Nov 2026)." from a sentence. */
function stripSourceNote(text) {
  return hasText(text) ? String(text).replace(/\s*\([^()]{2,80}\)\s*\.?\s*$/, '').trim() : null;
}

/** Personalised invitation draft from public facts. Never sent: copy only. */
function invitationDraft(entry) {
  const first = hasText(entry.name) ? entry.name.split(/\s+/)[0] : 'there';
  const achievement = stripSourceNote(entry.achievement);
  const topic = hasText(entry.suggestedTopic) ? entry.suggestedTopic : null;
  const lines = [
    `Subject: Speaking at RippleTalks in February 2027?`,
    '',
    `Hi ${first},`,
    '',
    'I’m reaching out from RippleTalks, where YC and top VC-backed founders meet.',
    '',
  ];
  if (achievement) lines.push(`Congratulations on the recent news: ${achievement.replace(/\.$/, '')}.`, '');
  if (hasText(entry.inviteHook)) lines.push(entry.inviteHook, '');
  else if (hasText(entry.company)) lines.push(`What you are building at ${entry.company} is exactly the kind of story our founders want to hear first-hand.`, '');
  lines.push(
    'We are planning a RippleTalks event for February 2027 and would love to explore having you join us as a speaker.'
      + (topic ? ` One topic we think our community would value: “${topic}”. We are happy to shape it around what you would most like to share.` : ''),
    '',
    '[Add the date, city, format and audience size once they are confirmed.]',
    '',
    'Would you be open to a short call in the next few weeks?',
    '',
    'Best,',
    '[Your name]',
    'RippleTalks');
  return lines.join('\n');
}

function setEntry(id, changes, { rerender = false } = {}) {
  const store = readOutreach();
  if (!store.founders[id]) return;
  Object.assign(store.founders[id], changes, { updatedAt: new Date().toISOString() });
  writeOutreach(store);
  if (rerender) renderOutreach();
}

function selectControl(label, options, value, onChange, idBase) {
  const id = `${idBase}-${label.toLowerCase().replace(/\s+/g, '-')}`;
  const select = el('select', { id, className: 'select' }, options.map((o) => el('option', { value: o.key, selected: o.key === value ? true : null }, o.label)));
  select.addEventListener('change', () => onChange(select.value));
  return el('div', { className: 'control' }, el('label', { for: id, className: 'field-label' }, label), select);
}

function renderOutreach() {
  const body = document.querySelector('[data-body-for="outreach"]');
  if (!body) return;
  if (state.mode === 'demo') {
    body.replaceChildren(stateBox('○', 'Hidden while the demonstration layout is shown',
      'Your outreach tracker is real, private data saved in this browser, so it is not mixed with fictional demo content. Turn off "Demo layout" to see it.'));
    refreshShortlistButtons();
    return;
  }
  const store = readOutreach();
  const entries = Object.values(store.founders).filter((e) => e && typeof e === 'object' && e.id);
  const statusIndex = new Map(OUTREACH_STATUSES.map((st, i) => [st.key, i]));
  const prioIndex = { high: 0, medium: 1, low: 2 };
  entries.sort((a, b) => (prioIndex[a.priority] ?? 3) - (prioIndex[b.priority] ?? 3)
    || (statusIndex.get(a.status) ?? 9) - (statusIndex.get(b.status) ?? 9)
    || String(a.name).localeCompare(String(b.name)));
  if (intel.outreachFilter !== 'all' && !statusIndex.has(intel.outreachFilter)) intel.outreachFilter = 'all';

  const counts = Object.fromEntries(OUTREACH_STATUSES.map((st) => [st.key, entries.filter((e) => e.status === st.key).length]));
  const chips = el('div', { className: 'chip-row', role: 'group', 'aria-label': 'Filter by invitation status' },
    [{ key: 'all', label: 'All', count: entries.length }, ...OUTREACH_STATUSES.map((st) => ({ ...st, count: counts[st.key] }))]
      .map((c) => el('button', { type: 'button', className: 'chip', dataset: { outreachFilter: c.key }, 'aria-pressed': String(intel.outreachFilter === c.key) },
        c.label, el('span', { className: 'chip-count' }, String(c.count)))));

  const importInput = el('input', { type: 'file', id: 'outreach-import', accept: 'application/json,.json', className: 'visually-hidden' });
  importInput.addEventListener('change', () => importOutreach(importInput));
  const exportBtn = el('button', { type: 'button', className: 'btn btn-small' }, 'Export backup (JSON)');
  exportBtn.addEventListener('click', exportOutreach);
  const toolbar = el('div', { className: 'outreach-toolbar' }, chips,
    el('div', { className: 'toolbar-actions' }, exportBtn,
      el('label', { for: 'outreach-import', className: 'btn btn-small file-btn' }, 'Import backup'), importInput));

  const visible = entries.filter((e) => intel.outreachFilter === 'all' || e.status === intel.outreachFilter);
  const list = entries.length === 0
    ? stateBox('☆', 'No founders saved yet',
      'Use "+ Add to outreach shortlist" on a Guest Founder card or a founder in the Radar. They will appear here with a status, priority, notes and an invitation draft.')
    : visible.length === 0
      ? stateBox('○', 'No founders with this status', 'Choose another status above, or "All".')
      : el('div', { className: 'card-grid outreach-grid' }, visible.map(renderOutreachCard));

  body.replaceChildren(toolbar, list);
  refreshShortlistButtons();
}

function renderOutreachCard(entry) {
  const idBase = `outreach-${entry.id}`;
  const status = OUTREACH_STATUSES.some((st) => st.key === entry.status) ? entry.status : 'to_review';
  const priority = ['high', 'medium', 'low'].includes(entry.priority) ? entry.priority : 'medium';
  const statusLabel = OUTREACH_STATUSES.find((st) => st.key === status).label;
  const tone = { confirmed: 'ok', declined: 'error', awaiting_reply: 'warn', contacted: 'warn' }[status] || 'neutral';

  const notesId = `${idBase}-notes`;
  const notes = el('textarea', { id: notesId, className: 'textarea', rows: '3', maxlength: '4000', placeholder: 'Private notes (only in this browser)' });
  notes.value = typeof entry.notes === 'string' ? entry.notes : '';
  const saved = el('span', { className: 'hint save-hint', 'aria-live': 'polite' });
  let timer = null;
  notes.addEventListener('input', () => {
    clearTimeout(timer);
    saved.textContent = 'Saving…';
    timer = setTimeout(() => { setEntry(entry.id, { notes: notes.value.slice(0, 4000) }); saved.textContent = 'Saved in this browser'; }, 400);
  });

  const draftArea = el('textarea', { id: `${idBase}-draft`, className: 'textarea draft-area', rows: '14', 'aria-label': `Invitation draft for ${entry.name}` });
  draftArea.value = hasText(entry.draft) ? entry.draft : '';
  draftArea.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => setEntry(entry.id, { draft: draftArea.value.slice(0, 8000) }), 400); });
  const draftPanel = el('div', { className: 'draft-panel', hidden: hasText(entry.draft) ? null : true },
    el('p', { className: 'draft-warning' }, el('strong', {}, 'Review before sending.'),
      ' This is a draft built from public information. Check every fact, fill in the [brackets], and send it yourself. This page never sends messages.'),
    draftArea,
    el('div', { className: 'card-actions' }, copyButton(() => draftArea.value, 'Copy draft', null)));
  const genBtn = el('button', { type: 'button', className: 'btn btn-small btn-primary' }, hasText(entry.draft) ? 'Regenerate draft' : 'Generate invitation draft');
  genBtn.addEventListener('click', () => {
    if (hasText(draftArea.value) && !window.confirm('Replace the current draft (including your edits) with a new one?')) return;
    draftArea.value = invitationDraft(entry);
    setEntry(entry.id, { draft: draftArea.value });
    draftPanel.hidden = false;
    genBtn.textContent = 'Regenerate draft';
    draftArea.focus();
  });
  const removeBtn = el('button', { type: 'button', className: 'btn btn-small btn-ghost' }, 'Remove');
  removeBtn.addEventListener('click', () => {
    if (!window.confirm(`Remove ${entry.name} from the outreach tracker in this browser? Notes and the draft will be deleted.`)) return;
    const store = readOutreach();
    delete store.founders[entry.id];
    writeOutreach(store);
    announce(`${entry.name} was removed from the outreach tracker.`);
    renderOutreach();
  });

  const facts = [
    hasText(entry.achievement) ? field('Recent achievement (public)', entry.achievement) : null,
    hasText(entry.background) ? field('Background (public)', entry.background) : null,
  ];
  const links = [entry.profileUrl ? externalLink(entry.profileUrl, 'Profile ↗', 'link-btn') : null,
    entry.sourceUrl ? externalLink(entry.sourceUrl, 'Source ↗', 'link-btn') : null].filter(Boolean);

  return el('article', { className: 'card outreach-card', id: anchorId(idBase) },
    el('div', { className: 'card-head' },
      el('div', { className: 'badge-row' },
        el('span', { className: `badge tone-${tone}` }, statusLabel),
        el('span', { className: `badge no-dot ${priority === 'high' ? 'tone-brand' : 'tone-neutral'}` }, `${priority[0].toUpperCase()}${priority.slice(1)} priority`)),
      el('h3', {}, entry.name || 'Name unavailable'),
      el('p', { className: 'card-sub' }, [entry.role, entry.company].filter(hasText).join(' · ') || 'Role and company unavailable'),
      el('span', { className: 'card-date' }, `From ${entry.origin || 'the dashboard'} · added ${formatDate(entry.addedAt) || 'unknown date'}`)),
    el('div', { className: 'control-row' },
      selectControl('Status', OUTREACH_STATUSES, status, (v) => setEntry(entry.id, { status: v }, { rerender: true }), idBase),
      selectControl('Priority', OUTREACH_PRIORITIES, priority, (v) => setEntry(entry.id, { priority: v }, { rerender: true }), idBase)),
    ...facts,
    el('div', { className: 'field' }, el('label', { for: notesId, className: 'field-label' }, 'Notes'), notes, saved),
    el('div', { className: 'card-actions' }, genBtn, ...links, removeBtn),
    draftPanel);
}

function exportOutreach() {
  const store = readOutreach();
  const blob = new Blob([JSON.stringify({ ...store, exportedAt: new Date().toISOString(), note: 'RippleTalks outreach tracker backup. Private: contains your notes.' }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: `rippletalks-outreach-${todayBogota() || 'backup'}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  announce('Outreach backup downloaded.');
}

function importOutreach(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  if (file.size > 2_000_000) { showNotice('error', 'Import failed.', 'That file is too large to be an outreach backup.'); return; }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      const incoming = data && typeof data.founders === 'object' ? Object.values(data.founders) : null;
      if (!incoming) throw new Error('This file is not an outreach backup.');
      const store = readOutreach();
      let added = 0; let updated = 0;
      for (const raw of incoming) {
        if (!raw || typeof raw !== 'object') continue;
        const id = founderKey(raw.id, raw.name);
        if (!id || !hasText(raw.name)) continue;
        const entry = makeEntry({ ...raw, id });
        entry.status = OUTREACH_STATUSES.some((st) => st.key === raw.status) ? raw.status : 'to_review';
        entry.notes = typeof raw.notes === 'string' ? raw.notes.slice(0, 4000) : '';
        entry.draft = typeof raw.draft === 'string' ? raw.draft.slice(0, 8000) : null;
        entry.addedAt = hasText(raw.addedAt) ? raw.addedAt : entry.addedAt;
        const existing = store.founders[id];
        // Keep whichever copy was changed most recently.
        if (existing && Date.parse(existing.updatedAt) > Date.parse(raw.updatedAt || 0)) continue;
        entry.updatedAt = hasText(raw.updatedAt) ? raw.updatedAt : entry.updatedAt;
        if (existing) updated += 1; else added += 1;
        store.founders[id] = entry;
      }
      writeOutreach(store);
      renderOutreach();
      showNotice('info', 'Outreach backup imported.', `${added} founder(s) added and ${updated} updated in this browser. Newer local changes were kept.`);
    } catch (error) {
      showNotice('error', 'Import failed.', error.message || 'The file could not be read.');
    }
  };
  reader.readAsText(file);
}

/* ---------- 5. Historical Intelligence ---------- */

function historyRange() {
  const today = todayBogota();
  const mode = intel.history.mode;
  if (mode === 'today') return { from: today, to: today };
  if (mode === '30d') return { from: addDays(today, -29), to: today };
  if (mode === 'custom' && isValidDay(intel.history.from) && isValidDay(intel.history.to)) {
    return intel.history.from <= intel.history.to
      ? { from: intel.history.from, to: intel.history.to } : { from: intel.history.to, to: intel.history.from };
  }
  return { from: addDays(today, -6), to: today };
}

async function loadHistoryDay(date) {
  if (state.dayCache[date]) return state.dayCache[date];
  const payload = validatePayload(await fetchJson(`${CONFIG.historyFolder}${date}.json`));
  state.dayCache[date] = payload;
  return payload;
}

/** The day an item was collected: its section's last successful update (Bogotá), else the file's day. */
function collectedDay(section, fileDate) {
  return (section && bogotaDate(section.lastSuccessfulUpdate)) || fileDate;
}

function aggregateHistory(days, range) {
  const groups = { themes: new Map(), founders: new Map(), radar: new Map(), topics: new Map() };
  const add = (group, key, label, date, extra = {}) => {
    if (!key || !isValidDay(date) || date < range.from || date > range.to) return;
    const g = groups[group];
    if (!g.has(key)) g.set(key, { key, label, dates: new Set(), where: new Set(), ...extra });
    const row = g.get(key);
    row.dates.add(date);
    if (extra.whereOne) row.where.add(extra.whereOne);
  };
  for (const { date, payload } of days) {
    const sec = payload.sections || {};
    const trending = sec.trending && typeof sec.trending === 'object' ? sec.trending : null;
    if (trending) {
      const d = collectedDay(trending, date);
      for (const item of objects(trending.items)) {
        add('topics', `topic:${item.id || item.headline}`, hasText(item.headline) ? item.headline : 'Untitled topic', d, { whereOne: 'Trending Topics' });
      }
    }
    const founders = sec.founders && typeof sec.founders === 'object' ? sec.founders : null;
    if (founders) {
      const d = collectedDay(founders, date);
      for (const item of objects(founders.items)) {
        const info = founderFromGuest(item);
        add('founders', info.id, info.name, d, { company: info.company, info, whereOne: 'Guest Founders' });
      }
    }
    const radar = sec.radar && typeof sec.radar === 'object' ? sec.radar : null;
    if (radar) {
      const d = collectedDay(radar, date);
      const cats = new Map(radarCategories(radar).map((c) => [c.key, c.title]));
      for (const item of objects(radar.items)) {
        add('radar', `radar:${item.id || item.title}`, hasText(item.title) ? item.title : 'Untitled item', d, { category: cats.get(item.category) || item.category, anchor: anchorId(item.id) });
        for (const t of Array.isArray(item.themes) ? item.themes.filter(hasText) : []) {
          add('themes', `theme:${t.toLowerCase()}`, t, d, { whereOne: 'Radar' });
        }
        for (const f of objects(item.founders)) {
          const info = founderFromRadar(f, item);
          add('founders', info.id, info.name, d, { company: info.company, info, whereOne: 'Radar' });
        }
      }
    }
    const ideas = sec.contentIdeas && typeof sec.contentIdeas === 'object' ? sec.contentIdeas : null;
    if (ideas) {
      const d = collectedDay(ideas, date);
      for (const item of objects(ideas.items)) {
        for (const t of Array.isArray(item.themes) ? item.themes.filter(hasText) : []) add('themes', `theme:${t.toLowerCase()}`, t, d, { whereOne: 'Content Ideas' });
      }
    }
  }
  const sortRows = (map) => [...map.values()].map((r) => ({ ...r, dates: [...r.dates].sort() }))
    .sort((a, b) => b.dates.length - a.dates.length || b.dates[b.dates.length - 1].localeCompare(a.dates[a.dates.length - 1]) || String(a.label).localeCompare(String(b.label)));
  return { themes: sortRows(groups.themes), founders: sortRows(groups.founders), radar: sortRows(groups.radar), topics: sortRows(groups.topics) };
}

function dayLinks(dates) {
  return el('span', { className: 'day-links' }, dates.flatMap((d, i) => [i ? ', ' : null,
    el('a', { href: `?day=${d}`, className: 'day-link', title: `Open the briefing saved for ${formatDay(d)}` }, formatDay(d).replace(/ \d{4}$/, ''))]));
}

const HISTORY_ROWS_SHOWN = 8;

function historyRow(r, extra) {
  return el('li', { className: 'hist-row' },
    el('div', { className: 'hist-main' },
      el('span', { className: 'hist-label' }, r.label),
      extra ? extra(r) : null),
    el('div', { className: 'hist-meta' },
      el('span', { className: `badge no-dot ${r.dates.length > 1 ? 'tone-brand' : 'tone-neutral'}` },
        r.dates.length > 1 ? `Recurring · ${r.dates.length} days` : '1 day'),
      el('span', { className: 'hint' }, 'Seen: ', dayLinks(r.dates))));
}

/** One list (most-recurring first). Long lists show the first rows and fold the rest. */
function historyTable(title, rows, { empty, extra } = {}) {
  const first = rows.slice(0, HISTORY_ROWS_SHOWN);
  const rest = rows.slice(HISTORY_ROWS_SHOWN);
  return el('section', { className: 'hist-group', 'aria-label': title },
    el('h3', {}, title, el('span', { className: 'chip-count' }, String(rows.length))),
    rows.length ? el('ul', { className: 'hist-list' }, first.map((r) => historyRow(r, extra)))
      : el('p', { className: 'state-text' }, empty || 'Nothing in this range.'),
    rest.length ? el('details', { className: 'hist-more' },
      el('summary', {}, `Show ${rest.length} more`),
      el('ul', { className: 'hist-list' }, rest.map((r) => historyRow(r, extra)))) : null);
}

async function renderHistory() {
  const body = document.querySelector('[data-body-for="history"]');
  if (!body) return;
  const status = document.querySelector('[data-status-for="history"]');
  const token = ++intel.history.token;

  const controls = historyControls();
  if (state.mode === 'demo') {
    body.replaceChildren(stateBox('○', 'Off while the demonstration layout is shown', 'History reads only real saved briefings. Turn off "Demo layout" to use it.'));
    if (status) status.replaceChildren(statusBadge('demo'));
    return;
  }
  if (!state.history.loaded) {
    body.replaceChildren(controls, state.history.error
      ? stateBox('⚠', 'Saved days unavailable', `The list of saved days could not be loaded (${state.history.error}).`)
      : stateBox('⏳', 'Loading saved days…', 'Reading data/history/index.json.'));
    return;
  }
  const range = historyRange();
  const inRange = state.history.days.filter((d) => d.date >= range.from && d.date <= range.to);
  if (status) status.replaceChildren(el('span', { className: 'badge no-dot tone-neutral' }, `${state.history.days.length} saved day(s) in the archive`));

  const rangeText = range.from === range.to ? formatDay(range.from) : `${formatDay(range.from)} – ${formatDay(range.to)}`;
  if (!inRange.length) {
    body.replaceChildren(controls, stateBox('○', `No saved briefings for ${rangeText}`,
      'Days without a saved briefing are skipped, never filled in.',
      state.history.days.length ? `Saved days: ${state.history.days.map((d) => formatDay(d.date)).join(', ')}.` : 'No saved days yet.'));
    return;
  }
  body.replaceChildren(controls, el('p', { className: 'state-text' }, `Loading ${inRange.length} saved day(s)…`));

  const loaded = []; const failed = [];
  await Promise.all(inRange.map(async (d) => {
    try { loaded.push({ date: d.date, payload: await loadHistoryDay(d.date) }); } catch { failed.push(d.date); }
  }));
  if (token !== intel.history.token) return; // a newer filter was chosen meanwhile
  loaded.sort((a, b) => a.date.localeCompare(b.date));
  const agg = aggregateHistory(loaded, range);

  const summary = el('div', { className: 'hist-summary' },
    el('p', {}, el('strong', {}, rangeText), ` · ${loaded.length} saved day(s) read: ${loaded.map((d) => formatDay(d.date)).join(', ')}.`),
    failed.length ? el('p', { className: 'unavailable' }, `Could not load: ${failed.map(formatDay).join(', ')}.`) : null,
    el('p', { className: 'state-text' },
      'Items are dated by the day they were collected (their section’s last successful update), not by the file they appear in, so data carried over unchanged is never counted twice. '
      + (state.history.days.length < 7 ? `Only ${state.history.days.length} day(s) are saved so far, so recurring patterns will become meaningful after more daily updates.` : '')));

  body.replaceChildren(controls, summary,
    el('div', { className: 'hist-grid' },
      historyTable('Recurring themes', agg.themes, { empty: 'No tagged themes in this range (themes started with the Radar).' }),
      historyTable('Founders', agg.founders, {
        extra: (r) => el('span', { className: 'hist-sub' }, [r.company, [...r.where].join(' + ')].filter(hasText).join(' · '),
          r.info ? shortlistButton(r.info, { isDemo: false }) : null),
      }),
      historyTable('Radar items & opportunities', agg.radar, {
        empty: 'No radar items in this range (the Radar started on 30 Nov 2026).',
        extra: (r) => el('span', { className: 'hist-sub' }, r.category || ''),
      }),
      historyTable('Trending topics', agg.topics)));
  refreshShortlistButtons();
}

function historyControls() {
  const modes = [['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['custom', 'Custom range']];
  const chips = el('div', { className: 'chip-row', role: 'group', 'aria-label': 'Choose a date range' },
    modes.map(([key, label]) => el('button', { type: 'button', className: 'chip', dataset: { histMode: key }, 'aria-pressed': String(intel.history.mode === key) }, label)));
  const range = historyRange();
  const from = el('input', { type: 'date', id: 'hist-from', className: 'day-input', value: range.from });
  const to = el('input', { type: 'date', id: 'hist-to', className: 'day-input', value: range.to });
  const apply = el('button', { type: 'button', className: 'btn btn-small btn-primary', id: 'hist-apply' }, 'Apply');
  apply.addEventListener('click', () => {
    if (!isValidDay(from.value) || !isValidDay(to.value)) { announce('Choose both dates first.'); return; }
    intel.history = { ...intel.history, mode: 'custom', from: from.value, to: to.value };
    renderHistory();
  });
  const custom = el('div', { className: 'hist-custom', hidden: intel.history.mode === 'custom' ? null : true },
    el('label', { for: 'hist-from', className: 'field-label' }, 'From'), from,
    el('label', { for: 'hist-to', className: 'field-label' }, 'To'), to, apply);
  return el('div', { className: 'hist-controls' }, chips, custom,
    el('p', { className: 'hint' }, 'Dates are Bogotá calendar days (COT). Today is ', formatDay(todayBogota()), '.'));
}

/* ---------- Hooks called by app.js ---------- */

function onHistoryIndexUpdated() { renderHistory(); }

function onModeChanged() {
  renderOutreach();
  renderHistory();
}

function initIntel() {
  // Radar, outreach and history filter chips (event delegation).
  document.addEventListener('click', (event) => {
    const radarChip = event.target.closest('button[data-radar-filter]');
    if (radarChip) {
      intel.radarFilter = radarChip.dataset.radarFilter;
      document.querySelectorAll('button[data-radar-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === radarChip)));
      document.querySelectorAll('[data-radar-group]').forEach((g) => { g.hidden = intel.radarFilter !== 'all' && g.dataset.radarGroup !== intel.radarFilter; });
      return;
    }
    const outChip = event.target.closest('button[data-outreach-filter]');
    if (outChip) { intel.outreachFilter = outChip.dataset.outreachFilter; renderOutreach(); return; }
    const histChip = event.target.closest('button[data-hist-mode]');
    if (histChip) {
      const mode = histChip.dataset.histMode;
      if (mode === 'custom') {
        const r = historyRange();
        intel.history = { ...intel.history, mode, from: intel.history.from || r.from, to: intel.history.to || r.to };
      } else {
        intel.history = { ...intel.history, mode };
      }
      renderHistory();
      return;
    }
    // In-page links to a radar card that is hidden by a filter: show all first.
    const link = event.target.closest('a[href^="#"]');
    if (link) {
      const target = document.getElementById(link.getAttribute('href').slice(1));
      if (target && target.closest('[data-radar-group][hidden]')) {
        intel.radarFilter = 'all';
        document.querySelectorAll('[data-radar-group]').forEach((g) => { g.hidden = false; });
        document.querySelectorAll('button[data-radar-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.radarFilter === 'all')));
      }
    }
  });
  // Another tab changed the tracker: show the same data here.
  window.addEventListener('storage', (event) => { if (event.key === INTEL.outreachKey) renderOutreach(); });
  renderOutreach();
}
