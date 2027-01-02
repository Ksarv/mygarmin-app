import {
  generateWeek, summarizeWeek, weekMode, alternatives, weekStart, addDays, cycleWeek, weekStartForCycleWeek,
  doseLine, blockLine, buildItem, weekReport, RATINGS, STATUSES, TYPE_NAMES, CRITERIA, DEFAULT_WEIGHTS, formatKg,
  weekVolume, volumeRows, lightenSession, testResults, personalRecords, plural, shortenSession, muscleFreshness, soreAdjust, FRESH_RULE, SORE_RULE, skillMap, ownedOn, adaptForEquipment, parseTestResult, mergeSessions, unmergeSession,
} from './engine.js';
import { Store } from './store.js';
import { BODY_RULE, bodyDue, emptyBody, withPhoto, withWaist, withBought } from './body.js';
import { importLegacy } from './legacy.js';
import {
  barChart, lineChart, miniLine, sparkline, heatmap, legend, tableView, installTooltips, tip, SERIES_COLORS, FAMILY, TYPE_FAMILY, zoneBar, focusBars, ring, vitalTile, bodyMap, eventSpans, EVENT_KINDS, yearStripes, HEAT_BINS, freshnessMap, effectRows, sleepWindowSvg, zoneWeeks, staircase, athleteRadar, batteryDays } from './charts.js';
import { sheetModel, countLabel } from './sheet.js';
import { weekIcs, DEFAULT_TIMES } from './calendar.js';
import { parseHeartRate, zoneOf, zoneClock } from './heartrate.js';
import { analyze, familyOf, FAMILY_NAME, THRESH, KEEP, journalRecord } from './pose.js';
import { loadModel, resetModel, processVideo, drawPose, frameAt, snapshot, modelInfo, MP_VERSION } from './posemodel.js';
import { matchWatch, dayMinutes, weekMinutes, movementBalance, weightTable, dailyHealth, kpis, readinessPlus as readiness, recoveryWeekPlus as recoveryWeek, watchConclusionsAll, withWatchFacts, LEVEL, runReport,
  zoneSetup, loadState, loadFocus, sessionZones, statusName, yearSummary, illnessWatch, YEAR_FAMILIES, snowDay, effects, sleepWindows, zonesByWeek, goalCoverage } from './insights.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const main = $('#main');
const store = new Store();
let lib, skills = null, goals = null, shopping = null, blocks = {};

const WEEKDAYS = ['Понеділок', 'Вівторок', 'Середа', 'Четвер', 'П’ятниця', 'Субота', 'Неділя'];
const DAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const SLOT = { AM: 'Ранок', MID: 'Обід', PM: 'Вечір' };
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const STATE_LABEL = { done: 'Виконано', partial: 'Частково', skipped: 'Пропущено', unmarked: 'Не відмічено', upcoming: 'Попереду', today: 'Сьогодні' };
const SPORT = { strength: 'Сила', yoga: 'Йога', cardio: 'Кардіо', running: 'Біг', rowing: 'Веслування', walking: 'Ходьба', mobility: 'Рухливість', pilates: 'Пілатес' };
/** «Розбір бігу»: each run repeat with its heart rate and cadence, the walk after it, and the advice. */
function runCard(r) {
  if (!r || (!r.rows.length && !r.tips.length)) return '';
  const cell = (v, unit = '') => (v == null ? '—' : `${esc(v)}${unit}`);
  const table = r.rows.length ? `<div class="tbl-wrap"><table class="grid"><thead><tr><th>№</th><th>Біг: пульс</th><th>Каденс</th><th>Ходьба: пульс</th></tr></thead><tbody>
    ${r.rows.map((x) => `<tr><td>${x.n}</td><td>${cell(x.hr)}${x.max_hr ? `<span class="muted"> / ${esc(x.max_hr)}</span>` : ''}</td><td>${cell(x.cadence)}</td><td>${cell(x.walk_hr)}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="small muted">Поділу на відрізки з годинника ще немає — онови дані Garmin.</p>';
  return `<div class="card"><h2>Розбір бігу</h2>${table}
    <ul class="list-plain concl">${r.tips.map((t) => `<li><span class="lvl ${t.level}" aria-hidden="true">${LEVEL[t.level]}</span><span>${esc(t.text)}</span></li>`).join('')}</ul></div>`;
}
const AWAY_MODE = { home: 'Без залу', resort: 'Курорт', sick: 'Хвороба' };
const shortRange = (a, b) => `${a.slice(8, 10)}.${a.slice(5, 7)}–${b.slice(8, 10)}.${b.slice(5, 7)}`;
const needsMat = (s, lib) => (s.blocks ?? []).some((b) => b.items.some((i) => lib.exercises[i.ex]?.mat));
const CARDIO_NOTE = {
  rower: 'На Fenix 7: профіль «Веслування в приміщенні» (Row Indoor) → меню → «Тренування» → календар або бібліотека — сам годинник його не запропонує. Якщо пульт гребного (Rogue M2) додано на годиннику як Smart Trainer (ANT+ FE-C), вати, темп і гребки запишуться самі; те саме веслування не записуй ще й у Rogue App. Головний орієнтир — розмовний тест.',
  treadmill: 'На Fenix 7: профіль «Бігова доріжка» → меню → «Тренування» (або тренування на сьогодні). Після бігу годинник запропонує ввести відстань із табло — введи, так темп точніший. Головний орієнтир — розмовний тест.',
  treadmill_walk: 'Швидка ходьба під нахилом. На Fenix 7 — профіль «Кардіо» (тренування на сьогодні). SHUA T9100: швидкі кнопки 3 / 6 / 9 для швидкості й нахилу, точніше — жовтими перемикачами. Поручні не тримай; орієнтир — розмовний тест.',
  bag: 'Боксерський мішок: бинти й рукавички обов’язково. На Fenix 7 — профіль «Кардіо»: годинник веде раунди й відпочинок за часом.',
  shadow: 'Бій з тінню: без мішка й рукавичок, удари в повітря без клацання в лікті. На Fenix 7 — профіль «Кардіо»: раунди й відпочинок за часом.',
  mix: 'Два тренажери за одне заняття: годинник підкаже, коли перейти з веслування на доріжку. Профіль «Кардіо» на Fenix 7; орієнтир — розмовний тест.',
};

function todayIso(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** «сьогодні о 08:45» or «30.11 о 22:10» for a moment the watch data was read. */
function freshLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = todayIso(d);
  return day === todayIso() ? `сьогодні о ${hm}` : `${day.slice(8, 10)}.${day.slice(5, 7)} о ${hm}`;
}
function dow(iso) { return (new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7; }
function dayLabel(iso) { const [, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; }
function rangeLabel(start) {
  const end = addDays(start, 6);
  const [, m1, d1] = start.split('-').map(Number), [, m2, d2] = end.split('-').map(Number);
  return m1 === m2 ? `${d1}–${d2} ${MONTHS[m2 - 1]}` : `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]}`;
}

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 3200);
}

// ------------------------------------------------------------------ data --
async function loadJson(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}
async function blockFor(id) {
  if (!blocks[id]) blocks[id] = await loadJson(`data/blocks/${id}.json`);
  return blocks[id];
}
function allPlans() { return store.plans().filter(Boolean).sort((a, b) => a.week - b.week); }
/** Plans with their journals, completed by what the watch recorded (weights, sets actually done). */
function history() { return allPlans().map((plan) => ({ plan, log: withWatchFacts(plan, store.log(plan.start), metricsOf(plan.start), lib) })); }
function recordsAll() { return personalRecords(history(), lib); }
function freshnessNow() {
  const now = new Date();
  const local = `${todayIso()}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const acts = metricsAll().flatMap((m) => m.activities ?? []);
  return muscleFreshness(history(), lib, local, acts);
}
/** «Як тіло сьогодні?»: freshness on the body and a one-tap way to adapt today's strength session. */
function bodyTodayCard(s) {
  if (!s || s.type !== 'strength' || s.test || resultOf(s)) return '';
  const rows = freshnessNow();
  const tired = rows.filter((r) => r.fresh < 70).sort((a, b) => a.fresh - b.fresh);
  const sore = s.sore ?? null;
  const label = (k, name) => (k === 'lower_back' ? 'Розгиначі спини' : name.split(' (')[0]);
  const chips = (list, kind, picked) => Object.entries(list).map(([k, name]) => `<button type="button" class="chip-btn${picked.includes(k) ? ' on' : ''}" data-sore-${kind}="${esc(k)}" aria-pressed="${picked.includes(k)}">${esc(label(k, name))}</button>`).join('');
  const head = tired.length ? `Ще втомлені: ${tired.slice(0, 3).map((r) => `${r.name.split(' (')[0].toLowerCase()} ${r.fresh} %`).join(', ')}` : 'Усі м’язи свіжі';
  return `<details class="card bodytoday"${sore ? ' open' : ''}><summary><span><b>Як тіло сьогодні?</b> <span class="small muted">· ${esc(head)}</span></span></summary>
    ${freshnessMap(rows, { sore: sore?.muscles ?? [] })}
    <p class="small muted" style="margin:4px 0 10px">Свіжість — за правилом: кожен робочий підхід за останні ${FRESH_RULE.hours} год знімає ${FRESH_RULE.perSet} % з головного м’яза й ${FRESH_RULE.perSet * FRESH_RULE.helper} % з допоміжних і зникає рівномірно; сноуборд, велосипед, біг і веслування — ${FRESH_RULE.minutesPerSet} хв як підхід. Торкнися м’яза — звідки втома.</p>
    ${sore ? `<div class="banner info"><b>Заняття підлаштовано</b><ul class="small" style="margin:6px 0">${sore.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul><button class="btn small" type="button" data-unsore="${esc(s.id)}">Повернути як було</button></div>`
    : `<p class="small" style="margin:0 0 6px"><b>Де болить?</b> Познач — і сьогоднішнє заняття підлаштується.</p>
    <div class="small muted">М’язи (крепатура) — вправи на них мінус ${Math.round((1 - SORE_RULE.cut) * 100)} % повторень</div><div class="chips">${chips(lib.muscles, 'm', [])}</div>
    <div class="small muted" style="margin-top:8px">Суглоби й поперек — вправи, що їх навантажують, замінюються</div><div class="chips">${chips(lib.injury_areas, 'j', [])}</div>
    <button class="btn primary small" type="button" id="sore-apply" data-sid="${esc(s.id)}" disabled style="margin-top:10px">Підлаштувати заняття</button>`}
  </details>`;
}
function bindBodyToday() {
  const pick = { m: new Set(), j: new Set() };
  const btn = $('#sore-apply');
  for (const kind of ['m', 'j']) $$(`[data-sore-${kind}]`).forEach((b) => b.addEventListener('click', () => {
    const k = b.getAttribute(`data-sore-${kind}`);
    pick[kind].has(k) ? pick[kind].delete(k) : pick[kind].add(k);
    b.classList.toggle('on', pick[kind].has(k)); b.setAttribute('aria-pressed', pick[kind].has(k));
    if (btn) btn.disabled = !pick.m.size && !pick.j.size;
  }));
  btn?.addEventListener('click', () => {
    const found = findSession(btn.dataset.sid);
    if (!found || resultOf(found.s)) return;
    const next = structuredClone(found.plan);
    const s = next.sessions.find((x) => x.id === found.s.id);
    const original = structuredClone(s);
    const owned = new Set(store.profile.equipment ?? Object.keys(lib.equipment));
    const notes = soreAdjust(s, { muscles: [...pick.m], joints: [...pick.j] }, lib, owned);
    if (!notes) { toast('Сьогоднішні вправи цих місць не навантажують — нічого міняти'); return; }
    s.sore = { date: todayIso(), muscles: [...pick.m], joints: [...pick.j], notes, original };
    next.changes = [...(next.changes ?? []), { session: s.title, name: 'Де болить', from: `${original.minutes} хв`, to: `${s.minutes} хв`, why: notes.join('; ') }];
    store.setPlan(next); route();
    toast(`Заняття підлаштовано${store.connected ? '; оновлюю Garmin' : ''}`);
    if (store.connected) runGarmin('apply', next.start);
  });
  $$('[data-unsore]').forEach((b) => b.addEventListener('click', () => {
    const found = findSession(b.dataset.unsore);
    if (!found?.s.sore?.original) return;
    const next = structuredClone(found.plan);
    const i = next.sessions.findIndex((x) => x.id === found.s.id);
    next.sessions[i] = next.sessions[i].sore.original;
    next.changes = (next.changes ?? []).filter((c) => !(c.session === next.sessions[i].title && c.name === 'Де болить'));
    store.setPlan(next); route();
    toast(`Повернуто як було${store.connected ? '; оновлюю Garmin' : ''}`);
    if (store.connected) runGarmin('apply', next.start);
  }));
}
/** Illness, trips, home weeks (profile.away) and benchmark days: the story layer of every time chart. */
function lifeEvents() {
  const out = (store.profile.away ?? []).filter((a) => EVENT_KINDS[a.mode] && a.from).map((a) => ({ from: a.from, to: a.to ?? a.from, kind: a.mode }));
  for (const p of allPlans()) for (const s of p.sessions) if (s.test && resultOf(s) && resultOf(s).status !== 'skipped') out.push({ from: s.date, to: s.date, kind: 'test' });
  return out.filter((e) => e.from <= todayIso());
}
const MEDAL = '<svg class="medal" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 2h3l1.6 5.4L14.2 2h3l-2.6 7.2A6.5 6.5 0 1 1 8.6 9.3z" fill="var(--c3)" opacity=".55"/><circle cx="12" cy="15" r="6" fill="var(--amber)"/><circle cx="12" cy="15" r="4" fill="none" stroke="var(--card)" stroke-width="1.4" opacity=".8"/></svg>';
const RECORD_KIND = { reps: 'повторення', seconds: 'утримання', kg: 'вага', set: 'підхід', variation: 'новий щабель', test: 'контрольний тест' };
function recordItems(list) {
  return `<ul class="records">${list.map((r) => `<li>${MEDAL}<div><b>${esc(r.kind === 'variation' || r.kind === 'test' ? r.text : r.name)}</b>${r.kind === 'variation' || r.kind === 'test' ? '' : `<div class="small">${esc(r.text)}</div>`}<div class="small muted">${esc(RECORD_KIND[r.kind])} · ${WEEKDAYS[dow(r.date)].toLowerCase()}, ${dayLabel(r.date)}</div></div></li>`).join('')}</ul>`;
}
function recordsCard() {
  const { list, best } = recordsAll();
  const since = addDays(todayIso(), -42);
  const recent = list.filter((r) => r.date >= since).reverse();
  const tops = Object.entries(best).map(([id, b]) => ({ id, ex: libEx(id), b })).filter((x) => x.ex).sort((a, b) => (a.b.date < b.b.date ? 1 : -1));
  const bestLine = (x) => (x.ex.load !== 'bodyweight' && x.b.kg != null ? `${x.ex.load === 'each_dumbbell' ? 'по ' : ''}${formatKg(x.b.kg)} × ${x.b.amount}${x.ex.unit === 'seconds' ? ' с' : ''}` : x.ex.unit === 'seconds' ? `${x.b.amount} с` : `${x.b.amount} повт.`) + (x.ex.sides ? ' на сторону' : '');
  return `<div class="card"><div class="row"><h3 style="margin:0">Рекорди</h3><span class="small muted">${recent.length ? `${recent.length} за 6 тижнів` : 'поки немає'}</span></div>
    <p class="small muted" style="margin:4px 0 8px">Лише з виконаного: заняття «Виконано» або вправа з власною оцінкою. Перший раз — точка відліку, рекорд — коли краще за все попереднє.</p>
    ${recent.length ? recordItems(recent.slice(0, 6)) : '<p class="small" style="margin:0">Перший рекорд з’явиться, щойно котрусь вправу зробиш більше або важче, ніж будь-коли.</p>'}
    ${tops.length ? `<details class="more"><summary>Найкращі результати · ${tops.length} вправ</summary><div class="tbl-wrap"><table class="grid"><thead><tr><th>Вправа</th><th>Найкраще</th><th>Коли</th></tr></thead><tbody>${tops.map((x) => `<tr><td><a href="#guide/${esc(x.id)}">${esc(x.ex.name)}</a></td><td class="num">${esc(bestLine(x))}</td><td class="num">${esc(shortDate(x.b.date))}</td></tr>`).join('')}</tbody></table></div></details>` : ''}</div>`;
}
function findSession(id) {
  for (const plan of allPlans()) {
    const s = plan.sessions.find((x) => x.id === id);
    if (s) return { plan, s };
  }
  return null;
}
function resultOf(s) { return store.log(weekStart(s.date)).sessions[s.id] ?? null; }
function stateOf(s) {
  const r = resultOf(s);
  if (r) return r.status;
  if (s.date === todayIso()) return 'today';
  return s.date > todayIso() ? 'upcoming' : 'unmarked';
}
function chip(s) {
  if (s.optional && !resultOf(s)) return '<span class="chip opt">Необов’язково</span>';
  const st = stateOf(s);
  return `<span class="chip ${st}">${STATE_LABEL[st]}</span>`;
}
function libEx(id) { return lib.exercises[id] ?? null; }
function metricsOf(start) { return store.get(`garmin/metrics/${start}.json`); }
function metricsAll() { return store.list('garmin/metrics/').sort().map((p) => store.get(p)).filter(Boolean); }
function healthAll() { return dailyHealth(metricsAll()); }
/** Sessions of this week marked done in the journal that the watch did not record. */
function unrecordedThisWeek(today) {
  const plan = store.plan(weekStart(today));
  if (!plan) return 0;
  const w = watchMap(plan), log = store.log(plan.start);
  return plan.sessions.filter((s) => s.date <= today && ['done', 'partial'].includes(log.sessions?.[s.id]?.status) && !w[s.id]).length;
}
function watchMap(plan) { return matchWatch(plan.sessions, metricsOf(plan.start), store.log(plan.start)); }
function watchLine(w) {
  if (!w) return '';
  const sets = (w.exercises ?? []).reduce((a, e) => a + (e.sets || 0), 0);
  return `⌚ ${Math.round(w.minutes)} хв${w.avg_hr ? ` · ${w.avg_hr} уд/хв` : ''}${sets ? ` · ${sets} підх.` : ''}`;
}
function watchSets(e) {
  if (!e) return '';
  const parts = e.reps?.length ? e.reps.join(', ') + ' повт.' : e.seconds?.length ? e.seconds.join(', ') + ' с' : `${e.sets} підх.`;
  return `⌚ ${parts}${e.kg ? ' × ' + formatKg(e.kg) : ''}`;
}
const FAMILY_OF = (s) => FAMILY[TYPE_FAMILY[s.type] ?? 'flex'];
const READY = { good: 'у нормі', caution: 'обережно', low: 'відновлення' };
function fetchedText(today = todayIso()) {
  if (autoFetching) return 'Оновлюю дані з годинника… ';
  const f = freshLabel(metricsOf(weekStart(today))?.fetched_at ?? '');
  const failed = autoFetchFailed ? 'Останнє оновлення не вдалося. ' : '';
  return f ? `${failed}Дані годинника отримано ${f}; оновлюються щоразу, коли відкриваєш застосунок. ` : failed;
}
function fetchedLine(today) { return `<span id="fetched-line">${esc(fetchedText(today))}</span>`; }
/** Repaint only the freshness line, so a running refresh never re-renders the page under your finger. */
function paintFetched() { const el = document.getElementById('fetched-line'); if (el) el.textContent = fetchedText(); }
const STATUS_COLOR = { good: 'var(--ok)', caution: 'var(--amber)', low: 'var(--bad)', info: 'var(--muted)' };
/** The overnight vitals behind today's readiness, each against the person's own norm. */
function vitalTiles(rd, today) {
  const health = healthAll().filter((d) => d.date <= today);
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(rd.date, i - 13)).map((date) => health.find((d) => d.date === date) ?? { date });
  const base = health.filter((d) => d.date < rd.date).slice(-28);
  const med = (k) => { const v = base.map((d) => d[k]).filter((x) => x != null).sort((a, b) => a - b); return v.length >= 5 ? (v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; };
  const day = health.find((d) => d.date === rd.date) ?? {};
  const sig = Object.fromEntries(rd.signals.map((x) => [x.key, x]));
  const n1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  const tiles = [];
  const add = (key, label, unit, dec, band, delta, level) => {
    if (day[key] == null) return;
    tiles.push(vitalTile({ label, value: day[key], unit, decimals: dec, level, icon: LEVEL[level], delta, band, series: last14.map((d) => ({ value: d[key] ?? null })) }));
  };
  const b = { rhr: med('resting_hr'), hrv: med('hrv_night_ms'), resp: med('resp_night'), bb: med('bb_wake') };
  if (b.rhr != null) { const d = day.resting_hr - b.rhr; add('resting_hr', 'Пульс спокою', 'уд/хв', 0, [b.rhr - 3, b.rhr + 3], `${d > 0 ? '+' : d < 0 ? '−' : '±'}${n1(Math.abs(d))} до норми ${n1(b.rhr)}`, sig.resting_hr?.level ?? 'info'); }
  if (b.hrv != null) { const pct = Math.round((day.hrv_night_ms / b.hrv - 1) * 100); add('hrv_night_ms', 'HRV уночі', 'мс', 0, [b.hrv * 0.92, b.hrv * 1.15], `${pct > 0 ? '+' : pct < 0 ? '−' : '±'}${Math.abs(pct)} % від норми ${n1(b.hrv)}`, sig.hrv_night_ms?.level ?? 'info'); }
  add('sleep_hours', 'Сон', 'год', 1, [7, 9], 'ціль 7–9 год', sig.sleep_hours?.level ?? 'info');
  if (b.resp != null) { const d = day.resp_night - b.resp; add('resp_night', 'Дихання вночі', 'вд/хв', 1, [b.resp - 1, b.resp + 1], `${d > 0 ? '+' : d < 0 ? '−' : '±'}${n1(Math.abs(d))} до норми ${n1(b.resp)}`, sig.resp_night?.level ?? 'info'); }
  if (b.bb != null) { const d = day.bb_wake - b.bb; add('bb_wake', 'Body Battery', 'після сну', 0, [b.bb - 20, 100], `${d >= 0 ? '+' : '−'}${Math.round(Math.abs(d))} до норми ${Math.round(b.bb)}`, -d >= 30 ? 'low' : -d >= 20 ? 'caution' : 'good'); }
  return tiles.join('');
}
function readinessCard(rd, today) {
  if (rd.level === 'unknown') return '';
  const when = rd.date === today ? 'сьогодні' : `за ${rd.date.slice(8, 10)}.${rd.date.slice(5, 7)}`;
  const tr = rd.signals.find((x) => x.key === 'tr');
  const hero = tr ? ring(tr.value, 100, { size: 76, stroke: 8, color: STATUS_COLOR[rd.level], label: String(tr.value), sub: 'Garmin' }) : `<span class="big-lvl lvl ${rd.level}" aria-hidden="true">${LEVEL[rd.level]}</span>`;
  return `<div class="card ready ${rd.level}"><div class="hero"><div>${hero}</div><div><div class="row"><b>Готовність ${when}</b><span class="chip level ${rd.level}">${LEVEL[rd.level]} ${READY[rd.level]}</span></div>
      <p style="margin:6px 0 0">${esc(rd.advice)}</p></div></div>
    <div class="vitals">${vitalTiles(rd, today)}</div>
    ${tr ? `<p class="small muted" style="margin:6px 0 0">Garmin Training Readiness ${esc(tr.text)}.</p>` : ''}
    ${store.connected ? '<button class="btn small" type="button" id="refresh-watch">Оновити дані годинника</button>' : ''}
    <p class="small muted" style="margin:6px 0 0">${fetchedLine(today)}Сіра смуга — твоя норма (медіана попередніх днів), помаранчеві точки — дні поза нею.</p></div>`;
}
/** One conclusion: the headline sentence visible, the rest and a small picture on tap. */
function insightCard(c, open = false) {
  // The headline is the first sentence (not a clause before a colon, which reads cut off).
  const cut = c.text.search(/[.!?]\s/);
  const lead = c.lead ?? (cut > 0 ? c.text.slice(0, cut + 1) : c.text);
  const rest = c.lead ? (c.advice ?? '') : lead === c.text ? '' : c.text.slice(lead.length).trim();
  let viz = '';
  if (c.markers?.length) viz = `<div class="markers">${c.markers.map((m) => `<span class="mk ${m.off ? 'off' : 'ok'}"><b>${m.off ? '!' : '✓'}</b> ${esc(m.label)} <span class="num">${esc(m.text)}</span></span>`).join('')}</div>`;
  else if (c.bars?.length) {
    const top = Math.max(...c.bars.map((b) => b.value), 1);
    viz = `<div class="dbars">${c.bars.map((b) => `<div class="dbar" tabindex="0" data-tip="${tip(b.label, [{ v: `${b.value} ${b.unit}`, label: '' }, { v: b.sub, label: '' }])}">${b.href ? `<a class="small" href="${esc(b.href)}">${esc(b.label)}</a>` : `<span class="small muted">${esc(b.label)}</span>`}<span class="pbar"><i style="width:${(b.value / top) * 100}%;background:var(--c1)"></i></span><b class="num small">${esc(String(b.value).replace(/\B(?=(\d{3})+(?!\d))/g, ' '))} ${esc(b.unit)}</b></div><div class="small muted dsub">${esc(b.sub)}</div>`).join('')}</div>`;
  } else if (c.pairs?.length) {
    const top = Math.max(100, ...c.pairs.flatMap(([, v]) => v));
    viz = `<div class="pairs">${c.pairs.map(([name, [a, b]]) => `<div class="small"><b>${esc(name)}</b></div>
      <div class="pair"><span class="small muted">&lt; 6,5 год</span><span class="pbar"><i style="width:${(a / top) * 100}%;background:var(--heat2)"></i></span><b class="num">${Math.round(a)}</b></div>
      <div class="pair"><span class="small muted">7+ год</span><span class="pbar"><i style="width:${(b / top) * 100}%;background:var(--heat4)"></i></span><b class="num">${Math.round(b)}</b></div>`).join('')}</div>`;
  } else if (c.ratio != null) {
    const x = (v) => `${Math.min(100, (v / 2) * 100)}%`;
    viz = `<div class="gauge" data-tip="${tip('Навантаження проти звичного', [{ v: String(c.ratio).replace('.', ','), label: 'зараз' }, { v: '0,8–1,3', label: 'норма' }])}"><span class="g-band" style="left:${x(0.8)};width:calc(${x(1.3)} - ${x(0.8)})"></span><span class="g-mark" style="left:${x(c.ratio)}"></span>
      <span class="g-lab" style="left:0">0</span><span class="g-lab" style="left:${x(0.8)}">0,8</span><span class="g-lab" style="left:${x(1.3)}">1,3</span><span class="g-lab" style="left:${x(2)}">2</span></div>`;
  }
  const body = c.markers?.length || c.bars?.length ? `${viz}${rest ? `<p class="small" style="margin:8px 0 0"><b>${esc(rest)}</b></p>` : ''}` : `${rest ? `<p class="small" style="margin:6px 0 0">${esc(rest)}</p>` : ''}${viz}`;
  const head = `<span class="lvl ${c.level}" aria-hidden="true">${LEVEL[c.level]}</span><div><b>${esc(c.title)}</b><div class="small">${esc(lead)}</div></div>`;
  return body.trim() ? `<details class="insight ${c.level}"${open ? ' open' : ''}><summary>${head}</summary>${body}</details>` : `<div class="insight ${c.level}"><div class="sum">${head}</div></div>`;
}
function conclusionsCard(today) {
  const list = watchConclusionsAll({ health: healthAll(), weeks: allPlans().map((p) => ({ metrics: metricsOf(p.start) })), today, unrecorded: unrecordedThisWeek(today), profile: store.profile });
  // Journal vs plan: when the real working weights run well above the plan, say so — it is the base next week.
  const wt = weightTable(allPlans().map((p) => ({ plan: p, log: store.log(p.start), metrics: metricsOf(p.start) })), lib);
  const ahead = wt.filter((r) => r.lastFact && r.now && r.lastFact.week === r.nowWeek && r.lastFact.kg >= r.now * 1.2);
  if (ahead.length >= 2) {
    list.push({ key: 'weights', level: 'good', title: 'Ти сильніший, ніж план',
      text: `У ${ahead.length} вправах твоя фактична вага на 20 %+ вища за планову: ${ahead.slice(0, 4).map((r) => `${r.name.toLowerCase()} ${formatKg(r.lastFact.kg)} замість ${formatKg(r.now)}`).join('; ')}. Наступний тиждень стартує з твоїх ваг. Записуй фактичну вагу в журнал — так план наздоганяє тебе.` });
  }
  if (!list.length) return '';
  const rank = { low: 0, caution: 1, good: 2, info: 3 };
  const sorted = [...list].sort((a, b) => (['illness', 'comeback'].includes(b.key) - ['illness', 'comeback'].includes(a.key)) || rank[a.level] - rank[b.level]);
  const counts = ['low', 'caution', 'good'].map((l) => [l, list.filter((c) => c.level === l).length]).filter(([, n]) => n);
  return `<div class="card"><div class="row"><h3 style="margin:0">Висновки з годинника</h3><span class="small muted">${counts.map(([l, n]) => `<span class="lvl ${l}" aria-hidden="true">${LEVEL[l]}</span>${n}`).join(' ')}</span></div>
    <p class="small muted" style="margin:4px 0 8px">Спершу — що потребує уваги. Торкнися, щоб побачити цифри.</p>
    ${sorted.map((c, i) => insightCard(c, i === 0 && c.level === 'low')).join('')}</div>`;
}

/** Week map: slots × days, each session one block — colour = family, fill = status. */
function weekMap(plan) {
  const today = todayIso();
  const watch = watchMap(plan);
  let html = `<div class="wmap" role="table" aria-label="Заняття тижня по днях"><span></span>`;
  for (let i = 0; i < 7; i += 1) html += `<span class="h${addDays(plan.start, i) === today ? ' today' : ''}" role="columnheader">${DAYS_SHORT[i]}</span>`;
  for (const slot of ['AM', 'MID', 'PM']) {
    if (!plan.sessions.some((s) => s.slot === slot)) continue;
    html += `<span class="slot" role="rowheader">${SLOT[slot]}</span>`;
    for (let i = 0; i < 7; i += 1) {
      const date = addDays(plan.start, i);
      const list = plan.sessions.filter((s) => s.date === date && s.slot === slot);
      if (!list.length) { html += '<span class="cell empty" role="cell"></span>'; continue; }
      html += `<span class="cell" role="cell">${list.map((s) => {
        const st = stateOf(s);
        const r = resultOf(s);
        const look = s.optional && !r ? 'upcoming' : st === 'done' ? 'done' : st === 'partial' ? 'partial' : ['skipped', 'unmarked'].includes(st) ? 'missed' : 'upcoming';
        const label = `${WEEKDAYS[i]}, ${SLOT[slot].toLowerCase()}: ${s.title} — ${s.optional && !r ? 'необов’язково' : STATE_LABEL[st]}`;
        const rows = [{ v: s.optional && !r ? 'Необов’язково' : STATE_LABEL[st], label: FAMILY_OF(s).name, color: FAMILY_OF(s).color }];
        if (r?.difficulty) rows.push({ v: RATINGS[r.difficulty], label: 'оцінка' });
        if (watch[s.id]) rows.push({ v: watchLine(watch[s.id]), label: '' });
        return `<a class="blip ${look}${s.optional ? ' optional' : ''}" style="--c:${FAMILY_OF(s).color}" href="#s/${encodeURIComponent(s.id)}" aria-label="${esc(label)}" data-tip="${tip(s.title, rows)}"></a>`;
      }).join('')}</span>`;
    }
  }
  html += '</div>';
  const fams = [...new Set(plan.sessions.map((s) => TYPE_FAMILY[s.type] ?? 'flex'))].map((f) => FAMILY[f]);
  html += `<div class="legend wmap-legend">${fams.map((f) => `<span><i class="blip done" style="--c:${f.color}"></i>${esc(f.name)}</span>`).join('')}</div>
    <div class="legend wmap-legend"><span><i class="blip done" style="--c:var(--muted)"></i>виконано</span><span><i class="blip partial" style="--c:var(--muted)"></i>частково</span><span><i class="blip missed" style="--c:var(--muted)"></i>пропущено</span><span><i class="blip upcoming" style="--c:var(--muted)"></i>попереду</span><span><i class="blip upcoming optional" style="--c:var(--muted)"></i>необов’язково</span></div>`;
  return `<div class="card">${html}</div>`;
}

/** Sets per movement group: whole bar = plan of required sessions, fill = done. */
function balanceCard(plan, log, legacy = false) {
  const groups = movementBalance(plan, log, lib).map((g) => (legacy ? { ...g, planned: 0 } : g));
  if (!groups.length) return '';
  const max = Math.max(...groups.map((g) => Math.max(g.planned, g.done)));
  return `<h2>Баланс рухів</h2><div class="card mbal"><p class="small muted" style="margin:0">${legacy ? 'Підходи, записані в старому застосунку (плану тижня не збереглося).' : 'Підходи основної частини. Смуга — план обов’язкових занять, заливка — виконано.'}</p>
    ${groups.map((g) => {
      const width = Math.round((Math.max(g.planned, g.done) / max) * 100);
      const fill = g.planned ? Math.min(100, Math.round((g.done / Math.max(g.planned, g.done)) * 100)) : 100;
      return `<div class="row"><span>${esc(g.name)}</span><span class="num small">${g.done}${legacy ? '' : ' / ' + g.planned} підх.</span></div><div class="bar" style="width:${width}%" data-tip="${tip(g.name, [{ v: `${g.done} підх.`, label: 'виконано' }, ...(legacy ? [] : [{ v: `${g.planned} підх.`, label: 'план' }])])}"><i style="width:${fill}%"></i></div>`;
    }).join('')}</div>`;
}

// ------------------------------------------------------------------ sync --
let syncTimer = null, syncing = false, lastError = null, lastSyncAt = 0, autoFetching = false, autoFetchFailed = false;
function updateSyncBadge() {
  const b = $('#sync');
  const pending = store.data.dirty.length;
  let state = 'off', label = 'Підключити GitHub ›';
  if (store.connected) {
    if (syncing) { state = 'busy'; label = 'Синхронізація…'; }
    else if (lastError) { state = 'error'; label = 'Помилка синхронізації'; }
    else if (pending) { state = 'pending'; label = `Не надіслано: ${pending}`; }
    else { state = 'ok'; label = 'Збережено в GitHub'; }
  }
  b.dataset.state = state;
  $('.label', b).textContent = label;
}
function message(path) {
  if (path.startsWith('log/')) return `Журнал тижня ${path.slice(4, 14)} (з телефона)`;
  if (path.startsWith('plans/')) return `План тижня ${path.slice(6, 16)} (з телефона)`;
  return `Оновлення ${path} (з телефона)`;
}
async function syncNow(quiet = false) {
  if (!store.connected || syncing) return;
  syncing = true; updateSyncBadge();
  lastSyncAt = Date.now();
  try {
    const r = await store.sync(message);
    lastError = r.failed.length ? r.failed.join('; ') : null;
    if (!quiet || r.pulled.length || r.failed.length) {
      toast(r.failed.length ? `Не вдалося: ${r.failed.length}` : `GitHub: отримано ${r.pulled.length}, надіслано ${r.pushed.length}`);
    }
    if (r.pulled.length) route();
  } catch (e) {
    lastError = e.message;
    if (!quiet) toast(e.message);
  } finally {
    syncing = false; updateSyncBadge();
  }
}
/**
 * Fresh watch data every time the app opens or comes back to the screen: unless this week's data is
 * younger than 15 minutes, ask GitHub to read the watch (at most every 10 minutes from this phone),
 * show «Оновлюю…» on the readiness card and pull the result quietly (about a minute).
 */
const FETCH_FRESH_MS = 15 * 60 * 1000, FETCH_GAP_MS = 10 * 60 * 1000;
async function autoFetch() {
  if (!store.connected || autoFetching || (garminRun && !['done', 'error'].includes(garminRun.status?.state))) return;
  const m = metricsOf(weekStart(todayIso()));
  const age = m?.fetched_at ? Date.now() - Date.parse(m.fetched_at) : Infinity;
  let last = 0;
  try { last = Number(localStorage.getItem('mygarmin-auto-fetch')) || 0; } catch { /* private mode */ }
  if (age < FETCH_FRESH_MS || Date.now() - last < FETCH_GAP_MS) return;
  autoFetching = true; autoFetchFailed = false; paintFetched();
  const id = `auto-${Date.now().toString(36)}`;
  let ok = false;
  try {
    await store.dispatch('garmin.yml', { action: 'fetch', week_start: '', request_id: id });
    // Only a request GitHub accepted counts: one lost on a weak signal is retried at the next open.
    try { localStorage.setItem('mygarmin-auto-fetch', String(Date.now())); } catch { /* private mode */ }
    const deadline = Date.now() + 6 * 60 * 1000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10000));
      let st = null;
      try { st = (await store.remoteJson('garmin/status.json')).data; } catch { continue; }
      if (st?.request_id === id && (st.state === 'done' || st.state === 'error')) {
        ok = st.state === 'done';
        autoFetching = false;
        await syncNow(true);
        break;
      }
    }
  } catch { /* no Actions permission or offline */ } finally {
    autoFetching = false; autoFetchFailed = !ok; paintFetched();
  }
}
function scheduleSync() {
  updateSyncBadge();
  if (!store.connected) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow(true), 1500);
}

// ----------------------------------------------------------------- views --
function weekNav(start, base) {
  const starts = allPlans().map((p) => p.start);
  const i = starts.indexOf(start);
  const prev = starts[i - 1], next = starts[i + 1];
  const plan = store.plan(start);
  return `<div class="weeknav">
    <a href="#${base}/${prev ?? ''}" aria-label="Попередній тиждень" aria-disabled="${!prev}">‹</a>
    <div class="mid"><b>Тиждень ${plan?.week ?? cycleWeek(store.meta, start)}</b><span class="muted small">${rangeLabel(start)}</span></div>
    <a href="#${base}/${next ?? ''}" aria-label="Наступний тиждень" aria-disabled="${!next}">›</a></div>`;
}

function sessionCard(s) {
  const r = resultOf(s);
  const extra = r?.difficulty ? ` · ${RATINGS[r.difficulty]}` : '';
  const plan = store.plan(weekStart(s.date));
  const w = plan ? watchMap(plan)[s.id] : null;
  return `<a class="card tap" href="#s/${encodeURIComponent(s.id)}">
    <div class="row"><span class="session-title">${esc(s.title)}</span>${chip(s)}</div>
    <div class="meta-line">${SLOT[s.slot] ?? s.slot} · ≈ ${esc(s.minutes ?? '')} хв · Garmin: ${esc(SPORT[s.sport] ?? s.sport)}${esc(extra)}</div>
    ${w ? `<div class="meta-line watch">${esc(watchLine(w))}</div>` : ''}</a>`;
}

/** Why today's session is lighter, with the way back (or that you chose the full version). */
function dailyBanner(s) {
  const d = s.daily;
  if (!d || d.date !== todayIso()) return '';
  if (d.reverted) return `<div class="banner info small">Ти повернув повну версію заняття, хоча годинник радив полегшити: ${esc(d.why)}</div>`;
  return `<div class="banner ${d.level === 'low' ? 'warn' : 'info'}"><b>⚡ Сьогодні полегшено</b><p class="small" style="margin:4px 0">${esc(d.why)} ${d.level === 'low' ? 'Одне коло в кожній частині, кардіо на ~40 % коротше. Почуваєшся погано — краще відпочинь.' : 'На коло менше, кардіо на ~25 % коротше.'} Garmin оновлено — синхронізуй годинник.</p>
    <button class="btn small" type="button" data-undo-daily="${esc(s.id)}">Повернути як було (${esc(d.original.minutes)} хв)</button></div>`;
}
/** «Маю N хв»: the choices for a strength session not logged yet, or the note with the way back. */
function shortBanner(s, canLog) {
  if (s.type !== 'strength' || s.test || resultOf(s) || s.date < todayIso()) return '';
  if (s.short) return `<div class="banner info"><b>⏱ Скорочено до ~${esc(s.minutes)} хв</b><p class="small" style="margin:4px 0">${esc((s.short.notes.join('; ') || 'менше кіл').replace(/^./, (c) => c.toUpperCase()))}. Вправи й дозування ті самі — менше кіл.${store.connected ? ' Garmin оновлено — синхронізуй годинник.' : ''}</p>
    <button class="btn small" type="button" data-unshort="${esc(s.id)}">Повернути повне (${esc(s.short.original.minutes)} хв)</button></div>`;
  const opts = [20, 30, 40].filter((m) => m <= s.minutes - 6);
  if (!opts.length) return '';
  return `<div class="short-pick"><span class="small muted">Мало часу? Скороти: </span>${opts.map((m) => `<button class="chip-btn" type="button" data-short="${m}" data-sid="${esc(s.id)}">маю ${m} хв</button>`).join('')}</div>`;
}
/** A day's sessions that can still be merged: today or later, not marked, not a benchmark or a Garmin routine. */
function mergeCandidates(plan, date) {
  if (date < todayIso()) return [];
  return plan.sessions.filter((s) => s.date === date && !resultOf(s) && !s.test && s.type !== 'native');
}
/** «Об'єднати в одне»: offered when a day has two or more sessions that can go into one. */
function mergePick(plan, date) {
  const list = mergeCandidates(plan, date);
  if (list.length < 2) return '';
  const r = mergeSessions(list, lib);
  if (r.error) return '';
  return `<div class="short-pick"><button class="chip-btn" type="button" data-merge-day="${esc(date)}" data-week="${esc(plan.start)}">⇲ Об’єднати заняття дня в одне (~${esc(r.session.minutes)} хв)</button></div>`;
}
/** A merged session not marked yet: what went into it, and the way back. */
function mergeBanner(s) {
  if (!s.unmerge || resultOf(s) || s.date < todayIso()) return '';
  const parts = s.unmerge.slice(1).map((x) => x.title.split(' · ').slice(-1)[0].toLowerCase());
  return `<div class="banner info"><b>⇲ Об’єднане заняття</b><p class="small" style="margin:4px 0">Сюди ввійшли: ${esc(parts.join(', '))}.${s.merged_left ? ` Не ввійшло: ${esc(s.merged_left.join(', ').toLowerCase())}.` : ''}${store.connected ? ' Garmin оновлено — синхронізуй годинник.' : ''}</p>
    <button class="btn small" type="button" data-unmerge="${esc(s.id)}">Роз’єднати</button></div>`;
}
function bindMerge() {
  $$('[data-merge-day]').forEach((b) => b.addEventListener('click', async () => {
    const plan = store.plan(b.dataset.week);
    if (!plan) return;
    const list = mergeCandidates(plan, b.dataset.mergeDay);
    const r = mergeSessions(list, lib);
    if (r.error) { toast(r.error); return; }
    const used = list.filter((x) => x.id === r.session.id || r.ids.includes(x.id));
    const text = `${used.map((x) => `«${x.title}»`).join(' + ')} → одне заняття «${r.session.title}», ~${r.session.minutes} хв. ${r.session.note}${used.length < list.length ? ` Окремо лишається: ${list.filter((x) => !used.includes(x)).map((x) => `«${x.title}»`).join(', ')} (в іншому місці).` : ''} Роз’єднати можна, поки заняття не відмічене.`;
    if (!(await confirmSheet('Об’єднати в одне заняття?', text, 'Так, об’єднати'))) return;
    const next = structuredClone(plan);
    next.sessions = next.sessions.filter((x) => !r.ids.includes(x.id)).map((x) => (x.id === r.session.id ? r.session : x));
    next.changes = [...(next.changes ?? []), { session: r.session.title, name: 'Об’єднано в одне заняття', from: used.map((x) => `${x.title} (${x.minutes} хв)`).join(' + '), to: `${r.session.minutes} хв`, why: r.session.note }];
    store.setPlan(next); route();
    toast(`Об’єднано в одне заняття${store.connected ? '; оновлюю Garmin' : ''}`);
    if (store.connected) runGarmin('apply', next.start);
  }));
  $$('[data-unmerge]').forEach((b) => b.addEventListener('click', () => {
    const found = findSession(b.dataset.unmerge);
    const parts = found && !resultOf(found.s) ? unmergeSession(found.s) : null;
    if (!parts) return;
    const next = structuredClone(found.plan);
    const order = { AM: 0, MID: 1, PM: 2 };
    next.sessions = [...next.sessions.filter((x) => x.id !== found.s.id), ...parts]
      .sort((a, z) => a.date.localeCompare(z.date) || (order[a.slot] ?? 3) - (order[z.slot] ?? 3));
    next.changes = (next.changes ?? []).filter((c) => !(/^Об['’]єднано в одне заняття$/.test(c.name) && c.session === found.s.title));
    store.setPlan(next); route();
    toast(`Роз’єднано${store.connected ? '; оновлюю Garmin' : ''}`);
    if (store.connected) runGarmin('apply', next.start);
  }));
}
/** After the equipment changed: swap (or bring back) exercises in this week's sessions still to come. */
function adaptCurrentWeek() {
  const today = todayIso(), start = weekStart(today);
  const plan = store.plan(start);
  if (!plan) return 0;
  const next = structuredClone(plan);
  const injured = new Set(store.profile.injuries ?? []);
  let count = 0;
  for (const s of next.sessions) {
    if (s.date < today || resultOf(s) || s.type !== 'strength' || s.test) continue;
    const notes = adaptForEquipment(s, lib, ownedOn(store.profile, lib, s.date, s.place ?? null), injured);
    if (!notes.length) continue;
    count += notes.length;
    next.changes = [...(next.changes ?? []), ...notes.map((n) => ({ session: s.title, name: 'Обладнання', from: n.split(' → ')[0], to: n.split(' → ')[1]?.replace(/ \(.*\)$/, '') ?? '', why: n.match(/\((.*)\)$/)?.[1] ?? '' }))];
  }
  if (count) { store.setPlan(next); if (store.connected) runGarmin('apply', start); }
  return count;
}
function bindShort() {
  $$('[data-short]').forEach((b) => b.addEventListener('click', () => {
    const found = findSession(b.dataset.sid);
    if (!found || resultOf(found.s)) return;
    const next = structuredClone(found.plan);
    const s = next.sessions.find((x) => x.id === found.s.id);
    const original = structuredClone(s);
    const r = shortenSession(s, +b.dataset.short, lib);
    if (!r) { toast('Коротше без втрати вправ не вийде'); return; }
    s.short = { target: +b.dataset.short, notes: r.notes, original, at: new Date().toISOString() };
    next.changes = [...(next.changes ?? []), { session: s.title, name: `Маю ${b.dataset.short} хв`, from: `${r.before} хв`, to: `${r.after} хв`, why: r.notes.join('; ') }];
    store.setPlan(next); route();
    toast(`Скорочено до ~${r.after} хв${store.connected ? '; оновлюю Garmin' : ''}`);
    if (store.connected) runGarmin('apply', next.start);
  }));
  $$('[data-unshort]').forEach((b) => b.addEventListener('click', () => {
    const found = findSession(b.dataset.unshort);
    if (!found?.s.short?.original) return;
    const next = structuredClone(found.plan);
    const i = next.sessions.findIndex((x) => x.id === found.s.id);
    next.sessions[i] = next.sessions[i].short.original;
    next.changes = (next.changes ?? []).filter((c) => !(c.session === next.sessions[i].title && /^Маю \d+ хв$/.test(c.name)));
    store.setPlan(next); route();
    toast(`Повернуто повне заняття${store.connected ? '; оновлюю Garmin' : ''}`);
    if (store.connected) runGarmin('apply', next.start);
  }));
}
function bindDaily() {
  $$('[data-undo-daily]').forEach((b) => b.addEventListener('click', () => {
    const found = findSession(b.dataset.undoDaily);
    if (!found?.s.daily?.original) return;
    const next = structuredClone(found.plan);
    const i = next.sessions.findIndex((x) => x.id === found.s.id);
    const { original, ...d } = next.sessions[i].daily;
    next.sessions[i] = { ...original, daily: { ...d, reverted: true } };
    next.changes = (next.changes ?? []).filter((c) => !(c.name === 'Корекція дня' && c.session === original.title));
    store.setPlan(next); route();
    toast('Повернуто повну версію; оновлюю Garmin');
    runGarmin('apply', next.start);
  }));
}
/**
 * Daily correction: when today's overnight data says «обережно» or «відновлення», today's training
 * sessions that are not marked yet get lighter (engine lightenSession), Garmin is updated, and the
 * session says why with a way back. Once per session and day; «Повернути як було» sticks.
 */
let dailyBusy = false;
async function dailyCorrection() {
  if (!store.connected || dailyBusy) return;
  const today = todayIso();
  const rd = readiness(healthAll(), today);
  if (rd.date !== today || !['caution', 'low'].includes(rd.level)) return;
  const plan = store.plan(weekStart(today));
  const ids = (plan?.sessions ?? []).filter((s) => s.date === today && !s.optional && !resultOf(s) && ['strength', 'cardio'].includes(s.type) && !s.daily).map((s) => s.id);
  if (!ids.length) return;
  dailyBusy = true;
  try {
    const bad = rd.signals.filter((x) => x.level === 'low' || x.level === 'caution').map((x) => `${x.label.toLowerCase()} ${x.text}`);
    const why = `За годинником — ${rd.level === 'low' ? 'відновлення' : 'обережно'}: ${bad.join('; ')}.`;
    const next = structuredClone(plan);
    let changed = 0;
    for (const s of next.sessions.filter((x) => ids.includes(x.id))) {
      const original = structuredClone(s);
      if (!lightenSession(s, rd.level, lib)) continue;
      s.daily = { date: today, level: rd.level, why, original };
      next.changes = [...(next.changes ?? []), { session: s.title, name: 'Корекція дня', from: `${original.minutes} хв`, to: `${s.minutes} хв`, why }];
      changed += 1;
    }
    if (!changed) return;
    store.setPlan(next);
    route();
    toast('Сьогоднішнє заняття полегшено за даними годинника');
    runGarmin('apply', next.start);
  } finally { dailyBusy = false; }
}

/** This week at a glance: required sessions done (ring), minutes by kind against the plan. */
function weekRingCard(plan) {
  const req = plan.sessions.filter((s) => !s.optional);
  if (!req.length) return '';
  const done = req.filter((s) => ['done', 'partial'].includes(resultOf(s)?.status)).length;
  const mins = weekMinutes(plan, store.log(plan.start), metricsOf(plan.start), lib);
  const rows = Object.entries(mins).filter(([, v]) => v.planned || v.actual);
  const top = Math.max(1, ...rows.map(([, v]) => Math.max(v.planned, v.actual)));
  return `<a class="card tap weekring" href="#week/${plan.start}">${ring(done, req.length, { size: 64, stroke: 7, color: 'var(--teal)', label: `${done}/${req.length}`, sub: 'занять' })}
    <div><b>Цей тиждень</b>${rows.map(([k, v]) => `<div class="pair" style="grid-template-columns:62px 1fr 64px"><span class="small muted">${esc(FAMILY[k].name.split(' ')[0])}</span>
      <span class="pbar" style="position:relative"><i style="width:${(Math.min(v.actual, top) / top) * 100}%;background:${FAMILY[k].color}"></i><span class="pplan" style="left:${(v.planned / top) * 100}%"></span></span>
      <span class="small num">${v.actual} / ${v.planned} хв</span></div>`).join('')}
      <div class="small muted">Риска — план; заливка — зроблено.</div></div></a>`;
}

/** Benchmark results across all weeks (engine testResults over the journal). */
function testsAll() { return testResults(allPlans().map((plan) => ({ plan, log: store.log(plan.start) }))); }
function fmtResult(v, metric, signed = false) {
  if (metric === 'time') return `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`;
  if (metric === 'cm') return `${signed ? (v > 0 ? '+' : v < 0 ? '−' : '') : v < 0 ? '−' : ''}${Math.abs(v)} см`;
  return `${v}${metric === 'seconds' ? ' с' : ''}`;
}
/** The change since the first measure, in words that fit the measure. */
function changeText(delta, metric, better) {
  const a = Math.abs(delta);
  if (!delta) return 'без змін';
  if (metric === 'time') return `на ${a} с ${delta < 0 ? 'швидше' : 'повільніше'}`;
  const unit = metric === 'cm' ? ' см' : metric === 'seconds' ? ' с' : '';
  return `${delta > 0 ? '+' : '−'}${a}${unit} — ${better ? 'краще' : 'гірше'}`;
}
function testBest(ex) {
  const list = testsAll()[ex];
  if (!list?.length) return '';
  const last = list.at(-1);
  return `${fmtResult(last.value, last.metric, last.signed)} (${shortDate(last.date)})`;
}
/** «Контрольні тести»: every measure over time, the change since the first one in words. */
function testsCard() {
  const res = testsAll();
  const keys = Object.keys(res);
  const planned = allPlans().flatMap((p) => p.sessions.filter((s) => s.test && !resultOf(s))).map((s) => s.date).sort()[0];
  if (!keys.length) {
    return `<div class="card"><h3>Контрольні тести</h3><p class="small" style="margin:4px 0 0">Раз на 6 тижнів — 6 замірів: стрибок у довжину, віджимання й підтягування до відмови, ведмежа планка, нахил уперед, 500 м на гребному. ${planned ? `Перший — ${dayLabel(planned)} (уже в плані).` : 'Перший з’явиться в плані після курорту (з 21.12).'} Результати покажуть прогрес і підлаштують дозування.</p></div>`;
  }
  const rows = keys.map((ex) => {
    const list = res[ex], first = list[0], last = list.at(-1);
    const delta = last.value - first.value, better = list.length > 1 && (last.better === 'less' ? delta < 0 : delta > 0);
    const w = 84, h = 30, lo = Math.min(...list.map((x) => x.value)), hi = Math.max(...list.map((x) => x.value));
    const y = (v) => (hi === lo ? h / 2 : h - 4 - ((h - 8) * (v - lo)) / (hi - lo));
    const x = (i) => (list.length === 1 ? w / 2 : 4 + ((w - 8) * i) / (list.length - 1));
    const svg = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="${list.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('')}" fill="none" stroke="var(--c1)" stroke-width="2"/>${list.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3" fill="var(--c1)"/>`).join('')}</svg>`;
    const change = list.length > 1 ? `<span class="lvl ${better ? 'good' : delta === 0 ? 'info' : 'caution'}" aria-hidden="true">${better ? '✓' : delta === 0 ? '=' : '!'}</span>${esc(changeText(delta, last.metric, better))} з ${shortDate(first.date)}` : 'перший замір';
    return `<div class="test-row" data-tip="${tip(last.label, list.map((p) => ({ v: fmtResult(p.value, p.metric, p.signed), label: shortDate(p.date) })))}"><div><b>${esc(last.label)}</b><div class="small muted">${change}</div></div>${svg}<b class="num">${esc(fmtResult(last.value, last.metric, last.signed))}</b></div>`;
  }).join('');
  const dates = [...new Set(keys.flatMap((k) => res[k].map((p) => p.date)))].sort();
  const lastDate = dates.at(-1), prevDate = dates.at(-2);
  const axes = keys.map((k) => {
    const list = res[k], at = (d) => list.find((p) => p.date === d)?.value ?? null;
    const lessBetter = list[0].better === 'less';
    const vals = list.map((p) => p.value);
    const bestV = lessBetter ? Math.min(...vals) : Math.max(...vals);
    const lo = list[0].signed ? Math.min(...vals, 0) - 5 : 0;
    const f = (v) => (v == null ? null : lessBetter ? bestV / v : (v - lo) / ((bestV - lo) || 1));
    const now = at(lastDate);
    const SHORT = { long_jump: 'Стрибок', pushup: 'Віджимання', pullup: 'Підтягування', bear_crawl: 'Ведмежа планка', sit_reach: 'Нахил', row_erg: 'Веслування' };
    return { label: SHORT[k] ?? list.at(-1).label, now: f(now), prev: prevDate ? f(at(prevDate)) : null, text: now == null ? '—' : fmtResult(now, list[0].metric, list[0].signed) };
  });
  const radar = dates.length >= 2 ? `<h4 style="margin:12px 0 0">Профіль атлета</h4>${athleteRadar(axes)}` : `<p class="small muted" style="margin:8px 0 0">Після другого тесту тут з’явиться профіль атлета: усі тести на одній «павутинці», попередній — пунктиром.</p>`;
  return `<div class="card"><h3>Контрольні тести</h3><p class="small muted" style="margin:2px 0 6px">Останній результат, зміна з першого заміру й усі заміри на лінії. Торкнися рядка — числа по датах.${planned ? ` Наступний тест — ${dayLabel(planned)}.` : ''}</p>${rows}${radar}</div>`;
}

function viewToday() {
  const today = todayIso();
  const start = weekStart(today);
  const plan = store.plan(start);
  const week = cycleWeek(store.meta, today);
  let html = `<h1>${WEEKDAYS[dow(today)]}, ${dayLabel(today)}</h1><p class="sub">Тиждень ${week} · ${rangeLabel(start)}</p>`;
  html += installHint();
  html += readinessCard(readiness(healthAll(), today), today);
  // The urgent conclusions (illness signs, the way back after one) belong on the first screen.
  const urgent = watchConclusionsAll({ health: healthAll(), weeks: allPlans().slice(-3).map((p) => ({ metrics: metricsOf(p.start) })), today, profile: store.profile }).filter((c) => ['illness', 'comeback', 'snow'].includes(c.key));
  for (const c of urgent) html += `<div class="card">${insightCard(c, true)}</div>`;
  if (!store.connected && (plan || allPlans().length)) {
    html += `<a class="banner tap" href="#settings"><b>Дані поки лише на цьому телефоні.</b><p class="small" style="margin:4px 0 0">Додай токен GitHub, щоб підтягнути історію, дані годинника й надсилати журнал. Натисни тут — відкриється екран для токена.</p></a>`;
  }
  if (!plan && !allPlans().length) {
    html += store.connected
      ? `<div class="banner"><b>Ще немає жодного плану.</b><p>Натисни індикатор синхронізації вгорі, щоб завантажити плани з GitHub.</p></div>`
      : `<div class="banner"><b>Підключи GitHub, щоб завантажити план і журнал.</b><p>Твої дані лежать у приватній гілці <code>data</code>; потрібен токен — один раз.</p><a class="btn primary" href="#settings">Підключити</a></div>`;
    return html;
  }
  if (!plan) {
    const prev = store.plan(addDays(start, -7));
    html += `<div class="banner"><b>Плану на цей тиждень ще немає.</b><p>Його формують правила з результатів попереднього тижня.</p>
      <a class="btn primary" href="#next/${week}">Сформувати тиждень ${week}</a>${prev ? ` <a class="btn ghost" href="#summary/${prev.start}">Підсумок тижня ${prev.week}</a>` : ''}</div>`;
    return html;
  }
  const todays = plan.sessions.filter((s) => s.date === today);
  if (todays.length) {
    const evening = todays.find((s) => s.slot === 'PM');
    for (const s of todays) {
      html += sessionCard(s) + dailyBanner(s) + mergeBanner(s) + shortBanner(s) + `<a class="sheet-link" href="#sheet/${encodeURIComponent(s.id)}">▦ Аркуш: ${esc(s.title)}</a>`;
      if (s.slot === 'AM' && s.fold && evening && !resultOf(s)) html += `<p class="small muted">⤷ ${esc(s.fold)}</p>`;
    }
    html += mergePick(plan, today);
    html += bodyTodayCard(todays.find((s) => s.type === 'strength' && !s.test && !resultOf(s)));
  } else {
    html += `<div class="card"><b>Сьогодні відпочинок.</b><p class="muted small">Легка прогулянка або 5 хв рухливості — за бажанням.</p></div>`;
  }
  html += bodyReminder(today);
  html += weekRingCard(plan);
  const missed = plan.sessions.filter((s) => s.date < today && !s.optional && !resultOf(s));
  if (missed.length) {
    html += `<h2>Не відмічено</h2>` + missed.map(sessionCard).join('');
  }
  const next = plan.sessions.find((s) => s.date > today && !s.optional);
  if (next) html += `<h2>Далі</h2><p class="muted small">${WEEKDAYS[dow(next.date)]}, ${dayLabel(next.date)}</p>${sessionCard(next)}`;
  const nextStart = addDays(start, 7);
  if (!store.plan(nextStart)) {
    html += `<div class="banner info"><b>Тиждень ${week + 1} ще не сформовано.</b> ${dow(today) >= 5 ? 'Відміть заняття цього тижня й сформуй наступний.' : 'Можна сформувати вже зараз і записати в Garmin; після відміток цього тижня — перерахувати.'}
      <div class="btns"><a class="btn primary" href="#next/${week + 1}">Сформувати тиждень ${week + 1}</a></div></div>`;
  }
  return html;
}

function viewWeek(start) {
  start ||= weekStart(todayIso());
  const plan = store.plan(start);
  if (!plan) {
    const latest = allPlans().at(-1);
    return `<h1>План тижня</h1><div class="banner">Плану на ${rangeLabel(start)} немає.${latest ? ` Останній — <a href="#week/${latest.start}">тиждень ${latest.week}</a>.` : ''}</div>`;
  }
  let html = weekNav(start, 'week');
  if (plan.away?.length) html += `<div class="banner info">${plan.away.map((a) => `<b>${esc(AWAY_MODE[a.mode] ?? a.mode)} ${esc(shortRange(a.from, a.to))}</b>${a.note ? ` — ${esc(a.note)}` : ''}`).join('<br>')}<p class="small" style="margin:4px 0 0">Заміни — у «Що змінилось»; дати — в «Налаштування → Поїздки й перерви».</p></div>`;
  html += `<div class="row" style="margin-top:10px"><p class="sub" style="margin:0">${esc(plan.block_title ?? '')}</p><span class="btns" style="margin:0">${addDays(plan.start, 6) >= todayIso() ? '<button class="btn small" type="button" id="to-calendar">У календар</button>' : ''}${['block1', 'legacy'].includes(plan.block) ? '' : `<a class="btn small" href="#garmin/${plan.start}">Garmin</a>`}</span></div>`;
  if (plan.rationale?.length || plan.changes?.length || plan.summary) {
    html += `<details class="card"><summary>Що змінилося і чому</summary>${plan.summary ? `<p>${esc(plan.summary)}</p>` : ''}
      ${plan.rationale?.length ? plan.rationale.map((r) => `<div class="change"><b>${esc(r.what)}</b><div class="why">${esc(r.why)}</div></div>`).join('') : ''}
      ${plan.changes?.length ? `<h3 style="margin-top:12px">Дозування</h3>${changesList(plan.changes)}` : ''}
      ${plan.guard?.reason ? `<p class="small muted">${esc(plan.guard.reason)}</p>` : ''}</details>`;
  }
  const nextStart = addDays(start, 7);
  if (plan === allPlans().at(-1) && !store.plan(nextStart) && plan.start <= todayIso()) {
    html += `<div class="banner info"><b>Тиждень ${plan.week + 1} (${rangeLabel(nextStart)}) ще не сформовано.</b>
      <p class="small" style="margin:4px 0 0">Його можна сформувати вже зараз і записати в Garmin; якщо потім відмітиш цей тиждень — перерахуй, і Garmin оновиться на тих самих тренуваннях.</p>
      <div class="btns"><a class="btn primary" href="#next/${plan.week + 1}">Сформувати тиждень ${plan.week + 1}</a></div></div>`;
  }
  html += weekMap(plan);
  const awayKit = (store.profile.unavailable ?? []).filter((u) => !u.to || u.to >= start).map((u) => lib.equipment[u.eq]).filter(Boolean);
  if (awayKit.length) html += `<div class="banner info"><b>Тимчасово немає: ${esc(awayKit.join(', ').toLowerCase())}</b><p class="small" style="margin:4px 0 0">Вправи з ним замінено на ті самі м’язи — заміни видно в змінах тижня. Повернули? <a href="#settings/equipment">Познач у налаштуваннях</a> — вправи повернуться.</p></div>`;
  html += volumeCard(plan);
  html += goalsCard(plan);
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(start, i);
    const sessions = plan.sessions.filter((s) => s.date === date);
    html += `<div class="day ${date === todayIso() ? 'today' : ''}">${WEEKDAYS[i]} <span class="date">${dayLabel(date)}</span></div>`;
    html += sessions.length ? sessions.map(sessionCard).join('') + mergePick(plan, date) : '<p class="rest">Відпочинок</p>';
  }
  return html;
}

/** Weekly working sets per muscle group against a range, with what is short or too much named in words. */
/** What this week's plan gives each life goal — meters with the top contributors. */
function goalsCard(plan) {
  if (!goals) return '';
  const rows = goalCoverage(plan, lib, goals);
  if (!rows.some((r) => r.points)) return '';
  const weak = rows.filter((r) => r.level < 50).map((r) => r.name.toLowerCase());
  return `<details class="card"><summary><span>Що тиждень дає твоїм цілям <span class="small muted">· ${esc(weak.length ? `мало: ${weak.join(', ')}` : 'усі цілі покрито')}</span></span></summary>
    <ul class="goal-meters">${rows.map((r) => `<li><div class="row"><b>${esc(r.name)}</b><span class="small num">${r.level} %</span></div>
      <div class="sbar light"><i style="--w:${r.level}%"></i></div><div class="small muted">${r.top.length ? esc(r.top.join(', ')) : 'у плані тижня нічого'}</div></li>`).join('')}</ul>
    <p class="small muted" style="margin:8px 0 0">Бал = робочі підходи × вага руху для мети + кожні 10 хв кардіо чи гнучкості × вага; 100 % — «добре за тиждень». Ваги — орієнтир тренера, не вимір. Тиждень скорочений хворобою чи поїздкою — і рівні нижчі.</p></details>`;
}
function volumeCard(plan, { open = false } = {}) {
  const rows = volumeRows(weekVolume(plan, lib, store.log(plan.start)), lib);
  if (!rows.some((r) => r.load > 0)) return '';
  const names = (state) => rows.filter((r) => r.state === state).map((r) => r.name.split(' (')[0].toLowerCase());
  const short = names('short'), over = names('over');
  const sum = [short.length ? `мало: ${short.join(', ')}` : '', over.length ? `забагато: ${over.join(', ')}` : ''].filter(Boolean).join(' · ') || 'усе в межах';
  const fmt = (v) => String(v).replace('.', ',');
  const cut = (plan.away ?? []).some((a) => a.from <= addDays(plan.start, 6) && a.to >= plan.start);
  return `<details class="card"${open ? ' open' : ''}><summary><span>Об'єм по м'язах <span class="small muted">· ${esc(sum)}</span></span></summary>
    ${cut ? '<p class="small" style="margin:6px 0 0"><b>Тиждень скорочено</b> (хвороба чи поїздка) — тому частина м’язів нижче орієнтиру.</p>' : ''}
    ${bodyMap(rows)}
    <p class="small muted" style="margin:6px 0 0">Робочі підходи за тиждень в основній частині силових: головний м'яз вправи — 1 підхід, допоміжний — ½. Торкнися м'яза, щоб побачити числа. Розминка, розтяжка й кардіо не враховуються.</p>
    <details style="margin-top:6px"><summary class="small">Список по групах</summary>
    ${focusBars(rows.map((r) => ({ ...r, short: r.done ? `виконано ${fmt(r.done)}` : '', extra: [{ v: fmt(r.done), label: 'виконано за журналом' }] })), { loadLabel: 'підходів у плані тижня', rangeLabel: 'орієнтир', rangeWord: 'орієнтир', decimals: 1, badges: { short: 'мало', over: 'забагато' } })}</details>
  </details>`;
}

function calendarTimes() { return { ...DEFAULT_TIMES, ...(store.config.calendar_times ?? {}) }; }
function bindWeek(start) {
  start ||= weekStart(todayIso());
  const plan = store.plan(start);
  bindMerge();
  $('#to-calendar')?.addEventListener('click', async () => {
    const t = calendarTimes();
    const ok = await confirmSheet(`Тиждень ${plan.week} у календар телефона`, `Кожне заняття від сьогодні стане подією з нагадуванням за 30 хв (ранок ${t.AM}, обід ${t.MID}, вечір ${t.PM} — час змінюється в «Налаштуваннях»), після занять — «Відміть заняття», у неділю о 20:00 — «Сформуй тиждень». Fenix 7 покаже події в ранковому звіті (пункт «Календар»), а нагадування прийдуть на телефон і годинник. Після завантаження відкрий файл і вибери «Календар Samsung». Повторне додавання того самого тижня може створити копії — тоді видали старі події.`, 'Завантажити файл');
    if (!ok) return;
    const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    download(`trener-tyzhden-${plan.week}.ics`, weekIcs(plan, lib, { times: t, appUrl: location.href.split('#')[0], stampNow: now, from: todayIso() }), 'text/calendar');
    toast('Файл календаря завантажено');
  });
}

function changesList(changes) {
  const changed = changes.filter((c) => c.from !== '—');
  const added = changes.filter((c) => c.from === '—');
  let html = changed.map((c) => `<div class="change"><b>${esc(c.name)}</b> <span class="small muted">· ${esc(c.session)}</span>
    <div class="from-to">${esc(c.from)} → ${esc(c.to)}</div><div class="why">${esc(c.why)}</div></div>`).join('');
  if (added.length) {
    html += `<details class="change"><summary><b>Нові вправи: ${added.length}</b></summary><ul class="list-plain">${added.map((c) =>
      `<li><b>${esc(c.name)}</b> <span class="small muted">· ${esc(c.session)}</span><div class="small">${esc(c.to)}</div></li>`).join('')}</ul></details>`;
  }
  return html;
}

function sessionDetails(s) {
  let body = '';
  if (s.type === 'cardio') body = `<ol class="phases">${s.phases.map((p) => `<li>${p.repeat ? `${p.repeat} × (${p.on} + ${p.off} хв)` : `${p.minutes} хв`} — ${esc(p.text)}</li>`).join('')}</ol>`;
  else if (s.type === 'native') body = `<p class="small">Готовий комплекс Garmin: ${esc(lib.native[s.native]?.name ?? s.native)}</p>`;
  else body = s.blocks.map((b) => `<p style="margin:10px 0 2px"><b>${esc(b.title)}</b><br><span class="small muted">${esc(blockLine(b))}</span></p><ul class="phases">${b.items.map((it) => `<li>${esc(it.name)} — <b>${esc(doseLine(it))}</b></li>`).join('')}</ul>`).join('');
  return `<details class="card"><summary><span>${esc(s.title)} <span class="small muted">· ${DAYS_SHORT[dow(s.date)]} · ≈ ${s.minutes} хв${s.optional ? ' · необов’язково' : ''}</span></span></summary>${body}</details>`;
}

/** Freshness for today's session page (set while rendering it). */
let FRESH_NOW = null;
function tiredLine(ex) {
  const low = (ex?.muscles?.p ?? []).map((m) => ({ m, f: FRESH_NOW[m] })).filter((x) => x.f != null && x.f < 50);
  return low.length ? `<div class="small tired">Ще втомлені: ${low.map((x) => `${esc((lib.muscles[x.m] ?? x.m).split(' (')[0].toLowerCase())} ${x.f} %`).join(', ')} — можна легше або познач «Де болить» на головній.</div>` : '';
}
function itemHtml(item, block, s, logged, canLog, sets = {}) {
  const ex = libEx(item.ex);
  const w = ex?.garmin ? sets[`${ex.garmin.category}/${ex.garmin.exercise}`] : null;
  const main = block.kind === 'main';
  const r = logged?.items?.[item.ex] ?? {};
  let html = `<div class="ex" data-ex="${esc(item.ex)}">
    <div class="ex-name"><button class="link" type="button" data-guide="${esc(item.ex)}">${esc(item.name)}</button>
    ${main && ex && canLog && s.date >= todayIso() && !logged && !item.open ? `<button class="btn small ghost" type="button" data-swap="${esc(item.ex)}">Замінити</button>` : ''}</div>
    <div class="dose">${esc(doseLine(item))}</div>
    ${item.sore ? '<div class="small tired">Менше повторень: ти позначив, що ці м’язи болять.</div>' : ''}
    ${item.was ? `<div class="small muted">Замість «${esc(item.was.name)}»: обладнання тимчасово немає, ті самі м’язи.</div>` : ''}
    ${main && FRESH_NOW && !logged && s.date === todayIso() ? tiredLine(ex) : ''}
    ${ex?.guide ? `<div class="cue">${esc(ex.guide.move)}</div>` : ''}
    ${item.note ? `<div class="note">${esc(item.note)}</div>` : ''}
    <div class="note">Garmin: ${esc(item.garmin_name)}</div>
    ${w ? `<div class="note watch">${esc(watchSets(w))}</div>` : ''}
    ${ex?.guide ? `<details class="howto" data-howto="${esc(item.ex)}"><summary>Як виконувати: техніка й анімація</summary><div class="howto-body"></div></details>` : ''}`;
  if (main && canLog && item.open && item.test) {
    const t = item.test;
    const unit = { reps: 'повторень', seconds: 'с', cm: 'см', time: 'хв:с' }[t.metric] ?? '';
    const val = r.result == null ? '' : t.metric === 'time' ? `${Math.floor(r.result / 60)}:${String(Math.round(r.result % 60)).padStart(2, '0')}` : String(r.result);
    html += `<label class="kg">Результат, ${esc(unit)} <input ${t.metric === 'time' ? 'type="text" inputmode="numeric" placeholder="1:52"' : `type="number" inputmode="${t.metric === 'cm' ? 'text' : 'numeric'}" step="1"${t.metric === 'cm' ? '' : ' min="0"'} placeholder="${t.metric === 'cm' ? '+5 або −8' : '—'}"`} data-result="${esc(item.ex)}" data-metric="${esc(t.metric)}" value="${esc(val)}"></label>
      <div class="small muted">${t.better === 'less' ? 'Менше — краще.' : 'Більше — краще.'}${testBest(item.ex) ? ` Попередній: ${esc(testBest(item.ex))}.` : ''}</div>`;
  } else if (main && canLog) {
    html += `<div class="seg" role="radiogroup" aria-label="Оцінка: ${esc(item.name)}">${Object.entries(RATINGS).map(([k, t]) =>
      `<label><input type="radio" name="r-${esc(item.ex)}" value="${k}" ${r.rating === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>`;
    if (item.load !== 'bodyweight') {
      const fromWatch = r.kg == null && w?.kg != null;
      html += `<label class="kg">Фактична вага, кг${fromWatch ? ' <span class="small muted">(з годинника)</span>' : ''} <input type="number" inputmode="decimal" min="0" max="200" step="0.5" data-kg="${esc(item.ex)}" value="${r.kg ?? w?.kg ?? ''}" placeholder="${item.kg ?? ''}"></label>`;
    }
  }
  return html + '</div>';
}

/** Pulse ranges from the watch's own zones for the cardio parts of a session. */
function hrRanges(s) {
  const z = zoneSetup(metricsAll());
  if (!z) return '';
  const rows = [`<li>Розмовний темп ≈ зона 2: <b class="hr-range">${z.z2[0]}–${z.z2[1]} уд/хв</b></li>`];
  if (s.sport === 'running') rows.push(`<li>Біговий відрізок — теж розмовний темп: пульс до <b class="hr-range">${z.z2[1]} уд/хв</b>, наприкінці відрізка допустимо трохи вище</li>`);
  else if (s.phases?.some((p) => p.repeat)) rows.push(`<li>Швидкий відрізок ≈ зона 3–4: <b class="hr-range">${z.z3[0]}–${z.z4[1] ?? z.z4[0]} уд/хв</b> (пульс доганяє за 30–60 с)</li>`);
  return `<ul class="list-plain small" style="margin:6px 0 0">${rows.join('')}</ul><p class="small muted" style="margin:2px 0 0">Зони з твого Garmin${z.maxHr ? ` (максимум ${z.maxHr})` : ''}. Якщо пульс і розмовний тест розходяться — вір розмовному тесту.</p>`;
}

function viewSession(id) {
  const found = findSession(id);
  if (!found) return `<h1>Заняття не знайдено</h1><p><a href="#week">До плану тижня</a></p>`;
  const { plan, s } = found;
  const logged = resultOf(s);
  const canLog = s.date <= todayIso();
  FRESH_NOW = s.type === 'strength' && !logged && s.date === todayIso() ? Object.fromEntries(freshnessNow().map((r) => [r.key, r.fresh])) : null;
  const watch = watchMap(plan)[s.id];
  const sets = Object.fromEntries((watch?.exercises ?? []).map((e) => [e.garmin, e]));
  let html = `<p class="sub" style="margin:0"><a href="#week/${plan.start}">‹ Тиждень ${plan.week}</a></p>
    <h1>${esc(s.title)}</h1><p class="sub">${WEEKDAYS[dow(s.date)]}, ${dayLabel(s.date)} · ${(SLOT[s.slot] ?? s.slot).toLowerCase()} · ≈ ${esc(s.minutes)} хв · Garmin: ${esc(SPORT[s.sport] ?? s.sport)}${s.optional ? ' · необов’язково' : ''}${needsMat(s, lib) ? ' · потрібен килимок' : ''}</p>${s.note && !s.unmerge ? `<div class="banner info"><b>${esc(s.note)}</b></div>` : ''}${dailyBanner(s)}${mergeBanner(s)}${shortBanner(s)}`;
  html += `<a class="btn sheet-btn" href="#sheet/${encodeURIComponent(s.id)}"><span aria-hidden="true">▦</span> Аркуш заняття: усі вправи на одному екрані</a>`;
  const sessionRecords = logged ? recordsAll().list.filter((r) => r.sessionId === s.id || (s.test && r.kind === 'test' && r.date === s.date)) : [];
  if (sessionRecords.length) html += `<div class="banner record"><b>${sessionRecords.length === 1 ? 'Новий рекорд' : `Нові рекорди: ${sessionRecords.length}`}</b>${recordItems(sessionRecords)}</div>`;
  if (watch) {
    const zs = sessionZones(s, watch, zoneSetup(metricsAll()));
    html += `<div class="banner info"><b>${esc(watchLine(watch))}</b><p class="small" style="margin:4px 0 0">Записано годинником${watch.time ? ' о ' + esc(watch.time) : ''}: «${esc(watch.name ?? '')}».${s.type === 'strength' ? ' Підходи з годинника показано біля вправ.' : ''}</p>
      ${zs ? `${zoneBar(zs.minutes, watch.zone_floors ?? [])}<p class="small zone-note"><span class="lvl ${zs.level}" aria-hidden="true">${LEVEL[zs.level]}</span> ${esc(zs.text)} ${esc(zs.te)}</p>` : ''}</div>`;
    if (s.sport === 'running') html += runCard(runReport(watch, s, zoneSetup(metricsAll()), logged?.note ?? ''));
  }
  if (s.type === 'native') {
    const n = lib.native[s.native];
    html += `<div class="card"><p>Готовий комплекс Garmin — кроки й анімації в оригіналі, без змін.</p>
      <ol class="phases">${(n?.steps ?? []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
      ${n?.url ? `<a class="btn" href="${esc(n.url)}" target="_blank" rel="noopener">Відкрити в Garmin Connect</a>` : ''}
      ${s.fold ? `<p class="small muted">${esc(s.fold)}</p>` : ''}</div>`;
  } else if (s.type === 'cardio' && s.activity && s.activity !== 'elliptical') {
    const exs = [...new Set(s.phases.flatMap((p) => [p.ex, p.on_ex, p.off_ex]).filter(Boolean))];
    html += `<div class="card"><ol class="phases">${s.phases.map((p) => `<li><b>${p.repeat ? `${p.repeat} × (${p.on} хв + ${p.off} хв)` : `${p.minutes} хв`}</b> — ${esc(p.text)}</li>`).join('')}</ol>
      <p class="small muted">${esc(s.description ?? CARDIO_NOTE[s.activity] ?? 'На Fenix 7 план відкривається в профілі «Кардіо». Орієнтир — розмовний тест.')}</p>${hrRanges(s)}</div>
      ${exs.map((id) => `<div class="card ex" data-ex="${esc(id)}"><div class="ex-name"><b>${esc(libEx(id)?.name ?? id)}</b></div>${libEx(id)?.guide ? `<div class="cue">${esc(libEx(id).guide.move)}</div><details class="howto" data-howto="${esc(id)}"><summary>Як виконувати: техніка й анімація</summary><div class="howto-body"></div></details>` : ''}</div>`).join('')}`;
  } else if (s.type === 'cardio') {
    html += `<div class="card"><ol class="phases">${s.phases.map((p) => `<li><b>${p.repeat ? `${p.repeat} × (${p.on} хв + ${p.off} хв)` : `${p.minutes} хв`}</b> — ${esc(p.text)}</li>`).join('')}</ol>
      <p class="small muted">На Fenix 7 план відкривається в профілі «Кардіо». Головний орієнтир — розмовний тест.</p>${hrRanges(s)}
      <details class="howto" data-cardio="1"><summary>Як виконувати: техніка на орбітреку</summary><div class="howto-body">
        ${globalThis.MyGarminDiagrams?.has('elliptical') ? globalThis.MyGarminDiagrams.svg('elliptical') : ''}
        <ol class="phases"><li><b>Стійка.</b> Стопи повністю на педалях, п’яти не відриваються; коліна над стопами, корпус рівний, погляд уперед.</li>
        <li><b>Рух.</b> Плавне коло ногами, руки легко штовхають і тягнуть рухомі ручки — без опори всією вагою.</li>
        <li><b>Темп.</b> 120–140 кроків за хвилину. Опір — такий, щоб рух був пружним, а не «провалювався».</li>
        <li><b>Інтенсивність.</b> Рівний темп: говориш повними реченнями. Швидкий інтервал: лише кілька слів. Пульс сам покаже годинник.</li></ol>
        <h3>Часті помилки</h3><ul><li>Висіти на нерухомих ручках</li><li>Занадто великий опір у рівному темпі</li></ul></div></details></div>`;
  } else {
    for (const b of s.blocks) {
      html += `<section class="block"><div class="block-head ${b.kind}"><h3>${esc(b.title)}</h3><p>${esc(blockLine(b))}</p></div>
        <div class="card">${b.items.map((it) => itemHtml(it, b, s, logged, canLog, sets)).join('')}</div></section>`;
    }
  }
  if (!canLog) {
    html += `<div class="banner info">Відмітити результат можна в день заняття (${dayLabel(s.date)}).</div>`;
    return html;
  }
  const status = logged?.status ?? 'done';
  html += `<section class="card" id="log-form"><h2 style="margin-top:0">Результат</h2>
    <div class="seg" role="radiogroup" aria-label="Статус">${Object.entries(STATUSES).map(([k, t]) => `<label><input type="radio" name="status" value="${k}" ${status === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
    <p class="small muted" style="margin:12px 0 0">Загальна складність</p>
    <div class="seg" role="radiogroup" aria-label="Складність">${Object.entries(RATINGS).map(([k, t]) => `<label><input type="radio" name="difficulty" value="${k}" ${logged?.difficulty === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
    ${s.type !== 'strength' && s.type !== 'flex' ? `<label class="field">Фактична тривалість, хв <input type="number" inputmode="numeric" min="0" max="240" id="minutes" value="${logged?.minutes ?? ''}" placeholder="${s.minutes}"></label>` : ''}
    <label class="field">Коментар (необов’язково)<textarea id="note" maxlength="2500" placeholder="Що було важко, що змінити">${esc(logged?.note ?? '')}</textarea></label>
    <p class="small muted">Оцінка вправи важливіша за загальну: без неї вправа отримує загальну складність заняття. Без жодної оцінки дозування не змінюється.</p>
    <div class="btns"><button class="btn primary" type="button" id="save">Зберегти</button>${logged ? '<button class="btn ghost" type="button" id="clear">Скинути відмітку</button>' : ''}</div></section>`;
  return html;
}

function bindSession(id) {
  const found = findSession(id);
  if (!found) return;
  const { plan, s } = found;
  bindDaily(); bindShort(); bindMerge();
  $$('[data-guide]').forEach((b) => b.addEventListener('click', () => openGuide(b.dataset.guide, s)));
  bindHowto(main, s);
  $$('[data-swap]').forEach((b) => b.addEventListener('click', () => openSwap(b.dataset.swap, plan, s)));
  const save = $('#save');
  if (!save) return;
  save.addEventListener('click', () => {
    const status = $('input[name=status]:checked')?.value;
    if (!status) { toast('Обери статус'); return; }
    const difficulty = $('input[name=difficulty]:checked')?.value ?? null;
    const items = {};
    for (const el of $$('.ex[data-ex]')) {
      const ex = el.dataset.ex;
      const rating = $(`input[name="r-${CSS.escape(ex)}"]:checked`, el)?.value;
      const kgEl = $(`[data-kg="${CSS.escape(ex)}"]`, el);
      const kg = kgEl && kgEl.value !== '' ? Number(kgEl.value) : null;
      if (rating || kg != null) items[ex] = { ...(rating ? { rating } : {}), ...(kg != null && !Number.isNaN(kg) ? { kg } : {}) };
      const resEl = $(`[data-result="${CSS.escape(ex)}"]`, el);
      if (resEl && resEl.value.trim() !== '') {
        const got = parseTestResult(resEl.value, resEl.dataset.metric);
        if (got.error) { resEl.focus(); toast(`${lib.exercises[ex]?.name ?? 'Результат'}: ${got.error}`); return; }
        if (got.value != null) items[ex] = { ...(items[ex] ?? {}), result: got.value };
      }
    }
    const minutesEl = $('#minutes');
    const result = { status, difficulty };
    if (minutesEl && minutesEl.value !== '') result.minutes = Number(minutesEl.value);
    if (Object.keys(items).length) result.items = items;
    const note = $('#note').value.trim();
    if (note) result.note = note;
    store.setResult(plan.start, s.id, result);
    scheduleSync();
    toast('Збережено');
    location.hash = '#week/' + plan.start;
  });
  $('#clear')?.addEventListener('click', () => {
    store.clearResult(plan.start, s.id);
    scheduleSync();
    toast('Відмітку скинуто');
    route();
  });
}

// -------------------------------------------------------- session sheet --
/** Every task of one session in order, as picture cards — a reminder to glance at between sets. */
function viewSheet(id) {
  const found = findSession(id);
  if (!found) return `<h1>Заняття не знайдено</h1><p><a href="#week">До плану тижня</a></p>`;
  const { plan, s } = found;
  const m = sheetModel(s, lib);
  const D = globalThis.MyGarminDiagrams;
  const pic = (scene) => (scene && D?.has(scene) ? D.thumb(scene) : '');
  let html = `<p class="sub noprint" style="margin:0"><a href="#s/${encodeURIComponent(s.id)}">‹ ${esc(s.title)}</a> · <a href="#week/${plan.start}">тиждень ${plan.week}</a></p>
    <h1 class="sheet-h1">${esc(s.title)}</h1>
    <p class="sub">${DAYS_SHORT[dow(s.date)]}, ${dayLabel(s.date)} · ≈ ${esc(s.minutes)} хв · ${countLabel(m.count)} по черзі${s.type === 'native' ? '' : `<span class="noprint"><br>Торкнись картки — анімація й техніка${'wakeLock' in navigator ? '. Екран не згасне, поки аркуш відкритий' : ''}</span>`}</p>`;
  html += hrPanel();
  if (m.hero && pic(m.hero)) html += `<div class="sheet-hero">${pic(m.hero)}</div>`;
  for (const sec of m.sections) {
    html += `<section class="sheet-sec"><div class="sheet-sec-head"><div><h3>${esc(sec.title)}</h3><p>${esc(sec.line)}</p></div>${sec.rounds > 1 ? `<span class="rounds" title="${esc(sec.line)}">↻ ${sec.rounds}</span>` : ''}</div>
      <ol class="sheet-grid">${sec.items.map((it) => {
        const thumb = pic(it.scene);
        const inner = `${thumb ? `<span class="pic">${thumb}<span class="num">${it.n}</span></span>` : `<span class="num">${it.n}</span>`}
          <span class="nm">${esc(it.name)}</span>${it.dose ? `<span class="ds">${esc(it.dose)}</span>` : ''}${it.cue ? `<span class="cu">${esc(it.cue)}</span>` : ''}`;
        return `<li class="sheet-card${thumb ? '' : ' text'}">${it.ex ? `<button type="button" class="sheet-tap" data-guide="${esc(it.ex)}" aria-label="${it.n}. ${esc(it.name)}, ${esc(it.full ?? it.dose)}. Техніка й анімація">${inner}</button>` : `<div class="sheet-tap">${inner}</div>`}</li>`;
      }).join('')}</ol></section>`;
  }
  html += `<div class="btns noprint">${m.link ? `<a class="btn" href="${esc(m.link)}" target="_blank" rel="noopener">Відкрити в Garmin Connect</a>` : ''}
    <a class="btn primary" href="#s/${encodeURIComponent(s.id)}">До заняття й відмітки</a>
    <button class="btn ghost" type="button" id="print-sheet">Друк або PDF</button></div>`;
  return html;
}
function bindSheet(id) {
  const found = findSession(id);
  if (!found) return;
  globalThis.MyGarminDiagrams?.fitThumbs?.(main);
  bindHr();
  $$('[data-guide]').forEach((b) => b.addEventListener('click', () => openGuide(b.dataset.guide, found.s)));
  $('#print-sheet')?.addEventListener('click', () => globalThis.print?.());
}

// ------------------------------------------------------ technique by video --
let tech = null; // { exId, result, frames, aspect, url, video, meta }
const TECH_TARGET = { squat: ['depthGood', 'squat'], lunge: ['kneeGood', 'lunge'], pushup: ['elbowGood', 'pushup'], dip: ['elbowGood', 'dip'], hinge: ['hipGood', 'hinge'], pull: ['hang', 'pull'] };
const FILM_TIP = {
  squat: 'Збоку, телефон на рівні таза, 2–3 м. Видно все тіло від голови до стоп.',
  hinge: 'Строго збоку, на рівні таза: тоді видно кут нахилу й коліна.',
  lunge: 'Збоку, на рівні таза; видно обидві стопи.',
  pushup: 'Збоку, телефон на підлозі або низько, 1,5–2 м; у кадрі від голови до стоп.',
  pull: 'Збоку або під кутом 45°, щоб було видно перекладину, голову й лікті.',
  dip: 'Збоку, на рівні брусів; видно плече й лікоть.',
  hold: 'Збоку, на рівні тіла; у кадрі від голови до стоп.',
  generic: 'Збоку, усе тіло в кадрі з запасом.',
};
function techHistory(exId) {
  return store.list('technique/').map((p) => ({ path: p, rec: store.get(p) })).filter((x) => x.rec && (!exId || x.rec.ex === exId)).sort((a, b) => b.path.localeCompare(a.path));
}
function viewTech(exId) {
  if (!exId) {
    const fams = {};
    for (const [id, ex] of Object.entries(lib.exercises)) {
      const f = familyOf(id, lib);
      if (f === 'generic' && ex.unit === 'seconds') continue;
      (fams[f] ??= []).push({ id, ex });
    }
    const recent = techHistory().slice(0, 5);
    return `<p class="sub" style="margin:0"><a href="#more">‹ Ще</a></p><h1>Розбір техніки</h1>
      <p class="sub">Знімаєш підхід на телефон — модель знаходить суглоби в кожному кадрі, а правила рахують повторення, глибину, темп і лінію тіла. Відео не залишає телефон.</p>
      ${recent.length ? `<h2>Останні розбори</h2>${recent.map((x) => `<a class="card tap" href="#tech/${encodeURIComponent(x.rec.ex)}"><b>${esc(libEx(x.rec.ex)?.name ?? x.rec.ex)}</b><div class="meta-line">${esc(x.rec.date)} · ${x.rec.reps.length} повт. · ${x.rec.checks.filter((c) => c.level === 'good').length} ✓ · ${x.rec.checks.filter((c) => ['caution', 'low'].includes(c.level)).length} !</div></a>`).join('')}` : ''}
      ${['squat', 'hinge', 'lunge', 'pushup', 'pull', 'dip', 'hold', 'generic'].filter((f) => fams[f]).map((f) => `<h2>${esc(FAMILY_NAME[f][0].toUpperCase() + FAMILY_NAME[f].slice(1))}</h2><div class="card"><ul class="list-plain">${fams[f].map(({ id, ex }) => `<li><a href="#tech/${encodeURIComponent(id)}">${esc(ex.name)}</a></li>`).join('')}</ul></div>`).join('')}`;
  }
  const ex = libEx(exId);
  if (!ex) return `<h1>Вправу не знайдено</h1><p><a href="#tech">До списку</a></p>`;
  const fam = familyOf(exId, lib);
  if (tech?.exId !== exId) tech = { exId };
  const hist = techHistory(exId);
  return `<p class="sub" style="margin:0"><a href="#tech">‹ Розбір техніки</a></p><h1>${esc(ex.name)}</h1>
    <p class="sub">Аналіз: ${esc(FAMILY_NAME[fam])}. Відео обробляється на телефоні й нікуди не надсилається.</p>
    <div class="card"><h3>Як зняти</h3><ol class="small" style="margin:6px 0 0;padding-left:20px">
      <li>${esc(FILM_TIP[fam])}</li><li>Телефон нерухомо: на лаві, підвіконні чи штативі. Горизонтально або вертикально — без різниці.</li>
      <li>Добре світло, у кадрі лише ти. Одяг, що не зливається з фоном.</li><li>Один підхід: ${fam === 'hold' ? '20–40 с утримання' : '3–8 повторень'}, на початку й наприкінці 1–2 с постій.</li></ol>
      <div class="btns"><label class="btn primary">🎥 Зняти відео<input type="file" accept="video/*" capture="environment" id="tech-cam" hidden></label>
      <label class="btn">Вибрати з галереї<input type="file" accept="video/*" id="tech-file" hidden></label></div>
      <details class="small"><summary>Як має бути (анімація)</summary>${globalThis.MyGarminDiagrams?.has(ex.scene) ? globalThis.MyGarminDiagrams.svg(ex.scene) : ''}</details></div>
    <div id="tech-run"></div><div id="tech-result"></div>
    ${hist.length ? `<h2>Попередні розбори</h2>${hist.slice(0, 6).map((x, i) => `<button class="card tap" type="button" data-hist="${i}" style="width:100%;text-align:left"><b>${esc(x.rec.date)}</b><div class="meta-line">${x.rec.reps.length} повт. · ${x.rec.checks.filter((c) => c.level !== 'info').map((c) => LEVEL[c.level] + ' ' + c.title.toLowerCase()).join(' · ')}</div></button>`).join('')}` : ''}
    <p class="small muted">Як рахується: модель MediaPipe Pose (Google) знаходить 33 точки тіла; кути, повторення й висновки — прості правила з порогами, які налаштовуємо на твоїх відео.</p>`;
}
function bindTech(exId) {
  if (!exId) return;
  globalThis.MyGarminDiagrams?.mount(main);
  for (const id of ['#tech-cam', '#tech-file']) $(id)?.addEventListener('change', (e) => { const f = e.target.files?.[0]; if (f) runTech(exId, f); e.target.value = ''; });
  const hist = techHistory(exId);
  $$('[data-hist]').forEach((b) => b.addEventListener('click', () => {
    const rec = hist[Number(b.dataset.hist)].rec;
    tech = { exId, result: { ...rec, reps: rec.reps }, saved: true, fromHistory: true };
    renderTechResult();
    $('#tech-result').scrollIntoView({ behavior: 'smooth' });
  }));
  if (tech?.result) renderTechResult();
}
async function runTech(exId, file) {
  const box = $('#tech-run');
  const ctrl = new AbortController();
  box.innerHTML = `<div class="card"><b id="tech-status">Готую…</b><div class="bar" style="margin-top:8px"><i id="tech-bar" style="width:0%"></i></div>
    <p class="small muted" style="margin:6px 0 0">Екран не гасне, поки йде аналіз. 30 с відео — приблизно пів хвилини.</p><button class="btn small ghost" type="button" id="tech-stop">Скасувати</button></div>`;
  $('#tech-stop').addEventListener('click', () => ctrl.abort());
  $('#tech-result').innerHTML = '';
  if (tech?.url) URL.revokeObjectURL(tech.url);
  keepAwake(true);
  try {
    const lm = await loadModel((t) => { $('#tech-status').textContent = t; });
    $('#tech-status').textContent = 'Аналізую кадри…';
    const res = await processVideo(file, lm, { signal: ctrl.signal, onProgress: (p, k, n) => {
      if ($('#tech-bar')) $('#tech-bar').style.width = `${Math.round(p * 100)}%`;
      if ($('#tech-status')) $('#tech-status').textContent = `Аналізую кадр ${k} з ${n}…`;
    } });
    const aspect = res.width / res.height;
    const result = analyze(res.frames, exId, lib, { aspect });
    tech = { exId, result, frames: res.frames, aspect, url: res.url, video: res.video, meta: { width: res.width, height: res.height, duration: Math.round(res.duration * 10) / 10, fps: res.fps, model: { ...modelInfo, version: MP_VERSION } }, saved: false };
    box.innerHTML = '';
    renderTechResult();
    makeBottoms();
  } catch (e) {
    resetModel();
    box.innerHTML = `<div class="banner bad"><b>Не вдалося проаналізувати відео.</b><p class="small">${esc(e.message ?? String(e))}</p><p class="small muted">Якщо модель не завантажилась — перевір інтернет (потрібен лише перший раз).</p></div>`;
  } finally {
    keepAwake(location.hash.startsWith('#sheet/'));
  }
}
function techChart(r) {
  const s = r.series;
  const vals = s.v.filter((v) => v != null);
  if (!vals.length) return '';
  const W = 340, H = 150, m = { l: 34, r: 8, t: 10, b: 22 };
  const target = TECH_TARGET[r.family] ? THRESH[TECH_TARGET[r.family][1]][TECH_TARGET[r.family][0]] : null;
  const lo = Math.max(0, Math.floor((Math.min(...vals, target ?? 999) - 10) / 10) * 10), hi = Math.min(185, Math.ceil((Math.max(...vals, target ?? 0) + 5) / 10) * 10);
  const tmax = s.t.at(-1) || 1;
  const x = (t) => m.l + ((W - m.l - m.r) * t) / tmax, y = (v) => H - m.b - ((H - m.t - m.b) * (v - lo)) / (hi - lo);
  let d = '', pen = false;
  s.v.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(s.t[i]).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; });
  const grid = [lo, Math.round((lo + hi) / 2), hi].map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity=".1"/><text x="${m.l - 5}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".65">${v}°</text>`).join('');
  const tl = target != null ? `<line x1="${m.l}" x2="${W - m.r}" y1="${y(target)}" y2="${y(target)}" stroke="currentColor" stroke-opacity=".45" stroke-dasharray="4 3"/><text x="${W - m.r}" y="${y(target) - 4}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".7">ціль ${target}°</text>` : '';
  const dots = (s.bottoms ?? []).map((b) => `<circle cx="${x(b.t)}" cy="${y(b.v)}" r="4" fill="var(--c2)"/><text x="${x(b.t)}" y="${y(b.v) + 14}" text-anchor="middle" font-size="10" fill="currentColor">${b.n}</text>`).join('');
  const xt = [0, tmax / 2, tmax].map((t) => `<text x="${x(t)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity=".65">${Math.round(t)} с</text>`).join('');
  return `<div class="card"><h3>${esc(s.label)}</h3><svg viewBox="0 0 ${W} ${H}" class="tech-chart" role="img" aria-label="${esc(s.label)} за часом, точки — нижні точки повторень">${grid}${tl}<path d="${d}" fill="none" stroke="var(--c1)" stroke-width="2" stroke-linejoin="round"/>${dots}${xt}</svg></div>`;
}
function renderTechResult() {
  const el = $('#tech-result');
  if (!el || !tech?.result) return;
  const r = tech.result;
  const q = r.quality ?? {};
  let html = `<h2>Результат${tech.fromHistory ? ` · ${esc(r.date)}` : ''}</h2>`;
  if (q.warnings?.length) html += `<div class="banner info">${q.warnings.map((w) => `<p class="small" style="margin:2px 0">${esc(w)}</p>`).join('')}</div>`;
  html += `<div class="card"><ul class="list-plain concl">${r.checks.map((c) => `<li><span class="lvl ${c.level}" aria-hidden="true">${LEVEL[c.level]}</span><div><b>${esc(c.title)}</b><div class="small">${esc(c.text)}</div></div></li>`).join('')}</ul>
    <p class="small muted" style="margin:8px 0 0">Тіло знайдено в ${q.detectedPct ?? '—'} % кадрів · аналізується ${q.side ?? '—'} сторона${tech.meta?.model?.delegate ? ` · модель: ${tech.meta.model.delegate === 'GPU' ? 'відеокарта' : 'процесор'}` : ''}</p></div>`;
  if (!tech.fromHistory && tech.url) html += `<div class="card tech-player"><div class="tech-stage"><video src="${tech.url}" controls playsinline muted id="tech-video"></video><canvas id="tech-overlay"></canvas></div><p class="small muted" style="margin:6px 0 0">Жовтим — сторона, яку аналізує застосунок. Якщо точки «стрибають» не туди — це помилка моделі: надішли файл для налаштування.</p></div>`;
  html += techChart(r);
  if (r.reps?.length) {
    html += `<div class="card"><h3>Повторення</h3><div class="tbl-wrap"><table class="grid"><thead><tr><th>#</th><th>${{ knee: 'Коліно', kneeMin: 'Переднє коліно', hip: 'Таз', elbow: 'Лікоть' }[r.series.key] ?? 'Кут'}</th><th>Униз</th><th>Угору</th>${r.family === 'squat' || r.family === 'lunge' ? '<th>Корпус</th>' : r.family === 'pushup' ? '<th>Лінія</th>' : ''}</tr></thead><tbody>
      ${r.reps.map((x) => `<tr><td>${x.n}</td><td>${x.depth}°</td><td>${String(x.down).replace('.', ',')} с</td><td>${String(x.up).replace('.', ',')} с</td>${r.family === 'squat' || r.family === 'lunge' ? `<td>${x.trunk ?? '—'}°</td>` : r.family === 'pushup' ? `<td>${x.bodyMin ?? '—'}°</td>` : ''}</tr>`).join('')}</tbody></table></div></div>`;
  }
  if (!tech.fromHistory) html += `<div class="card" id="tech-bottoms"><h3>Нижні точки</h3><div class="tech-shots small muted">Готую кадри…</div></div>`;
  if (r.hold) html += `<div class="card"><b>Утримання: ${String(r.hold.seconds).replace('.', ',')} с</b>${r.hold.line ? ` · лінія тіла ${r.hold.line}°` : ''}</div>`;
  if (!tech.fromHistory) {
    html += `<div class="card"><div class="btns">${tech.saved ? '<span class="chip done">Збережено в журнал</span>' : '<button class="btn primary" type="button" id="tech-save">Зберегти в журнал</button>'}
      <button class="btn" type="button" id="tech-export">Файл для налаштування</button></div>
      <label class="row small" style="margin-top:8px;justify-content:flex-start;gap:8px"><input type="checkbox" id="tech-images"> додати у файл кадри нижніх точок (зображення)</label>
      <p class="small muted" style="margin:6px 0 0">У журнал іде лише результат і кути, без відео. «Файл для налаштування» — точки тіла по кадрах; надішли його Claude в чаті, щоб підлаштувати пороги й перевірити модель.</p></div>`;
  }
  el.innerHTML = html;
  bindTechPlayer();
  $('#tech-save')?.addEventListener('click', saveTech);
  $('#tech-export')?.addEventListener('click', exportTech);
}
function bindTechPlayer() {
  const v = $('#tech-video'), c = $('#tech-overlay');
  if (!v || !c || !tech.frames) return;
  const draw = () => {
    const w = v.clientWidth, h = v.clientHeight;
    if (!w || !h) return;
    if (c.width !== w * devicePixelRatio) { c.width = w * devicePixelRatio; c.height = h * devicePixelRatio; c.style.width = w + 'px'; c.style.height = h + 'px'; }
    const ctx = c.getContext('2d');
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const f = frameAt(tech.frames, v.currentTime);
    const rep = tech.result.reps.find((x) => v.currentTime >= x.start && v.currentTime <= x.end);
    drawPose(ctx, f?.lm, w, h, tech.result.side, rep ? `Повторення ${rep.n}` : '');
  };
  const loop = () => { draw(); if (v.isConnected && 'requestVideoFrameCallback' in v) v.requestVideoFrameCallback(loop); };
  v.addEventListener('loadeddata', draw);
  v.addEventListener('seeked', draw);
  v.addEventListener('timeupdate', draw);
  window.addEventListener('resize', draw);
  if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(loop);
}
async function makeBottoms() {
  const box = $('#tech-bottoms .tech-shots');
  if (!box || !tech?.video) return;
  const reps = tech.result.reps.slice(0, 8);
  if (!reps.length) { box.textContent = 'Повторень не знайдено.'; return; }
  tech.shots = [];
  for (const r of reps) {
    try { tech.shots.push({ n: r.n, t: r.bottom, src: await snapshot(tech.video, tech.frames, r.bottom, tech.result.side, { label: `${r.n} · ${r.depth}°` }) }); } catch { /* skip a frame the browser cannot seek */ }
  }
  if ($('#tech-bottoms .tech-shots')) $('#tech-bottoms .tech-shots').innerHTML = tech.shots.map((s) => `<img src="${s.src}" alt="Повторення ${s.n}, нижня точка" loading="lazy">`).join('') || 'Кадри не вдалося зробити.';
}
function saveTech() {
  const now = new Date();
  const date = todayIso();
  const path = `technique/${date}-${tech.exId}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}.json`;
  store.put(path, journalRecord(tech.result, { exId: tech.exId, date, video: tech.meta }));
  scheduleSync();
  tech.saved = true;
  toast('Розбір збережено');
  renderTechResult();
  if (tech.shots) $('#tech-bottoms .tech-shots').innerHTML = tech.shots.map((s) => `<img src="${s.src}" alt="Повторення ${s.n}">`).join('');
}
async function exportTech() {
  const withImages = $('#tech-images')?.checked;
  const out = {
    kind: 'mygarmin-technique', app: await appVersion(), exported_at: new Date().toISOString(), ex: tech.exId, video: tech.meta,
    keep: KEEP, frames: tech.frames.map((f) => ({ t: Math.round(f.t * 1000) / 1000, p: f.lm ? KEEP.map((i) => f.lm[i] ? [f.lm[i][0], f.lm[i][1], f.lm[i][3]] : null) : null })),
    result: journalRecord(tech.result, { exId: tech.exId, date: todayIso(), video: tech.meta }),
    ...(withImages && tech.shots ? { images: tech.shots } : {}),
  };
  download(`tekhnika-${tech.exId}-${todayIso()}.json`, JSON.stringify(out), 'application/json');
  toast('Файл збережено в «Завантаження»');
}

// ------------------------------------------------------- live heart rate --
/** One connection for the whole app; the panel re-attaches when the page is redrawn. */
const hr = { device: null, char: null, bpm: null, zone: 0, contact: null, clock: zoneClock(), state: 'off', error: null };
function hrPanel() {
  const supported = 'bluetooth' in navigator;
  return `<div class="card hr-live noprint" id="hr-live"><div class="row"><b>Пульс з годинника наживо</b>${supported ? '<button class="btn small" type="button" id="hr-btn"></button>' : ''}</div>
    <div class="hr-now" id="hr-now"></div><div id="hr-zones"></div>
    ${supported ? '' : '<p class="small muted" style="margin:4px 0 0">Цей браузер не має Bluetooth. Відкрий застосунок у Chrome на Android.</p>'}
    <details class="small"><summary>Як увімкнути трансляцію на Fenix 7</summary><ol>
      <li>На годиннику: утримуй MENU → <b>Sensors &amp; Accessories → Wrist Heart Rate → Broadcast Heart Rate</b> (або утримуй LIGHT і вибери значок трансляції пульсу в меню керування).</li>
      <li>Щоб пульс ішов і під час запису заняття: у налаштуваннях активності «Сила» чи «Кардіо» увімкни <b>Broadcast Heart Rate</b>.</li>
      <li>Тут натисни «Під’єднати» й вибери свій Fenix. Трансляція швидше розряджає годинник.</li></ol></details></div>`;
}
function renderHr() {
  const btn = $('#hr-btn'), now = $('#hr-now'), zones = $('#hr-zones');
  if (!now) return;
  if (btn) btn.textContent = hr.state === 'on' ? 'Від’єднати' : hr.state === 'connecting' ? 'Під’єднання…' : 'Під’єднати';
  if (hr.state === 'on' && hr.bpm != null) {
    const z = zoneSetup(metricsAll());
    now.innerHTML = `<span class="bpm">${hr.bpm}</span><span class="small">уд/хв</span>${hr.zone ? `<span class="hz"><i style="background:var(--z${hr.zone})"></i>зона ${hr.zone}</span>` : '<span class="hz muted">нижче зони 1</span>'}${hr.contact === false ? '<span class="small muted">годинник не на руці?</span>' : ''}`;
    const mins = hr.clock.secs.slice(1).map((x) => Math.round(x / 60));
    zones.innerHTML = mins.some(Boolean) ? zoneBar(mins, z?.floors ?? []) : '';
  } else {
    now.innerHTML = hr.error ? `<span class="small">${esc(hr.error)}</span>` : hr.state === 'on' ? '<span class="small muted">Чекаю дані…</span>' : '';
    if (hr.state !== 'on') zones.innerHTML = hr.clock.secs.some((x) => x > 59) ? zoneBar(hr.clock.secs.slice(1).map((x) => Math.round(x / 60))) : '';
  }
}
async function hrConnect() {
  hr.error = null; hr.state = 'connecting'; renderHr();
  try {
    hr.device = await navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }] });
    hr.device.addEventListener('gattserverdisconnected', () => { if (hr.state === 'on') { hr.state = 'off'; hr.error = 'З’єднання втрачено. Перевір, що трансляція на годиннику ще працює.'; renderHr(); } });
    const server = await hr.device.gatt.connect();
    hr.char = await (await server.getPrimaryService('heart_rate')).getCharacteristic('heart_rate_measurement');
    hr.char.addEventListener('characteristicvaluechanged', (e) => {
      const m = parseHeartRate(e.target.value);
      hr.bpm = m.bpm; hr.contact = m.contact;
      hr.zone = zoneOf(m.bpm, zoneSetup(metricsAll())?.floors ?? []);
      hr.clock.add(hr.zone, Date.now());
      renderHr();
    });
    await hr.char.startNotifications();
    hr.state = 'on'; hr.clock.reset();
  } catch (e) {
    hr.state = 'off';
    hr.error = e.name === 'NotFoundError' ? 'Годинник не вибрано або трансляція пульсу вимкнена.' : `Не вдалося під’єднатися: ${e.message}`;
  }
  renderHr();
}
function hrDisconnect() {
  hr.state = 'off'; hr.bpm = null;
  try { hr.device?.gatt?.disconnect(); } catch { /* already gone */ }
  renderHr();
}
function bindHr() {
  $('#hr-btn')?.addEventListener('click', () => (hr.state === 'on' ? hrDisconnect() : hr.state === 'off' ? hrConnect() : null));
  renderHr();
}

// --------------------------------------------------------------- sheets --
function openSheet(html, after) {
  const dlg = $('#sheet');
  $('#sheet-body').innerHTML = html;
  $$('[data-close]', dlg).forEach((b) => b.addEventListener('click', () => dlg.close()));
  if (!dlg.open) dlg.showModal();
  after?.($('#sheet-body'));
}

function guideHtml(exId, item) {
  const ex = libEx(exId);
  const name = ex?.name ?? item?.name ?? exId;
  const scene = ex?.scene ?? item?.scene;
  const g = ex?.guide;
  const prof = store.profile;
  let html = `<div class="sheet-head"><div><h2 style="margin:0">${esc(name)}</h2><p class="small muted" style="margin:2px 0 0">Garmin: ${esc(ex?.garmin_name ?? item?.garmin_name ?? '')}</p></div><button class="close" data-close aria-label="Закрити">×</button></div>`;
  if (item) html += `<p class="dose">${esc(doseLine(item))}</p>`;
  const myBest = ex && recordsAll().best[exId];
  if (myBest) html += `<p class="small best">${MEDAL}<span>Твій найкращий результат: <b>${esc(ex.load !== 'bodyweight' && myBest.kg != null ? `${ex.load === 'each_dumbbell' ? 'по ' : ''}${formatKg(myBest.kg)} × ${myBest.amount}${ex.unit === 'seconds' ? ' с' : ''}` : ex.unit === 'seconds' ? `${myBest.amount} с` : `${myBest.amount} повт.`)}${ex.sides ? ' на кожну сторону' : ''}</b> · ${esc(dayLabel(myBest.date))}</span></p>`;
  html += guideBody(exId, item);
  if (ex && !item) html += exerciseHistory(exId);
  if (ex) {
    html += `<p class="small muted">Обладнання: ${ex.equipment.length ? ex.equipment.map((e) => esc(lib.equipment[e] ?? e)).join(', ') : 'не потрібне'} · діапазон ${ex.range[0]}–${ex.range[1]} ${ex.unit === 'seconds' ? 'с' : 'повт.'}</p>
      <div class="btns"><button class="btn small" data-like="${esc(exId)}">${prof.liked?.includes(exId) ? '♥ Подобається' : '♡ Подобається'}</button>
      <button class="btn small ghost" data-exclude="${esc(exId)}">${prof.excluded?.includes(exId) ? 'Знову пропонувати' : 'Не пропонувати в замінах'}</button></div>`;
  }
  return html;
}
/** Animation and full technique for one exercise (sheet, guide page and inline). */
function guideBody(exId, item) {
  const ex = libEx(exId);
  const scene = ex?.scene ?? item?.scene;
  const g = ex?.guide;
  let html = '';
  if (scene && globalThis.MyGarminDiagrams?.has(scene)) html += globalThis.MyGarminDiagrams.svg(scene);
  else html += `<p class="banner info small">Анімації для цього руху в застосунку немає — відкрий вправу в Garmin Connect.</p>`;
  if (g) {
    html += `<p>${esc(g.why)}</p><ol class="phases"><li><b>Підготовка.</b> ${esc(g.setup)}</li><li><b>Рух.</b> ${esc(g.move)}</li>${g.finish ? `<li><b>Завершення.</b> ${esc(g.finish)}</li>` : ''}</ol>`;
    if (ex.tempo || item?.tempo) html += `<p><b>Темп:</b> ${esc(item?.tempo ?? ex.tempo)}</p>`;
    if (g.check?.length) html += `<h3>Перевір себе</h3><ul>${g.check.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    if (g.mistakes?.length) html += `<h3>Часті помилки</h3><ul>${g.mistakes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    if (g.easier) html += `<p><b>Легше:</b> ${esc(g.easier)}</p>`;
  } else if (item?.note) html += `<p>${esc(item.note)}</p>`;
  if (ex && ex.unit !== 'seconds' || familyOf(exId, lib) === 'hold') html += `<p><a class="btn small" href="#tech/${encodeURIComponent(exId)}">🎥 Розбір техніки по відео</a></p>`;
  return html;
}
function bindHowto(root, s) {
  for (const d of root.querySelectorAll('details[data-cardio]')) {
    d.addEventListener('toggle', () => { if (d.open && !d.dataset.ready) { globalThis.MyGarminDiagrams?.mount(d); d.dataset.ready = '1'; } });
  }
  for (const d of root.querySelectorAll('details[data-howto]')) {
    d.addEventListener('toggle', () => {
      if (!d.open || d.dataset.ready) return;
      const exId = d.dataset.howto;
      const item = s?.blocks?.flatMap((b) => b.items).find((i) => i.ex === exId);
      const body = d.querySelector('.howto-body');
      body.innerHTML = guideBody(exId, item) + `<button class="btn small ghost" type="button" data-guide="${esc(exId)}">Відкрити окремо · вподобати чи виключити</button>`;
      globalThis.MyGarminDiagrams?.mount(body);
      body.querySelector('[data-guide]')?.addEventListener('click', () => openGuide(exId, s));
      d.dataset.ready = '1';
    });
  }
}
function openGuide(exId, session) {
  const item = session?.blocks?.flatMap((b) => b.items).find((i) => i.ex === exId);
  openSheet(guideHtml(exId, item), (body) => {
    globalThis.MyGarminDiagrams?.mount(body);
    bindPrefs(body, () => openGuide(exId, session));
  });
}
function bindPrefs(body, reopen) {
  $$('[data-like]', body).forEach((b) => b.addEventListener('click', () => togglePref('liked', b.dataset.like, reopen)));
  $$('[data-exclude]', body).forEach((b) => b.addEventListener('click', () => togglePref('excluded', b.dataset.exclude, reopen)));
}
function togglePref(key, exId, reopen) {
  const p = structuredClone(store.profile);
  p[key] = p[key]?.includes(exId) ? p[key].filter((x) => x !== exId) : [...(p[key] ?? []), exId];
  store.setProfile(p);
  scheduleSync();
  reopen();
}

function openSwap(exId, plan, s) {
  const alts = alternatives(exId, lib, store.profile, history());
  const weights = { ...DEFAULT_WEIGHTS, ...(store.profile.weights ?? {}) };
  let html = `<div class="sheet-head"><div><h2 style="margin:0">Замінити: ${esc(libEx(exId).name)}</h2>
    <p class="small muted" style="margin:2px 0 0">Той самий тип руху. Бал 0–100 = зважена сума критеріїв (ваги — у «Налаштуваннях»).</p></div><button class="close" data-close aria-label="Закрити">×</button></div>`;
  html += `<p class="small muted">Ваги: ${Object.entries(CRITERIA).map(([k, t]) => `${esc(t)} ×${weights[k]}`).join(' · ')}</p>`;
  if (!alts.length) html += '<p>Для цього руху в бібліотеці немає замін.</p>';
  for (const a of alts) {
    html += `<div class="alt"><div class="row"><div><b>${esc(a.ex.name)}</b><div class="small muted">${a.ex.calisthenics ? 'Калістеніка' : 'З обладнанням'} · рівень ${a.ex.level}/5</div></div>
      ${a.blocked ? `<span class="chip skipped">${esc(a.blocked)}</span>` : `<span class="score">${a.score}</span>`}</div>
      ${a.parts ? `<div class="parts">${Object.entries(a.parts).map(([k, v]) => `<span>${esc(CRITERIA[k])}: ${Math.round(v * 100)}%</span>`).join('')}</div>` : ''}
      ${a.blocked ? '' : `<div class="btns"><button class="btn small" data-guide-alt="${esc(a.id)}">Як виконувати</button><button class="btn small primary" data-pick="${esc(a.id)}">Обрати</button></div>`}</div>`;
  }
  openSheet(html, (body) => {
    $$('[data-guide-alt]', body).forEach((b) => b.addEventListener('click', () => openSheet(guideHtml(b.dataset.guideAlt) + `<div class="btns"><button class="btn" id="back">‹ До замін</button></div>`, (b2) => {
      globalThis.MyGarminDiagrams?.mount(b2);
      bindPrefs(b2, () => openSwap(exId, plan, s));
      $('#back', b2).addEventListener('click', () => openSwap(exId, plan, s));
    })));
    $$('[data-pick]', body).forEach((b) => b.addEventListener('click', () => applySwap(exId, b.dataset.pick, plan, s)));
  });
}
function applySwap(fromId, toId, plan, s) {
  const profile = structuredClone(store.profile);
  profile.swaps ??= {};
  const origin = Object.keys(profile.swaps).find((k) => profile.swaps[k] === fromId) ?? fromId;
  if (origin === toId) delete profile.swaps[origin]; else profile.swaps[origin] = toId;
  store.setProfile(profile);
  const next = structuredClone(plan);
  const ex = libEx(toId);
  for (const sess of next.sessions) {
    if (sess.date < todayIso() || resultOf(sess) || !sess.blocks) continue;
    for (const b of sess.blocks) {
      b.items = b.items.map((it) => {
        if (it.ex !== fromId || b.kind !== 'main') return it;
        const dose = ex.unit === 'seconds' ? { seconds: Math.min(Math.max(it.seconds ?? ex.range[0], ex.range[0]), ex.range[1]) } : { reps: Math.min(Math.max(it.reps ?? ex.range[0], ex.range[0]), ex.range[1]) };
        return buildItem({ ex: toId, ...dose, kg: ex.load === 'bodyweight' ? undefined : (it.kg ?? null) }, lib);
      });
    }
  }
  next.changes = [...(next.changes ?? []), { session: s.title, name: ex.name, from: libEx(fromId).name, to: ex.name, why: 'Твоя заміна вправи (застосовано до невиконаних занять і наступних тижнів).' }];
  store.setPlan(next);
  scheduleSync();
  $('#sheet').close();
  toast('Заміну застосовано');
  route();
}

// ---------------------------------------------------------------- summary --
function viewSummary(start) {
  start ||= weekStart(todayIso());
  let plan = store.plan(start);
  if (!plan) {
    const prev = allPlans().filter((p) => p.start <= start).at(-1);
    if (!prev) return '<h1>Підсумок</h1><p>Немає планів.</p>';
    start = prev.start; plan = prev;
  }
  const log = store.log(start);
  const sum = summarizeWeek(plan, log, lib, todayIso());
  const guard = weekMode(sum);
  let html = weekNav(start, 'summary');
  html += `<div class="stats" style="margin-top:12px">
    <div class="stat"><span class="small muted">Виконання</span><b>${sum.completion}%</b><div class="bar"><i style="width:${sum.completion}%"></i></div></div>
    <div class="stat"><span class="small muted">Виконано / частково</span><b>${sum.done} / ${sum.partial}</b><span class="small muted">з ${sum.required} обов’язкових</span></div>
    <div class="stat"><span class="small muted">Пропущено / не відмічено</span><b>${sum.skipped} / ${sum.unmarked}</b><span class="small muted">попереду: ${sum.upcoming}</span></div>
    <div class="stat"><span class="small muted">Оцінок «Важко»</span><b>${sum.hard}</b><span class="small muted">необов’язкових: ${sum.optionalDone}</span></div></div>`;
  const weekRecords = recordsAll().list.filter((r) => r.date >= start && r.date <= addDays(start, 6));
  if (weekRecords.length) html += `<h2>Рекорди тижня</h2><div class="card">${recordItems(weekRecords)}</div>`;
  const rec = recoveryWeek(healthAll(), start);
  if (rec.days.length) {
    const n = (l) => rec.days.filter((d) => d.level === l).length;
    html += `<div class="card ready ${rec.hold ? 'caution' : 'good'}"><b>Відновлення за годинником</b><p class="small" style="margin:4px 0 0">${n('good')} дн. у нормі · ${rec.caution} обережно · ${rec.low} відновлення (з ${rec.days.length}).${rec.hold ? ' ' + esc(rec.reason) : ''}</p></div>`;
  }
  html += `<h2>Тиждень на одному екрані</h2>` + weekMap(plan);
  html += balanceCard(plan, log, plan.block === 'legacy');
  const legacy = plan.block === 'legacy';
  const mins = weekMinutes(plan, log, metricsOf(start), lib);
  html += `<h2>Хвилини: план і факт</h2><div class="card bars"><p class="small muted" style="margin:0">Факт заняття — більше з двох: журнал або годинник; тренування з годинника поза планом теж пораховано.</p>${Object.entries(mins).filter(([, m]) => m.planned || m.actual).map(([f, m]) => {
    const pct = m.planned ? Math.min(100, Math.round((m.actual / m.planned) * 100)) : 100;
    return `<div class="row"><span>${esc(FAMILY[f].name)}</span><span class="num">${m.actual}${legacy ? '' : ' / ' + m.planned} хв</span></div><div class="bar"><i style="width:${pct}%;background:${FAMILY[f].color}"></i></div>`;
  }).join('')}</div>`;
  const watch = watchMap(plan);
  html += `<h2>Заняття</h2><div class="card"><ul class="list-plain">${sum.sessions.map((x) => `<li><div class="row"><a href="#s/${encodeURIComponent(x.s.id)}">${esc(x.s.title)}</a>${chip(x.s)}</div>
    <div class="small muted">${WEEKDAYS[dow(x.s.date)]}${x.r?.difficulty ? ' · ' + RATINGS[x.r.difficulty] : ''}${x.r?.minutes != null ? ` · ${x.r.minutes} хв` : ''}${watch[x.s.id] ? ' · ' + esc(watchLine(watch[x.s.id])) : ''}</div>
    ${x.r?.note ? `<div class="small">${esc(x.r.note)}</div>` : ''}</li>`).join('')}</ul></div>`;
  const ratings = [];
  for (const x of sum.sessions) for (const [ex, r] of Object.entries(x.r?.items ?? {})) ratings.push({ name: libEx(ex)?.name ?? ex, r, date: x.s.date });
  if (ratings.length) {
    html += `<h2>Оцінки вправ і фактичні ваги</h2><div class="card"><ul class="list-plain">${ratings.map((x) => `<li class="row"><span>${esc(x.name)}</span><span class="small">${x.r.rating ? RATINGS[x.r.rating] : ''}${x.r.kg != null ? ' · ' + formatKg(x.r.kg) : ''}</span></li>`).join('')}</ul></div>`;
  }
  html += garminMetricsCard(start);
  html += `<h2>Наступний тиждень</h2><div class="banner ${guard.mode === 'progress' ? 'info' : ''}"><b>${guard.mode === 'progress' ? 'Можна прогресувати' : 'Дозування тримаємо'}</b><p class="small" style="margin:4px 0 0">${esc(guard.reason)}</p>`;
  const nextStart = addDays(start, 7);
  const nextPlan = store.plan(nextStart);
  if (nextPlan) html += `<div class="btns"><a class="btn" href="#week/${nextStart}">План тижня ${nextPlan.week}</a>${Object.keys(store.log(nextStart).sessions).length ? '' : `<a class="btn ghost" href="#next/${plan.week + 1}">Перерахувати</a>`}</div>`;
  else html += `<div class="btns"><a class="btn primary" href="#next/${plan.week + 1}">Сформувати тиждень ${plan.week + 1}</a></div>`;
  html += '</div>';
  html += `<h2>Обмін для аналізу</h2><div class="card"><p class="small muted">Дані тижня вже лежать у гілці <code>data</code> приватного репозиторію (якщо синхронізація ввімкнена). Для чату — короткий звіт:</p>
    <div class="btns"><button class="btn" id="copy-report">Скопіювати звіт</button><button class="btn ghost" id="dl-report">Завантажити .md</button></div></div>`;
  return html;
}
function bindSummary(start) {
  start ||= weekStart(todayIso());
  const plan = store.plan(start) ?? allPlans().filter((p) => p.start <= start).at(-1);
  if (!plan) return;
  const report = () => weekReport(plan, store.log(plan.start), lib, todayIso()).text;
  $('#copy-report')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(report()); toast('Звіт скопійовано'); } catch { toast('Не вдалося скопіювати — скористайся завантаженням'); }
  });
  $('#dl-report')?.addEventListener('click', () => download(`tyzhden-${plan.week}.md`, report(), 'text/markdown'));
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ------------------------------------------------------------ next week --
let pending = null;
async function viewNext(week) {
  week = Number(week);
  const meta = store.meta;
  if (week < meta.block_from_week) return `<h1>Тиждень ${week}</h1><div class="banner">Цей тиждень належить попередній програмі.</div>`;
  const block = await blockFor(meta.block);
  const start = weekStartForCycleWeek(meta, week);
  const existing = store.plan(start);
  if (existing && Object.keys(store.log(start).sessions).length) {
    return `<h1>Тиждень ${week}</h1><div class="banner">Тиждень уже розпочато — виконані заняття не переписуються. <a href="#week/${start}">Відкрити план</a>.</div>`;
  }
  const recovery = recoveryWeek(healthAll(), weekStartForCycleWeek(meta, week - 1));
  // Planned mid-week, the benchmark goes on a day ahead, not on one already gone.
  const res = generateWeek({ block, lib, meta, week, history: history().filter((h) => h.plan.week < week), profile: store.profile, recovery, from: todayIso() });
  pending = res.plan;
  const beyond = !block.weeks.includes(week);
  let html = `<p class="sub" style="margin:0"><a href="#summary">‹ Підсумок</a></p><h1>Тиждень ${week} · ${rangeLabel(start)}</h1>
    <p class="sub">${esc(block.title)}${beyond ? ' · блок розрахований на тижні ' + block.weeks[0] + '–' + block.weeks.at(-1) + ', далі варто оновити програму' : ''}</p>
    ${res.plan.rationale.length
      ? `<div class="banner info"><b>Початок нового блоку</b><p class="small" style="margin:4px 0 0">Дози — з програми блоку; твої фактичні ваги й оцінки «Важко» з журналу враховано. ${esc(res.plan.guard.reason)}</p></div>`
      : `<div class="banner ${res.mode === 'progress' ? 'info' : ''}"><b>${res.mode === 'progress' ? 'Прогресія за правилами' : 'Дозування тримаємо'}</b><p class="small" style="margin:4px 0 0">${esc(res.plan.guard.reason)}</p></div>`}`;
  if (res.plan.rationale.length) html += `<h2>Що змінюється і чому</h2><div class="card">${res.plan.rationale.map((r) => `<div class="change"><b>${esc(r.what)}</b><div class="why">${esc(r.why)}</div></div>`).join('')}</div>`;
  html += `<h2>Дозування</h2><div class="card">${res.changes.length ? changesList(res.changes) : '<p class="muted">Без змін дозування.</p>'}</div>`;
  html += `<h2>Заняття тижня</h2><p class="small muted">Розгорни, щоб побачити кожну вправу з дозуванням і вагою.</p>${res.plan.sessions.map(sessionDetails).join('')}`;
  html += `<div class="btns"><button class="btn primary block" id="accept">${existing ? 'Замінити план тижня ' + week : 'Зберегти план тижня ' + week}</button></div>`;
  return html;
}
function bindNext() {
  $('#accept')?.addEventListener('click', () => {
    if (!pending) return;
    store.setPlan(pending);
    scheduleSync();
    toast(`План тижня ${pending.week} збережено — тепер «Записати в Garmin»`);
    location.hash = store.connected ? '#garmin/' + pending.start : '#week/' + pending.start;
  });
}

// --------------------------------------------------------------- progress --
function progressData() {
  const plans = allPlans();
  const weeks = plans.map((plan) => ({ plan, log: store.log(plan.start), metrics: metricsOf(plan.start) }));
  const sums = plans.map((p) => summarizeWeek(p, store.log(p.start), lib, todayIso()));
  const days = dayMinutes(weeks, lib);
  const health = dailyHealth(store.list('garmin/metrics/').map((p) => store.get(p))).filter((d) => d.date <= todayIso());
  return { plans, weeks, sums, days, health, labels: plans.map((p) => `Т${p.week}`) };
}
const shortDate = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

function viewProgress() {
  const plans = allPlans();
  if (!plans.length) return '<h1>Прогрес</h1><p>Ще немає даних.</p>';
  const { weeks, sums, days, health } = progressData();
  const k = kpis(weeks, sums, days, todayIso());
  const today = todayIso();
  const heatWeeks = plans.map((p) => ({
    label: `Т${p.week}`,
    cells: Array.from({ length: 7 }, (_, i) => {
      const date = addDays(p.start, i);
      const d = days[date] ?? { minutes: 0, log: 0, watch: 0, sessions: [] };
      const title = `${DAYS_SHORT[i]}, ${dayLabel(date)}`;
      if (date > today) return { future: true, title };
      const rows = [{ v: `${d.minutes} хв`, label: 'тренувань за день' }];
      if (d.watch) rows.push({ v: `${d.watch} хв`, label: 'за годинником' });
      if (d.log) rows.push({ v: `${d.log} хв`, label: 'за журналом' });
      for (const x of d.sessions) if (x.status || !x.optional) rows.push({ v: x.status ? STATE_LABEL[x.status] : STATE_LABEL.unmarked, label: x.title });
      return { title, minutes: d.minutes, rows, today: date === today };
    }),
  }));
  const weights = weightTable(weeks, lib);
  const last = (key) => health.filter((d) => d[key] != null).at(-1);
  const avg7 = (key) => {
    const v = health.slice(-7).map((d) => d[key]).filter((x) => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const metricCard = (key, name, unit, id, dec = 0) => {
    const l = last(key), a = avg7(key);
    return `<div class="mini-card"><div class="row"><b>${name}</b><span class="small muted num">${l ? `${String(+l[key].toFixed(dec)).replace('.', ',')} ${unit}` : '—'}${a != null ? ` · 7 дн: ${String(+a.toFixed(dec)).replace('.', ',')}` : ''}</span></div><div class="chart mini" id="${id}"><svg></svg></div></div>`;
  };
  const ry = recapYear(today);
  const recapOn = today.slice(5, 7) === '12' || today.slice(5, 7) === '01';
  let html = `${recapOn ? `<a class="year-entry" href="#year/${ry}"><span>Підсумок року</span><b>${ry}</b><em>Рік смужками, куди пішов час, рекорди й відновлення →</em></a>` : ''}<h1>Прогрес</h1><p class="sub">Журнал телефона, історія старого застосунку й дані годинника — разом. Торкнися стовпчика, клітинки чи точки, щоб побачити числа.</p>
    <div class="stats">
      <div class="stat kpi"><span class="small muted">Тренувань виконано</span><b>${k.sessions}</b><span class="small muted">за ${plans.length} тиж.</span></div>
      <div class="stat kpi"><span class="small muted">Годин тренувань</span><b>${String(k.hours).replace('.', ',')}</b><span class="small muted">журнал і годинник</span></div>
      <div class="stat kpi"><span class="small muted">Днів із тренуванням</span><b>${k.activeDays} / ${k.days}</b><span class="small muted">від початку циклу</span></div>
      <div class="stat kpi"><span class="small muted">Цей тиждень</span><b>${k.thisDone ?? '—'}${k.thisRequired ? ' / ' + k.thisRequired : ''}</b><span class="small muted">обов’язкових виконано</span></div>
    </div>
    ${skillsCard()}
    ${recordsCard()}
    ${conclusionsCard(todayIso())}
    ${effectsCard()}
    ${testsCard()}
    <div class="card"><h3>Календар тренувань</h3><p class="small muted" style="margin:2px 0 8px">Хвилини за день — більше з двох: журнал або годинник.</p>${heatmap(heatWeeks, { days: DAYS_SHORT })}</div>
    <div class="card"><h3>Виконання обов’язкових занять</h3><div class="chart" id="c-completion"><svg></svg></div>${plans.some((p) => p.block === 'legacy') ? `<p class="small muted" style="margin:4px 0 0">${plans.filter((p) => p.block === 'legacy').map((p) => 'Т' + p.week).join(', ')} — історія старого застосунку: повного плану не збереглося, тому відсоток не рахуємо.</p>` : ''}<div id="t-completion"></div></div>
    <div class="card"><h3>Хвилини за тиждень (факт)</h3><p class="small muted" style="margin:2px 0 0">Журнал або годинник — що більше; тренування з годинника поза планом теж тут.</p><div class="chart" id="c-minutes"><svg></svg></div><div id="l-minutes"></div><div id="t-minutes"></div></div>
    <div class="card"><h3>Ключові навички власною вагою</h3><p class="small muted" style="margin:2px 0 0">Повторень у підході за планом тижня.</p><div class="chart" id="c-skills"><svg></svg></div><div id="l-skills"></div><div id="t-skills"></div></div>`;
  if (weights.length) {
    html += `<div class="card"><h3>Робочі ваги</h3><div class="legend"><span><i class="line-key" style="border-color:var(--c1)"></i>план по тижнях</span><span><i style="background:var(--c2);border-radius:50%"></i>факт: журнал або годинник</span></div>
      <div class="tbl-wrap"><table class="grid"><thead><tr><th>Вправа й динаміка</th><th>Зараз</th><th>Факт</th></tr></thead><tbody>${weights.map((w) => {
        const fact = w.lastFact ? `${formatKg(w.lastFact.kg)}<div class="small muted">Т${plans[w.lastFact.week].week}, ${esc(w.lastFact.source)}</div>` : '<span class="muted">—</span>';
        const delta = w.delta ? `<div class="small muted">${w.delta > 0 ? '+' : '−'}${formatKg(Math.abs(w.delta))}</div>` : '';
        const tipRows = plans.map((p, i) => ({ v: `${w.plan[i] != null ? formatKg(w.plan[i]) : '—'}${w.fact[i] != null ? ' · факт ' + formatKg(w.fact[i]) : ''}`, label: `Т${p.week}` }));
        return `<tr><td class="name">${esc(w.name)}${w.plan.filter((v, i) => v != null || w.fact[i] != null).length > 1 ? `<div class="spark-cell" tabindex="0" data-tip="${tip(w.name, tipRows)}">${sparkline(w.plan, w.fact, plans.map((p) => `Т${p.week}`))}</div>` : ''}</td><td>${w.now != null ? formatKg(w.now) : '—'}${delta}</td><td>${fact}</td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="small muted">«Зараз» — найважча вага в плані останнього тижня з цією вправою, під нею — зміна від першого плану. Вага на гантелю. Торкнися графіка — значення по тижнях.</p></div>`;
  }
  if (health.length) {
    html += `<div class="card"><h3>Годинник: відновлення</h3><p class="small muted" style="margin:2px 0 6px">Щоденні дані Fenix 7. Кожен графік — своя шкала.</p>
      ${metricCard('resting_hr', 'Пульс спокою', 'уд/хв', 'c-rhr')}${metricCard('hrv_night_ms', 'HRV уночі', 'мс', 'c-hrv')}${metricCard('sleep_hours', 'Сон', 'год', 'c-sleep', 1)}
      ${health.some((d) => d.deep_min != null) ? metricCard('deep_min', 'Глибокий сон', 'хв', 'c-deep') : ''}${health.some((d) => d.resp_night != null) ? metricCard('resp_night', 'Дихання вночі', 'вд/хв', 'c-resp', 1) : ''}
      ${tableView(health.map((d) => shortDate(d.date)), [
        { name: 'Пульс спокою', values: health.map((d) => d.resting_hr ?? null) },
        { name: 'HRV, мс', values: health.map((d) => d.hrv_night_ms ?? null) },
        { name: 'Сон, год', values: health.map((d) => d.sleep_hours ?? null) },
        { name: 'Глибокий, хв', values: health.map((d) => d.deep_min ?? null) },
        { name: 'Дихання', values: health.map((d) => d.resp_night ?? null) },
      ], { head: 'Дата' })}</div>`;
    const nights = sleepWindows(health, today, 14);
    if (nights.length >= 3) {
      const mins = nights.map((n) => n.bed), mu = mins.reduce((a, b) => a + b, 0) / mins.length;
      const spread = Math.round(Math.sqrt(mins.reduce((a, b) => a + (b - mu) ** 2, 0) / mins.length));
      html += `<div class="card"><h3>Вікно сну</h3><p class="small muted" style="margin:2px 0 6px">Кожен рядок — ніч: від відбою до підйому. Рівне вікно (відбій ± 30 хв) — найпростіший спосіб підняти HRV і готовність; зараз відбій гуляє ±${spread} хв.</p>${sleepWindowSvg(nights)}</div>`;
    }
    const trainedOn = {};
    for (const a of metricsAll().flatMap((m) => m.activities ?? [])) if (a.date && a.minutes >= 15 && !['walking', 'incident_detected'].includes(a.type)) trainedOn[a.date] = Math.round((trainedOn[a.date] ?? 0) + a.minutes);
    const bat = health.filter((d) => d.bb_charged != null || d.bb_drained != null).slice(-14).map((d) => ({ label: shortDate(d.date), title: `${DAYS_SHORT[dow(d.date)]}, ${dayLabel(d.date)}`, up: d.bb_charged ?? null, down: d.bb_drained ?? null, trained: trainedOn[d.date] ?? 0 }));
    if (bat.length >= 3) {
      const net = bat.reduce((a, d) => a + (d.up ?? 0) - (d.down ?? 0), 0);
      html += `<div class="card"><h3>Батарейка</h3><p class="small muted" style="margin:2px 0 6px">Body Battery за добу: скільки зарядилось (переважно сон) і скільки витрачено. За ${bat.length} дн. баланс ${net >= 0 ? '+' : '−'}${Math.abs(net)} — ${net >= 0 ? 'відновлення встигає' : 'витрачаєш більше, ніж заряджаєшся: сон і легші дні допоможуть'}.</p>${batteryDays(bat)}</div>`;
    }
    const zw = zonesByWeek(metricsAll()).filter((w) => w.total > 0);
    if (zw.length) {
      const last = zw.at(-1);
      html += `<div class="card"><h3>Пульсові зони за тижнями</h3><p class="small muted" style="margin:2px 0 0">Хвилини тренувань у зонах Garmin. Для витривалості — ~80 % легкого (зони 1–2) і ~20 % інтенсивного (4–5)${last.hard != null ? `; цього тижня ${last.easy} % і ${last.hard} %${last.hard < 10 ? ' — інтенсивне дадуть інтервали' : ''}` : ''}.</p>
        <div class="chart mid" id="c-zones"><svg></svg></div><div class="legend">${[1, 2, 3, 4, 5].map((z) => `<span><i style="background:var(--z${z})"></i>зона ${z}</span>`).join('')}</div></div>`;
    }
    const ls = loadState(health, today), lf = loadFocus(metricsAll());
    const endurance = metricsAll().map((m) => ({ start: m.start, v: m.week?.endurance?.score })).filter((x) => x.v != null);
    if (ls || lf || endurance.length) {
      const loadDays = health.filter((d) => d.load_ratio != null).length;
      html += `<div class="card"><h3>Годинник: навантаження</h3>
        ${loadDays < 14 && store.connected ? `<p class="small muted" style="margin:4px 0">Нових даних годинника лише за ${loadDays} дн.</p><button class="btn small" type="button" id="pull-history">Підтягнути всю історію з годинника</button>` : ''}
        ${ls ? `<div class="mini-card"><div class="row"><b>Навантаження проти звичного</b><span class="small muted num">${String(ls.ratio).replace('.', ',')}${ls.status ? ` · ${esc(ls.status)}` : ''}</span></div>
          <p class="small muted" style="margin:2px 0 0">Гостре (7 днів) ÷ звичне (4 тижні). Вище 1,5 — ріст занадто швидкий, нижче 0,8 — менше звичного.</p><div class="chart mini" id="c-load"><svg></svg></div></div>` : ''}
        ${lf ? `<div class="mini-card"><div class="row"><b>Фокус навантаження за 4 тижні</b><span class="small muted">${lf.date ? 'на ' + shortDate(lf.date) : ''}</span></div>
          <p class="small muted" style="margin:2px 0 0">Смуга — твоє навантаження, пунктирна рамка — норма Garmin для твого рівня.</p>${focusBars(lf.rows)}</div>` : ''}
        ${endurance.length ? `<div class="mini-card"><div class="row"><b>Endurance Score</b><span class="small muted num">${endurance.at(-1).v}</span></div><p class="small muted" style="margin:2px 0 0">Витривалість з усіх видів занять: VO2 max і навантаження за тижні.${endurance.length > 1 ? '' : ' Графік з’явиться, коли буде кілька тижнів.'}</p>${endurance.length > 1 ? '<div class="chart mini" id="c-endurance"><svg></svg></div>' : ''}</div>` : ''}
      </div>`;
    }
  } else {
    html += `<div class="banner info">Даних годинника ще немає. Їх приносить дія «Отримати дані» в розділі <a href="#garmin">Garmin</a>.</div>`;
  }
  html += `<div class="card"><h3>Оцінки занять</h3><div class="chart" id="c-ratings"><svg></svg></div><div id="l-ratings"></div><div id="t-ratings"></div></div>`;
  return html;
}
function bindProgress() {
  const plans = allPlans();
  if (!plans.length) return;
  $('#pull-history')?.addEventListener('click', (e) => { e.target.disabled = true; e.target.textContent = 'Читаю годинник… 2–4 хв'; runGarmin('history', ''); });
  const { sums, health, labels, weeks } = progressData();
  const life = lifeEvents();
  const weekEvents = eventSpans(plans.map((p) => ({ from: p.start, to: addDays(p.start, 6) })), life);
  const completion = [{ name: 'Виконання', values: sums.map((s, i) => (plans[i].block === 'legacy' ? null : s.completion)), color: SERIES_COLORS[0] }];
  barChart($('#c-completion'), { labels, series: completion, yTitle: '%', max: 100, unit: '%', events: weekEvents });
  $('#t-completion').innerHTML = tableView(labels, completion, { unit: '%' });
  const fam = ['strength', 'cardio', 'flex'];
  const wm = weeks.map((w) => weekMinutes(w.plan, w.log, w.metrics, lib));
  const mSeries = fam.map((f) => ({ name: FAMILY[f].name, color: FAMILY[f].color, values: wm.map((m) => m[f].actual) }));
  barChart($('#c-minutes'), { labels, series: mSeries, yTitle: 'хв', unit: 'хв', events: weekEvents });
  $('#l-minutes').innerHTML = legend(mSeries);
  $('#t-minutes').innerHTML = tableView(labels, mSeries, { unit: 'хв' });
  const maxDose = (p, ids, key) => {
    let v = null;
    for (const s of p.sessions) for (const b of s.blocks ?? []) for (const it of b.items) if (b.kind === 'main' && ids.includes(it.ex) && it[key] != null) v = Math.max(v ?? 0, it[key]);
    return v;
  };
  const skills = [
    { name: 'Підтягування: стрибок + опускання', ids: ['pullup_neg'] },
    { name: 'Підтягування', ids: ['pullup'] },
    { name: 'Віджимання', ids: ['pushup'] },
    { name: 'Бруси', ids: ['dip_neg', 'dip'] },
  ].map((x, i) => ({ name: x.name, values: plans.map((p) => maxDose(p, x.ids, 'reps')), color: SERIES_COLORS[i] })).filter((x) => x.values.some((v) => v != null));
  lineChart($('#c-skills'), { labels, series: skills, yTitle: 'повт.', unit: 'повт.', events: weekEvents });
  $('#l-skills').innerHTML = legend(skills);
  if ($('#c-zones')) { const zw = zonesByWeek(metricsAll()).filter((w) => w.total > 0); zoneWeeks($('#c-zones'), zw, zw.map((w) => shortDate(w.start))); }
  $('#t-skills').innerHTML = tableView(labels, skills, { unit: 'повт.' });
  if (health.length) {
    // Each point against the norm of the days before it (median of up to 28): outside the band = flagged.
    const normOf = (key, i) => { const v = health.slice(Math.max(0, i - 28), i).map((d) => d[key]).filter((x) => x != null).sort((a, b) => a - b); return v.length >= 5 ? (v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; };
    const pts = (key, bandOf = null) => health.map((d, i) => {
      const b = bandOf ? bandOf(normOf(key, i)) : null;
      return { label: shortDate(d.date), title: `${DAYS_SHORT[dow(d.date)]}, ${dayLabel(d.date)}`, value: d[key] ?? null, flag: b && d[key] != null && (d[key] < b[0] || d[key] > b[1]) };
    });
    const nowBand = (key, f) => { const b = normOf(key, health.length); return b == null ? null : f(b); };
    const dayEvents = eventSpans(health.map((d) => ({ from: d.date })), life);
    const rhrBand = (b) => (b == null ? null : [b - 3, b + 3]), hrvBand = (b) => (b == null ? null : [b * 0.92, b * 1.15]), respBand = (b) => (b == null ? null : [b - 1, b + 1]);
    miniLine($('#c-rhr'), { points: pts('resting_hr', rhrBand), unit: 'уд/хв', name: 'Пульс спокою', band: nowBand('resting_hr', rhrBand), bandLabel: 'норма', flagged: true, events: dayEvents });
    miniLine($('#c-hrv'), { points: pts('hrv_night_ms', hrvBand), unit: 'мс', name: 'HRV уночі', band: nowBand('hrv_night_ms', hrvBand), bandLabel: 'норма', flagged: true, events: dayEvents });
    miniLine($('#c-sleep'), { points: pts('sleep_hours', () => [7, 9]), unit: 'год', name: 'Сон', decimals: 1, band: [7, 9], bandLabel: 'ціль 7–9', lo: 0, flagged: true, events: dayEvents });
    if ($('#c-deep')) miniLine($('#c-deep'), { points: pts('deep_min'), unit: 'хв', name: 'Глибокий сон', lo: 0, events: dayEvents });
    if ($('#c-resp')) miniLine($('#c-resp'), { points: pts('resp_night', respBand), unit: 'вд/хв', name: 'Дихання вночі', decimals: 1, band: nowBand('resp_night', respBand), bandLabel: 'норма', flagged: true, events: dayEvents });
    if ($('#c-load')) {
      const lp = pts('load_ratio');
      const first = lp.findIndex((p) => p.value != null);
      miniLine($('#c-load'), { points: lp.slice(Math.max(0, first)), unit: '', name: 'Співвідношення', decimals: 1, band: [0.8, 1.3], bandLabel: 'норма 0,8–1,3', lo: 0, events: eventSpans(health.slice(Math.max(0, first)).map((d) => ({ from: d.date })), life) });
    }
    if ($('#c-endurance')) {
      const ep = metricsAll().filter((m) => m.week?.endurance?.score != null).map((m) => ({ label: shortDate(m.start), title: `Тиждень від ${dayLabel(m.start)}`, value: m.week.endurance.score }));
      // A few points apart on a 4–5-thousand score: a ±3 % window keeps small changes small.
      const ev = ep.map((x) => x.value);
      miniLine($('#c-endurance'), { points: ep, unit: '', name: 'Endurance Score', lo: Math.floor(Math.min(...ev) * 0.97 / 10) * 10, hi: Math.ceil(Math.max(...ev) * 1.03 / 10) * 10 });
    }
  }
  const rs = Object.keys(RATINGS).map((k, i) => ({ name: RATINGS[k], values: plans.map((p) => Object.values(store.log(p.start).sessions).filter((r) => r.difficulty === k).length), color: SERIES_COLORS[i] }));
  barChart($('#c-ratings'), { labels, series: rs, yTitle: 'занять', unit: '', events: weekEvents });
  $('#l-ratings').innerHTML = legend(rs);
  $('#t-ratings').innerHTML = tableView(labels, rs);
}

// ------------------------------------------------------------------ snow --
const SNOW_TYPES = ['resort_snowboarding', 'resort_skiing_snowboarding_ws', 'resort_skiing', 'backcountry_snowboarding', 'backcountry_skiing', 'snowboarding', 'skiing'];
function viewSnow(date) {
  const acts = metricsAll().flatMap((m) => m.activities ?? []).filter((a) => a.date === date && SNOW_TYPES.includes(a.type)).sort((a, b) => String(a.time).localeCompare(String(b.time)));
  const back = `<p class="sub" style="margin:0"><a href="#progress">‹ Прогрес</a></p>`;
  if (!acts.length) return `${back}<h1>День на схилі</h1><p>За ${esc(dayLabel(date))} катання на годиннику немає.</p>`;
  const d = snowDay(acts);
  const big = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const minutes = Math.round(acts.reduce((a, x) => a + (x.minutes ?? 0), 0));
  const descent = acts.reduce((a, x) => a + (x.descent_m ?? 0), 0) || d?.drop || 0;
  let html = `${back}<h1>День на схилі</h1><p class="sub">${WEEKDAYS[dow(date)]}, ${dayLabel(date)} · ${acts.map((a) => a.time).filter(Boolean).join(', ')}</p>
    <div class="stats"><div class="stat kpi"><span class="small muted">На схилі</span><b>${hm(minutes)}</b><span class="small muted">год:хв</span></div>
    <div class="stat kpi"><span class="small muted">Спуску</span><b>${big(descent)}</b><span class="small muted">м перепаду</span></div>
    <div class="stat kpi"><span class="small muted">Спусків</span><b>${d?.count ?? acts.reduce((a, x) => a + (x.runs ?? 0), 0)}</b><span class="small muted">${d?.longest ? `найдовший ${d.longest.drop_m} м` : ''}</span></div>
    <div class="stat kpi"><span class="small muted">Найшвидше</span><b>${d?.top ?? Math.max(0, ...acts.map((a) => a.max_kmh ?? 0))}</b><span class="small muted">км/год${d?.fastest ? `, спуск ${d.fastest.n}` : ''}</span></div>
    ${d?.kmh ? `<div class="stat kpi"><span class="small muted">На спусках</span><b>${String(d.kmh).replace('.', ',')}</b><span class="small muted">км/год у середньому</span></div>
    <div class="stat kpi"><span class="small muted">Катання вниз</span><b>${hm(d.rideMin ?? 0)}</b><span class="small muted">з ${hm(minutes)} на схилі</span></div>` : ''}</div>`;
  if (!d) return html + '<p class="small muted">Окремих спусків годинник не віддав — лише підсумок дня.</p>';
  const f = d.fatigue;
  if (f) {
    const text = f.kind === 'pulse' ? `Під кінець дня пульс на спусках на ${f.hrUp} уд/хв вищий${f.speed <= 0 ? `, а швидкість ${f.speed < 0 ? `на ${-f.speed} % нижча` : 'та сама'}` : ''} — ноги втомлювались${f.from ? `, приблизно з ${f.from}-го спуску` : ''}. Наступного разу перерва на воду й їжу перед цим моментом, а останні спуски — спокійніше.`
      : f.kind === 'speed' ? `Швидкість на останніх спусках на ${-f.speed} % нижча, ніж на початку — ознака втоми або гіршого снігу. Останні спуски — найчастіший час падінь: краще закінчити на хорошому.`
      : `Ритм рівний: пульс (${f.hrUp >= 0 ? '+' : ''}${f.hrUp} уд/хв) і швидкість (${f.speed >= 0 ? '+' : ''}${f.speed} %) під кінець такі самі, як на початку — сил вистачило на весь день.`;
    html += `<div class="banner ${f.kind === 'steady' ? 'info' : 'warn'}"><b>${f.kind === 'steady' ? 'Сил вистачило' : 'Коли ноги здались'}</b><p class="small" style="margin:4px 0 0">${esc(text)}</p></div>`;
  }
  html += `<div class="card"><h3>Перепад кожного спуску</h3><div class="chart mid" id="c-drop"><svg></svg></div></div>
    <div class="card"><h3>Пульс на спуску</h3><p class="small muted" style="margin:2px 0 0">Середній за спуск. Окремий графік — своя шкала.</p><div class="chart mid" id="c-shr"><svg></svg></div></div>
    ${d.kmh ? '<div class="card"><h3>Середня швидкість спуску</h3><p class="small muted" style="margin:2px 0 0">Лише час катання вниз: без підйомників, зупинок і падінь.</p><div class="chart mid" id="c-avg"><svg></svg></div></div>' : ''}
    <div class="card"><h3>Максимальна швидкість</h3><div class="chart mid" id="c-spd"><svg></svg></div></div>
    <p class="small muted">${d.kmh ? 'Спуск — катання вниз від 30 м перепаду: висота падає, швидше за ходьбу. Підйомники, зупинки й падіння не враховано.' : 'Спуск — відрізок із перепадом від 30 м униз; підйомники й рівні ділянки не враховано.'}</p>`;
  return html;
}
function bindSnow(date) {
  const acts = metricsAll().flatMap((m) => m.activities ?? []).filter((a) => a.date === date && SNOW_TYPES.includes(a.type)).sort((a, b) => String(a.time).localeCompare(String(b.time)));
  const d = snowDay(acts);
  if (!d) return;
  const labels = d.runs.map((r) => String(r.n));
  barChart($('#c-drop'), { labels, series: [{ name: 'Перепад', values: d.runs.map((r) => r.drop_m ?? null), color: SERIES_COLORS[0] }], yTitle: 'м', xTitle: 'спуск', unit: 'м' });
  // Pulse and speed on their own scales (small multiples), the tiring stretch shaded.
  const tired = d.fatigue && d.fatigue.kind !== 'steady' ? [{ i0: (d.fatigue.from ?? Math.ceil(d.count * 2 / 3)) - 1, i1: d.count, kind: 'tired', label: 'втома' }] : null;
  const pts = (k) => d.runs.map((r) => ({ label: String(r.n), title: `Спуск ${r.n}${r.drop_m ? ` · ${r.drop_m} м` : ''}`, value: r[k] ?? null }));
  miniLine($('#c-shr'), { points: pts('hr'), unit: 'уд/хв', name: 'Пульс', color: SERIES_COLORS[1], events: tired });
  if (d.kmh) miniLine($('#c-avg'), { points: pts('kmh'), unit: 'км/год', name: 'Середня', color: SERIES_COLORS[3], events: tired });
  miniLine($('#c-spd'), { points: pts('max_kmh'), unit: 'км/год', name: 'Швидкість', color: SERIES_COLORS[2], events: tired });
}

// --------------------------------------------------------------- effects --
function effectsCard() {
  const rows = effects(healthAll(), metricsAll().flatMap((m) => m.activities ?? []), todayIso());
  if (!rows.length) return '';
  const big = rows.filter((r) => Math.abs(r.pct ?? 0) >= 3), none = rows.filter((r) => Math.abs(r.pct ?? 0) < 3);
  const uniq = (xs) => [...new Set(xs)];
  return `<div class="card"><h3>Що на тебе впливає</h3><p class="small muted" style="margin:2px 0 8px">З твоїх ночей і днів: дві групи порівнюються між собою, без моделей. Чим більше ночей, тим надійніше.</p>
    ${big.length ? effectRows(big.slice(0, 6)) : '<p class="small">Помітних відмінностей поки немає.</p>'}
    ${none.length ? `<p class="small muted" style="margin:8px 0 0">Майже не впливає: ${esc(uniq(none.map((r) => `${r.cause.toLowerCase()} → ${r.unit}`)).join('; '))}.</p>` : ''}</div>`;
}
/** An exercise's history: dose steps over the weeks and the rule behind each change. */
function exerciseHistory(exId) {
  const ex = libEx(exId);
  if (!ex) return '';
  const pts = [], why = [];
  for (const plan of allPlans()) {
    const log = store.log(plan.start);
    for (const s of plan.sessions) for (const b of s.blocks ?? []) {
      if (b.kind !== 'main') continue;
      const it = b.items.find((i) => i.ex === exId);
      if (!it) continue;
      const r = log.sessions?.[s.id];
      const own = r?.items?.[exId];
      const kg = own?.kg ?? it.kg;
      const weighted = ex.load !== 'bodyweight' && kg != null;
      const value = weighted ? kg : (ex.unit === 'seconds' ? it.seconds : it.reps);
      if (value == null) continue;
      const done = r && r.status !== 'skipped' && (r.status === 'done' || own?.rating);
      pts.push({ value, done: !!done, short: shortDate(s.date), label: `${dayLabel(s.date)} · Т${plan.week}`, what: weighted ? `× ${ex.unit === 'seconds' ? it.seconds + ' с' : it.reps}` : '', state: done ? `виконано${own?.rating ? ' · ' + RATINGS[own.rating] : ''}` : s.date > todayIso() ? 'попереду' : r?.status === 'skipped' ? 'пропущено' : 'не відмічено', weighted });
      break;
    }
    for (const c of plan.changes ?? []) if (c.name === ex.name && c.why) why.push({ week: plan.week, text: `${c.from ? `${c.from} → ${c.to}` : ''}${c.from ? ' — ' : ''}${c.why}` });
  }
  if (pts.length < 2) return '';
  const unit = pts.some((p) => p.weighted) ? 'кг' : ex.unit === 'seconds' ? 'с' : 'повт.';
  return `<div class="card"><h3>Твоя історія</h3><p class="small muted" style="margin:2px 0 0">${unit === 'кг' ? 'Вага' : ex.unit === 'seconds' ? 'Час' : 'Повторення'} за планом по заняттях; заповнений кружок — виконано.</p>
    ${staircase(pts, { unit })}
    ${why.length ? `<details style="margin-top:6px"><summary class="small">Чому змінювалось · ${why.length}</summary><ul class="small" style="margin:6px 0 0;padding-left:18px">${why.slice(-8).reverse().map((w) => `<li>Т${w.week}: ${esc(w.text)}</li>`).join('')}</ul></details>` : ''}</div>`;
}

// ---------------------------------------------------------------- skills --
function skillsNow() { return skills ? skillMap(skills, recordsAll().best, testsAll()) : []; }
const valueText = (n) => (n.value == null ? '—' : `${n.value > 0 && n.unit === 'см' && n.test === 'sit_reach' ? '+' : ''}${String(n.value).replace('.', ',')}${n.unit ? ' ' + n.unit : ''}`);
function skillTrack(br) {
  const W = 300, gap = br.nodes.length > 1 ? (W - 24) / (br.nodes.length - 1) : 0;
  const x = (i) => 12 + i * gap;
  const lastDone = br.nodes.reduce((a, n, i) => (n.state === 'done' ? i : a), -1);
  const cur = br.nodes.findIndex((n) => n.state === 'current');
  // The line fills up to the last milestone reached, and part of the way to the current one.
  const fillTo = lastDone >= 0 ? x(lastDone) + (cur === lastDone + 1 && br.nodes[cur]?.progress ? gap * br.nodes[cur].progress : 0) : 0;
  const dots = br.nodes.map((n, i) => {
    const cx = x(i).toFixed(1);
    const ring = n.state === 'current' && n.progress != null ? (() => { const r = 9, c = 2 * Math.PI * r; return `<circle cx="${cx}" cy="18" r="${r}" fill="none" stroke="var(--amber)" stroke-width="3" stroke-dasharray="${(c * n.progress).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${cx} 18)"/>`; })() : '';
    const body = n.state === 'done' ? `<circle cx="${cx}" cy="18" r="9" fill="var(--teal)"/><path d="M${x(i) - 4} 18l3 3 5-6" fill="none" stroke="var(--card)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
      : n.state === 'current' ? `<circle cx="${cx}" cy="18" r="9" fill="var(--card)" stroke="color-mix(in srgb, var(--amber) 30%, var(--line))" stroke-width="3"/>${ring}<circle cx="${cx}" cy="18" r="3" fill="var(--amber)"/>`
      : n.state === 'soon' ? `<circle cx="${cx}" cy="18" r="7" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="2 2.5"/>`
      : `<circle cx="${cx}" cy="18" r="7" fill="var(--line)"/>`;
    const goal = (store.profile.goals ?? []).includes(n.id) ? `<path d="M${x(i) - 4} 2h8l-4 5z" fill="var(--amber)"/>` : '';
    return `<g class="node" tabindex="0" role="button" data-node="${esc(n.id)}" aria-label="${esc(n.name)}: ${n.state === 'done' ? 'освоєно' : n.state === 'current' ? 'зараз' : n.state === 'soon' ? 'скоро' : 'попереду'}"><rect x="${x(i) - 14}" y="0" width="28" height="36" fill="transparent"/>${body}${goal}</g>`;
  }).join('');
  return `<svg class="track" viewBox="0 0 ${W} 36" role="group" aria-label="${esc(br.name)}">
    <line x1="${x(0)}" x2="${x(br.nodes.length - 1)}" y1="18" y2="18" stroke="var(--line)" stroke-width="4" stroke-linecap="round"/>
    ${fillTo > x(0) ? `<line class="fill" x1="${x(0)}" x2="${fillTo.toFixed(1)}" y1="18" y2="18" stroke="var(--teal)" stroke-width="4" stroke-linecap="round" style="--len:${(fillTo - x(0)).toFixed(0)}"/>` : ''}
    ${dots}</svg>`;
}
function viewSkills() {
  if (!skills) return '<h1>Карта навичок</h1><p>Не вдалося завантажити карту.</p>';
  const map = skillsNow();
  const done = map.reduce((a, b) => a + b.done, 0), total = map.reduce((a, b) => a + b.total, 0);
  const goals = map.flatMap((b) => b.nodes.filter((n) => (store.profile.goals ?? []).includes(n.id)).map((n) => ({ ...n, branch: b.name })));
  const goalRow = (n) => `<li><div class="row"><span>${esc(n.name)} <span class="small muted">· ${esc(n.branch)}</span></span><span class="num small">${n.state === 'done' ? 'є!' : `${valueText(n)} / ${String(n.target).replace('.', ',')}${n.unit ? ' ' + n.unit : ''}`}</span></div>
    <div class="sbar light"><i style="--w:${n.state === 'done' ? 100 : Math.round((n.progress ?? 0) * 100)}%"></i></div></li>`;
  return `<p class="sub" style="margin:0"><a href="#progress">‹ Прогрес</a></p><h1>Карта навичок</h1>
    <p class="sub">Освоєно <b>${done}</b> з ${total} щаблів. Щабель відкривається сам, щойно журнал, годинник або контрольний тест покажуть потрібний результат. Торкнися кружка — що це й як дійти.</p>
    ${goals.length ? `<div class="card"><h3>Твої цілі</h3><ul class="goal-list">${goals.map(goalRow).join('')}</ul></div>` : '<p class="small muted">Познач 1–3 щаблі як цілі — вони з’являться тут і в «Прогресі».</p>'}
    ${map.map((br) => `<div class="card skill-branch"><div class="row"><h3 style="margin:0"><span class="skill-ico" aria-hidden="true">${esc(br.icon ?? '')}</span> ${esc(br.name)}</h3><span class="small muted num">${br.done} / ${br.total}</span></div>
      ${skillTrack(br)}
      ${br.current ? `<p class="small" style="margin:4px 0 0"><b>Зараз:</b> ${esc(br.current.name)}${br.current.value != null ? ` — твій найкращий ${esc(valueText(br.current))} (${Math.round((br.current.progress ?? 0) * 100)} %)` : ''}</p>` : `<p class="small" style="margin:4px 0 0"><b>Гілку пройдено.</b> Далі — нові вправи.</p>`}
    </div>`).join('')}
    <div class="legend skill-legend"><span><i class="k-done"></i>освоєно</span><span><i class="k-cur"></i>зараз</span><span><i class="k-lock"></i>попереду</span><span><i class="k-soon"></i>нові вправи</span><span><i class="k-goal"></i>ціль</span></div>`;
}
function bindSkills() {
  const all = skillsNow().flatMap((b) => b.nodes.map((n, i) => ({ ...n, branch: b, i })));
  const open = (id) => {
    const n = all.find((x) => x.id === id);
    if (!n) return;
    const isGoal = (store.profile.goals ?? []).includes(id);
    const ex = n.ex ? libEx(n.ex) : null;
    const prev = n.branch.nodes[n.i - 1];
    const how = n.state === 'done' ? (n.implied ? 'Пройдено: ти вже освоїв щабель далі по цій гілці.' : `Освоєно${n.date ? ` · ${dayLabel(n.date)}` : ''}: найкращий результат ${valueText(n)}${n.src === 'test' ? ' (контрольний тест)' : ''}.`)
      : n.state === 'soon' ? 'Цієї вправи ще немає в бібліотеці — вона з’явиться, коли попередні щаблі будуть освоєні.'
      : n.state === 'current' ? `Мета: ${String(n.target).replace('.', ',')} ${n.unit ?? plural(n.target, 'повторення', 'повторення', 'повторень')}${ex?.sides ? ' на кожну сторону' : ''}. ${n.value != null ? `Зараз найкраще — ${valueText(n)}.` : 'Ще немає виконаного результату.'} Рахується виконане в журналі${n.test ? ' або в контрольному тесті' : ''}.`
      : `Відкриється після «${prev?.name ?? ''}».`;
    openSheet(`<div class="sheet-head"><div><h2 style="margin:0">${esc(n.name)}</h2><p class="small muted" style="margin:2px 0 0">${esc(n.branch.name)} · щабель ${n.i + 1} з ${n.branch.nodes.length}</p></div><button class="close" data-close aria-label="Закрити">×</button></div>
      ${n.why ? `<p>${esc(n.why)}</p>` : ''}<p class="small">${esc(how)}</p>
      ${ex ? `<p><a class="btn small" href="#guide/${esc(n.ex)}">Техніка й анімація: ${esc(ex.name)}</a></p>` : ''}
      ${n.state !== 'soon' ? `<div class="btns"><button class="btn small${isGoal ? '' : ' primary'}" type="button" id="goal-toggle">${isGoal ? 'Прибрати з цілей' : 'Зробити ціллю'}</button></div>` : ''}`, (body) => {
      body.querySelector('#goal-toggle')?.addEventListener('click', () => {
        const p = structuredClone(store.profile);
        const g = new Set(p.goals ?? []);
        g.has(id) ? g.delete(id) : g.add(id);
        p.goals = [...g];
        store.setProfile(p); scheduleSync();
        $('#sheet').close(); route();
        toast(g.has(id) ? 'Ціль додано' : 'Ціль прибрано');
      });
    });
  };
  $$('[data-node]').forEach((g) => {
    g.addEventListener('click', () => open(g.dataset.node));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(g.dataset.node); } });
  });
}
/** Progress: the map in one line per branch, goals first. */
function skillsCard() {
  if (!skills) return '';
  const map = skillsNow();
  const done = map.reduce((a, b) => a + b.done, 0), total = map.reduce((a, b) => a + b.total, 0);
  const goals = map.flatMap((b) => b.nodes.filter((n) => (store.profile.goals ?? []).includes(n.id) && n.state !== 'done'));
  return `<a class="card tap" href="#skills"><div class="row"><h3 style="margin:0">Карта навичок</h3><span class="small muted">${done} / ${total} щаблів ›</span></div>
    <div class="mini-tracks">${map.map((b) => `<div><span class="small">${esc(b.name)}</span><span class="mtrack"><i style="--w:${b.total ? Math.round((b.done / b.total) * 100) : 0}%"></i></span></div>`).join('')}</div>
    <p class="small" style="margin:6px 0 0">${goals.length ? `Ціль: <b>${esc(goals[0].name)}</b>${goals[0].value != null ? ` — ${Math.round((goals[0].progress ?? 0) * 100)} %` : ''}${goals.length > 1 ? ` і ще ${goals.length - 1}` : ''}` : `Найближче: ${map.filter((b) => b.current?.progress != null).sort((a, b) => b.current.progress - a.current.progress).slice(0, 1).map((b) => `<b>${esc(b.current.name)}</b> — ${Math.round(b.current.progress * 100)} %`).join('') || 'відкрий карту й обери ціль'}`}</p></a>`;
}

// ------------------------------------------------------------------ year --
/** The year shown in the summary: the current one, or last year during January. */
function recapYear(today = todayIso()) { return today.slice(5, 7) === '01' ? String(+today.slice(0, 4) - 1) : today.slice(0, 4); }
function yearData(y) {
  const list = metricsAll().filter((m) => m.week?.year?.year === y).sort((a, b) => String(a.fetched_at ?? '').localeCompare(String(b.fetched_at ?? '')));
  return list.at(-1)?.week.year ?? null;
}
const hm = (min) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
const num1 = (v) => String(v).replace('.', ',');
const MONTH_NAMES = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'];
function viewYear(arg) {
  const today = todayIso();
  const y = arg || recapYear(today);
  const ys = yearSummary(yearData(y), today);
  const { weeks, sums, days } = progressData();
  const k = kpis(weeks, sums, days, today);
  const since = store.get('meta.json')?.cycle_start ?? allPlans()[0]?.start;
  const { list, best } = recordsAll();
  const going = y === today.slice(0, 4) && today < `${y}-12-31`;
  const cards = [];
  // 1. Cover
  cards.push(`<div class="story-kicker">Підсумок року</div><div class="story-year">${esc(y)}</div>
    ${ys ? `<div class="story-big"><b class="count" data-to="${ys.hours}">${num1(ys.hours)}</b> год у русі</div>
    <div class="story-row"><div><b>${ys.activities}</b><span>${plural(ys.activities, 'заняття', 'заняття', 'занять')} з годинником</span></div><div><b>${ys.activeDays}</b><span>${plural(ys.activeDays, 'активний день', 'активні дні', 'активних днів')}</span></div></div>
    <div class="months-bars" role="img" aria-label="Години за місяцями">${ys.months.map((h, i) => `<div title="${esc(MONTH_NAMES[i])}: ${num1(h)} год"><i style="--h:${Math.max(h ? 4 : 0, (h / (Math.max(...ys.months) || 1)) * 100)}%"${i === ys.topMonth.index ? ' class="top"' : ''}></i><span>${'слбктчлсвжлг'[i]}</span></div>`).join('')}</div>
    <p class="story-note">${ys.complete ? 'Усе з годинника з 1 січня' : `Годинник віддав заняття з ${esc(dayLabel(ys.from))}`}${going ? ' · рік ще триває, цифри доростуть' : ''}.</p>`
    : `<div class="story-big"><b>${k.sessions}</b> ${plural(k.sessions, 'заняття', 'заняття', 'занять')} з ${esc(dayLabel(since))}</div><p class="story-note">Заняття за весь рік з годинника з’являться після наступного щоденного читання Garmin — відкрий застосунок завтра.</p>`}`);
  if (ys) {
    // 2. Stripes
    const legend = HEAT_BINS.map((b) => `<span><i style="background:${b.color}"></i>${b.label}</span>`).join('');
    cards.push(`<h2>Рік смужками</h2><p class="story-sub">Кожна смужка — день. Що темніша, то довше ти рухався.</p>
      ${yearStripes(y, ys.days, { today, events: lifeEvents() })}
      <div class="stripe-legend">${legend}<span class="muted">хв</span></div>
      ${lifeEvents().some((e) => e.kind === 'sick' || e.kind === 'resort') ? '<div class="stripe-legend"><span><i class="ev-sick-key"></i>хвороба</span><span><i class="ev-resort-key"></i>курорт</span></div>' : ''}
      <p class="story-fact">Найактивніший місяць — <b>${esc(ys.topMonth.name)}</b>: ${num1(ys.topMonth.hours)} год.</p>`);
    // 3. Families
    const top = ys.families[0]?.minutes || 1;
    cards.push(`<h2>Куди пішов час</h2><p class="story-sub">Години за типами занять на годиннику.</p>
      <ul class="story-bars">${ys.families.slice(0, 7).map((f) => `<li><div class="row"><span>${esc(f.name)}</span><span class="num"><b>${num1(f.hours)}</b> год · ${f.share || '<1'}%</span></div>
        <div class="sbar"><i style="--w:${(f.minutes / top) * 100}%"></i></div>${f.km && (f.id === 'run' || f.id === 'bike' || f.id === 'walk') ? `<div class="small muted">${f.km} км</div>` : ''}</li>`).join('')}</ul>`);
    // 4. Highlights
    const famName = (id) => YEAR_FAMILIES.find((f) => f.id === id)?.name ?? 'Інше';
    const rec = [...metricsAll()].reverse().map((m) => m.week?.max_hr_record).find(Boolean);
    const tiles = [];
    if (ys.longest) tiles.push(`<div class="tile"><span>Найдовше заняття</span><b>${hm(ys.longest.minutes)}</b><em>${esc(famName(ys.longest.family))} · ${esc(dayLabel(ys.longest.date))}</em></div>`);
    if (ys.streak) tiles.push(`<div class="tile"><span>Днів поспіль</span><b>${ys.streak.len}</b><em>${esc(dayLabel(ys.streak.from))} – ${esc(dayLabel(ys.streak.to))}</em></div>`);
    if (ys.topWeek) tiles.push(`<div class="tile"><span>Найактивніший тиждень</span><b>${num1(ys.topWeek.hours)} год</b><em>від ${esc(dayLabel(ys.topWeek.start))}</em></div>`);
    if (rec?.bpm && rec.date?.startsWith(y)) tiles.push(`<div class="tile"><span>Максимальний пульс</span><b>${rec.bpm}</b><em>${esc(dayLabel(rec.date))}</em></div>`);
    if (ys.snow) tiles.push(`<div class="tile wide"><span>Сноуборд і лижі</span><b>${ys.snow.days} ${plural(ys.snow.days, 'день', 'дні', 'днів')}</b><em>${num1(ys.snow.hours)} год${ys.snow.downKm ? ` · ${num1(ys.snow.downKm)} км спуску` : ''}${ys.snow.topSpeed ? ` · до ${Math.round(ys.snow.topSpeed)} км/год` : ''}</em></div>`);
    cards.push(`<h2>Найбільше за рік</h2><div class="tiles">${tiles.join('')}</div>`);
  }
  // 5. The programme
  const bw = Object.entries(best).map(([id, b]) => ({ id, ex: libEx(id), b })).filter((x) => x.ex && x.ex.load === 'bodyweight' && x.b.first && x.b.amount > x.b.first.amount)
    .sort((a, b) => b.b.amount / b.b.first.amount - a.b.amount / a.b.first.amount).slice(0, 3);
  const grew = Object.entries(best).map(([id, b]) => ({ id, ex: libEx(id), b })).filter((x) => x.ex && x.b.kg != null && x.b.first?.kg != null && x.b.kg > x.b.first.kg)
    .sort((a, b) => b.b.kg / b.b.first.kg - a.b.kg / a.b.first.kg).slice(0, 3);
  const steps = list.filter((r) => r.kind === 'variation').length;
  cards.push(`<h2>З новим тренером</h2><p class="story-sub">З ${esc(dayLabel(since))} — план, журнал і годинник разом.</p>
    <div class="story-row"><div><b>${k.sessions}</b><span>${plural(k.sessions, 'заняття', 'заняття', 'занять')}</span></div><div><b>${num1(k.hours)}</b><span>год</span></div><div><b>${list.length}</b><span>${plural(list.length, 'рекорд', 'рекорди', 'рекордів')}</span></div></div>
    ${grew.length ? `<h3>Вага зросла</h3><ul class="story-list">${grew.map((x) => `<li><span>${esc(x.ex.name)}</span><b>${x.ex.load === 'each_dumbbell' ? 'по ' : ''}${num1(x.b.first.kg)} → ${num1(x.b.kg)} кг</b></li>`).join('')}</ul>` : ''}
    ${bw.length ? `<h3>Власна вага</h3><ul class="story-list">${bw.map((x) => `<li><span>${esc(x.ex.name)}</span><b>${x.b.first.amount} → ${x.b.amount} ${x.ex.unit === 'seconds' ? 'с' : 'повт.'}</b></li>`).join('')}</ul>` : ''}
    ${steps ? `<p class="story-fact">Нових щаблів у калістеніці: <b>${steps}</b>.</p>` : ''}`);
  // 6. Recovery
  const health = healthAll().filter((d) => d.date >= since && d.date <= today);
  const avg = (key) => { const v = health.map((d) => d[key]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const nights = health.filter((d) => d.sleep_hours != null);
  const good = nights.filter((d) => d.sleep_hours >= 7).length;
  const sick = (store.profile.away ?? []).filter((a) => a.mode === 'sick' && a.from >= since && a.from <= today);
  const sickLines = sick.map((a) => {
    const w = illnessWatch(healthAll(), a.from);
    const seen = w && w.date === a.from && w.markers.length ? ` Годинник показав її того ж ранку: ${w.off.length} з ${w.markers.length} нічних показників поза нормою.` : '';
    return `<p class="story-fact">Хвороба ${esc(dayLabel(a.from))}${a.to && a.to !== a.from ? ` – ${esc(dayLabel(a.to))}` : ''}: заняття прибрано, повернення — легше.${seen}</p>`;
  }).join('');
  if (nights.length) {
    cards.push(`<h2>Відновлення</h2><p class="story-sub">Ночі з годинником з ${esc(dayLabel(since))}.</p>
      <div class="story-row"><div><b>${num1(Math.round(avg('sleep_hours') * 10) / 10)}</b><span>год сну в середньому</span></div><div><b>${Math.round((good / nights.length) * 100)}%</b><span>ночей ≥ 7 год</span></div></div>
      <div class="story-row">${avg('hrv_night_ms') != null ? `<div><b>${Math.round(avg('hrv_night_ms'))}</b><span>мс HRV уночі</span></div>` : ''}${avg('resting_hr') != null ? `<div><b>${Math.round(avg('resting_hr'))}</b><span>уд/хв пульс спокою</span></div>` : ''}</div>
      ${sickLines}`);
  }
  return `<p class="sub" style="margin:0"><a href="#progress">‹ Прогрес</a></p>
    <div class="stories" id="stories" tabindex="0" aria-label="Підсумок року, гортай убік">${cards.map((c, i) => `<section class="story s${i + 1}" aria-label="${i + 1} з ${cards.length}">${c}</section>`).join('')}</div>
    <div class="story-nav"><button class="btn small ghost" type="button" id="st-prev" aria-label="Попередня">‹</button><div class="dots">${cards.map((_, i) => `<i data-dot="${i}"${i ? '' : ' class="on"'}></i>`).join('')}</div><button class="btn small ghost" type="button" id="st-next" aria-label="Наступна">›</button></div>`;
}
function bindYear() {
  const box = $('#stories');
  if (!box) return;
  const cards = [...box.children], dots = $$('[data-dot]');
  let cur = 0;
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('seen');
      cur = cards.indexOf(e.target);
      dots.forEach((d, i) => d.classList.toggle('on', i === cur));
    }
  }, { root: box, threshold: 0.6 });
  cards.forEach((c) => io.observe(c));
  const go = (d) => cards[Math.max(0, Math.min(cards.length - 1, cur + d))].scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
  $('#st-prev').addEventListener('click', () => go(-1));
  $('#st-next').addEventListener('click', () => go(1));
}

// ------------------------------------------------------------------ body --
// Progress photos and the waist, without counting food: dates and centimetres only.
function bodyData() { return store.get('body.json') ?? emptyBody(); }
function saveBody(b) { store.put('body.json', b); }
function bodyReminder(today) {
  const st = bodyDue(bodyData(), today);
  const bits = [];
  if (st.photo.due) bits.push(st.photo.last ? 'фото прогресу' : 'перше фото прогресу');
  if (st.waist.due) bits.push(st.waist.last ? 'поміряй талію' : 'поміряй талію — відправна точка');
  if (!bits.length) return '';
  return `<a class="card tap body-due" href="#body"><b>Тіло: ${esc(bits.join(' · '))}</b><div class="meta-line">2 хвилини зранку до сніданку · натисни, щоб відмітити</div></a>`;
}
function shopLine() {
  if (!shopping?.items?.length) return 'Список покупок';
  const bought = bodyData().bought ?? {};
  const done = shopping.items.filter((i) => bought[i.id]).length;
  const first = shopping.items.filter((i) => i.first && !bought[i.id]).length;
  return `${done} з ${shopping.items.length} куплено${first ? ` · спершу купити: ${first}` : ''}`;
}
const PHOTO_HOWTO = [
  'Зранку до сніданку, те саме місце й світло спереду (без різкого бокового).',
  'Телефон на рівні грудей, 2–3 м, таймер або дзеркало — щоразу однаково.',
  'Пози: спереду, бік, спина. Розслаблено, не втягуючи живіт.',
  'Те саме вбрання. Фото лишаються в галереї — у застосунок і GitHub не завантажуються.',
];
function viewBody() {
  const b = bodyData(), today = todayIso(), st = bodyDue(b, today);
  const w = st.waist;
  const waistLine = w.last
    ? `Остання: <b class="num">${String(w.last.cm).replace('.', ',')} см</b> (${dayLabel(w.last.date)})${w.change != null ? ` · від першого заміру ${w.change > 0 ? '+' : ''}${String(w.change).replace('.', ',')} см` : ''}`
    : 'Ще немає замірів — поміряй зараз, це відправна точка.';
  return `<h1>Тіло</h1><p class="sub">Без підрахунку їжі: фото раз на ${BODY_RULE.photoDays / 7} тижні й талія раз на ${BODY_RULE.waistDays / 7} тижні показують, чи йде жир і ростуть плечі.</p>
    <div class="card"><div class="row"><h3 style="margin:0">Фото прогресу</h3><span class="small ${st.photo.due ? 'tired' : 'muted'}">${st.photo.due ? 'час' : `наступне ${dayLabel(st.photo.next)}`}</span></div>
      <p class="small muted" style="margin:4px 0">${st.photo.last ? `Останнє: ${dayLabel(st.photo.last)} · усього ${st.photo.count}` : 'Ще не було.'}</p>
      <details><summary class="small">Як фотографувати однаково</summary><ol class="small">${PHOTO_HOWTO.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></details>
      <div class="btns"><button class="btn${st.photo.due ? ' primary' : ''}" type="button" id="photo-done" ${st.photo.last === today ? 'disabled' : ''}>${st.photo.last === today ? 'Сьогодні відмічено' : 'Зробив фото сьогодні'}</button></div></div>
    <div class="card"><div class="row"><h3 style="margin:0">Талія на рівні пупка</h3><span class="small ${w.due ? 'tired' : 'muted'}">${w.due ? 'час' : `наступний замір ${dayLabel(w.next)}`}</span></div>
      <p class="small" style="margin:4px 0">${waistLine}</p>
      ${st.target ? `<p class="small muted" style="margin:0 0 6px">Ціль — до ${st.target} см (0,45 × зріст ${b.height_cm} см)${w.toGo != null ? (w.toGo > 0 ? `: лишилось ${String(w.toGo).replace('.', ',')} см` : ': досягнуто') : ''}. Норма — 0,5–1 см за 2 тижні.</p>` : ''}
      <form id="waist-form" class="row" style="gap:8px;justify-content:flex-start"><input type="number" inputmode="decimal" step="0.5" min="40" max="200" id="waist-cm" placeholder="см" aria-label="Талія, см" style="width:90px"><button class="btn primary" type="submit">Зберегти</button></form>
      <p class="small tired" id="waist-err" hidden></p>
      ${b.waist.length >= 2 ? '<div class="chart mini" id="c-waist"><svg></svg></div>' : ''}
      <p class="small muted" style="margin:6px 0 0">Стрічка на видиху, не втягуючи живіт, не стискаючи шкіру.</p></div>
    <a class="card tap" href="#shop"><b>Що купити</b><div class="meta-line">${shopLine()}</div></a>`;
}
function bindBody() {
  const today = todayIso();
  $('#photo-done')?.addEventListener('click', () => { saveBody(withPhoto(bodyData(), today)); toast('Фото відмічено. Наступне — через 4 тижні'); route(); });
  $('#waist-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = parseFloat(String($('#waist-cm').value).replace(',', '.'));
    try { saveBody(withWaist(bodyData(), today, v)); toast('Талію збережено'); route(); }
    catch (err) { const el = $('#waist-err'); el.textContent = err.message; el.hidden = false; }
  });
  $('#waist-cm')?.addEventListener('input', () => { $('#waist-err').hidden = true; });
  const b = bodyData(), st = bodyDue(b, today);
  if ($('#c-waist')) {
    miniLine($('#c-waist'), { points: b.waist.map((x) => ({ label: `${x.date.slice(8, 10)}.${x.date.slice(5, 7)}`, title: dayLabel(x.date), value: x.cm })), unit: 'см', name: 'Талія', decimals: 1,
      ...(st.target ? { band: [st.target - 3, st.target], bandLabel: 'ціль' } : {}) });
  }
}
function viewShop() {
  if (!shopping?.items?.length) return '<h1>Що купити</h1><div class="banner">Список не завантажився — перевір зʼєднання.</div>';
  const bought = bodyData().bought ?? {};
  const cats = [...new Set(shopping.items.map((i) => i.cat))];
  let html = `<h1>Що купити</h1><p class="sub">${shopLine()}. ${esc(shopping.note)}</p>`;
  for (const cat of cats) {
    html += `<h2>${esc(cat)}</h2>`;
    for (const i of shopping.items.filter((x) => x.cat === cat)) {
      const done = bought[i.id];
      html += `<div class="card shop-item${done ? ' done' : ''}"><label class="shop-row"><input type="checkbox" data-buy="${esc(i.id)}" ${done ? 'checked' : ''} aria-label="Куплено: ${esc(i.name)}">
        <span><b>${esc(i.name)}</b>${i.first && !done ? ' <span class="pill">спершу</span>' : ''}${done ? ` <span class="small muted">· куплено ${dayLabel(done)}</span>` : ''}
        <span class="small block">${esc(i.why)}</span>
        ${i.options?.length ? `<ul class="small muted">${i.options.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}
        <span class="small muted block">${[i.price, i.where].filter(Boolean).map(esc).join(' · ')}${i.url ? ` · <a href="${esc(i.url)}" target="_blank" rel="noopener">відкрити</a>` : ''}</span></span></label></div>`;
    }
  }
  return html;
}
function bindShop() {
  $$('[data-buy]').forEach((cb) => cb.addEventListener('change', () => {
    saveBody(withBought(bodyData(), cb.dataset.buy, cb.checked ? todayIso() : null));
    // An item that is gym equipment (boxing gloves) joins the profile when bought: next week's plan uses it.
    const eq = shopping.items.find((i) => i.id === cb.dataset.buy)?.equipment;
    const profile = store.get('profile.json');
    if (eq && profile && cb.checked !== (profile.equipment ?? []).includes(eq)) {
      const equipment = cb.checked ? [...(profile.equipment ?? []), eq] : (profile.equipment ?? []).filter((e) => e !== eq);
      store.put('profile.json', { ...profile, equipment });
      toast(cb.checked ? `Додано в обладнання: ${lib.equipment[eq] ?? eq}. Наступний тиждень це врахує.` : `Прибрано з обладнання: ${lib.equipment[eq] ?? eq}.`);
    }
    const y = scrollY;
    Promise.resolve(route()).then(() => scrollTo(0, y));
  }));
}

// ------------------------------------------------------------------ more --
function viewMore() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `<h1>Ще</h1>
    ${standalone ? '' : `<button class="card tap install" type="button" id="install"><b>📲 Встановити як застосунок</b><div class="meta-line">Окрема іконка, без адресного рядка, швидкі дії з довгого натискання</div></button>`}
    <a class="card tap" href="#garmin"><b>Garmin Connect</b><div class="meta-line">Запис тижня на Fenix 7, дані годинника, вхід</div></a>
    <a class="card tap" href="#skills"><b>Карта навичок</b><div class="meta-line">Від негативних підтягувань до виходу силою: що освоєно, що далі, твої цілі</div></a>
    <a class="card tap" href="#body"><b>Тіло: фото й талія</b><div class="meta-line">Нагадування раз на 4 і 2 тижні, графік талії, ціль</div></a>
    <a class="card tap" href="#shop"><b>Що купити</b><div class="meta-line">${shopLine()}</div></a>
    <a class="card tap" href="#guide"><b>Довідник вправ</b><div class="meta-line">Анімації, техніка, улюблені й виключені вправи</div></a>
    <a class="card tap" href="#tech"><b>Розбір техніки по відео</b><div class="meta-line">Знімаєш підхід — застосунок рахує повторення, глибину, темп і лінію тіла</div></a>
    <a class="card tap" href="#settings"><b>Налаштування й синхронізація</b><div class="meta-line">GitHub, обладнання, ваги критеріїв, імпорт і експорт</div></a>
    <a class="card tap" href="#rules"><b>Правила прогресії</b><div class="meta-line">Як застосунок змінює дозування без ШІ</div></a>
    <p class="small muted">Версія застосунку: <span id="app-version">…</span> · <button class="link small" type="button" id="check-update">Перевірити оновлення</button></p>`;
}

let installPrompt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
/** Install as an app: the browser's own dialog when it offers one, otherwise the steps for this phone. */
async function startInstall() {
  if (installPrompt) {
    installPrompt.prompt();
    const choice = await installPrompt.userChoice.catch(() => null);
    installPrompt = null;
    if (choice?.outcome === 'accepted') return;
  }
  const ua = navigator.userAgent;
  const ios = /iphone|ipad/i.test(ua);
  const inApp = /FBAN|FBAV|Instagram|Telegram|; wv\)/i.test(ua);
  const samsung = /SamsungBrowser/i.test(ua);
  openSheet(`<div class="sheet-head"><h2 style="margin:0">Встановити як застосунок</h2><button class="close" data-close aria-label="Закрити">×</button></div>
    <p class="small">Встановлений застосунок має окрему іконку в списку застосунків, відкривається без адресного рядка, працює без інтернету, а довге натискання на іконку дає швидкі дії: аркуш на сьогодні, відмітити заняття, прогрес.</p>
    ${inApp ? `<div class="banner"><b>Ти у вбудованому браузері іншого застосунку.</b><p class="small">Тут встановити не можна. Відкрий <b>${esc(location.origin + location.pathname)}</b> у Chrome (або Safari на iPhone).</p></div>` : ''}
    ${samsung ? `<div class="banner"><b>Це Samsung Internet.</b><p class="small">Найнадійніше встановлювати з Chrome. У кожного браузера своє сховище, тож у Chrome один раз встав токен GitHub (Ще → Налаштування) — план і журнал підтягнуться.</p></div>` : ''}
    ${ios ? `<ol class="phases"><li>Відкрий сторінку в <b>Safari</b>.</li><li>Натисни <b>Поділитися</b> (квадрат зі стрілкою вгору).</li><li>Вибери <b>«На початковий екран»</b> і ввімкни <b>«Відкривати як вебзастосунок»</b>, якщо є → <b>«Додати»</b>.</li><li>Відкрий застосунок з іконки й один раз встав токен GitHub — на iPhone встановлений застосунок має окреме сховище.</li></ol>`
    : `<ol class="phases"><li>Спершу прибери старий ярлик: затисни іконку на головному екрані → <b>«Видалити»</b> (дані не зникнуть).</li><li>Відкрий сторінку в <b>Chrome</b>.</li><li>Меню <b>⋮</b> праворуч угорі → <b>«Установити додаток»</b> → <b>«Установити»</b>. Якщо є лише «Додати на головний екран», натисни й обери <b>«Установити»</b>, а не «Створити ярлик».</li><li>«Мій тренер» з’явиться в списку застосунків і на головному екрані. Токен і дані в Chrome лишаються ті самі.</li></ol>`}`);
}
const INSTALL_HINT_KEY = 'mygarmin.installHint';
/** On a phone, in a browser tab (a shortcut opens one): offer the real install, at most every two weeks. */
function installHint() {
  if (isStandalone() || !matchMedia('(pointer: coarse)').matches) return '';
  let last = null;
  try { last = localStorage.getItem(INSTALL_HINT_KEY); } catch { /* private mode */ }
  if (last && (Date.now() - Number(last)) < 14 * 864e5) return '';
  return `<div class="card install-hint"><b>Відкрито як сторінка в браузері</b><div class="small">Встанови «Мій тренер» як застосунок: власна іконка, без адресного рядка, швидкі дії з довгого натискання.</div>
    <div class="btns"><button class="btn primary" type="button" id="install-now">Встановити</button><button class="btn" type="button" id="install-later">Пізніше</button></div></div>`;
}
function bindInstallHint() {
  $('#install-now')?.addEventListener('click', startInstall);
  $('#install-later')?.addEventListener('click', () => {
    try { localStorage.setItem(INSTALL_HINT_KEY, String(Date.now())); } catch { /* private mode */ }
    $('.install-hint')?.remove();
  });
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
window.addEventListener('appinstalled', () => { installPrompt = null; toast('Застосунок встановлено — шукай «Мій тренер» на головному екрані'); });
function bindMore() {
  appVersion().then((v) => { if ($('#app-version')) $('#app-version').textContent = v ?? 'локальна'; });
  $('#check-update')?.addEventListener('click', async () => {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (!reg) { location.reload(); return; }
    toast('Перевіряю…');
    await reg.update().catch(() => {});
    setTimeout(() => { if (!$('#update-bar')) toast('Встановлено найновішу версію'); }, 2500);
  });
  $('#install')?.addEventListener('click', startInstall);
}
function bindToday() {
  bindInstallHint();
  bindDaily(); bindShort(); bindMerge(); bindBodyToday();
  $('#refresh-watch')?.addEventListener('click', (e) => {
    e.target.disabled = true;
    e.target.textContent = 'Оновлюю… (1–2 хв)';
    runGarmin('fetch', weekStart(todayIso()));
  });
}
function viewGuide(exId) {
  if (exId) return `<p class="sub" style="margin:0"><a href="#guide">‹ Довідник</a></p>` + guideHtml(exId).replace('<button class="close" data-close aria-label="Закрити">×</button>', '');
  const used = new Set();
  const plan = store.plan(weekStart(todayIso())) ?? allPlans().at(-1);
  for (const s of plan?.sessions ?? []) for (const b of s.blocks ?? []) for (const it of b.items) used.add(it.ex);
  const entries = Object.entries(lib.exercises).sort((a, b) => (used.has(b[0]) - used.has(a[0])) || a[1].name.localeCompare(b[1].name, 'uk'));
  return `<h1>Довідник вправ</h1><input class="search" id="q" type="search" placeholder="Пошук: тяга, баланс, плечі…" aria-label="Пошук вправи">
    <ul class="list-plain" id="guide-list" style="margin-top:10px">${entries.map(([id, ex]) => `<li data-name="${esc((ex.name + ' ' + ex.garmin_name + ' ' + ex.guide.why).toLowerCase())}"><a href="#guide/${esc(id)}"><b>${esc(ex.name)}</b></a>
      ${used.has(id) ? ' <span class="chip">у плані</span>' : ''}<div class="small muted">${esc(ex.guide.why)}</div></li>`).join('')}</ul>`;
}
function bindGuide(exId) {
  if (exId) { globalThis.MyGarminDiagrams?.mount(main); bindPrefs(main, route); return; }
  $('#q')?.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    for (const li of $$('#guide-list li')) li.hidden = q && !li.dataset.name.includes(q);
  });
}

function viewRules() {
  return `<h1>Правила прогресії</h1><p class="sub">Застосунок не вгадує: кожна зміна має причину, яку видно в плані тижня.</p>
  <div class="card stack">
    <p><b>Оцінка вправи</b> (або загальна оцінка заняття, якщо вправу не оцінено):</p>
    <ul><li>«Легко» у вправі з вагою → одразу наступна вага (гантель або +5 кг на блоці), повторення ті самі; без ваги → +2 кроки (наприклад, +2 повторення або +10 с);</li><li>«Посильно» → +1 крок;</li><li>«Важко» → без змін; двічі поспіль «Важко» → −1 крок;</li><li>частково виконане заняття — лише «Легко» дає прогрес; «Пропущено» або без оцінки → без змін.</li></ul>
    <p class="small muted">«Посильно» — у запасі лишалося 2–3 повторення. Якщо міг ще 4 і більше — це «Легко».</p>
    <p><b>Верхня межа діапазону:</b> для вправ із гантелями — наступна гантель, що є в залі (до 10 кг крок 1 кг, далі 2,5 кг), для блоків — +5 кг; повторення з нижньої межі; для вправ власною вагою — перехід до складнішого варіанта (наприклад, стрибок+опускання → повне підтягування).</p>
    <p><b>Тижневий запобіжник:</b> якщо виконано менше 60 % обов’язкових занять або 2+ заняття оцінено «Важко», наступний тиждень повторює дозування. Виняток — вправи з оцінкою «Легко»: вони все одно отримують +1 крок (без стрибка ваги).</p>
    <p><b>Орбітрек:</b> «Легко» +3 хв, «Посильно» +2 хв рівного темпу; лише якщо заняття виконано повністю.</p>
    <p><b>Ваги</b> ніколи не опускаються нижче ${formatKg(lib.dumbbell.min_kg)} (найлегша гантель); фактична вага з журналу (поле «Фактична вага» біля вправи) стає базою наступного тижня. Якщо ти сам узяв більшу вагу, ніж у плані, «Легко» додає повторення, а не ще одну вагу.</p>
    <p><b>Рекорди</b> рахуються лише з виконаного: заняття «Виконано» або вправа з власною оцінкою в занятті «Частково» (якщо годинник показує менше половини підходів — не рахується). Перший раз — точка відліку. Рекорд — більше повторень чи довше утримання, ніж будь-коли; із вагою — важче, ніж будь-коли, або та сама найбільша вага на більше повторень; перехід на складніший варіант — «новий щабель»; кращий результат контрольного тесту. Розтяжки, розминка й рівне кардіо рекордами не вважаються.</p>
    <p><b>Годинник:</b> щодня порівнюю пульс спокою, HRV уночі й сон із твоєю нормою (медіана попередніх до 28 днів). Пульс +3 уд/хв або HRV −8 % або сон &lt; 6,5 год — «обережно»; пульс +5, HRV −15 %, сон &lt; 5 год — «відновлення». Дихання вночі +1 вд/хв — «обережно», +2 — «відновлення». Garmin Training Readiness показую поруч, а рахую лише «погану». Якщо за тиждень 2+ дні «відновлення» або 4+ дні з обох, наступний тиждень повторює дозування.</p>
    <p><b>Навантаження проти звичного</b> (з годинника: гостре за 7 днів ÷ звичне за 4 тижні): 0,8–1,3 — норма; вище 1,5 — наступний тиждень повторює дозування. Рахується лише з тренувань, записаних на годиннику.</p>
    <p><b>Пульсові зони заняття:</b> рівне кардіо — ціль більше половини часу в зоні 2, якщо понад 35 % у зоні 3+ — зменшити опір; інтервали — хоча б половина часу швидких відрізків у зоні 3+. Це підказки, дозування від них не змінюється.</p>
    <p><b>Новий блок</b> починається з дозувань блоку, але з твоїми фактичними вагами; минуле «Важко» — на крок легше.</p>
    <p><b>Контрольні тести:</b> раз на 6 тижнів (уперше — після курорту) замість першого звичайного силового заняття тижня, не в дні повернення після хвороби чи поїздки: стрибок у довжину, віджимання й підтягування до відмови, ведмежа планка, нахил уперед сидячи, 500 м на гребному. Результат вводиш у журнал; віджимання стають ~60 % максимуму, ведмежа планка — ~50 %; решта — графік прогресу в «Прогрес».</p>
    <p><b>Корекція дня:</b> якщо зранку годинник показує «обережно» (пульс спокою, HRV, сон чи дихання вночі гірші за твою норму), сьогоднішні невідмічені заняття стають легшими: на коло менше, кардіо на ~25 % коротше; при «відновленні» — одне коло, кардіо на ~40 % коротше. Garmin оновлюється сам; кнопка «Повернути як було» скасовує корекцію на цей день.</p>
    <p><b>Мінімум програми:</b> для деяких вправ (зараз це вправи на кор) дозування блоку — мінімум. Якщо твоє попереднє було легшим, наступного тижня його піднято до мінімуму. Як і дозування нового блоку, мінімум діє й у тиждень запобіжника; лише після «Важко» дозування не підвищується, а важча за мінімум вага не знижується.</p>
    <p><b>Заміни</b> — лише в межах того самого типу руху; обладнання й виключені вправи — жорсткий фільтр, решта — зважений бал (ваги критеріїв змінюються в «Налаштуваннях»).</p>
  </div>`;
}

function tokenUrl() {
  const q = new URLSearchParams({ name: 'MyGarmin phone', description: 'Телефонний застосунок MyGarmin: журнал і план у гілці data, запуск синхронізації Garmin', target_name: store.config.owner, expires_in: '366', contents: 'write', actions: 'write' });
  return `https://github.com/settings/personal-access-tokens/new?${q}`;
}

function viewSettings() {
  const p = store.profile;
  const cfg = store.config;
  const weights = { ...DEFAULT_WEIGHTS, ...(p.weights ?? {}) };
  return `<h1>Налаштування</h1>
  <h2>Синхронізація з GitHub</h2><div class="card">
    <p class="small">Журнал і плани зберігаються на телефоні й надсилаються в гілку <code>${esc(cfg.branch)}</code> приватного репозиторію <code>${esc(cfg.owner)}/${esc(cfg.repo)}</code>. Токен лишається лише на цьому пристрої.</p>
    <ol class="small"><li><a href="${esc(tokenUrl())}" target="_blank" rel="noopener">Створити токен у GitHub</a> — форма вже заповнена; у «Repository access» вибери <b>Only select repositories → ${esc(cfg.repo)} і ${esc(cfg.repo)}-app</b> (другий — для автоматичної публікації оновлень застосунку) і натисни «Generate token».</li><li>Скопіюй токен і встав нижче.</li></ol>
    <label class="field">Токен GitHub<input id="token" type="password" autocomplete="off" value="${esc(cfg.token)}" placeholder="github_pat_…"></label>
    <div class="btns"><button class="btn primary" id="connect">Перевірити й синхронізувати</button>${cfg.token ? '<button class="btn ghost" id="disconnect">Від’єднати</button>' : ''}</div>
    <p class="small muted" id="conn-status">${store.data.lastSync ? 'Остання синхронізація: ' + esc(new Date(store.data.lastSync).toLocaleString('uk-UA')) : 'Ще не синхронізовано.'} Не надіслано змін: ${store.data.dirty.length}.</p></div>
  <h2>Календар телефона</h2><div class="card">
    <p class="small">Час занять для подій у календарі (кнопка «У календар» на плані тижня). Fenix 7 показує їх у ранковому звіті.</p>
    <div class="times">${[['AM', 'Ранок'], ['MID', 'Обід'], ['PM', 'Вечір']].map(([k, t]) => `<label class="field">${t}<input type="time" data-time="${k}" value="${esc(calendarTimes()[k])}"></label>`).join('')}</div></div>
  <h2 id="away">Поїздки й перерви</h2><div class="card">
    <p class="small">На ці дні план тижня перебудовується сам: <b>без залу</b> — силові з власною вагою вдома, біг надворі, інше кардіо — швидка ходьба; <b>курорт</b> — розминка перед схилом, розтяжка після катання й 2 короткі силові в номері. Діє для тижнів, які ще не згенеровано.</p>
    ${(p.away ?? []).length ? `<ul class="list-plain">${(p.away ?? []).map((a, i) => `<li class="row"><span><b>${esc(AWAY_MODE[a.mode] ?? a.mode)}</b> ${esc(shortRange(a.from, a.to))}${a.from_slot === 'PM' ? ' (з вечора)' : ''}${a.note ? ` · ${esc(a.note)}` : ''}</span><button class="btn small ghost" type="button" data-away-del="${i}">Прибрати</button></li>`).join('')}</ul>` : '<p class="small muted">Немає.</p>'}
    <div class="times"><label class="field">З<input type="date" id="away-from"></label><label class="field">По<input type="date" id="away-to"></label></div>
    <label class="field">Режим<select id="away-mode"><option value="home">Без залу — вдома й надворі</option><option value="resort">Курорт</option><option value="sick">Хвороба — без тренувань</option></select></label>
    <label class="row" style="padding:6px 0"><span>Перший день — лише з вечора</span><input type="checkbox" id="away-pm" style="width:22px;height:22px"></label>
    <label class="field">Примітка<input id="away-note" placeholder="Напр. сноуборд щодня"></label>
    <div class="btns"><button class="btn" type="button" id="away-add">Додати</button></div></div>
  <h2 id="injuries">Травми й обмеження</h2><div class="card">
    <p class="small">Познач, що зараз болить або травмоване. У нових планах тижня вправи, які навантажують це місце, замінюються найближчими безпечнішими (той самий або спорідений рух); біг — щадним кардіо. Якщо заміни немає — вправа прибирається. Причина кожної заміни — у «Що змінилося». Це не лікування: при болю звернись до лікаря чи фізіотерапевта.</p>
    ${Object.entries(lib.injury_areas ?? {}).map(([k, t]) => `<label class="row" style="padding:6px 0"><span>${esc(t)}</span><input type="checkbox" data-injury="${esc(k)}" ${p.injuries?.includes(k) ? 'checked' : ''} style="width:22px;height:22px"></label>`).join('')}</div>
  <h2 id="equipment">Обладнання</h2><div class="card">
    <p class="small" style="margin:0 0 6px">Галочка — є в залі. «Тимчасово немає» — забрали на ремонт чи зайняте надовго: вправи з ним замінюються на ті самі м’язи — у решті цього тижня й у нових планах, а коли повернеш — повертаються.</p>
    ${Object.entries(lib.equipment).map(([k, t]) => { const has = p.equipment?.includes(k), away = (p.unavailable ?? []).some((u) => u.eq === k && !u.to); return `<div class="row eq-row" style="padding:6px 0"><span>${esc(t)}${away ? ' <span class="small tired">· тимчасово немає</span>' : ''}</span><span class="eq-ctl">${has ? `<button type="button" class="chip-btn small${away ? ' on' : ''}" data-eq-away="${esc(k)}" aria-pressed="${away}">${away ? 'повернули' : 'тимчасово немає'}</button>` : ''}<input type="checkbox" data-eq="${esc(k)}" ${has ? 'checked' : ''} aria-label="Є: ${esc(t)}" style="width:22px;height:22px"></span></div>`; }).join('')}
    <p class="small muted">Вимкнене обладнання прибирає вправи із замін.</p></div>
  <h2>Ваги критеріїв для замін</h2><div class="card">${Object.entries(CRITERIA).map(([k, t]) => `<label class="field">${esc(t)}: <b data-wv="${k}">${weights[k]}</b><input type="range" min="0" max="5" step="1" value="${weights[k]}" data-w="${k}"></label>`).join('')}
    <div class="btns"><button class="btn" id="save-prefs">Зберегти</button></div></div>
  <h2>Імпорт і експорт</h2><div class="card">
    <label class="field">Тиждень зі старого застосунку (файл MyGarmin_feedback_W…json з «Тренер → Підготувати звіт для чату»)<input type="file" id="legacy" accept="application/json,.json"></label>
    <label class="field">Резервна копія цього застосунку (JSON)<input type="file" id="bundle" accept="application/json,.json"></label>
    <div class="btns"><button class="btn ghost" id="export">Завантажити резервну копію</button></div></div>
  <p class="small muted">Мій тренер · ${esc(cfg.owner)}/${esc(cfg.repo)}</p>`;
}
function bindSettings() {
  $$('[data-time]').forEach((el) => el.addEventListener('change', () => {
    if (!/^\d{2}:\d{2}$/.test(el.value)) return;
    store.saveConfig({ calendar_times: { ...calendarTimes(), [el.dataset.time]: el.value } });
    toast('Час збережено');
  }));
  $('#connect')?.addEventListener('click', async () => {
    const token = $('#token').value.trim();
    if (!token) { toast('Встав токен'); return; }
    store.saveConfig({ token });
    $('#conn-status').textContent = 'Перевіряю…';
    try {
      const c = await store.checkConnection();
      if (!c.canPush) throw new Error('Токен без права запису (Contents: Read and write).');
      if (!c.branch) throw new Error(`У репозиторії немає гілки «${store.config.branch}».`);
      await syncNow(false);
      $('#conn-status').textContent = 'Підключено. ' + (lastError ? 'Помилка: ' + lastError : 'Синхронізовано.');
    } catch (e) {
      lastError = e.message; updateSyncBadge();
      $('#conn-status').textContent = e.message;
    }
  });
  $('#disconnect')?.addEventListener('click', () => { store.saveConfig({ token: '' }); lastError = null; updateSyncBadge(); route(); });
  $('#away-add')?.addEventListener('click', () => {
    const from = $('#away-from').value, to = $('#away-to').value;
    if (!from || !to || to < from) { toast('Вкажи дати «з» і «по»'); return; }
    const p = structuredClone(store.profile);
    const entry = { from, to, mode: $('#away-mode').value, ...($('#away-pm').checked ? { from_slot: 'PM' } : {}), ...($('#away-note').value.trim() ? { note: $('#away-note').value.trim() } : {}) };
    p.away = [...(p.away ?? []), entry].sort((a, b) => (a.from < b.from ? -1 : 1));
    store.setProfile(p); scheduleSync(); toast('Збережено — діє для нових планів тижня'); route();
  });
  $$('[data-away-del]').forEach((b) => b.addEventListener('click', () => {
    const p = structuredClone(store.profile);
    p.away = (p.away ?? []).filter((_, i) => i !== Number(b.dataset.awayDel));
    store.setProfile(p); scheduleSync(); toast('Прибрано'); route();
  }));
  $$('[data-injury]').forEach((c) => c.addEventListener('change', () => {
    const p = structuredClone(store.profile);
    p.injuries = $$('[data-injury]').filter((x) => x.checked).map((x) => x.dataset.injury);
    store.setProfile(p); scheduleSync(); toast('Збережено — діє для нових планів тижня');
  }));
  $$('[data-eq-away]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.eqAway, p = structuredClone(store.profile);
    const list = (p.unavailable ?? []).filter((u) => u.eq !== k || u.to);
    const away = !(p.unavailable ?? []).some((u) => u.eq === k && !u.to);
    if (away) list.push({ eq: k, from: todayIso() });
    p.unavailable = list;
    store.setProfile(p); scheduleSync();
    const n = adaptCurrentWeek();
    toast(`${away ? 'Тимчасово немає' : 'Повернули'}: ${lib.equipment[k]}${n ? ` — змінено вправ: ${n}${store.connected ? '; оновлюю Garmin' : ''}` : ''}`);
    route();
  }));
  $$('[data-eq]').forEach((c) => c.addEventListener('change', () => {
    const p = structuredClone(store.profile);
    p.equipment = $$('[data-eq]').filter((x) => x.checked).map((x) => x.dataset.eq);
    store.setProfile(p); scheduleSync(); toast('Обладнання збережено');
  }));
  $$('[data-w]').forEach((r) => r.addEventListener('input', () => { $(`[data-wv="${r.dataset.w}"]`).textContent = r.value; }));
  $('#save-prefs')?.addEventListener('click', () => {
    const p = structuredClone(store.profile);
    p.weights = Object.fromEntries($$('[data-w]').map((r) => [r.dataset.w, Number(r.value)]));
    store.setProfile(p); scheduleSync(); toast('Ваги критеріїв збережено');
  });
  $('#legacy')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const pkg = JSON.parse(await file.text());
      const dates = (pkg.plan ?? []).map((x) => x.date).sort();
      const existing = dates.length ? store.plan(weekStart(dates[0])) : null;
      const res = importLegacy(pkg, lib, existing);
      if (res.createdPlan) store.setPlan(res.plan);
      const current = store.log(res.plan.start);
      let added = 0;
      for (const [id, r] of Object.entries(res.log.sessions)) {
        if (current.sessions[id] && current.sessions[id].source !== 'legacy') continue; // phone entries win
        store.setResult(res.plan.start, id, r); added += 1;
      }
      scheduleSync();
      toast(`Тиждень ${res.plan.week}: додано результатів ${added}${res.unmatched.length ? `, без пари ${res.unmatched.length}` : ''}`);
    } catch (err) { toast(err.message); }
    e.target.value = '';
  });
  $('#bundle')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const b = JSON.parse(await file.text());
      if (b.format !== 'mygarmin-export-v1') throw new Error('Це не резервна копія застосунку.');
      const n = store.importFiles(b.files);
      scheduleSync(); toast(`Відновлено файлів: ${n}`); route();
    } catch (err) { toast(err.message); }
    e.target.value = '';
  });
  $('#export')?.addEventListener('click', () => download(`mygarmin-${todayIso()}.json`, JSON.stringify(store.exportBundle(), null, 1), 'application/json'));
}


// ---------------------------------------------------------------- garmin --
const GARMIN_ACTIONS = { preview: 'Перевірка', apply: 'Запис у Garmin', fetch: 'Дані Garmin', history: 'Історія з годинника', login: 'Вхід у Garmin' };
const ROW_LABEL = { create: 'Створити', update: 'Оновити (той самий ID)', unchanged: 'Без змін', native_found: 'Готовий комплекс знайдено',
  native_missing: 'Немає в «Мої тренування»', past: 'Минуле — не змінюю', logged: 'Відмічене — не змінюю', retire: 'Більше немає в плані' };
const SCHED_LABEL = { needed: 'запланувати', already: 'вже в календарі', none: '', remove: 'зняти з календаря', keep: 'лишити' };
let garminRun = null;

function garminPlans() { return allPlans().filter((p) => !['block1', 'legacy'].includes(p.block)); }

function viewGarmin(start) {
  const plans = garminPlans();
  const today = todayIso();
  start ||= (plans.find((p) => p.end >= today) ?? plans.at(-1))?.start;
  const plan = start ? store.plan(start) : null;
  const auth = store.get('garmin/auth.json');
  let html = `<h1>Garmin Connect</h1><p class="sub">Запис тренувань на Fenix 7 і читання даних годинника через GitHub Actions. Пароль Garmin зберігається лише в секретах репозиторію.</p>`;
  if (!store.connected) return html + `<div class="banner">Спершу підключи GitHub у <a href="#settings">Налаштуваннях</a>.</div>`;
  html += `<div class="card"><div class="row"><b>Обліковий запис Garmin</b>${auth?.connected ? '<span class="chip done">Підключено</span>' : '<span class="chip unmarked">Не підключено</span>'}</div>
    <p class="small muted">${auth?.saved_at ? 'Токени оновлено: ' + esc(new Date(auth.saved_at).toLocaleString('uk-UA')) : 'Перший вхід: секрети GARMIN_EMAIL і GARMIN_PASSWORD у репозиторії, потім «Увійти». Якщо Garmin надішле код — введи його тут.'}</p>
    <div class="btns"><button class="btn small" data-garmin="login">${auth?.connected ? 'Увійти заново' : 'Увійти в Garmin'}</button></div></div>`;
  if (!plan) {
    const nextWeek = (allPlans().at(-1)?.week ?? cycleWeek(store.meta, today)) + 1;
    return html + `<div class="banner"><b>Тиждень ${nextWeek - 1} уже на годиннику зі старого застосунку.</b>
      <p class="small">Нова програма (блок 2) починається з тижня ${nextWeek}. Сформуй його — і тут з’явиться кнопка «Записати в Garmin».</p>
      <a class="btn primary" href="#next/${nextWeek}">Сформувати тиждень ${nextWeek}</a></div>`;
  }
  const others = plans.map((p) => `<option value="${p.start}" ${p.start === start ? 'selected' : ''}>Тиждень ${p.week} · ${rangeLabel(p.start)}</option>`).join('');
  html += `<h2>Тиждень</h2><label class="field">План<select id="g-week">${others}</select></label>
    <div class="btns"><button class="btn" data-garmin="preview">Перевірити</button><button class="btn primary" data-garmin="apply">Записати в Garmin</button><button class="btn ghost" data-garmin="fetch">Отримати дані годинника</button><button class="btn ghost" data-garmin="history">Уся історія з годинника</button></div>
    <p class="small muted">Записуються лише сьогоднішні й майбутні заняття, які ще не відмічені. Свої тренування оновлюються на тому самому ID — без дублікатів.</p>
    <div id="g-live">${garminLiveHtml()}</div>`;
  const report = store.get(`garmin/sync-${start}.json`);
  const preview = store.get(`garmin/preview-${start}.json`);
  if (report && (!preview || report.at >= preview.at)) {
    html += `<h2>Останній запис · ${esc(new Date(report.at).toLocaleString('uk-UA'))}</h2><div class="card"><ul class="list-plain">${report.results.map((r) =>
      `<li><div class="row"><b>${esc(r.title)}</b><span class="small muted">${DAYS_SHORT[dow(r.date)]}</span></div>
      <div class="small ${r.error ? '' : 'muted'}">${r.error ? '⚠ ' + esc(r.error) : esc(r.done.join(' · ') || r.skipped || '')}</div></li>`).join('')}</ul></div>`;
  } else if (preview) {
    html += `<h2>Перевірка · ${esc(new Date(preview.at).toLocaleString('uk-UA'))}</h2><div class="card"><p class="small">${esc(preview.summary)}</p><ul class="list-plain">${preview.rows.map((r) =>
      `<li><div class="row"><b>${esc(r.title)}</b><span class="small muted">${DAYS_SHORT[dow(r.date)]}</span></div>
      <div class="small">${esc(ROW_LABEL[r.action] ?? r.action)}${SCHED_LABEL[r.schedule] ? ' · ' + SCHED_LABEL[r.schedule] : ''}${r.name ? ` · «${esc(r.name)}»` : ''}</div>
      ${r.note ? `<div class="small muted">${esc(r.note)}</div>` : ''}${(r.issues ?? []).map((i) => `<div class="small">⚠ ${esc(i)}</div>`).join('')}
      ${(r.others ?? []).length ? `<div class="small">ℹ На цю дату в календарі Garmin уже є: ${r.others.map((o) => '«' + esc(o) + '»').join(', ')}</div>` : ''}</li>`).join('')}</ul></div>`;
  }
  html += `<p class="small muted"><a href="https://github.com/${esc(store.config.owner)}/${esc(store.config.repo)}/actions/workflows/garmin.yml" target="_blank" rel="noopener">Журнал запусків у GitHub</a></p>`;
  return html;
}

function garminLiveHtml() {
  if (!garminRun) return '';
  const st = garminRun.status;
  const title = GARMIN_ACTIONS[garminRun.action];
  if (!st) return `<div class="banner info"><b>${title}</b><p class="small" style="margin:4px 0 0">${esc(garminRun.note ?? 'Запуск у GitHub Actions… (зазвичай 30–60 с до старту)')}</p></div>`;
  if (st.state === 'needs_mfa') {
    return `<div class="banner"><b>Код підтвердження Garmin</b><p class="small">${esc(st.message)}</p>
      <label class="field">Код з листа або SMS<input id="g-code" inputmode="numeric" autocomplete="one-time-code" maxlength="12"></label>
      <div class="btns"><button class="btn primary" id="g-send">Надіслати код</button></div></div>`;
  }
  const cls = st.state === 'error' ? 'bad' : st.state === 'done' ? 'info' : 'info';
  return `<div class="banner ${cls}"><b>${title}: ${st.state === 'done' ? 'готово' : st.state === 'error' ? 'помилка' : 'виконується'}</b><p class="small" style="margin:4px 0 0">${esc(st.message)}</p></div>`;
}

function renderGarminLive() {
  const box = $('#g-live');
  if (!box) return;
  box.innerHTML = garminLiveHtml();
  $('#g-send')?.addEventListener('click', async () => {
    const code = $('#g-code').value.trim();
    if (!/^\d{4,10}$/.test(code)) { toast('Введи код із цифр'); return; }
    try {
      await store.putRemoteJson('garmin/mfa.json', { request_id: garminRun.id, code, at: new Date().toISOString() }, 'Garmin: код підтвердження (з телефона)');
      garminRun.status = { state: 'running', message: 'Код надіслано, чекаю на Garmin…' };
      renderGarminLive();
    } catch (e) { toast(e.message); }
  });
}

async function runGarmin(action, start) {
  if (garminRun && !['done', 'error'].includes(garminRun.status?.state)) { toast('Вже виконується'); return; }
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  garminRun = { id, action, start, status: null, note: 'Надсилаю план у GitHub…' };
  renderGarminLive();
  try {
    if (store.data.dirty.length) await store.sync(message);
    garminRun.note = null;
    renderGarminLive();
    await store.dispatch('garmin.yml', { action, week_start: start ?? '', request_id: id });
  } catch (e) {
    garminRun.status = { state: 'error', message: e.status === 404 ? 'Workflow Garmin не знайдено в main або токену бракує дозволу Actions.' : e.message };
    renderGarminLive();
    return;
  }
  const deadline = Date.now() + 15 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 4000));
    let st = null;
    try { st = (await store.remoteJson('garmin/status.json')).data; } catch { continue; }
    if (st?.request_id !== id) continue;
    const prev = garminRun.status?.state;
    garminRun.status = st;
    if (!(prev === 'needs_mfa' && st.state === 'needs_mfa')) renderGarminLive();
    if (st.state === 'done' || st.state === 'error') {
      await syncNow(true);
      if (location.hash.startsWith('#garmin') || location.hash.startsWith('#progress')) route();
      toast(`${GARMIN_ACTIONS[action]}: ${st.state === 'done' ? 'готово' : 'помилка'}`);
      return;
    }
  }
  garminRun.status = { state: 'error', message: 'Немає відповіді 15 хв. Перевір журнал запусків у GitHub.' };
  renderGarminLive();
}

function bindGarmin(start) {
  $('#g-week')?.addEventListener('change', (e) => { location.hash = '#garmin/' + e.target.value; });
  $$('[data-garmin]').forEach((b) => b.addEventListener('click', async () => {
    const action = b.dataset.garmin;
    const weekStart = $('#g-week')?.value ?? start ?? '';
    if (action === 'apply' && !(await confirmSheet('Записати тиждень у Garmin?', 'Будуть створені або оновлені (на тому самому ID) лише сьогоднішні й майбутні невідмічені заняття, і вони з’являться в календарі. Минулі й відмічені заняття не змінюються.'))) return;
    runGarmin(action, action === 'login' ? '' : weekStart);
  }));
  renderGarminLive();
}

function confirmSheet(title, text, yes = 'Так, записати') {
  return new Promise((resolve) => {
    openSheet(`<div class="sheet-head"><h2 style="margin:0">${esc(title)}</h2><button class="close" data-close aria-label="Закрити">×</button></div><p>${esc(text)}</p>
      <div class="btns"><button class="btn primary" id="yes">${esc(yes)}</button><button class="btn ghost" id="no">Скасувати</button></div>`, (body) => {
      const dlg = $('#sheet');
      const done = (v) => { dlg.close(); resolve(v); };
      $('#yes', body).addEventListener('click', () => done(true));
      $('#no', body).addEventListener('click', () => done(false));
      dlg.addEventListener('close', () => resolve(false), { once: true });
    });
  });
}

function garminMetricsCard(start) {
  const m = store.get(`garmin/metrics/${start}.json`);
  if (!m) return '';
  const days = Object.values(m.days ?? {});
  const avg = (k) => { const v = days.map((d) => d[k]).filter((x) => typeof x === 'number'); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };
  const mins = m.activities.reduce((a, x) => a + (x.minutes || 0), 0);
  return `<h2>Дані Garmin</h2><div class="stats">
    <div class="stat"><span class="small muted">Активностей / хв</span><b>${m.activities.length} / ${Math.round(mins)}</b></div>
    <div class="stat"><span class="small muted">Пульс спокою, сер.</span><b>${avg('resting_hr') ?? '—'}</b></div>
    <div class="stat"><span class="small muted">Сон, год сер.</span><b>${avg('sleep_hours') ?? '—'}</b></div>
    <div class="stat"><span class="small muted">HRV уночі, мс сер.</span><b>${avg('hrv_night_ms') ?? '—'}</b></div></div>
    <div class="card"><ul class="list-plain">${m.activities.map((a) => `<li class="row"><span>${esc(a.date)} · ${esc(a.name ?? a.type ?? '')}</span><span class="small num">${a.minutes} хв${a.avg_hr ? ' · ' + a.avg_hr + ' уд/хв' : ''}</span></li>`).join('') || '<li class="muted">Активностей немає.</li>'}</ul>
    <p class="small muted">Отримано ${esc(new Date(m.fetched_at).toLocaleString('uk-UA'))}. Garmin не оцінює техніку й самопочуття — це роблять твої оцінки.</p></div>`;
}

// ----------------------------------------------------------------- router --
async function route() {
  const [name, arg] = decodeURIComponent(location.hash.slice(1) || 'today').split('/');
  const tab = { today: 'today', week: 'week', s: 'week', sheet: 'week', tech: 'more', guide: 'more', summary: 'summary', next: 'summary', progress: 'progress', year: 'progress', skills: 'progress', snow: 'progress', body: 'progress' }[name] ?? 'more';
  $$('.tabs a').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  try {
    switch (name) {
      case 'week': main.innerHTML = viewWeek(arg); bindWeek(arg); break;
      case 's': case 'sheet': {
        const id = resolveSession(arg);
        if (id && id !== arg) window.history.replaceState(null, '', `#${name}/${encodeURIComponent(id)}`);
        if (!id) { main.innerHTML = `<h1>Сьогодні занять немає</h1><p class="sub">Відпочинок — або легка прогулянка.</p><p><a class="btn" href="#week">План тижня</a></p>`; break; }
        if (name === 's') { main.innerHTML = viewSession(id); bindSession(id); } else { main.innerHTML = viewSheet(id); bindSheet(id); }
        break;
      }
      case 'summary': main.innerHTML = viewSummary(arg); bindSummary(arg); break;
      case 'next': main.innerHTML = await viewNext(arg); bindNext(); break;
      case 'progress': main.innerHTML = viewProgress(); bindProgress(); break;
      case 'year': main.innerHTML = viewYear(arg); bindYear(); break;
      case 'skills': main.innerHTML = viewSkills(); bindSkills(); break;
      case 'body': main.innerHTML = viewBody(); bindBody(); break;
      case 'shop': main.innerHTML = viewShop(); bindShop(); break;
      case 'snow': main.innerHTML = viewSnow(arg); bindSnow(arg); break;
      case 'more': main.innerHTML = viewMore(); bindMore(); break;
      case 'guide': main.innerHTML = viewGuide(arg); bindGuide(arg); break;
      case 'tech': main.innerHTML = viewTech(arg); bindTech(arg); break;
      case 'settings': main.innerHTML = viewSettings(); bindSettings(); if (arg) document.getElementById(arg)?.scrollIntoView(); break;
      case 'rules': main.innerHTML = viewRules(); break;
      case 'garmin': main.innerHTML = viewGarmin(arg); bindGarmin(arg); break;
      default: main.innerHTML = viewToday(); bindToday();
    }
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="banner bad"><b>Помилка відображення.</b><p class="small">${esc(e.message)}</p></div>`;
  }
  keepAwake(name === 'sheet');
  updateSyncBadge();
}

/** "today" (icon shortcuts) → today's first unmarked required session, else today's first, else the next one. */
function resolveSession(arg) {
  if (arg !== 'today') return arg;
  const today = todayIso();
  const plan = store.plan(weekStart(today));
  const list = (plan?.sessions ?? []).filter((s) => s.date === today);
  const pick = list.find((s) => !s.optional && !resultOf(s)) ?? list.find((s) => !resultOf(s)) ?? list[0]
    ?? allPlans().flatMap((p) => p.sessions).find((s) => s.date > today && !s.optional);
  return pick?.id ?? null;
}

/** Keep the screen on while a session sheet is open (phone on the bench). */
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      const w = wakeLock; wakeLock = null; await w.release();
    }
  } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { if (location.hash.startsWith('#sheet/')) keepAwake(true); });

async function start() {
  lib = await loadJson('data/library.json');
  skills = await loadJson('data/skills.json').catch(() => null);
  shopping = await loadJson('data/shopping.json').catch(() => null);
  goals = await loadJson('data/goals.json').catch(() => null);
  const index = await loadJson('data/seed/index.json');
  const seed = {};
  for (const f of index.files) seed[f] = await loadJson(`data/seed/${f}`);
  store.load(seed);
  installTooltips();
  window.addEventListener('hashchange', () => { if ($('#sheet').open) $('#sheet').close(); route(); window.scrollTo(0, 0); });
  $('#sync').addEventListener('click', () => (store.connected ? syncNow(false) : (location.hash = '#settings')));
  window.addEventListener('online', () => scheduleSync());
  await route();
  if (store.connected) syncNow(true).then(dailyCorrection).then(autoFetch).then(dailyCorrection);
  // Back on the screen after a while (the app stays in memory): pull what changed, refresh the watch data.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && store.connected && Date.now() - lastSyncAt > 60 * 1000) syncNow(true).then(dailyCorrection).then(autoFetch).then(dailyCorrection);
  });
  if ('serviceWorker' in navigator && location.protocol === 'https:') watchUpdates();
}

/** Look for a new version whenever the app comes back to the screen; offer a restart when one is installed. */
function watchUpdates() {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    let last = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 60 * 1000) { last = Date.now(); reg.update().catch(() => {}); }
    });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || $('#update-bar')) return;
    document.body.insertAdjacentHTML('beforeend', `<div class="update-bar" id="update-bar" role="status"><span>Є нова версія застосунку</span><button class="btn small primary" type="button" id="update-now">Оновити</button></div>`);
    $('#update-now').addEventListener('click', () => location.reload());
  });
}
async function appVersion() {
  try { return (await caches.keys()).find((k) => k.startsWith('mygarmin-app-'))?.replace('mygarmin-app-', '') ?? null; } catch { return null; }
}

start().catch((e) => {
  main.innerHTML = `<div class="banner bad"><b>Не вдалося запустити застосунок.</b><p class="small">${esc(e.message)}</p></div>`;
});

