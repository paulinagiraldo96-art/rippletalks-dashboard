/*
  LinkedIn section: post cards and the "LinkedIn Content Insights" panel.
  Loaded before js/app.js; it uses app.js helpers (el, field, hasText, ...) only when called.

  Works with Buffer-fed files (accessMode "buffer") and hand-made files alike:
  every field is optional, and a missing value is shown as "Unavailable", never as 0.

  Calculated values (always labelled as calculated on the page):
  - Total interactions = reactions + comments + reposts, using only the numbers that exist.
    If one of them is missing, the total is marked "partial".
  - Interaction rate = total interactions ÷ impressions. Impressions and interactions both
    grow as a post ages, so the ratio compares an older post with a newer one more fairly
    than raw totals. Posts under 3 days old are marked "early numbers".
  - Ranking = position by interaction rate among the posts of that one tracker.
*/

const LI = {
  earlyDays: 3,          // posts younger than this (in days) are marked "early numbers"
  cadenceMonths: 6,      // months shown in the posting-rhythm bars
  embedPrefix: 'https://www.linkedin.com/embed/feed/update/urn:li:',
};

/* ---------- small helpers ---------- */

function liNumber(v) { return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null; }

/** Day only, in Bogotá time: "27 Nov 2026". */
function liDay(iso) {
  if (!hasText(iso)) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return formatDay(iso);
  const day = bogotaDate(iso);
  return day ? formatDay(day) : null;
}

/** Whole days between two YYYY-MM-DD days (b - a). */
function liDaysBetween(a, b) {
  if (!isValidDay(a) || !isValidDay(b)) return null;
  const ms = (d) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
  return Math.round((ms(b) - ms(a)) / 86400000);
}

function liMedian(values) {
  const v = values.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

function liPct(x) { return `${(x * 100).toFixed(1)}%`; }

/** Interactions for one post: sum of available numbers, and whether any part is missing. */
function liInteractions(item) {
  const m = item && item.metrics && typeof item.metrics === 'object' ? item.metrics : {};
  const parts = [liNumber(m.reactionCount), liNumber(m.commentCount), liNumber(m.repostCount)];
  const have = parts.filter((p) => p !== null);
  return {
    total: have.length ? have.reduce((a, b) => a + b, 0) : null,
    partial: have.length > 0 && have.length < parts.length,
    impressions: liNumber(m.impressionCount),
  };
}

/** The "as of" day for a tracker: its last successful update (Bogotá). */
function liAsOf(t) { return bogotaDate(t.lastSuccessfulUpdate) || bogotaDate(new Date().toISOString()); }

/**
 * Stats for one tracker's posts: interactions, rate, rank, age, "new" flag.
 * Returned in the same order as t.items.
 */
function liPostStats(t) {
  const asOf = liAsOf(t);
  const prev = Array.isArray(t.raw.previousSuccessfulPostIds) ? new Set(t.raw.previousSuccessfulPostIds.map(String)) : null;
  const rows = t.items.map((item) => {
    const it = liInteractions(item);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(item.publishedAt)) ? item.publishedAt : bogotaDate(item.publishedAt);
    const age = day && asOf ? liDaysBetween(day, asOf) : null;
    return {
      item, ...it, age,
      rate: it.total !== null && it.impressions ? it.total / it.impressions : null,
      isNew: prev ? !prev.has(String(item.id || item.url)) : null,
      rank: null,
    };
  });
  const ranked = rows.filter((r) => r.rate !== null).sort((a, b) => b.rate - a.rate);
  ranked.forEach((r, i) => { r.rank = i + 1; });
  return { rows, rankedCount: ranked.length, asOf };
}

/* ---------- post card ---------- */

function renderLinkedInCard(item, index, s, stats) {
  const m = item.metrics && typeof item.metrics === 'object' ? item.metrics : {};
  const fromBuffer = s.raw.accessMode === 'buffer';
  const row = stats ? stats.rows[index] : null;
  const isOldStyle = hasText(item.text); // older files (29 Nov archive, demo) carry the post's own words

  // Old-style cards (hand-recorded text) keep their original layout.
  if (isOldStyle || !s.raw.accessMode || (!fromBuffer && !hasText(item.summary) && !hasText(item.category))) {
    return liOldCard(item, index, s, m);
  }

  const badges = [];
  if (row && row.isNew === true) badges.push(el('span', { className: 'badge tone-ok li-chip' }, 'New since last update'));
  if (hasText(item.category)) badges.push(el('span', { className: 'badge tone-neutral li-chip' }, item.category));
  if (item.mediaType === 'video') badges.push(el('span', { className: 'badge tone-brand no-dot li-chip' }, '▶ Video'));

  const metricBox = (label, value, note) => el('div', { className: 'metric' },
    el('span', { className: 'metric-label' }, label),
    value !== null && value !== undefined ? el('span', { className: 'metric-value' }, value) : unavailableText(),
    note ? el('span', { className: 'hint li-metric-note' }, note) : null);

  const total = row ? row.total : liInteractions(item).total;
  const partial = row ? row.partial : liInteractions(item).partial;
  const rankText = row && row.rank ? `#${row.rank} of ${stats.rankedCount}` : null;
  const rankNote = row && row.rank
    ? `${liPct(row.rate)} of impressions${row.age !== null && row.age < LI.earlyDays ? ' · early numbers' : ''}`
    : (row && row.impressions === 0 ? 'no impressions reported' : null);

  return el('article', { className: 'card li-card' },
    el('div', { className: 'card-head' },
      el('p', { className: 'card-rank' }, `POST ${index + 1}`),
      el('span', { className: 'card-date' }, liDay(item.publishedAt) || 'Date unavailable')),
    badges.length ? el('div', { className: 'li-chips' }, badges) : null,
    hasText(item.summary) ? el('p', { className: 'card-text' }, item.summary) : unavailableText('Summary unavailable'),
    hasText(item.keyTakeaway) ? el('p', { className: 'li-takeaway' }, el('strong', {}, 'Key takeaway: '), item.keyTakeaway) : null,
    liVideo(item),
    field('Engagement', el('div', { className: 'metrics li-metrics' },
      metricBox('Reactions', formatMetric(m.reactionCount)),
      metricBox('Comments', formatMetric(m.commentCount)),
      metricBox('Reposts', formatMetric(m.repostCount)),
      metricBox('Total interactions', formatMetric(total), total !== null ? (partial ? 'calculated · partial' : 'calculated') : null),
      metricBox('Impressions', formatMetric(m.impressionCount)),
      metricBox('Rank (interaction rate)', rankText, rankNote ? `calculated · ${rankNote}` : null))),
    fromBuffer && hasText(item.metricsUpdatedAt)
      ? el('p', { className: 'hint card-sub' }, `Metrics via Buffer, updated ${liDay(item.metricsUpdatedAt)}`) : null,
    item.repurpose && (hasText(item.repurpose.idea) || hasText(item.repurpose.format)) || (Array.isArray(item.topics) && item.topics.length)
      ? el('details', { className: 'li-details' },
          el('summary', {}, 'Repurposing idea and topics'),
          item.repurpose && hasText(item.repurpose.idea)
            ? el('p', {}, el('strong', {}, `${hasText(item.repurpose.format) ? item.repurpose.format : 'Idea'}: `), item.repurpose.idea) : null,
          Array.isArray(item.topics) && item.topics.length
            ? el('p', { className: 'hint' }, 'Topics: ', item.topics.filter(hasText).join(' · ')) : null)
      : null,
    el('div', { className: 'card-actions' },
      safeUrl(item.url) ? externalLink(item.url, 'View on LinkedIn ↗', 'link-btn') : field('Link', unavailableText())));
}

/**
 * Video preview: LinkedIn's own embed (no Buffer media links are used).
 * It loads by itself when the card scrolls near the screen; the play block can also be
 * clicked to load it straight away. A "Watch video on LinkedIn" link is always shown too.
 */
let liVideoObserver = null;
function liLoadEmbed(box) {
  if (box.dataset.loaded === '1') return;
  box.dataset.loaded = '1';
  if (liVideoObserver) liVideoObserver.unobserve(box);
  const frame = el('iframe', {
    src: box.dataset.embed, title: 'LinkedIn post video preview', allowfullscreen: true,
    referrerpolicy: 'strict-origin-when-cross-origin', className: 'li-embed',
  });
  box.replaceChildren(frame);
}
function liVideo(item) {
  if (item.mediaType !== 'video') return null;
  const embed = hasText(item.embedUrl) && String(item.embedUrl).startsWith(LI.embedPrefix) && safeUrl(item.embedUrl) ? item.embedUrl : null;
  const watch = safeUrl(item.url) ? externalLink(item.url, '▶ Watch video on LinkedIn ↗', 'link-btn') : null;
  if (!embed) return watch ? el('div', { className: 'li-video' }, watch) : null;

  const frameBox = el('div', { className: 'li-video-frame', dataset: { embed } });
  const play = el('button', { type: 'button', className: 'li-video-poster', 'aria-label': 'Play video preview' },
    el('span', { className: 'li-play', 'aria-hidden': 'true' }, '▶'),
    el('span', { className: 'li-poster-label' }, 'Video preview'),
    el('span', { className: 'hint' }, 'Loads from LinkedIn'));
  play.addEventListener('click', () => liLoadEmbed(frameBox));
  frameBox.append(play);

  if ('IntersectionObserver' in window) {
    if (!liVideoObserver) {
      liVideoObserver = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) liLoadEmbed(e.target);
      }, { rootMargin: '400px 0px' });
    }
    liVideoObserver.observe(frameBox);
  } else {
    liLoadEmbed(frameBox);
  }
  return el('div', { className: 'li-video' }, frameBox, watch);
}

/** Layout used by older files that carry the post's own text (unchanged behaviour). */
function liOldCard(item, index, s, m) {
  const metricDefs = [['Reactions', m.reactionCount], ['Comments', m.commentCount], ['Reposts', m.repostCount]];
  return el('article', { className: 'card' },
    el('div', { className: 'card-head' },
      el('p', { className: 'card-rank' }, `POST ${index + 1}`),
      el('span', { className: 'card-date' }, liDay(item.publishedAt) || 'Date unavailable')),
    hasText(item.text) ? el('p', { className: 'card-text post-text' }, item.text)
      : hasText(item.summary) ? el('p', { className: 'card-text' }, item.summary)
      : unavailableText('Post text unavailable'),
    field(s.raw.accessMode === 'official_api'
      ? 'Engagement (not requested from the LinkedIn API)'
      : 'Engagement (only if visible to the person who recorded it)',
      el('div', { className: 'metrics' }, metricDefs.map(([label, value]) => {
        const shown = formatMetric(value);
        return el('div', { className: 'metric' },
          el('span', { className: 'metric-label' }, label),
          shown ? el('span', { className: 'metric-value' }, shown) : unavailableText());
      }))),
    el('div', { className: 'card-actions' },
      safeUrl(item.url) ? externalLink(item.url, 'Open post on LinkedIn ↗', 'link-btn') : field('Link', unavailableText())));
}

/* ---------- posting rhythm + reminder ---------- */

function liCadence(t) {
  const c = t.raw.cadence && typeof t.raw.cadence === 'object' ? t.raw.cadence : null;
  let days = c && Array.isArray(c.postDays) ? c.postDays.filter(isValidDay) : [];
  // Manual files: fall back to the posts on the page.
  if (!days.length) days = t.items.map((i) => (/^\d{4}-\d{2}-\d{2}$/.test(String(i.publishedAt)) ? i.publishedAt : bogotaDate(i.publishedAt))).filter(isValidDay);
  days = [...days].sort().reverse();
  const asOf = liAsOf(t);
  if (!days.length || !asOf) return null;
  const gaps = [];
  for (let i = 0; i < days.length - 1; i += 1) gaps.push(liDaysBetween(days[i + 1], days[i]));
  const sinceLast = liDaysBetween(days[0], asOf);
  const usualGap = liMedian(gaps);
  const last30 = days.filter((d) => liDaysBetween(d, asOf) <= 29).length;
  return { days, gaps, sinceLast, usualGap, last30, asOf, fromWindow: !!(c && c.postDays), from: c && c.from };
}

function liCadencePanel(t) {
  const c = liCadence(t);
  if (!c) return el('p', { className: 'hint' }, 'Posting rhythm unavailable (no post dates).');
  // Posts per month, last N months up to the as-of day.
  const [ay, am] = c.asOf.split('-').map(Number);
  const months = [];
  for (let i = LI.cadenceMonths - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(ay, am - 1 - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    months.push({ key, label: new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(d), n: c.days.filter((x) => x.startsWith(key)).length });
  }
  const max = Math.max(1, ...months.map((m) => m.n));
  const bars = el('div', { className: 'li-bars', role: 'img', 'aria-label': `Posts per month: ${months.map((m) => `${m.label} ${m.n}`).join(', ')}` },
    months.map((m) => {
      const bar = el('span', { className: 'li-bar' });
      bar.style.height = `${Math.round((m.n / max) * 100)}%`;
      return el('div', { className: 'li-bar-col' },
        el('span', { className: 'li-bar-n' }, String(m.n)),
        el('div', { className: 'li-bar-track' }, bar),
        el('span', { className: 'li-bar-label' }, m.label));
    }));

  const overdue = c.usualGap !== null && c.sinceLast > c.usualGap;
  const gapText = c.usualGap !== null ? `about ${Math.round(c.usualGap)} day(s)` : 'not enough posts to tell';
  const reminder = el('div', { className: `notice ${overdue ? 'is-warn' : ''} li-reminder` },
    el('span', { className: 'notice-icon', 'aria-hidden': 'true' }, overdue ? '⏰' : '✓'),
    el('div', {},
      el('p', { className: 'notice-title' }, overdue ? 'Reminder: time to post' : 'Posting rhythm on track'),
      el('p', {}, `Last post ${c.sinceLast} day(s) before ${formatDay(c.asOf)}. Usual gap between posts: ${gapText}.`)));

  return el('div', { className: 'li-cadence' },
    el('p', { className: 'field-label' }, 'Posting rhythm (observed)'),
    reminder,
    bars,
    el('p', { className: 'hint' },
      `${c.last30} post(s) in the 30 days to ${formatDay(c.asOf)}. Usual gap = median days between posts`,
      c.fromWindow && isValidDay(c.from) ? ` since ${formatDay(c.from)} (all sent posts Buffer has).` : ' (from the posts listed above).'));
}

/* ---------- insights panel ---------- */

function liInsightsPanel(t, label) {
  const stats = liPostStats(t);
  const rows = stats.rows;
  const facts = [];
  const totals = rows.filter((r) => r.total !== null);
  if (totals.length) {
    const avg = totals.reduce((a, r) => a + r.total, 0) / totals.length;
    const anyPartial = totals.some((r) => r.partial);
    facts.push(['Average interactions per post', `${avg.toFixed(1)} across ${totals.length} post(s)${anyPartial ? ' (partial: reposts unavailable)' : ''}`]);
  } else facts.push(['Average interactions per post', null]);

  const best = rows.find((r) => r.rank === 1);
  facts.push(['Best-performing post (by interaction rate)', best
    ? `${liDay(best.item.publishedAt) || 'Undated'}: ${hasText(best.item.summary) ? best.item.summary : 'summary unavailable'} (${liPct(best.rate)})` : null]);

  const byCat = new Map();
  for (const r of rows) {
    if (!hasText(r.item.category) || r.rate === null) continue;
    if (!byCat.has(r.item.category)) byCat.set(r.item.category, []);
    byCat.get(r.item.category).push(r.rate);
  }
  const cats = [...byCat.entries()].map(([k, v]) => ({ k, n: v.length, avg: v.reduce((a, b) => a + b, 0) / v.length })).sort((a, b) => b.avg - a.avg);
  facts.push(['Best-performing category', cats.length
    ? `${cats[0].k}: ${liPct(cats[0].avg)} average interaction rate over ${cats[0].n} post(s)${cats[0].n === 1 ? ' (a single post)' : ''}` : null]);

  const topicCount = new Map();
  for (const r of rows) for (const topic of (Array.isArray(r.item.topics) ? r.item.topics : [])) {
    if (hasText(topic)) topicCount.set(topic, (topicCount.get(topic) || 0) + 1);
  }
  const topics = [...topicCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4);
  facts.push(['Most frequent topics', topics.length ? topics.map(([k, n]) => `${k} (${n})`).join(' · ') : null]);

  const withImp = rows.filter((r) => r.impressions !== null);
  if (withImp.length) {
    const avgImp = withImp.reduce((a, r) => a + r.impressions, 0) / withImp.length;
    const comments = rows.reduce((a, r) => a + (liNumber(r.item.metrics && r.item.metrics.commentCount) || 0), 0);
    facts.push(['Observed pattern', `Average ${Math.round(avgImp).toLocaleString('en-US')} impressions per post; ${comments} comment(s) across ${rows.length} posts.`]);
  }

  const ins = t.raw.insights && typeof t.raw.insights === 'object' ? t.raw.insights : {};
  const list = (arr) => (Array.isArray(arr) ? arr.filter(hasText) : []);
  const hyps = list(ins.hypotheses);
  const recs = list(ins.recommendations);

  return el('section', { className: 'li-insights', 'aria-label': `LinkedIn Content Insights: ${label}` },
    el('h4', { className: 'li-insights-title' }, `LinkedIn Content Insights · ${label}`),
    el('div', { className: 'li-insights-grid' },
      el('div', { className: 'li-col' },
        el('p', { className: 'field-label' }, `Observed facts (calculated from the ${rows.length} posts above)`),
        el('dl', { className: 'li-facts' }, facts.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v === null ? unavailableText() : v)]))),
      el('div', { className: 'li-col' },
        liCadencePanel(t))),
    el('div', { className: 'li-insights-grid' },
      el('div', { className: 'li-col li-hyp' },
        el('p', { className: 'field-label' }, `AI hypotheses (Grok Bot, based on only ${rows.length} posts: treat with caution)`),
        hyps.length ? el('ul', {}, hyps.map((h) => el('li', {}, h))) : unavailableText('No hypotheses in this file')),
      el('div', { className: 'li-col' },
        el('p', { className: 'field-label' }, 'Recommendations (AI-suggested, based on these posts)'),
        recs.length ? el('ul', {}, recs.map((h) => el('li', {}, h))) : unavailableText('No recommendations in this file'))),
    liHistoryBox(t),
    el('p', { className: 'hint li-method' },
      'Calculated: total interactions = reactions + comments + reposts (available numbers only). ',
      'Rank = interaction rate (total interactions ÷ impressions), which compares older and newer posts more fairly than raw totals.'));
}

/* ---------- interactions over time (saved daily snapshots) ---------- */

function liHistoryBox(t) {
  const box = el('div', { className: 'li-history' },
    el('p', { className: 'field-label' }, 'Interactions over time (saved days)'),
    el('p', { className: 'hint' }, 'Reading saved days…'));
  liFillHistory(box, t.raw.id);
  return box;
}

async function liFillHistory(box, trackerId) {
  const viewDay = state.view && state.view.kind === 'day' ? state.view.date : null;
  try {
    if (!state.history.loaded && typeof loadIndex === 'function') await loadIndex();
    const days = state.history.days.map((d) => d.date).filter((d) => !viewDay || d <= viewDay);
    const points = [];
    for (const date of days) {
      let payload = state.dayCache[date];
      if (!payload) { payload = validatePayload(await fetchJson(`${CONFIG.historyFolder}${date}.json`)); state.dayCache[date] = payload; }
      const li = payload && payload.sections && payload.sections.linkedin;
      const tr = li && Array.isArray(li.trackers) ? li.trackers.find((x) => x && x.id === trackerId) : null;
      if (!tr || !Array.isArray(tr.items) || tr.items.every((i) => i && hasText(i.text))) continue; // only days with summary-style numbers
      const sums = tr.items.map((i) => liInteractions(i)).filter((x) => x.total !== null);
      if (!sums.length) continue;
      points.push({ date, total: sums.reduce((a, x) => a + x.total, 0), n: sums.length });
    }
    const lines = points.map((p) => el('li', {}, `${formatDay(p.date)}: ${p.total} interactions on the ${p.n} posts shown that day`));
    box.replaceChildren(box.firstChild,
      points.length ? el('ul', { className: 'li-history-list' }, lines) : null,
      el('p', { className: 'hint' }, points.length < 2
        ? `A trend appears after more saved days. ${points.length} saved day(s) with numbers so far. Past values are never filled in.`
        : 'Each saved day sums the posts shown that day, so a change can mean new posts as well as new interactions.'));
  } catch (error) {
    box.replaceChildren(box.firstChild, el('p', { className: 'hint' }, 'Saved days could not be read, so no trend is shown.'));
  }
}
