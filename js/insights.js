// Pure computations behind the infographics: what the watch recorded for each
// planned session, minutes per day, movement balance and working weights.
// No DOM here, so every number on screen is covered by node tests.

import { addDays, weekStart, sessionMinutes, SORE, plural } from './engine.js';

/** Garmin activity types that count as each planned sport. */
export const SPORT_KEYS = {
  strength: ['strength_training'],
  cardio: ['elliptical', 'indoor_cardio', 'cardio_training', 'cardio', 'stair_climbing'],
  running: ['treadmill_running', 'running', 'indoor_running', 'track_running'],
  rowing: ['indoor_rowing', 'rowing'],
  walking: ['walking', 'hiking'],
  yoga: ['yoga', 'mobility', 'flexibility'],
  mobility: ['mobility', 'yoga', 'flexibility'],
  pilates: ['pilates'],
  snowboard: ['resort_snowboarding', 'resort_skiing_snowboarding_ws', 'resort_skiing', 'backcountry_snowboarding', 'backcountry_skiing', 'snowboarding', 'skiing'],
};
const SNOW = new Set(SPORT_KEYS.snowboard);
const GYM_MACHINE_TYPES = ['indoor_rowing', 'treadmill_running', 'indoor_running', 'elliptical', 'stair_climbing'];
// Planned walks match a walk on the watch, but everyday walks are not counted as training.
const TRAINING = new Set([...Object.entries(SPORT_KEYS).filter(([k]) => k !== 'walking').flatMap(([, v]) => v), 'hiit', 'indoor_rowing']);
const SLOT_ORDER = { AM: 0, MID: 1, PM: 2 };
/** Local start-time windows of the three daily slots. */
const SLOT_WINDOW = { AM: ['00:00', '11:00'], MID: ['11:00', '15:00'], PM: ['15:00', '24:00'] };

export const MOVEMENT_GROUPS = [
  { id: 'pull', name: 'Тяга', patterns: ['pull_v', 'pull_h'] },
  { id: 'push', name: 'Жим', patterns: ['push_h', 'push_v', 'push_dip'] },
  { id: 'legs', name: 'Присід і випади', patterns: ['squat', 'lunge', 'lunge_lateral', 'calf'] },
  { id: 'hinge', name: 'Таз і задня поверхня', patterns: ['hinge'] },
  { id: 'core', name: 'Корпус', patterns: ['core_anti_ext', 'core_flex', 'core_lat', 'core_anti_rot'] },
  { id: 'shoulder', name: 'Плечі й лопатки', patterns: ['shoulder_health'] },
  { id: 'power', name: 'Потужність, спритність, баланс', patterns: ['plyo', 'agility', 'balance', 'coordination'] },
  { id: 'arms', name: 'Руки', patterns: ['arm_flex', 'arm_ext'] },
];

function ordered(activities) {
  // Garmin lists newest first; with start times we sort explicitly.
  const list = [...(activities ?? [])];
  return list.some((a) => a.time) ? list.sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`)) : list.reverse();
}

/**
 * Pair planned sessions with watch activities of the same day and sport.
 * A start time decides the slot; without one, only sessions logged as done or
 * partial may take an activity, in slot order.
 */
export function matchWatch(sessions, metrics, log) {
  const out = {};
  const acts = ordered(metrics?.activities);
  const used = new Set();
  const byDay = {};
  for (const s of sessions) (byDay[s.date] ??= []).push(s);
  for (const list of Object.values(byDay)) {
    list.sort((a, b) => (SLOT_ORDER[a.slot] ?? 3) - (SLOT_ORDER[b.slot] ?? 3));
    // Two passes: the exact sport first, then a gym cardio session may take the machine the watch
    // recorded (Row Indoor, treadmill) — so a planned rowing session keeps its own activity.
    for (const pass of [0, 1]) {
      for (const s of list) {
        if (out[s.id]) continue;
        const keys = pass === 0 ? (SPORT_KEYS[s.sport] ?? []) : s.sport === 'cardio' ? GYM_MACHINE_TYPES : [];
        if (!keys.length) continue;
        const cand = acts.filter((a, i) => !used.has(i) && a.date === s.date && keys.includes(a.type));
        const win = SLOT_WINDOW[s.slot];
        let hit = cand.find((a) => a.time && win && a.time >= win[0] && a.time < win[1]);
        const r = log?.sessions?.[s.id];
        if (!hit && r && r.status !== 'skipped') hit = cand.find((a) => !a.time) ?? cand[0];
        if (hit) { used.add(acts.indexOf(hit)); out[s.id] = hit; }
      }
    }
  }
  return out;
}

/**
 * The journal with what the watch recorded for each exercise of a matched session: a weight entered
 * on the watch fills an empty «Фактична вага» (kg_source 'watch'), and sets with reps or seconds
 * are counted against the planned rounds (sets_done / sets_planned). Journal entries always win;
 * nothing is invented for sessions without a watch record. Returns a new log.
 */
export function withWatchFacts(plan, log, metrics, lib) {
  if (!plan || !metrics?.activities?.length) return log;
  const out = structuredClone(log ?? { sessions: {} });
  out.sessions ??= {};
  const watch = matchWatch(plan.sessions, metrics, out);
  for (const s of plan.sessions) {
    const act = watch[s.id];
    const r = out.sessions[s.id];
    if (!act?.exercises?.length || !r || r.status === 'skipped') continue;
    const planned = {};
    for (const b of s.blocks ?? []) if (b.kind === 'main') for (const it of b.items) planned[it.ex] = (planned[it.ex] ?? 0) + (b.rounds ?? 1);
    for (const [exId, sets] of Object.entries(planned)) {
      const key = watchKey(lib.exercises[exId]);
      const e = act.exercises.find((x) => x.garmin === key);
      if (!e) continue;
      const done = Math.max((e.reps ?? []).filter((n) => n > 0).length, (e.seconds ?? []).filter((n) => n > 0).length);
      const item = (r.items ??= {})[exId] ??= {};
      if (item.kg == null && e.kg != null) { item.kg = e.kg; item.kg_source = 'watch'; }
      item.sets_done = done; item.sets_planned = sets;
    }
  }
  return out;
}

/** Minutes the journal gives a session (a partial without minutes counts half). */
export function loggedMinutes(s, r, lib) {
  if (!r || r.status === 'skipped') return 0;
  return r.minutes ?? (r.status === 'partial' ? Math.round(sessionMinutes(s, lib) / 2) : sessionMinutes(s, lib));
}

/**
 * Minutes per day from the journal and the watch. The day's value is the larger
 * of the two, so a session done without the watch, or watch time without a
 * journal entry, both count once.
 */
export function dayMinutes(weeks, lib) {
  const days = {};
  for (const { plan, log, metrics } of weeks) {
    const start = plan?.start ?? metrics?.start;
    for (let i = 0; i < 7; i += 1) days[addDays(start, i)] ??= { log: 0, watch: 0, sessions: [], other: [] };
    for (const s of plan?.sessions ?? []) {
      const r = log?.sessions?.[s.id];
      const d = days[s.date];
      if (!d) continue;
      d.log += loggedMinutes(s, r, lib);
      d.sessions.push({ title: s.title, status: r?.status ?? null, optional: !!s.optional, type: s.type });
    }
    for (const a of metrics?.activities ?? []) {
      const d = days[a.date];
      if (!d) continue;
      if (TRAINING.has(a.type)) d.watch += a.minutes || 0;
      else d.other.push(a);
    }
  }
  for (const d of Object.values(days)) {
    d.watch = Math.round(d.watch);
    d.minutes = Math.max(d.log, d.watch);
  }
  return days;
}

const FAMILY_OF_TYPE = { strength: 'strength', cardio: 'cardio', flex: 'flex', native: 'flex' };
const FAMILY_OF_ACTIVITY = (type) => (SPORT_KEYS.strength.includes(type) || type === 'hiit' ? 'strength' : SPORT_KEYS.cardio.includes(type) || SPORT_KEYS.running.includes(type) || SPORT_KEYS.rowing.includes(type) || SNOW.has(type) ? 'cardio' : 'flex');

/**
 * Minutes of one week per session family. Plan = required sessions. Fact per
 * session = the larger of journal and watch; watch training that matches no
 * planned session is added to its family, so nothing done is lost.
 */
export function weekMinutes(plan, log, metrics, lib) {
  const out = { strength: { planned: 0, actual: 0 }, cardio: { planned: 0, actual: 0 }, flex: { planned: 0, actual: 0 } };
  const watch = matchWatch(plan?.sessions ?? [], metrics, log);
  const matched = new Set(Object.values(watch));
  for (const s of plan?.sessions ?? []) {
    const f = out[FAMILY_OF_TYPE[s.type] ?? 'flex'];
    if (!s.optional) f.planned += sessionMinutes(s, lib);
    const r = log?.sessions?.[s.id];
    f.actual += Math.max(loggedMinutes(s, r, lib), Math.round(watch[s.id]?.minutes ?? 0));
  }
  for (const a of metrics?.activities ?? []) {
    if (matched.has(a) || !TRAINING.has(a.type)) continue;
    out[FAMILY_OF_ACTIVITY(a.type)].actual += Math.round(a.minutes || 0);
  }
  return out;
}

/** Sets per movement group in a week: planned (required sessions) and done. */
export function movementBalance(plan, log, lib) {
  const groups = MOVEMENT_GROUPS.map((g) => ({ ...g, planned: 0, done: 0 }));
  const groupOf = (exId) => {
    const p = lib.exercises[exId]?.pattern;
    return groups.find((g) => g.patterns.includes(p));
  };
  for (const s of plan?.sessions ?? []) {
    const r = log?.sessions?.[s.id];
    const share = !r ? 0 : r.status === 'done' ? 1 : r.status === 'partial' ? 0.5 : 0;
    for (const b of s.blocks ?? []) {
      if (b.kind !== 'main') continue;
      for (const it of b.items ?? []) {
        const g = groupOf(it.ex);
        if (!g) continue;
        const sets = it.sets ?? b.rounds ?? 1;
        if (!s.optional) g.planned += sets;
        g.done += sets * share;
      }
    }
  }
  return groups.filter((g) => g.planned || g.done).map((g) => ({ ...g, done: Math.round(g.done) }));
}

function watchKey(ex) { return ex?.garmin ? `${ex.garmin.category}/${ex.garmin.exercise}` : null; }

/**
 * Working weights per exercise and week: the planned kg (heaviest prescription
 * that week) and the fact — the journal's kg, or else the watch's heaviest set.
 */
export function weightTable(weeks, lib) {
  const rows = {};
  weeks.forEach(({ plan, log, metrics }, wi) => {
    for (const s of plan?.sessions ?? []) {
      for (const b of s.blocks ?? []) {
        if (b.kind !== 'main') continue;
        for (const it of b.items ?? []) {
          const ex = lib.exercises[it.ex];
          if (!ex || ex.load === 'bodyweight' || it.kg == null) continue;
          const row = rows[it.ex] ??= { ex: it.ex, name: ex.name, plan: Array(weeks.length).fill(null), fact: Array(weeks.length).fill(null), source: Array(weeks.length).fill(null) };
          row.plan[wi] = Math.max(row.plan[wi] ?? 0, it.kg);
        }
      }
    }
    for (const r of Object.values(log?.sessions ?? {})) {
      for (const [exId, ir] of Object.entries(r.items ?? {})) {
        if (ir.kg == null || !rows[exId]) continue;
        rows[exId].fact[wi] = Math.max(rows[exId].fact[wi] ?? 0, ir.kg);
        rows[exId].source[wi] = 'журнал';
      }
    }
    for (const a of metrics?.activities ?? []) {
      for (const e of a.exercises ?? []) {
        if (e.kg == null) continue;
        for (const row of Object.values(rows)) {
          if (watchKey(lib.exercises[row.ex]) !== e.garmin || row.source[wi] === 'журнал') continue;
          row.fact[wi] = Math.max(row.fact[wi] ?? 0, e.kg);
          row.source[wi] = 'годинник';
        }
      }
    }
  });
  return Object.values(rows).map((row) => {
    const lastPlan = row.plan.map((v, i) => [v, i]).filter(([v]) => v != null).at(-1);
    const firstPlan = row.plan.find((v) => v != null);
    const lastFact = row.fact.map((v, i) => [v, i]).filter(([v]) => v != null).at(-1);
    return {
      ...row,
      now: lastPlan?.[0] ?? null,
      nowWeek: lastPlan?.[1] ?? -1,
      delta: lastPlan ? lastPlan[0] - firstPlan : 0,
      lastFact: lastFact ? { kg: lastFact[0], week: lastFact[1], source: row.source[lastFact[1]] } : null,
    };
  }).sort((a, b) => b.nowWeek - a.nowWeek || a.name.localeCompare(b.name, 'uk'));
}

/** Daily Garmin health numbers across all fetched weeks, oldest first. */
export function dailyHealth(metricsList) {
  const days = {};
  for (const m of metricsList) for (const [d, v] of Object.entries(m?.days ?? {})) days[d] = { ...days[d], ...v };
  return Object.keys(days).sort().map((date) => ({ date, ...days[date] }));
}

/** Headline numbers for the progress screen. */
export function kpis(weeks, summaries, days, today) {
  let sessions = 0;
  for (const { log } of weeks) for (const r of Object.values(log?.sessions ?? {})) if (r.status === 'done' || r.status === 'partial') sessions += 1;
  const minutes = Object.entries(days).filter(([d]) => d <= today).reduce((a, [, v]) => a + v.minutes, 0);
  const current = weekStart(today);
  const past = weeks.map((w, i) => ({ w, s: summaries[i] })).filter(({ w }) => w.plan && w.plan.block !== 'legacy' && w.plan.start < current);
  const ok = past.filter(({ s }) => s.completion >= 60).length;
  const now = weeks.findIndex((w) => w.plan?.start === current);
  const cur = now >= 0 ? summaries[now] : null;
  const pastDays = Object.entries(days).filter(([d]) => d <= today);
  const activeDays = pastDays.filter(([, v]) => v.minutes > 0).length;
  return { sessions, hours: Math.round(minutes / 6) / 10, weeksOk: ok, weeksPast: past.length, activeDays, days: pastDays.length, thisDone: cur ? cur.done + cur.partial : null, thisRequired: cur?.required ?? null };
}

// ------------------------------------------------- conclusions from the watch --
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const vals = (days, key) => days.map((d) => d[key]).filter((v) => v != null);
const r1 = (v) => Math.round(v * 10) / 10;
const num = (v) => String(r1(v)).replace('.', ',');
const ddmm = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
export const LEVEL = { good: '✓', caution: '!', low: '‼', info: 'i' };

/**
 * Readiness for one day from the watch, against the personal baseline (median
 * of up to 28 earlier days). Thresholds:
 *   resting HR  +3 bpm → caution, +5 → low;
 *   HRV (night) −8 % → caution, −15 % → low;
 *   sleep       < 6.5 h → caution, < 5 h → low.
 * Two "low" signals, or one low with two cautions → low; one low or two
 * cautions → caution.
 */
export function readiness(health, date) {
  const upto = health.filter((d) => d.date <= date);
  const day = [...upto].reverse().find((d) => d.resting_hr != null || d.hrv_night_ms != null || d.sleep_hours != null);
  if (!day) return { level: 'unknown', signals: [], date: null };
  const base = upto.filter((d) => d.date < day.date).slice(-28);
  const signals = [];
  const rhr = vals(base, 'resting_hr');
  if (day.resting_hr != null && rhr.length >= 5) {
    const b = median(rhr), d = day.resting_hr - b;
    signals.push({ key: 'resting_hr', label: 'Пульс спокою', value: day.resting_hr, unit: 'уд/хв', base: b,
      level: d >= 5 ? 'low' : d >= 3 ? 'caution' : 'good',
      text: `${day.resting_hr} уд/хв (твоя норма ${num(b)}${d ? `, ${d > 0 ? '+' : '−'}${num(Math.abs(d))}` : ''})` });
  }
  const hrv = vals(base, 'hrv_night_ms');
  if (day.hrv_night_ms != null && hrv.length >= 5) {
    const b = median(hrv), ratio = day.hrv_night_ms / b;
    const pct = Math.round((ratio - 1) * 100);
    signals.push({ key: 'hrv_night_ms', label: 'HRV уночі', value: day.hrv_night_ms, unit: 'мс', base: b,
      level: ratio <= 0.85 ? 'low' : ratio <= 0.92 ? 'caution' : 'good',
      text: `${day.hrv_night_ms} мс (норма ${num(b)}${pct ? `, ${pct > 0 ? '+' : '−'}${Math.abs(pct)} %` : ''})` });
  }
  if (day.sleep_hours != null) {
    signals.push({ key: 'sleep_hours', label: 'Сон', value: day.sleep_hours, unit: 'год',
      level: day.sleep_hours < 5 ? 'low' : day.sleep_hours < 6.5 ? 'caution' : 'good',
      text: `${num(day.sleep_hours)} год` });
  }
  const lows = signals.filter((s) => s.level === 'low').length;
  const cautions = signals.filter((s) => s.level === 'caution').length;
  const level = !signals.length ? 'unknown' : lows >= 2 || (lows === 1 && cautions >= 2) ? 'low' : lows === 1 || cautions >= 2 ? 'caution' : 'good';
  const advice = {
    good: 'Готовий: тренуйся за планом.',
    caution: 'Обережно: заняття за планом, але без рекордів — тримай вагу, оцінюй чесно, інтервали заміни рівним темпом.',
    low: 'Відновлення: заміни важке заняття легким (рухливість або орбітрек 20–30 хв у розмовному темпі) чи відпочинь.',
    unknown: 'Даних годинника для оцінки поки замало.',
  }[level];
  return { level, signals, date: day.date, advice };
}

/** Recovery over one week: holds progression when the body did not keep up. */
export function recoveryWeek(health, start) {
  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(start, i);
    if (!health.some((d) => d.date === date)) continue;
    const r = readiness(health, date);
    if (r.date === date) days.push({ date, level: r.level });
  }
  const low = days.filter((d) => d.level === 'low').length;
  const caution = days.filter((d) => d.level === 'caution').length;
  const hold = low >= 2 || low + caution >= 4;
  return {
    days, low, caution, hold,
    reason: hold ? `За годинником ${low + caution} з ${days.length} днів відновлення нижче твоєї норми (пульс спокою, HRV, сон) — дозування не підвищуємо.` : null,
  };
}

/** Plain conclusions with the numbers behind them. */
export function watchConclusions({ health, weeks = [], today }) {
  const out = [];
  const past = health.filter((d) => d.date <= today);
  const acts = weeks.flatMap((w) => w.metrics?.activities ?? []).filter((a) => TRAINING.has(a.type) && a.date <= today);
  // 1. Sleep: the most common limiter.
  const last14 = past.slice(-14);
  const sleep = vals(last14, 'sleep_hours');
  if (sleep.length >= 5) {
    const short = sleep.filter((h) => h < 6).length;
    const avg = mean(sleep);
    out.push({
      key: 'sleep', level: short >= 3 || avg < 6.5 ? 'caution' : 'good', title: 'Сон',
      text: short >= 3
        ? `${short} з ${sleep.length} останніх ночей коротші за 6 год, у середньому ${String(r1(avg)).replace('.', ',')} год. Сон зараз обмежує відновлення більше, ніж тренування: ціль — 7–8 год.`
        : `У середньому ${String(r1(avg)).replace('.', ',')} год за ${sleep.length} ночей — достатньо для прогресу.`,
    });
  }
  // 2. Late sessions and the following night.
  const sleepOf = Object.fromEntries(past.filter((d) => d.sleep_hours != null).map((d) => [d.date, d.sleep_hours]));
  const lateNights = acts.filter((a) => a.time && a.time >= '21:00' && a.minutes >= 10).map((a) => addDays(a.date, 1)).filter((d) => sleepOf[d] != null);
  const lateSet = new Set(lateNights);
  const otherNights = Object.keys(sleepOf).filter((d) => !lateSet.has(d));
  if (lateSet.size >= 3 && otherNights.length >= 3) {
    const a = mean([...lateSet].map((d) => sleepOf[d])), b = mean(otherNights.map((d) => sleepOf[d]));
    if (b - a >= 0.7) {
      out.push({ key: 'late', level: 'caution', title: 'Пізні тренування',
        text: `Після тренувань, що почались після 21:00, ти спиш у середньому ${String(r1(a)).replace('.', ',')} год, в інші ночі — ${String(r1(b)).replace('.', ',')} год (${lateSet.size} і ${otherNights.length} ночей). Важкі заняття краще закінчувати за 2–3 год до сну або переносити на ранок; увечері — рухливість і розтяжка.` });
    }
  }
  // 3. Resting HR and HRV trend: last 7 days against the 21 before.
  for (const [key, label, unit, better] of [['resting_hr', 'Пульс спокою', 'уд/хв', -1], ['hrv_night_ms', 'HRV уночі', 'мс', 1]]) {
    const recent = vals(past.slice(-7), key), before = vals(past.slice(-28, -7), key);
    if (recent.length < 4 || before.length < 5) continue;
    const a = mean(recent), b = mean(before);
    const rel = key === 'hrv_night_ms' ? (a / b - 1) * 100 : a - b;
    const good = better * rel > (key === 'hrv_night_ms' ? 4 : 1.5);
    const bad = better * rel < (key === 'hrv_night_ms' ? -6 : -2.5);
    const delta = key === 'hrv_night_ms' ? `${rel > 0 ? '+' : '−'}${Math.abs(Math.round(rel))} %` : `${rel > 0 ? '+' : '−'}${num(Math.abs(rel))} ${unit}`;
    out.push({ key, level: bad ? 'caution' : good ? 'good' : 'info', title: label,
      text: `Останні 7 днів ${num(a)} ${unit} проти ${num(b)} ${unit} раніше (${delta}). ${good ? 'Тіло адаптується до навантаження.' : bad ? 'Відновлення гірше за твою норму — подбай про сон і не підвищуй навантаження цього тижня.' : 'Стабільно.'}` });
  }
  // 4. Recovery dips and what preceded them.
  const dips = past.filter((d) => readiness(past, d.date).level === 'low' && readiness(past, d.date).date === d.date).slice(-3);
  for (const d of dips) {
    const before = acts.filter((a) => a.date >= addDays(d.date, -2) && a.date < d.date && a.minutes >= 20);
    const r = readiness(past, d.date);
    const back = past.find((x) => x.date > d.date && readiness(past, x.date).date === x.date && readiness(past, x.date).level === 'good')?.date;
    out.push({ key: `dip-${d.date}`, level: 'info', title: `Просідання ${ddmm(d.date)}`,
      text: `${r.signals.filter((s) => s.level !== 'good').map((s) => `${s.key === 'hrv_night_ms' ? s.label : s.label.toLowerCase()} ${s.text}`).join('; ')}.${before.length ? ` Перед цим ${before.length} ${before.length < 5 ? 'тренування' : 'тренувань'} за 2 дні (${before.map((a) => `${ddmm(a.date)} ${Math.round(a.minutes)} хв${a.avg_hr ? `, пульс ${a.avg_hr}` : ''}`).join('; ')}).` : ''} ${back ? `Повернення до норми — ${ddmm(back)}: нормальна реакція на навантаження${before.length >= 2 ? ', але два важкі дні поспіль із коротким сном її підсилюють' : ''}.` : 'До норми ще не повернувся — наступне важке заняття роби лише після «зеленого» дня.'}` });
  }
  // 5. Recording gap.
  const lastAct = acts.map((a) => a.date).sort().at(-1);
  if (lastAct) {
    const gap = Math.round((new Date(today) - new Date(lastAct)) / 86400000);
    if (gap >= 4) out.push({ key: 'record', level: 'info', title: 'Запис тренувань',
      text: `Останнє тренування на годиннику — ${ddmm(lastAct)} (${gap} дн. тому). Запускай заняття з годинника (Тренування → Календар або Мої тренування): тоді пульс, підходи й хвилини самі потраплять у журнал і висновки.` });
  }
  return out;
}

// ----------------------------------------- load, heart-rate zones, recovery detail --
/** Garmin wording → Ukrainian. */
export const TE_LABEL = {
  RECOVERY: 'відновлення', AEROBIC_BASE: 'аеробна база', TEMPO: 'темп', LACTATE_THRESHOLD: 'поріг',
  VO2MAX: 'VO2 max', ANAEROBIC_CAPACITY: 'анаеробна ємність', SPEED: 'швидкість',
};
const ACT_NAME = {
  cycling: 'на велосипеді', road_biking: 'на шосейному велосипеді', mountain_biking: 'на гірському велосипеді', gravel_cycling: 'на гравелі',
  indoor_cycling: 'на велотренажері', virtual_ride: 'на велотренажері', running: 'на бігу', trail_running: 'на трейлі', treadmill_running: 'на біговій доріжці',
  strength_training: 'у силовому', elliptical: 'на орбітреку', indoor_rowing: 'на гребному тренажері', indoor_cardio: 'у кардіо', resort_skiing_snowboarding_ws: 'на сноуборді', resort_snowboarding: 'на сноуборді', hiking: 'у поході',
};
export const TR_LEVEL = { POOR: 'погана', LOW: 'низька', MODERATE: 'помірна', HIGH: 'висока', PRIME: 'максимальна' };
export function statusName(phrase) {
  const p = String(phrase ?? '');
  const map = [['PRODUCTIVE', 'продуктивно'], ['UNPRODUCTIVE', 'непродуктивно'], ['MAINTAINING', 'підтримка форми'], ['RECOVERY', 'відновлення'],
    ['DETRAINING', 'втрата форми'], ['PEAKING', 'пік форми'], ['OVERREACHING', 'перевантаження'], ['STRAINED', 'напруга'], ['NO_STATUS', 'немає статусу']];
  return (map.find(([k]) => p.startsWith(k)) ?? [null, null])[1];
}
const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
const hm = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/**
 * Heart-rate zones as Garmin uses them, plus a check of the maximum they are
 * built on against the highest pulse the watch has actually recorded.
 */
export function zoneSetup(metricsList) {
  const weeks = metricsList.filter(Boolean);
  const cfg = [...weeks].reverse().map((m) => m.week?.hr_zones).find(Boolean)
    ?? (() => { const a = weeks.flatMap((m) => m.activities ?? []).reverse().find((x) => x.zone_floors); return a ? { floors: a.zone_floors } : null; })();
  if (!cfg?.floors?.length) return null;
  const f = cfg.floors;
  const range = (i) => [f[i], f[i + 1] != null ? f[i + 1] - 1 : cfg.max_hr ?? null];
  const seen = Math.max(0, ...weeks.flatMap((m) => m.activities ?? []).map((a) => a.max_hr ?? 0)) || null;
  const record = [...weeks].reverse().map((m) => m.week?.max_hr_record).find(Boolean) ?? null;
  return { floors: f, maxHr: cfg.max_hr ?? null, method: cfg.method ?? null, seenMax: seen, record, z2: range(1), z3: range(2), z4: range(3) };
}

/** Latest acute:chronic load from the watch. 0.8–1.3 is the safe band; above 1.5 load grows too fast. */
export function loadState(health, date) {
  const day = [...health].reverse().find((d) => d.date <= date && d.load_ratio != null);
  if (!day) return null;
  const r = day.load_ratio;
  const level = r > 1.5 ? 'low' : r > 1.3 ? 'caution' : r < 0.8 ? 'info' : 'good';
  return { date: day.date, ratio: r, acute: day.load_acute ?? null, chronic: day.load_chronic ?? null, level, status: statusName(day.training_status) };
}

const FOCUS = [
  { key: 'aerobic_low', name: 'Низька аеробна', short: 'спокійне кардіо в зоні 1–2', more: 'додай хвилин рівного кардіо в розмовному темпі (зона 2)' },
  { key: 'aerobic_high', name: 'Висока аеробна', short: 'темп і інтервали в зоні 3–4', more: 'одне кардіо на тиждень роби інтервальним: 4–6 × 3 хв у зоні 4 через 2 хв легко' },
  { key: 'anaerobic', name: 'Анаеробна', short: 'короткі вибухові відрізки', more: 'короткі вибухові відрізки: 6–8 × 20–30 с (човниковий біг, стрибки на куб) з повним відпочинком' },
];
/** Four-week load focus against Garmin's target bands, with what to change. */
export function loadFocus(metricsList) {
  const lf = [...metricsList.filter(Boolean)].reverse().map((m) => m.week?.load_focus).find(Boolean);
  if (!lf) return null;
  const rows = FOCUS.map((f) => {
    const v = lf[f.key] ?? {};
    const state = v.load == null ? 'none' : v.min != null && v.load < v.min ? 'short' : v.max != null && v.load > v.max ? 'over' : 'ok';
    const rd = (x) => (x == null ? null : Math.round(x));
    return { ...f, load: rd(v.load), min: rd(v.min), max: rd(v.max), state };
  });
  return { date: lf.date ?? null, rows };
}

/** How one recorded activity fits what the session asked for. */
export function sessionZones(session, act, setup) {
  const z = act?.zones;
  const total = z ? sum(z) : 0;
  if (!z || total < 300) return null;
  const pct = z.map((s) => Math.round((s / total) * 100));
  const min = (s) => Math.round(s / 60);
  const z3up = z[2] + z[3] + z[4], z4up = z[3] + z[4];
  const kind = session.type === 'cardio'
    ? (session.sport === 'running' ? 'runwalk' : session.phases?.some((p) => p.repeat) ? 'intervals' : 'steady')
    : session.type === 'strength' ? 'strength' : 'other';
  const z2 = setup?.z2 ? ` (${setup.z2[0]}–${setup.z2[1]} уд/хв)` : '';
  let level = 'info', text;
  if (kind === 'steady') {
    if (z3up / total > 0.35) { level = 'caution'; text = `Рівний темп вийшов інтенсивнішим: ${Math.round((z3up / total) * 100)} % часу в зоні 3 і вище. Зменш опір або темп — ціль зона 2${z2}.`; }
    else if (z[1] / total >= 0.5) { level = 'good'; text = `${pct[1]} % часу в зоні 2 — саме те, що треба для аеробної бази.`; }
    else if (z[0] / total > 0.5) { text = `Більше половини часу в зоні 1 — можна трохи додати опору, щоб триматися в зоні 2${z2}.`; }
    else text = `Зона 2 — ${pct[1]} % часу.`;
  } else if (kind === 'runwalk') {
    // Run/walk while the legs get used to running: the whole session stays easy.
    if (z3up / total > 0.3) { level = 'caution'; text = `Біг вийшов інтенсивнішим за план: ${Math.round((z3up / total) * 100)} % часу в зоні 3 і вище. Біжи повільніше — ціль розмовний темп, зона 2${z2}.`; }
    else { level = 'good'; text = `Легко, як і треба: ${pct[0] + pct[1]} % часу в зонах 1–2. Ноги звикають до бігу без зайвого навантаження.`; }
  } else if (kind === 'intervals') {
    const on = sum((session.phases ?? []).filter((p) => p.repeat).map((p) => p.repeat * (p.on ?? 0) * 60));
    const hit = on ? z3up / on : 0;
    if (on && hit >= 0.5) { level = 'good'; text = `Швидкі відрізки дотягнули: ${min(z3up)} хв у зоні 3 і вище з ${min(on)} хв роботи${z4up >= 60 ? `, з них ${min(z4up)} хв у зоні 4–5` : ''}.`; }
    else { level = 'caution'; text = `У зоні 3 і вище лише ${min(z3up)} хв з ${min(on)} хв швидких відрізків — роби їх інтенсивніше (говориш лише кількома словами).`; }
  } else if (kind === 'strength') {
    text = z3up / total >= 0.25 ? `Кола дали й кардіо: ${min(z3up)} хв (${Math.round((z3up / total) * 100)} %) у зоні 3 і вище.` : `Переважно зони 1–2 (${Math.round(((z[0] + z[1]) / total) * 100)} % часу): силова без великого кардіо-навантаження — це нормально.`;
  } else text = `Зони 1–2: ${pct[0] + pct[1]} % часу.`;
  const te = act.aerobic_te != null ? `Аеробний ефект ${num(act.aerobic_te)} з 5${act.anaerobic_te >= 0.1 ? `, анаеробний ${num(act.anaerobic_te)}` : ''}${act.te_label && TE_LABEL[act.te_label] ? ` (${TE_LABEL[act.te_label]})` : ''}.` : '';
  return { pct, minutes: z.map(min), level, text, te, load: act.load ?? null };
}

/** Respiration at night against the personal baseline (two weeks). */
function respSignal(base, day) {
  const r = vals(base.slice(-14), 'resp_night');
  if (day.resp_night == null || r.length < 5) return null;
  const b = median(r), d = r1(day.resp_night - b);
  return { key: 'resp_night', label: 'Дихання вночі', value: day.resp_night, unit: 'вд/хв', base: b,
    level: d >= 2 ? 'low' : d >= 1 ? 'caution' : 'good',
    text: `${num(day.resp_night)} вд/хв (норма ${num(b)}${d ? `, ${d > 0 ? '+' : '−'}${num(Math.abs(d))}` : ''})` };
}

/** Extra readiness rows: night respiration (counts) and Garmin's own score (shown, counts only when poor). */
export function readinessPlus(health, date) {
  const rd = readiness(health, date);
  if (rd.level === 'unknown') return rd;
  const upto = health.filter((d) => d.date <= date);
  const day = upto.find((d) => d.date === rd.date) ?? {};
  const base = upto.filter((d) => d.date < rd.date);
  const signals = [...rd.signals];
  const resp = respSignal(base, day);
  if (resp) signals.push(resp);
  const tr = [...upto].reverse().find((d) => d.date >= rd.date && d.tr_score != null) ?? (day.tr_score != null ? day : null);
  if (tr) {
    signals.push({ key: 'tr', label: 'Garmin Training Readiness', value: tr.tr_score,
      level: tr.tr_level === 'POOR' ? 'caution' : 'info',
      text: `${tr.tr_score} — ${TR_LEVEL[tr.tr_level] ?? String(tr.tr_level ?? '').toLowerCase()}${tr.tr_recovery_h ? `, відновлення ще ${num(tr.tr_recovery_h)} год` : ''}` });
  }
  const scored = signals.filter((s) => s.level !== 'info');
  const lows = scored.filter((s) => s.level === 'low').length, cautions = scored.filter((s) => s.level === 'caution').length;
  const level = lows >= 2 || (lows === 1 && cautions >= 2) ? 'low' : lows === 1 || cautions >= 2 ? 'caution' : 'good';
  const respNote = resp && resp.level !== 'good' && signals.some((s) => s.key === 'resting_hr' && s.level !== 'good')
    ? ' Дихання й пульс спокою вище норми одночасно — так часто починається застуда: сьогодні легкий день.' : '';
  return { ...rd, level, signals, advice: ADVICE[level] + respNote };
}
const ADVICE = {
  good: 'Готовий: тренуйся за планом.',
  caution: 'Обережно: заняття за планом, але без рекордів — тримай вагу, оцінюй чесно, інтервали заміни рівним темпом.',
  low: 'Відновлення: заміни важке заняття легким (рухливість або 20–30 хв кардіо в розмовному темпі) чи відпочинь.',
};

/** Weekly hold: recovery below the norm, or load growing too fast. */
export function recoveryWeekPlus(health, start) {
  const rw = recoveryWeek(health, start);
  const ls = loadState(health, addDays(start, 6));
  if (ls && ls.date >= start && ls.ratio > 1.5 && !rw.hold) {
    return { ...rw, hold: true, reason: `Навантаження за 7 днів у ${num(ls.ratio)} раза вище за звичне за 4 тижні (норма 0,8–1,3) — наступного тижня дозування не підвищуємо.` };
  }
  return rw;
}

/** More conclusions: load, zones setup, bedtime, deep sleep, intensity minutes. */
export function watchConclusionsPlus({ health, weeks = [], today, unrecorded = 0 }) {
  const out = watchConclusions({ health, weeks, today });
  const past = health.filter((d) => d.date <= today);
  const metricsList = weeks.map((w) => w.metrics).filter(Boolean);
  const ls = loadState(past, today);
  if (ls) {
    const why = ls.ratio < 0.8 && unrecorded > 0
      ? ` Але цього тижня ${unrecorded} ${unrecorded === 1 ? 'заняття відмічене' : 'заняття відмічені'} в журналі без запису на годиннику — Garmin ${unrecorded === 1 ? 'його' : 'їх'} не бачить, тож низьке навантаження${ls.status ? ` і статус «${ls.status}»` : ''} тут хибні. Запускай заняття з годинника.`
      : ls.ratio < 0.8 ? ' Навантаження нижче звичного — є запас, щоб додавати.' : ls.ratio > 1.5 ? ' Росте занадто швидко: цього тижня без підвищень, більше сну.' : ls.ratio > 1.3 ? ' Верхня межа норми — не додавай одразу всього.' : ' Безпечний темп росту.';
    out.unshift({ key: 'load', ratio: ls.ratio, level: ls.ratio < 0.8 && unrecorded > 0 ? 'info' : ls.level, title: 'Навантаження проти звичного',
      text: `Гостре навантаження (7 днів) ${ls.acute ?? '—'}, звичне (4 тижні) ${ls.chronic ?? '—'}: співвідношення ${num(ls.ratio)}, норма 0,8–1,3.${ls.status && !(ls.ratio < 0.8 && unrecorded > 0) ? ` Статус Garmin: ${ls.status}.` : ''}${why}` });
  }
  const lf = loadFocus(metricsList);
  if (lf) {
    const short = lf.rows.filter((r) => r.state === 'short'), over = lf.rows.filter((r) => r.state === 'over');
    if (short.length || over.length) {
      out.push({ key: 'focus', level: 'caution', title: 'Фокус навантаження за 4 тижні',
        text: [...short.map((r) => `Бракує: ${r.name.toLowerCase()} (${r.load} при нормі ${r.min}–${r.max}) — ${r.more}.`), ...over.map((r) => `Забагато: ${r.name.toLowerCase()} (${r.load} при нормі ${r.min}–${r.max}).`)].join(' ') });
    } else out.push({ key: 'focus', level: 'good', title: 'Фокус навантаження за 4 тижні', text: 'Усі три види навантаження в межах норми Garmin.' });
  }
  const zs = zoneSetup(metricsList);
  const rec = zs?.record;
  if (zs?.maxHr && rec?.bpm && rec.bpm >= zs.maxHr - 3) {
    out.push({ key: 'zones', level: 'good', title: 'Пульсові зони',
      text: `Максимум ${zs.maxHr}, від якого Garmin рахує зони, підтверджений: ${rec.bpm} уд/хв ${ACT_NAME[rec.type] ?? 'у занятті'} ${ddmm(rec.date)}.${String(rec.type).includes('cycl') || String(rec.type).includes('biking') ? ' На велосипеді пульс зазвичай нижчий, ніж у бігу, тож цей максимум не завищений.' : ''} Зони коректні: зона 2 — ${zs.z2[0]}–${zs.z2[1]} уд/хв. У залі до нього просто не доходиш — найвище за цикл ${zs.seenMax ?? '—'}.` });
  } else if (zs?.maxHr && zs.seenMax && zs.maxHr - Math.max(zs.seenMax, rec?.bpm ?? 0) >= 15) {
    out.push({ key: 'zones', level: 'info', title: 'Пульсові зони',
      text: `Зони в Garmin рахуються від максимального пульсу ${zs.maxHr}, а найвищий пульс ${rec ? `за останні ${rec.activities} тренувань — ${rec.bpm}` : `у записаних заняттях циклу — ${zs.seenMax}`}. Якщо ${zs.maxHr} не виміряний, а взятий за віком, зони можуть бути зміщені. Зараз зона 2 — ${zs.z2[0]}–${zs.z2[1]} уд/хв.` });
  }
  const nights = past.slice(-14).filter((d) => d.bed_time);
  if (nights.length >= 5) {
    const mins = nights.map((d) => { const m = hm(d.bed_time); return m < 12 * 60 ? m + 24 * 60 : m; });
    const avg = mean(mins), sd = Math.sqrt(mean(mins.map((m) => (m - avg) ** 2)));
    const clock = (m) => { const x = Math.round(m) % (24 * 60); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
    const late = mins.filter((m) => m >= 24 * 60 + 30).length;
    if (sd >= 45 || late >= 3) {
      out.push({ key: 'bed', level: 'caution', title: 'Час засинання',
        text: `Засинаєш у середньому о ${clock(avg)}, розкид ±${Math.round(sd)} хв${late ? `, ${late} з ${nights.length} ночей після 00:30` : ''}. Сталий час відходу до сну дає більше глибокого сну, ніж додаткова година в ліжку.` });
    }
  }
  const deep = past.slice(-14).filter((d) => d.deep_min != null && d.sleep_hours);
  if (deep.length >= 5) {
    const share = mean(deep.map((d) => d.deep_min / (d.sleep_hours * 60))) * 100;
    if (share < 13) out.push({ key: 'deep', level: 'caution', title: 'Глибокий сон', text: `Глибокий сон — ${Math.round(share)} % ночі (норма для дорослих 13–23 %). Його зменшують пізні важкі тренування, алкоголь і пізня їжа.` });
  }
  const last7 = past.slice(-7).filter((d) => d.moderate_min != null);
  if (last7.length >= 6) {
    const im = sum(last7.map((d) => d.moderate_min + 2 * (d.vigorous_min ?? 0)));
    const goal = last7.at(-1).intensity_goal ?? 150;
    out.push({ key: 'im', level: im >= goal ? 'good' : 'info', title: 'Хвилини інтенсивності',
      text: `За 7 днів ${im} з ${goal} (інтенсивні хвилини рахуються вдвічі)${im >= goal ? '.' : ` — бракує ${goal - im}. Найпростіше: швидка ходьба 20–30 хв у дні без тренувань.`}` });
  }
  return out;
}

const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const steps = (n) => `${n} ${plural(n, 'крок', 'кроки', 'кроків')}/хв`;

/**
 * Run review from the watch, rule by rule (no AI): repeats done, heart rate on the runs and walks,
 * how it drifted, cadence, the watch profile, and the journal note about the legs.
 * act: watch activity (laps when the fetch brought them), s: planned session, setup: zoneSetup(), note: journal note.
 */
export function runReport(act, s, setup, note = '') {
  if (!act) return null;
  // Laps of a second or two are steps skipped with the lap button — not repeats.
  const laps = (act.laps ?? []).filter((l) => l.sec == null || l.sec >= 30);
  const runs = laps.filter((l) => l.kind === 'run'), walks = laps.filter((l) => l.kind === 'walk');
  const planned = s?.phases?.find((p) => p.repeat != null)?.repeat ?? null;
  const top = setup?.z2?.[1] ?? (act.zone_floors ? act.zone_floors[2] - 1 : null);
  const tips = [];
  const add = (level, text) => tips.push({ level, text });

  if (s?.activity === 'treadmill' && act.type && act.type !== 'treadmill_running') {
    add('info', 'Записано в профілі «Біг» (з GPS). На доріжці запускай профіль «Бігова доріжка» — тоді темп і відстань рахуються з руху руки, а після бігу годинник калібрується за табло.');
  }
  if (planned && runs.length && runs.length < planned) {
    add('caution', `Біг: ${runs.length} з ${planned} відрізків. Хвиля не росте, поки не пройдеш усі.`);
  } else if (planned && runs.length >= planned) {
    add('good', `Усі ${planned} бігових відрізків виконано.`);
  }

  const runHr = avg(runs.map((l) => l.hr).filter(Boolean));
  if (top && runHr) {
    if (runHr > top + 3) add('caution', `Пульс на бігу в середньому ${runHr} — вище зони 2 (до ${top}). Зменш швидкість бігу на 0,5–1 км/год: розмовний темп важливіший за швидкість.`);
    else if (runHr > top) add('info', `Пульс на бігу в середньому ${runHr} — на верхній межі зони 2 (до ${top}). Швидкість не додавай.`);
    else add('good', `Пульс на бігу в середньому ${runHr} — у межах легкого бігу (до ${top}).`);
  } else if (top && act.zones) {
    const total = sum(act.zones), z3up = act.zones[2] + act.zones[3] + act.zones[4];
    if (total > 300 && z3up / total > 0.3) add('caution', `${Math.round((z3up / total) * 100)} % часу в зоні 3 і вище (від ${top + 1} уд/хв). Біжи повільніше на 0,5–1 км/год — ціль розмовний темп.`);
  }
  const hrs = runs.map((l) => l.hr).filter(Boolean);
  if (hrs.length >= 3 && hrs[hrs.length - 1] - hrs[0] >= 10) {
    add('caution', `Пульс на бігу ріс від відрізка до відрізка: ${hrs[0]} → ${hrs[hrs.length - 1]}. Бігай повільніше або ходи довше, ніж 1 хв, доки пульс не впаде.`);
  }
  const walkHr = avg(walks.map((l) => l.hr).filter(Boolean));
  const walkCad = avg(walks.map((l) => l.cadence).filter((c) => c != null));
  if (walkCad != null && walkCad < 90) {
    add('caution', `На «ходьбі» каденс лише ${steps(walkCad)} — ти майже стояв. Іди 5–5,5 км/год без зупинок і не стрибай на бортики: активна ходьба відновлює краще й привчає ногу до навантаження поступово. Швидкість перемикай за 5–10 с до кінця відрізка — доріжці потрібен час на розгін і гальмування.`);
  }
  const walks2 = walks.map((l) => l.hr).filter(Boolean);
  if (top && walkHr && walkHr > top) {
    add('caution', walks2.length >= 3 && walks2[walks2.length - 1] - walks2[0] >= 8
      ? `Пульс на ходьбі ріс: ${walks2[0]} → ${walks2[walks2.length - 1]} — втома накопичувалася. Біжи повільніше, а ходи довше, доки пульс не впаде нижче ${top}.`
      : `На ходьбі пульс у середньому ${walkHr} — не встигає знизитися. Ходи повільніше (5 км/год) або довше.`);
  }

  const cads = runs.map((l) => l.cadence).filter(Boolean);
  const cad = avg(cads);
  if (cad) {
    if (cad < 155) add('caution', `Каденс на бігу ${steps(cad)} — крок задовгий. Коротші й частіші кроки (160–170): менше удару на гомілкостоп і коліна. Спробуй +5 кроків/хв.`);
    else if (cad < 160) add('info', `Каденс на бігу ${steps(cad)} — майже. Ще трохи частіше, до 160–170.`);
    else add('good', `Каденс на бігу ${steps(cad)} — легкий, частий крок.`);
    if (cads.length >= 3 && cads[cads.length - 1] - cads[0] <= -6) add('info', `До кінця каденс упав (${cads[0]} → ${cads[cads.length - 1]}) — ноги втомлювалися. Тримай короткий крок і на останніх відрізках.`);
  }
  if (SORE.test(note ?? '')) {
    add('caution', 'У журналі — гомілкостоп, гомілка чи коліно. Наступний біг буде на 2 відрізки коротший. Тихі короткі кроки з приземленням під тазом, перед бігом — кола стопами й підйоми на носки. Болить і через 48 год — пропусти стрибки й човниковий біг у силовому C.');
  }
  if (act.type === 'treadmill_running' && act.km) add('info', `Відстань за годинником — ${act.km} км. Якщо на табло інша, введи її після бігу: годинник відкалібрує доріжку.`);

  const rows = runs.map((r, i) => ({ n: i + 1, hr: r.hr ?? null, max_hr: r.max_hr ?? null, cadence: r.cadence ?? null, kmh: r.kmh ?? null, walk_hr: walks[i]?.hr ?? null }));
  return { done: runs.length || null, planned, runHr, walkHr, cadence: cad, rows, tips };
}

// ------------------------------------------ illness watch, comeback, personal patterns --
/**
 * Several overnight markers off the personal norm (median of up to 28 earlier days) at once is how
 * the body usually answers a virus or heavy strain — often before or with the first symptoms.
 * Markers: resting HR +4 bpm, HRV −15 %, stress in sleep +10, breathing at night +1 breath/min,
 * Body Battery at wake −30. Likely: at least three, one of them resting HR or breathing.
 */
export function illnessWatch(health, date) {
  const upto = health.filter((d) => d.date <= date);
  const day = [...upto].reverse().find((d) => d.resting_hr != null || d.hrv_night_ms != null);
  if (!day) return null;
  const base = upto.filter((d) => d.date < day.date).slice(-28);
  const markers = [];
  const mark = (key, label, off, text) => {
    const v = vals(base, key);
    if (day[key] == null || v.length < 5) return;
    const b = median(v);
    markers.push({ key, label, value: day[key], base: b, off: off(day[key], b), text: text(day[key], b) });
  };
  mark('resting_hr', 'пульс спокою', (x, b) => x - b >= 4, (x, b) => `${x} уд/хв (норма ${num(b)})`);
  mark('hrv_night_ms', 'HRV уночі', (x, b) => x / b <= 0.85, (x, b) => `${x} мс (норма ${num(b)})`);
  mark('sleep_stress', 'стрес уві сні', (x, b) => x - b >= 10, (x, b) => `${num(x)} (норма ${num(b)})`);
  mark('resp_night', 'дихання вночі', (x, b) => x - b >= 1, (x, b) => `${num(x)} вд/хв (норма ${num(b)})`);
  mark('bb_wake', 'Body Battery після сну', (x, b) => b - x >= 30, (x, b) => `${x} (норма ${num(b)})`);
  const off = markers.filter((m) => m.off);
  return { date: day.date, markers, off, likely: off.length >= 3 && off.some((m) => m.key === 'resting_hr' || m.key === 'resp_night') };
}

/** The current or a recent sick period (profile.away), and whether the night markers are back. */
export function comeback(health, profile, today) {
  const sick = (profile?.away ?? []).filter((a) => a.mode === 'sick' && a.from <= today && addDays(a.to, 7) >= today).at(-1);
  if (!sick) return null;
  const nights = health.filter((d) => d.date >= sick.from && d.date <= today && (d.resting_hr != null || d.hrv_night_ms != null));
  const states = nights.map((d) => ({ date: d.date, w: illnessWatch(health, d.date) })).filter((x) => x.w?.date === x.date);
  let normalRun = 0;
  for (const x of [...states].reverse()) { if (x.w.off.length <= 1) normalRun += 1; else break; }
  const last = states.at(-1)?.w ?? null;
  return { sick, last, normalRun, ready: normalRun >= 2 };
}

/** Personal pattern: how short nights change the next morning (Garmin readiness, Body Battery). */
export function sleepEffect(health, today) {
  const past = health.filter((d) => d.date <= today && d.sleep_hours != null);
  const short = past.filter((d) => d.sleep_hours < 6.5), long = past.filter((d) => d.sleep_hours >= 7);
  const avgOf = (xs, k) => { const v = vals(xs, k); return v.length >= 4 ? mean(v) : null; };
  const tr = [avgOf(short, 'tr_score'), avgOf(long, 'tr_score')];
  const bb = [avgOf(short, 'bb_wake'), avgOf(long, 'bb_wake')];
  if (tr.includes(null) && bb.includes(null)) return null;
  return { nights: [short.length, long.length], tr, bb };
}

/** Everything from the watch, the most urgent first: illness or the way back, then the rest. */
export function watchConclusionsAll({ health, weeks = [], today, unrecorded = 0, profile = null }) {
  const out = watchConclusionsPlus({ health, weeks, today, unrecorded });
  const top = [];
  const back = comeback(health, profile, today);
  if (back) {
    const l = back.last;
    const list = l ? l.markers.map((m) => `${m.label} ${m.text}${m.off ? ' — ще не в нормі' : ''}`).join('; ') : 'даних годинника за ці дні ще немає';
    top.push({ key: 'comeback', markers: l?.markers ?? [],
      lead: back.ready ? `Уже ${back.normalRun} ночі поспіль нічні показники в нормі.` : `Нічні показники ще не в нормі${back.normalRun ? ` (нормальна лише ${back.normalRun} ніч)` : ''}.`,
      advice: back.ready ? 'Якщо температури немає 2–3 дні — починай із полегшених занять, як у плані.' : 'Повертайся до тренувань, коли 2 ночі поспіль усе в нормі й немає температури.',
      level: back.ready ? 'good' : 'caution', title: back.ready ? 'Можна повертатися до тренувань' : 'Одужання',
      text: `${back.ready ? `Уже ${back.normalRun} ночі поспіль показники в нормі` : `Норма поки ${back.normalRun ? `лише ${back.normalRun} ніч` : 'не повернулася'}`}: ${list}. ${back.ready ? 'Якщо температури немає 2–3 дні — починай із полегшених занять, як у плані.' : 'Повертайся, коли 2 ночі поспіль усе в нормі й немає температури.'}` });
  } else {
    const w = illnessWatch(health, today);
    if (w?.likely && w.date >= addDays(today, -1)) {
      top.push({ key: 'illness', markers: w.markers, lead: `${w.off.length} з ${w.markers.length} нічних показників поза твоєю нормою — так організм зазвичай реагує на вірус чи перевтому, часто ще до симптомів.`,
        advice: 'Сьогодні без інтенсивних навантажень; якщо з’явиться температура — повний відпочинок.', level: 'low', title: 'Схоже на початок хвороби або сильну втому',
        text: `${w.off.length} з ${w.markers.length} нічних показників поза твоєю нормою: ${w.off.map((m) => `${m.label} ${m.text}`).join('; ')}. Так організм зазвичай реагує на вірус чи перевтому — часто ще до симптомів. Сьогодні без інтенсивних навантажень; якщо з’явиться температура — повний відпочинок.` });
    }
  }
  const snow = snowConclusion(health, weeks.map((w) => w.metrics).filter(Boolean), profile, today);
  if (snow) top.push(snow);
  const se = sleepEffect(health, today);
  if (se && (se.tr[0] != null && se.tr[1] - se.tr[0] >= 5 || se.bb[0] != null && se.bb[1] - se.bb[0] >= 10)) {
    out.push({ key: 'sleep-effect', pairs: [['Готовність Garmin', se.tr], ['Body Battery після сну', se.bb]].filter(([, v]) => v[0] != null && v[1] != null), level: 'info', title: 'Твій сон і ранок',
      text: `Після ночей коротших за 6,5 год${se.tr[0] != null ? ` твоя готовність Garmin зранку в середньому ${Math.round(se.tr[0])}, після 7+ год — ${Math.round(se.tr[1])}` : ''}${se.bb[0] != null ? `; Body Battery після сну ${Math.round(se.bb[0])} проти ${Math.round(se.bb[1])}` : ''} (${se.nights[0]} і ${se.nights[1]} ночей). Година сну дає тобі більше, ніж додатковий підхід.` });
  }
  return [...top, ...out];
}

// ------------------------------------------------------------------------- snowboard --
/**
 * A resort trip from the watch: each snowboard day (time, vertical drop, runs, top speed, heart
 * rate, load) and how the body copes — nights during the trip against the norm before it.
 * Tired: the last two nights HRV −12 % or resting HR +4 against the pre-trip norm.
 */
export function snowTrip(health, metricsList, profile, today) {
  const trip = (profile?.away ?? []).filter((a) => a.mode === 'resort' && a.from <= addDays(today, 1) && addDays(a.to, 3) >= today).at(-1);
  if (!trip) return null;
  const acts = metricsList.flatMap((m) => m?.activities ?? []).filter((a) => SNOW.has(a.type) && a.date >= trip.from && a.date <= today);
  const byDay = {};
  for (const a of acts) {
    const d = (byDay[a.date] ??= { date: a.date, minutes: 0, descent: 0, runs: 0, max_kmh: 0, load: 0, hr: [], desc_km: 0, desc_min: 0 });
    d.minutes += a.minutes ?? 0; d.descent += a.descent_m ?? 0; d.runs += a.runs ?? 0; d.load += a.load ?? 0;
    if (a.desc_km && a.desc_min) { d.desc_km += a.desc_km; d.desc_min += a.desc_min; }
    d.max_kmh = Math.max(d.max_kmh, a.max_kmh ?? 0); if (a.avg_hr) d.hr.push(a.avg_hr);
  }
  // Descent speed: kilometres ridden down over the minutes riding down (lifts and stops left out).
  const descKmh = (km, min) => (km && min ? Math.round((km / (min / 60)) * 10) / 10 : null);
  const days = Object.values(byDay).sort((a, b) => (a.date < b.date ? -1 : 1)).map((d) => ({ ...d, avg_hr: d.hr.length ? Math.round(mean(d.hr)) : null, desc_kmh: descKmh(d.desc_km, d.desc_min) }));
  const before = health.filter((d) => d.date < trip.from).slice(-28);
  const norm = { hrv: vals(before, 'hrv_night_ms').length >= 5 ? median(vals(before, 'hrv_night_ms')) : null, rhr: vals(before, 'resting_hr').length >= 5 ? median(vals(before, 'resting_hr')) : null };
  const nights = health.filter((d) => d.date > trip.from && d.date <= today);
  const last2 = nights.slice(-2);
  const off = (d, hrv, rhr) => (norm.hrv && d.hrv_night_ms != null && d.hrv_night_ms <= norm.hrv * hrv) || (norm.rhr && d.resting_hr != null && d.resting_hr >= norm.rhr + rhr);
  // Tired: two nights a little below the pre-trip norm, or the last one clearly below it.
  const tired = (last2.length === 2 && last2.every((d) => off(d, 0.88, 4))) || (last2.length > 0 && off(last2.at(-1), 0.82, 5));
  const total = { days: days.length, minutes: Math.round(sum(days.map((d) => d.minutes))), descent: Math.round(sum(days.map((d) => d.descent))), runs: sum(days.map((d) => d.runs)), top: Math.max(0, ...days.map((d) => d.max_kmh)),
    desc_kmh: descKmh(sum(days.map((d) => d.desc_km)), sum(days.map((d) => d.desc_min))) };
  return { trip, days, total, norm, tired, last: nights.at(-1) ?? null, over: today > trip.to };
}

/** The snowboard trip as a conclusion card with the days as bars. */
export function snowConclusion(health, metricsList, profile, today) {
  const t = snowTrip(health, metricsList, profile, today);
  if (!t) return null;
  const hm = (m) => `${Math.floor(m / 60)} год ${String(Math.round(m % 60)).padStart(2, '0')} хв`;
  const big = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  if (!t.days.length) {
    return { key: 'snow', level: 'info', title: t.over ? 'Курорт' : 'Сноуборд', lead: t.over ? 'Катання на годиннику не записано.' : 'Записуй катання на годиннику: Активності → Сноуборд.',
      text: 'Тоді тут будуть години, перепад висот, спуски, швидкість і як тіло відновлюється між днями — і план підлаштується.', advice: 'Тоді тут будуть години, перепад висот, спуски, швидкість і як тіло відновлюється між днями.', bars: [] };
  }
  const nightTxt = t.last && t.norm.hrv ? ` Остання ніч: HRV ${t.last.hrv_night_ms ?? '—'} мс (до поїздки ${num(t.norm.hrv)}), пульс спокою ${t.last.resting_hr ?? '—'} (${t.norm.rhr != null ? num(t.norm.rhr) : '—'}).` : '';
  const advice = `${t.tired ? 'Відновлення вночі нижче твоєї норми до поїздки — ноги накопичують втому. Сьогодні коротший день (2–3 год, без стрибків) або день відпочинку; більше води й сну.' : t.over ? 'Після курорту перші заняття легші: ноги натреновані катанням, але втомлені.' : 'Тіло справляється: нічні показники близькі до норми до поїздки.'}${t.last && t.norm.hrv ? ` Остання ніч: HRV ${t.last.hrv_night_ms ?? '—'} мс (до поїздки ${num(t.norm.hrv)}), пульс спокою ${t.last.resting_hr ?? '—'} (${t.norm.rhr != null ? num(t.norm.rhr) : '—'}).` : ''}`;
  return {
    key: 'snow', advice, level: t.tired ? 'caution' : 'good', title: t.over ? 'Курорт: підсумок' : 'Сноуборд',
    lead: `${t.total.days} ${plural(t.total.days, 'день', 'дні', 'днів')} на схилі: ${hm(t.total.minutes)}, ${big(t.total.descent)} м спуску${t.total.runs ? `, ${t.total.runs} ${plural(t.total.runs, 'спуск', 'спуски', 'спусків')}` : ''}${t.total.desc_kmh ? `; на спусках у середньому ${num(t.total.desc_kmh)} км/год` : ''}${t.total.top ? `${t.total.desc_kmh ? ', максимум' : ', до'} ${t.total.top} км/год` : ''}.`,
    text: `${t.tired ? 'Дві ночі поспіль відновлення нижче твоєї норми до поїздки — ноги накопичують втому. Сьогодні коротший день (2–3 год, без стрибків) або день відпочинку; більше води й сну.' : t.over ? 'Після курорту перші заняття легші: ноги натреновані катанням, але втомлені.' : 'Тіло справляється: нічні показники близькі до норми до поїздки.'}${nightTxt}`,
    bars: t.days.map((d) => ({ href: `#snow/${d.date}`, label: `${d.date.slice(8, 10)}.${d.date.slice(5, 7)}`, value: d.descent || d.minutes, unit: d.descent ? 'м' : 'хв', sub: `${hm(d.minutes)}${d.runs ? ` · ${d.runs} сп.` : ''}${d.desc_kmh ? ` · спуски ${num(d.desc_kmh)} км/год` : ''}${d.max_kmh ? ` · макс ${d.max_kmh}` : ''}${d.avg_hr ? ` · пульс ${d.avg_hr}` : ''}` })),
  };
}

// ------------------------------------------------------------------ the year --
/** Activity families for the yearly summary, in the order they are listed when hours tie. */
export const YEAR_FAMILIES = [
  { id: 'strength', name: 'Сила', types: ['strength_training', 'hiit'] },
  { id: 'bike', name: 'Велосипед', types: ['cycling', 'road_biking', 'indoor_cycling', 'mountain_biking', 'gravel_cycling', 'virtual_ride', 'e_bike_fitness', 'e_bike_mountain'] },
  { id: 'run', name: 'Біг', types: SPORT_KEYS.running.concat(['trail_running']) },
  { id: 'snow', name: 'Сноуборд і лижі', types: SPORT_KEYS.snowboard },
  { id: 'cardio', name: 'Кардіо в залі', types: SPORT_KEYS.cardio.concat(SPORT_KEYS.rowing) },
  { id: 'flex', name: 'Йога, пілатес, гнучкість', types: ['yoga', 'pilates', 'mobility', 'flexibility', 'breathwork', 'stretching'] },
  { id: 'walk', name: 'Ходьба й походи', types: SPORT_KEYS.walking },
  { id: 'swim', name: 'Плавання', types: ['swimming', 'lap_swimming', 'open_water_swimming'] },
];
const FAMILY_BY_TYPE = Object.fromEntries(YEAR_FAMILIES.flatMap((f) => f.types.map((t) => [t, f.id])));
const NOT_ACTIVITY = new Set(['incident_detected']);
export const MONTHS = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'];

/**
 * The calendar year from the watch's activity list (metrics.week.year). Totals, minutes per day for
 * the stripes, hours per family, the most active month and week, the longest activity, the longest
 * run of active days and the snow days. `today` caps the days; nothing is estimated.
 */
export function yearSummary(year, today) {
  if (!year?.rows?.length) return null;
  const rows = year.rows.filter((r) => !NOT_ACTIVITY.has(r.t) && r.d <= today);
  const days = {};
  for (const r of rows) {
    const d = (days[r.d] ??= { minutes: 0, load: 0, types: {} });
    d.minutes += r.m || 0; d.load += r.l || 0; d.types[r.t] = (d.types[r.t] ?? 0) + (r.m || 0);
  }
  const hours = (m) => Math.round((m / 60) * 10) / 10;
  const total = rows.reduce((a, r) => a + (r.m || 0), 0);
  const fam = {};
  for (const r of rows) {
    const id = FAMILY_BY_TYPE[r.t] ?? 'other';
    const f = (fam[id] ??= { id, minutes: 0, count: 0, km: 0 });
    f.minutes += r.m || 0; f.count += 1; f.km += r.km || 0;
  }
  const families = Object.values(fam).map((f) => ({ ...f, name: YEAR_FAMILIES.find((x) => x.id === f.id)?.name ?? 'Інше', hours: hours(f.minutes), km: Math.round(f.km), share: total ? Math.round((f.minutes / total) * 100) : 0 }))
    .sort((a, b) => b.minutes - a.minutes || YEAR_FAMILIES.findIndex((x) => x.id === a.id) - YEAR_FAMILIES.findIndex((x) => x.id === b.id));
  const months = Array.from({ length: 12 }, () => 0);
  for (const r of rows) months[+r.d.slice(5, 7) - 1] += r.m || 0;
  const topMonth = months.reduce((best, m, i) => (m > months[best] ? i : best), 0);
  const weeks = {};
  for (const r of rows) { const w = weekStart(r.d); weeks[w] = (weeks[w] ?? 0) + (r.m || 0); }
  const topWeek = Object.entries(weeks).sort((a, b) => b[1] - a[1])[0];
  const longest = rows.reduce((a, r) => (!a || (r.m || 0) > a.m ? r : a), null);
  // Longest run of days with at least one activity.
  const active = Object.keys(days).filter((d) => days[d].minutes >= 10).sort();
  let streak = { len: 0 }, cur = null;
  for (const d of active) {
    cur = cur && addDays(cur.to, 1) === d ? { from: cur.from, to: d, len: cur.len + 1 } : { from: d, to: d, len: 1 };
    if (cur.len > streak.len) streak = cur;
  }
  const snowRows = rows.filter((r) => SNOW.has(r.t));
  const snow = snowRows.length ? {
    days: new Set(snowRows.map((r) => r.d)).size,
    hours: hours(snowRows.reduce((a, r) => a + (r.m || 0), 0)),
    downKm: Math.round(snowRows.reduce((a, r) => a + (r.down || 0), 0) / 100) / 10,
    topSpeed: Math.max(0, ...snowRows.map((r) => r.v ?? 0)) || null,
  } : null;
  return {
    year: year.year, from: year.from, complete: !!year.complete,
    activities: rows.length, hours: hours(total), activeDays: active.length, days, families,
    months: months.map((m) => hours(m)), topMonth: { index: topMonth, name: MONTHS[topMonth], hours: hours(months[topMonth]) },
    topWeek: topWeek ? { start: topWeek[0], hours: hours(topWeek[1]) } : null,
    longest: longest ? { date: longest.d, type: longest.t, family: FAMILY_BY_TYPE[longest.t] ?? 'other', minutes: longest.m } : null,
    streak: streak.len ? streak : null, snow,
  };
}

/**
 * One day on the slope from the watch's runs (snow_runs: seconds riding down, km, drop, average and
 * top speed, pulse); the day's descent speed is the km ridden down over the time riding down. Fatigue
 * rule, from 6 runs on: the last third against the first — pulse up 6+ with no more speed means
 * the legs are tiring (from the run where the 3-run average first rises 5+ above the start);
 * speed (average when the track gave it, else top) down 15 %+ means the same from the other side.
 */
export function snowDay(acts) {
  const runs = acts.flatMap((a) => (a.snow_runs ?? []).map((r) => ({ ...r, time: a.time })));
  if (!runs.length) return null;
  runs.forEach((r, i) => { r.n = i + 1; });
  const avg = (xs, k) => { const v = xs.map((x) => x[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const out = {
    runs, count: runs.length,
    drop: runs.reduce((a, r) => a + (r.drop_m ?? 0), 0),
    minutes: Math.round(acts.reduce((a, x) => a + (x.minutes ?? 0), 0)),
    top: Math.max(0, ...runs.map((r) => r.max_kmh ?? 0)) || null,
    // Riding down only: the watch track leaves lifts, stops and falls out of each run's seconds.
    kmh: (() => { const ok = runs.filter((r) => r.km && r.s); const s = ok.reduce((a, r) => a + r.s, 0); return s ? Math.round((ok.reduce((a, r) => a + r.km, 0) / (s / 3600)) * 10) / 10 : null; })(),
    rideMin: runs.every((r) => r.km != null) ? Math.round(runs.reduce((a, r) => a + (r.s ?? 0), 0) / 60) : null,
    fastest: runs.reduce((a, r) => (!a || (r.max_kmh ?? 0) > (a.max_kmh ?? 0) ? r : a), null),
    longest: runs.reduce((a, r) => (!a || (r.drop_m ?? 0) > (a.drop_m ?? 0) ? r : a), null),
    fatigue: null,
  };
  if (runs.length >= 6) {
    const k = Math.max(2, Math.floor(runs.length / 3));
    const first = runs.slice(0, k), last = runs.slice(-k);
    const sp = runs.every((r) => r.kmh != null) ? 'kmh' : 'max_kmh';
    const hrA = avg(first, 'hr'), hrB = avg(last, 'hr'), spA = avg(first, sp), spB = avg(last, sp);
    if (hrA != null && hrB != null && spA != null && spB != null) {
      if (hrB - hrA >= 6 && spB <= spA * 1.02) {
        let from = null;
        for (let i = 2; i < runs.length; i += 1) { const m = avg(runs.slice(i - 2, i + 1), 'hr'); if (m != null && m - hrA >= 5) { from = runs[i - 2].n; break; } }
        out.fatigue = { kind: 'pulse', from, hrUp: Math.round(hrB - hrA), speed: Math.round(((spB - spA) / spA) * 100) };
      } else if (spB < spA * 0.85) {
        out.fatigue = { kind: 'speed', from: null, hrUp: Math.round(hrB - hrA), speed: Math.round(((spB - spA) / spA) * 100) };
      } else out.fatigue = { kind: 'steady', hrUp: Math.round(hrB - hrA), speed: Math.round(((spB - spA) / spA) * 100) };
    }
  }
  return out;
}

// ------------------------------------------------------------ what affects you --
/**
 * Personal effects from your own nights and days (no model, just two groups compared): each row
 * is «when X, then Y is on average this much different», with the number of nights on each side.
 * Pairs: a late or a hard training day → the next night; a training day against a rest day → the
 * next night; a short night → the same morning; a late bedtime → that night's sleep. Rows with
 * fewer than 3 nights on a side are left out. Sorted by size; `good` says which way is better.
 */
const CYCLING = new Set(['cycling', 'road_biking', 'indoor_cycling', 'mountain_biking', 'gravel_cycling', 'virtual_ride']);
export function effects(health, activities, today) {
  const byDate = Object.fromEntries(health.filter((d) => d.date <= today).map((d) => [d.date, d]));
  const train = {};
  for (const a of activities ?? []) {
    if (!(TRAINING.has(a.type) || CYCLING.has(a.type)) || !a.date) continue;
    const t = (train[a.date] ??= { minutes: 0, late: false, load: 0 });
    t.minutes += a.minutes ?? 0; t.load += a.load ?? 0;
    if (a.time && a.time >= '20:00') t.late = true;
  }
  const dates = Object.keys(byDate).sort();
  const nextNight = (d) => byDate[addDays(d, 1)];
  const rows = [];
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const compare = (id, cause, metric, unit, better, pairsA, pairsB, scale = 1) => {
    const a = pairsA.map((n) => n?.[metric]).filter((v) => v != null), b = pairsB.map((n) => n?.[metric]).filter((v) => v != null);
    if (a.length < 3 || b.length < 3) return;
    const ma = avg(a), mb = avg(b);
    const diff = (ma - mb) * scale;
    rows.push({ id, cause, metric, unit, diff: Math.round(diff * 10) / 10, pct: mb ? Math.round(((ma - mb) / mb) * 100) : null, n: [a.length, b.length], good: better === 'more' ? diff > 0 : diff < 0, size: Math.abs(mb ? (ma - mb) / mb : 0) });
  };
  const days = dates.filter((d) => nextNight(d));
  const trained = days.filter((d) => train[d]?.minutes >= 20), rest = days.filter((d) => !train[d]);
  const late = days.filter((d) => train[d]?.late), early = days.filter((d) => train[d] && !train[d].late);
  const hard = days.filter((d) => train[d]?.minutes >= 90 || train[d]?.load >= 150), easy = days.filter((d) => train[d] && !(train[d].minutes >= 90 || train[d].load >= 150));
  compare('late_sleep', 'Тренування після 20:00', 'sleep_hours', 'год сну', 'more', late.map(nextNight), early.map(nextNight));
  compare('late_hrv', 'Тренування після 20:00', 'hrv_night_ms', 'мс HRV уночі', 'more', late.map(nextNight), early.map(nextNight));
  compare('hard_hrv', 'Довгий або важкий день', 'hrv_night_ms', 'мс HRV уночі', 'more', hard.map(nextNight), easy.map(nextNight));
  compare('hard_rhr', 'Довгий або важкий день', 'resting_hr', 'уд/хв пульс спокою', 'less', hard.map(nextNight), easy.map(nextNight));
  compare('train_hrv', 'День із тренуванням', 'hrv_night_ms', 'мс HRV уночі', 'more', trained.map(nextNight), rest.map(nextNight));
  const nights = dates.map((d) => byDate[d]);
  const short = nights.filter((n) => n.sleep_hours != null && n.sleep_hours < 6.5), long = nights.filter((n) => n.sleep_hours != null && n.sleep_hours >= 7);
  compare('short_bb', 'Ніч коротша за 6,5 год', 'bb_wake', 'Body Battery зранку', 'more', short, long);
  compare('short_tr', 'Ніч коротша за 6,5 год', 'tr_score', 'готовність Garmin', 'more', short, long);
  const hm = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h < 12 ? h * 60 + m + 1440 : h * 60 + m; };
  const lateBed = nights.filter((n) => hm(n.bed_time) != null && hm(n.bed_time) >= 1440), earlyBed = nights.filter((n) => hm(n.bed_time) != null && hm(n.bed_time) < 1440);
  compare('bed_sleep', 'Відбій після 00:00', 'sleep_hours', 'год сну', 'more', lateBed, earlyBed);
  compare('bed_score', 'Відбій після 00:00', 'sleep_score', 'оцінка сну', 'more', lateBed, earlyBed);
  return rows.sort((x, y) => y.size - x.size);
}

/** Sleep window: bedtime and wake-up as minutes from 18:00, with the night's score. Last `n` nights. */
export function sleepWindows(health, today, n = 14) {
  const toMin = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return ((h * 60 + m - 18 * 60) + 1440) % 1440; };
  return health.filter((d) => d.date <= today && d.bed_time && d.wake_time).slice(-n)
    .map((d) => ({ date: d.date, bed: toMin(d.bed_time), wake: toMin(d.wake_time), bedText: d.bed_time, wakeText: d.wake_time, hours: d.sleep_hours ?? null, score: d.sleep_score ?? null, deep: d.deep_min ?? null }));
}

/** Heart-rate zone minutes per week from the watch's activities, with the easy (1–2) and hard (4–5) shares. */
export function zonesByWeek(metricsList) {
  return metricsList.filter(Boolean).map((m) => {
    const z = [0, 0, 0, 0, 0];
    for (const a of m.activities ?? []) if (TRAINING.has(a.type) && a.zones) a.zones.forEach((s, i) => { z[i] += s / 60; });
    const total = z.reduce((a, b) => a + b, 0);
    return { start: m.start, minutes: z.map((v) => Math.round(v)), total: Math.round(total), easy: total ? Math.round(((z[0] + z[1]) / total) * 100) : null, hard: total ? Math.round(((z[3] + z[4]) / total) * 100) : null };
  });
}

/**
 * What the week's plan gives each life goal (data/goals.json): working sets of the main blocks ×
 * the movement's weight for the goal, plus every 10 minutes of cardio or flexibility × its weight.
 * Level = points ÷ the goal's «good for a week», capped at 100 %. With the top contributors.
 */
export function goalCoverage(plan, lib, goals) {
  const contrib = {};
  for (const g of goals?.goals ?? []) contrib[g.id] = {};
  const add = (gid, label, v) => { if (v > 0) contrib[gid][label] = (contrib[gid][label] ?? 0) + v; };
  for (const s of plan?.sessions ?? []) {
    if (s.optional || s.test) continue;
    for (const g of goals.goals) {
      if (s.type === 'strength') {
        for (const b of s.blocks ?? []) {
          if (b.kind !== 'main') continue;
          for (const it of b.items) { const ex = lib.exercises[it.ex]; const w = g.patterns[ex?.pattern]; if (w) add(g.id, ex.name, (b.rounds ?? 1) * w); }
        }
      } else {
        const w = g.minutes[s.sport];
        if (w) add(g.id, s.title, ((s.minutes ?? 0) / 10) * w);
      }
    }
  }
  return goals.goals.map((g) => {
    const items = Object.entries(contrib[g.id]).map(([name, v]) => ({ name, v })).sort((a, b) => b.v - a.v);
    const points = items.reduce((a, x) => a + x.v, 0);
    return { id: g.id, name: g.name, points: Math.round(points), good: g.good, level: Math.min(100, Math.round((points / g.good) * 100)), top: items.slice(0, 3).map((x) => x.name) };
  });
}
