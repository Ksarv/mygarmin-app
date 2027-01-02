// MyGarmin training engine: pure functions shared by the phone app and tests.
// No network, no storage, no DOM. Every change it proposes carries a reason.

export const RATINGS = { easy: 'Легко', right: 'Посильно', hard: 'Важко' };
export const STATUSES = { done: 'Виконано', partial: 'Частково', skipped: 'Пропущено' };

// ---------------------------------------------------------------- dates --
export function parseDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export function isoDate(date) {
  return date.toISOString().slice(0, 10);
}
export function addDays(iso, days) {
  const d = parseDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}
/** Monday of the week that contains `iso`. */
export function weekStart(iso) {
  const d = parseDate(iso);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return isoDate(d);
}
export function cycleWeek(meta, iso) {
  const diff = (parseDate(weekStart(iso)) - parseDate(meta.cycle_start)) / 86400000;
  return Math.floor(diff / 7) + 1;
}
export function weekStartForCycleWeek(meta, week) {
  return addDays(meta.cycle_start, 7 * (week - 1));
}

// ------------------------------------------------------------- formatting --
export function formatKg(kg) {
  return String(kg).replace('.', ',') + ' кг';
}
export function loadLabel(item) {
  if (item.load === 'bodyweight') return 'власна вага';
  if (item.kg == null) return 'вагу підбери в першому підході (2–3 повторення в запасі) і запиши';
  if (item.load === 'one_dumbbell') return formatKg(item.kg) + ' (одна гантель)';
  if (item.load === 'each_dumbbell') return formatKg(item.kg) + ' у кожній руці';
  if (item.load === 'machine') return formatKg(item.kg) + ' на блоці';
  if (item.load === 'device') return formatKg(item.kg) + ' на тренажері';
  if (item.load === 'kettlebell') return 'гиря ' + formatKg(item.kg);
  if (item.load === 'sandbag') return 'мішок ' + formatKg(item.kg);
  if (item.load === 'med_ball') return 'м’яч ' + formatKg(item.kg);
  return formatKg(item.kg);
}
/** "8 повторень на кожну сторону" / "30 с" */
export function amountLabel(item) {
  const side = item.sides ? (item.alternate ? ' на кожну сторону, по черзі' : ' на кожну сторону') : '';
  if (item.open) return item.test?.metric === 'time' ? 'на час' : item.test?.metric === 'cm' ? 'заміряй, см' : `максимум${item.unit === 'seconds' ? ', с' : ''}${side}`;
  if (item.unit === 'seconds') return `${item.seconds} с${side}`;
  const words = item.words ?? ['повторення', 'повторення', 'повторень'];
  return `${item.reps} ${plural(item.reps, ...words)}${side}`;
}
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}
export function doseLine(item) {
  if (item.open) return amountLabel(item); // a benchmark: the measure is the dose
  const parts = [amountLabel(item)];
  if (item.load !== 'bodyweight' || item.kg != null) parts.push(loadLabel(item));
  if (item.tempo) parts.push(item.tempo);
  return parts.join(' · ');
}
export function blockLine(block) {
  if (block.format === 'sequence') {
    return block.rounds > 1 ? `${block.rounds} кола підряд, без окремого відпочинку` : 'По черзі, без окремого відпочинку';
  }
  const active = block.active ? ' — активний: легкі кроки, можна підтанцьовувати' : '';
  if (block.items?.length === 1) {
    return `${block.rounds} ${plural(block.rounds, 'підхід', 'підходи', 'підходів')} · відпочинок між підходами ${block.rest} с${active}`;
  }
  const rounds = `${block.rounds} ${plural(block.rounds, 'коло', 'кола', 'кіл')}`;
  return `${rounds} · перехід між вправами ${block.transition} с · відпочинок між колами ${block.rest} с${active}`;
}

/**
 * Rotating slots: a template item { pool: 'name', seconds } takes an exercise from block.pools[name].
 * A plain round robin — no randomness — so warm-ups and mobility change between sessions and weeks
 * while the main lifts stay put.
 */
/**
 * A block's wave value for a week: [w1, w2, w3, deload]. A week past the block (a block run longer than
 * planned, like week 8 after block 2b) repeats the last working week, not the deload: 1.01 got one round
 * of the single-leg block instead of two.
 */
export function waveIndex(weekInBlock, length) {
  if (weekInBlock < length) return Math.max(0, weekInBlock);
  return Math.max(0, length >= 3 ? length - 2 : length - 1);
}

export function poolPicker(block, weekInBlock) {
  // The k-th use of a pool in the week takes item (week + k): neighbouring sessions differ,
  // and every slot moves one item further each week.
  const seen = {};
  return (item) => {
    if (!item.pool) return item;
    const list = block.pools?.[item.pool];
    if (!list?.length) throw new Error(`Немає набору вправ «${item.pool}» у блоці ${block.id}`);
    const k = (seen[item.pool] = (seen[item.pool] ?? -1) + 1);
    const entry = list[(weekInBlock + k) % list.length];
    const { pool, ...dose } = item;
    const pick = typeof entry === 'string' ? { ex: entry } : entry;
    // An entry with its own dose (e.g. reps for a reps exercise) replaces the slot's dose.
    if (pick.reps != null || pick.seconds != null) { delete dose.reps; delete dose.seconds; }
    return { ...dose, ...pick, rotated: pool };
  };
}

// --------------------------------------------------------------- building --
/** A plan item carries everything needed to show it and send it to Garmin. */
export function buildItem(tpl, lib) {
  const ex = lib.exercises[tpl.ex];
  if (!ex) throw new Error(`Немає вправи у бібліотеці: ${tpl.ex}`);
  const item = {
    ex: tpl.ex,
    name: ex.name,
    garmin_name: ex.garmin_name,
    garmin: { ...ex.garmin },
    catalog: ex.catalog,
    unit: ex.unit,
    sides: ex.sides,
    ...(ex.alternate ? { alternate: true } : {}),
    load: ex.load,
    scene: ex.scene,
  };
  if (ex.unit === 'seconds') item.seconds = tpl.seconds;
  else item.reps = tpl.reps;
  if (ex.load !== 'bodyweight') item.kg = tpl.kg ?? null;
  if (ex.tempo) item.tempo = ex.tempo;
  if (ex.words) item.words = [...ex.words];
  if (tpl.note) item.note = tpl.note;
  return item;
}

/**
 * A lighter version of one session, in place. 'caution': a round less in each main strength block,
 * intervals two repeats shorter, steady cardio −25 %. 'low': one round per main block, half the
 * repeats, steady cardio −40 %. Returns whether anything changed; the minutes are recounted.
 */
export function lightenSession(s, level, lib) {
  let changed = false;
  for (const b of s.blocks ?? []) {
    if (b.kind !== 'main' || !(b.rounds > 1)) continue;
    b.rounds = level === 'low' ? 1 : b.rounds - 1; changed = true;
  }
  for (const ph of s.phases ?? []) {
    if (ph.repeat != null && ph.repeat > 2) { ph.repeat = Math.max(2, level === 'low' ? Math.ceil(ph.repeat / 2) : ph.repeat - 2); changed = true; }
    else if (ph.progress && ph.minutes > 10) { ph.minutes = Math.round(ph.minutes * (level === 'low' ? 0.6 : 0.75)); changed = true; }
  }
  if (changed && lib) s.minutes = sessionMinutes(s, lib);
  return changed;
}

export function sessionMinutes(session, lib) {
  if (session.type === 'cardio') {
    return session.phases.reduce((sum, p) => sum + (p.repeat ? p.repeat * (p.on + p.off) : p.minutes), 0);
  }
  if (session.type === 'native') return lib.native[session.native]?.minutes ?? 10;
  let seconds = 0;
  for (const block of session.blocks) {
    let round = 0;
    for (const item of block.items) {
      const sides = item.sides ? 2 : 1;
      const work = item.unit === 'seconds' ? item.seconds : item.reps * (item.tempo ? 6 : 3.5);
      round += work * sides + (block.format === 'circuit' ? block.transition : 8);
    }
    seconds += round * block.rounds + (block.format === 'circuit' ? block.rest * Math.max(0, block.rounds - 1) : 0);
  }
  return Math.round(seconds / 60);
}

// Moves that end a session: they go to the cool-down when sessions are merged.
const COOL_PATTERNS = new Set(['stretch', 'mobility', 'flex_hip', 'flex_spine', 'flex_ham']);
// Body position, high to low: a sequence changes it one way only (1.01: «логічно робити послідовно
// стоячи-лежачи»). On a machine or a bench is off the floor, as standing; a move that starts and ends
// standing (the inchworm) counts as standing.
const POSITION_LEVEL = { stand: 5, machine: 5, kneel: 4, all_fours: 3, sit: 2, prone: 1, side: 1, supine: 0 };

/**
 * Orders the moves of a session's sequences by body position, in place: the warm-up from the floor up
 * (ending on the feet, ready for the work), every other sequence — the cool-down, a stretching or
 * mobility session — from the feet down (ending lying). Moves of one position keep their order;
 * circuits are left as designed. Returns the session.
 */
export function orderByPosition(s, lib) {
  for (const b of s?.blocks ?? []) {
    if (b.format !== 'sequence' || b.items.length < 2) continue;
    const up = b.kind === 'warmup';
    const level = (i) => POSITION_LEVEL[lib.exercises[i.ex]?.position] ?? 5;
    b.items = b.items.map((it, n) => ({ it, n })).sort((a, z) => (up ? level(a.it) - level(z.it) : level(z.it) - level(a.it)) || a.n - z.n).map((x) => x.it);
  }
  return s;
}

/**
 * One session out of several on one day (1.01: «об'єднай сьогоднішні тренування в одне»). The main one
 * stays — the first non-optional strength session, else the longest — with its slot, key and dose
 * progression. The other sessions' moves join its warm-up, their stretches and mobility its cool-down,
 * each once (a move already in the session is not repeated) and as one pass, ordered by body position
 * (orderByPosition). Cardio merges only with
 * cardio of the same sport (phases appended, as with the home walks); cardio with strength, and Garmin's
 * own routines, are different kinds of workout on the watch and stay apart, and so does a session in
 * another place (the bars at lunch). The originals are kept in
 * `unmerge`, so the merge can be undone. Returns { session, ids } (ids: sessions merged in) or { error }.
 */
export function mergeSessions(list, lib) {
  const can = list.filter((s) => s && s.type !== 'native' && !s.test && (s.blocks || s.phases));
  if (can.length < 2) return { error: 'Нема чого об\'єднувати: потрібно щонайменше два заняття.' };
  if (new Set(can.map((s) => s.date)).size > 1) return { error: 'Об\'єднуються лише заняття одного дня.' };
  const cardio = can.filter((s) => s.type === 'cardio');
  if (cardio.length && cardio.length < can.length) return { error: 'Кардіо й силове на годиннику — різні типи тренувань, тому їх не об\'єднати.' };
  if (cardio.length && new Set(cardio.map((s) => s.sport)).size > 1) return { error: 'Об\'єднується лише кардіо одного виду (наприклад, дві ходьби).' };
  const bySlot = (a, b) => (SLOT_ORDER[a.slot] ?? 3) - (SLOT_ORDER[b.slot] ?? 3);
  const main = can.find((s) => s.type === 'strength' && !s.optional && !s.place)
    ?? can.find((s) => s.type === 'strength' && !s.optional)
    ?? [...can].sort((a, b) => sessionMinutes(b, lib) - sessionMinutes(a, lib) || bySlot(a, b))[0];
  // A session in another place (the bars at lunch) can't be done in the same one as the gym: it stays.
  const others = can.filter((s) => s !== main && (s.place ?? null) === (main.place ?? null)).sort(bySlot);
  if (!others.length) return { error: 'Інші заняття дня — в іншому місці (турнік і бруси), тому їх не об\'єднати.' };
  const merged = structuredClone(main);
  if (cardio.length) {
    for (const s of others) merged.phases.push(...s.phases.map((p) => ({ ...structuredClone(p), progress: false, merged_from: s.key })));
  } else {
    // A strength workout on the watch takes only strength-catalog moves: a yoga pose goes in as the same
    // stretch from that catalog (strength_twin), or stays out (named in the note).
    const intoStrength = merged.sport === 'strength';
    const idOf = (i) => `${i.garmin?.category}/${i.garmin?.exercise}`;
    const have = new Set(merged.blocks.flatMap((b) => b.items.flatMap((i) => [i.ex, idOf(i)])));
    const left = [];
    const blockOf = (kind) => {
      let b = merged.blocks.find((x) => x.kind === kind);
      if (!b) {
        b = { kind, title: kind === 'warmup' ? 'Розминка' : 'Заминка', format: 'sequence', rounds: 1, transition: 0, rest: 0, items: [] };
        if (kind === 'warmup') merged.blocks.unshift(b); else merged.blocks.push(b);
      }
      return b;
    };
    for (const s of others) for (const b of s.blocks) for (const it0 of b.items) {
      let it = structuredClone(it0);
      if (intoStrength && it.catalog === 'yoga') {
        const twin = lib.exercises[it.ex]?.strength_twin;
        if (!twin) {
          if (!left.includes(it.name)) left.push(it.name);
          continue;
        }
        it = { ...it, garmin: { ...twin }, catalog: 'strength' };
      }
      if (have.has(it.ex) || have.has(idOf(it))) continue;
      have.add(it.ex).add(idOf(it));
      const cool = b.kind === 'cooldown' || it0.catalog === 'yoga' || COOL_PATTERNS.has(lib.exercises[it.ex]?.pattern);
      blockOf(cool ? 'cooldown' : 'warmup').items.push(it);
    }
    if (left.length) merged.merged_left = left;
  }
  const names = others.map((s) => s.title.split(' · ').slice(-1)[0].toLowerCase());
  merged.optional = !!main.optional && others.every((s) => s.optional);
  merged.merged_from = others.map((s) => s.key);
  merged.unmerge = [structuredClone(main), ...others.map((s) => structuredClone(s))];
  const leftNote = merged.merged_left ? ` Не ввійшло (у силовому тренуванні на годиннику такої пози немає): ${merged.merged_left.join(', ').toLowerCase()}.` : '';
  merged.note = [main.note, `Об'єднано: ${names.join(', ')} — ${cardio.length ? 'відрізки додано в кінці' : 'рухи в розминці, розтяжка в заминці'}.${leftNote}`].filter(Boolean).join(' ');
  orderByPosition(merged, lib);
  merged.minutes = sessionMinutes(merged, lib);
  return { session: merged, ids: others.map((s) => s.id) };
}

/** The sessions a merge was made of (mergeSessions' `unmerge`), or null. */
export function unmergeSession(s) {
  return Array.isArray(s?.unmerge) && s.unmerge.length > 1 ? structuredClone(s.unmerge) : null;
}

/**
 * «Маю N хв»: a strength session cut to about `target` minutes, in place, by rules that keep its
 * balance — every main block stays (all movements of the day), rounds go down one at a time from
 * the last circuit backward (down to 2, then to 1), the warm-up keeps its first 4 items and the
 * cool-down its first 2. Doses (reps, weights) stay. Returns { before, after, notes } or null.
 */
export function shortenSession(s, target, lib) {
  if (s.type !== 'strength' || !s.blocks?.length) return null;
  const before = sessionMinutes(s, lib);
  if (before <= target) return null;
  const notes = [];
  for (const b of s.blocks) {
    if (b.kind === 'warmup' && b.items.length > 4) { b.items = b.items.slice(0, 4); notes.push('розминка коротша'); }
    if (b.kind === 'cooldown' && b.items.length > 2) { b.items = b.items.slice(0, 2); notes.push('заминка коротша'); }
  }
  const main = s.blocks.filter((b) => b.kind === 'main');
  const cut = {};
  for (const floor of [2, 1]) {
    for (let guard = 0; guard < 40 && sessionMinutes(s, lib) > target; guard += 1) {
      const b = [...main].reverse().find((x) => (x.rounds ?? 1) > floor && (cut[x.title] ?? 0) <= Math.min(...main.filter((y) => (y.rounds ?? 1) > floor).map((y) => cut[y.title] ?? 0)));
      if (!b) break;
      b.rounds -= 1;
      cut[b.title] = (cut[b.title] ?? 0) + 1;
    }
  }
  for (const b of main) if (cut[b.title]) notes.push(`«${b.title}»: ${b.rounds} ${plural(b.rounds, 'коло', 'кола', 'кіл')} замість ${b.rounds + cut[b.title]}`);
  s.minutes = sessionMinutes(s, lib);
  if (s.minutes >= before) return null;
  return { before, after: s.minutes, notes };
}

/**
 * Muscle freshness now, by a rule simple enough to check by hand: every working set done in the
 * last 72 hours takes 8 % off its main muscle and 4 % off each helper, fading in a straight line
 * to nothing at 72 h. A set rated «Важко» counts 1.25×, «Легко» 0.75×. Sessions count as for the
 * records (done, or rated on their own in a partial one). Watch activities without a plan count
 * too, 15 minutes as one set: snowboard and skiing, cycling, running, rowing.
 * Returns [{ key, name, fresh (0–100), sources: [{ name, date, pct }] }] for lib.muscles.
 */
export const FRESH_RULE = { perSet: 8, helper: 0.5, hours: 72, hard: 1.25, easy: 0.75, minutesPerSet: 15 };
const ACTIVITY_MUSCLES = {
  snow: { quads: 1, glutes: 0.7, calves: 0.5, core: 0.4 },
  bike: { quads: 1, glutes: 0.6, calves: 0.4, hamstrings: 0.3 },
  run: { calves: 1, quads: 0.6, hamstrings: 0.5, glutes: 0.5 },
  row: { back: 1, quads: 0.6, hamstrings: 0.5, glutes: 0.5, biceps: 0.3 },
};
const SLOT_HOUR = { AM: 8, MID: 13, PM: 19 };
const hoursBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / 36e5;
export function muscleFreshness(history, lib, now, activities = []) {
  const R = FRESH_RULE;
  const nowIso = now.length === 10 ? `${now}T12:00` : now;
  const off = Object.fromEntries(Object.keys(lib.muscles).map((m) => [m, { pct: 0, sources: {} }]));
  const add = (muscle, pct, label, when) => {
    if (!off[muscle] || pct <= 0) return;
    off[muscle].pct += pct;
    const k = `${label}|${when.slice(0, 10)}`;
    off[muscle].sources[k] = (off[muscle].sources[k] ?? 0) + pct;
  };
  const fade = (when) => { const h = hoursBetween(when, nowIso); return h < 0 || h >= R.hours ? 0 : 1 - h / R.hours; };
  for (const { plan, log } of history) {
    for (const s of plan?.sessions ?? []) {
      if (s.test || !s.blocks || s.date < addDays(nowIso.slice(0, 10), -3) || s.date > nowIso.slice(0, 10)) continue;
      const r = log?.sessions?.[s.id];
      if (r?.status !== 'done' && r?.status !== 'partial') continue;
      const when = `${s.date}T${String(SLOT_HOUR[s.slot] ?? 18).padStart(2, '0')}:00`;
      const f = fade(when);
      if (!f) continue;
      for (const b of s.blocks) {
        if (b.kind !== 'main') continue;
        for (const it of b.items) {
          const ex = lib.exercises[it.ex];
          const own = r.items?.[it.ex];
          if (!ex?.muscles || it.open) continue;
          if (r.status === 'partial' && !own?.rating) continue;
          const sets = own?.sets_planned ? Math.min(own.sets_done ?? 0, b.rounds ?? 1) : (b.rounds ?? 1);
          const rating = own?.rating ?? r.difficulty;
          const k = rating === 'hard' ? R.hard : rating === 'easy' ? R.easy : 1;
          for (const m of ex.muscles.p) add(m, sets * R.perSet * k * f, s.title, when);
          for (const m of ex.muscles.s) add(m, sets * R.perSet * R.helper * k * f, s.title, when);
        }
      }
    }
  }
  const FAMILY_OF = { snow: ['resort_snowboarding', 'resort_skiing_snowboarding_ws', 'resort_skiing', 'backcountry_snowboarding', 'backcountry_skiing'],
    bike: ['cycling', 'road_biking', 'indoor_cycling', 'mountain_biking', 'gravel_cycling'], run: ['running', 'treadmill_running', 'trail_running', 'track_running'], row: ['indoor_rowing', 'rowing'] };
  const NAMES = { snow: 'Сноуборд', bike: 'Велосипед', run: 'Біг', row: 'Веслування' };
  for (const a of activities) {
    const fam = Object.keys(FAMILY_OF).find((k) => FAMILY_OF[k].includes(a.type));
    if (!fam || !a.date) continue;
    const when = `${a.date}T${a.time ?? '12:00'}`;
    const f = fade(when);
    if (!f) continue;
    const sets = (a.minutes ?? 0) / R.minutesPerSet;
    for (const [m, w] of Object.entries(ACTIVITY_MUSCLES[fam])) add(m, sets * R.perSet * w * f, NAMES[fam], when);
  }
  return Object.entries(off).map(([key, v]) => ({
    key, name: lib.muscles[key], fresh: Math.max(0, Math.round(100 - v.pct)),
    sources: Object.entries(v.sources).map(([k, pct]) => ({ name: k.split('|')[0], date: k.split('|')[1], pct: Math.round(pct) })).filter((x) => x.pct > 0).sort((a, b) => b.pct - a.pct),
  }));
}

/**
 * «Де болить» for today's session, in place. A sore joint (lib.injury_areas): every main exercise
 * that loads it is swapped for the safest one with the same or a related movement and the
 * equipment at hand (injurySwap), or left out when there is none. Sore muscles (crepatura): the
 * exercises whose main muscle is sore do 30 % fewer reps or seconds, weights unchanged.
 * Returns the list of notes, or null when nothing changed.
 */
export const SORE_RULE = { cut: 0.7 };
export function soreAdjust(s, { muscles = [], joints = [] }, lib, owned) {
  if (!s.blocks) return null;
  const notes = [];
  const injured = new Set(joints);
  const inSession = new Set(s.blocks.flatMap((b) => b.items.map((i) => i.ex)));
  for (const b of s.blocks) {
    if (b.kind !== 'main') continue;
    const keep = [];
    for (const it of b.items) {
      const ex = lib.exercises[it.ex];
      const hurts = (ex?.stress ?? []).filter((a) => injured.has(a));
      if (hurts.length) {
        const safe = injurySwap(it.ex, lib, owned, injured, inSession);
        const where = hurts.map((a) => (lib.injury_areas?.[a] ?? a).toLowerCase()).join(', ');
        if (!safe) { notes.push(`${ex.name} — прибрано (${where})`); continue; }
        const nx = lib.exercises[safe];
        const item = buildItem({ ex: safe, reps: it.reps, seconds: it.seconds }, lib);
        const clamp = (v) => Math.min(Math.max(v ?? nx.range[0], nx.range[0]), nx.range[1]);
        if (nx.unit === 'seconds') { item.seconds = clamp(item.seconds ?? it.seconds); delete item.reps; } else { item.reps = clamp(item.reps ?? it.reps); delete item.seconds; }
        if (nx.load !== 'bodyweight') item.kg = null;
        inSession.add(safe);
        notes.push(`${ex.name} → ${nx.name} (${where})`);
        keep.push(item);
        continue;
      }
      const sore = (ex?.muscles?.p ?? []).filter((m) => muscles.includes(m));
      if (sore.length) {
        if (it.unit === 'seconds') it.seconds = Math.max(5, Math.round((it.seconds * SORE_RULE.cut) / 5) * 5);
        else it.reps = Math.max(1, Math.round(it.reps * SORE_RULE.cut));
        it.sore = true;
        notes.push(`${ex.name}: ${it.unit === 'seconds' ? `${it.seconds} с` : `${it.reps} повт.`} (${sore.map((m) => (lib.muscles[m] ?? m).split(' (')[0].toLowerCase()).join(', ')} болять)`);
      }
      keep.push(it);
    }
    b.items = keep;
  }
  s.blocks = s.blocks.filter((b) => b.kind !== 'main' || b.items.length);
  if (!notes.length) return null;
  s.minutes = sessionMinutes(s, lib);
  return notes;
}

/**
 * The skill map: each branch is an ordered path of milestones (data/skills.json). A milestone is
 * reached when the best done result of its exercise (personalRecords().best) or of its benchmark
 * (testResults) meets the target. Along a branch: reached → «done», the first one not reached →
 * «current» (with progress when there is a value), the rest → «locked»; «soon» are exercises still
 * to come into the library. Returns branches with nodes and counts.
 */
export function skillMap(skills, best, tests) {
  return (skills?.branches ?? []).map((br) => {
    const raw = br.nodes.map((n) => {
      if (n.soon) return { ...n, state: 'soon', value: null };
      const vals = [];
      if (n.ex && best[n.ex]) vals.push({ v: best[n.ex].amount, date: best[n.ex].date, src: 'ex' });
      if (n.test) for (const t of tests[n.test] ?? []) vals.push({ v: t.value, date: t.date, src: 'test' });
      const top = vals.reduce((a, x) => (!a || x.v > a.v ? x : a), null);
      const progress = top != null && n.target > 0 ? Math.max(0, Math.min(1, top.v / n.target)) : null;
      return { ...n, reached: top != null && top.v >= n.target, value: top?.v ?? null, date: top?.date ?? null, src: top?.src ?? null, progress };
    });
    // A milestone further along the path implies the ones before it (moved on without going back).
    const lastReached = raw.reduce((a, n, i) => (n.reached ? i : a), -1);
    let current = false;
    const nodes = raw.map((n, i) => {
      if (n.state === 'soon') return n;
      const done = n.reached || i < lastReached;
      const state = done ? 'done' : current ? 'locked' : 'current';
      if (!done) current = true;
      const { reached, ...rest } = n;
      return { ...rest, state, implied: done && !reached };
    });
    const real = nodes.filter((n) => n.state !== 'soon');
    return { ...br, nodes, done: real.filter((n) => n.state === 'done').length, total: real.length, current: nodes.find((n) => n.state === 'current') ?? null };
  });
}

// ----------------------------------------------------------- history view --
/** Every main-block prescription in the given plans, newest first. */
/**
 * A benchmark result as typed: «3:20», «3.20» or «3,20» for a time (minutes and seconds; plain
 * whole seconds from 30 up), a whole number otherwise (cm may be signed). { value } or { error }:
 * 30.12 «4,4» for a 500 m row was kept as 4.4 seconds.
 */
export function parseTestResult(raw, metric) {
  const t = String(raw ?? '').trim().replace('−', '-').replace(/\s+/g, '');
  if (!t) return { value: null };
  if (metric === 'time') {
    const m = t.match(/^(\d{1,2})[:.,](\d{2})$/);
    if (m) {
      const sec = Number(m[2]);
      return sec < 60 ? { value: Number(m[1]) * 60 + sec } : { error: 'Секунд має бути менше 60: наприклад 3:20.' };
    }
    if (/^\d+$/.test(t) && Number(t) >= 30) return { value: Number(t) };
    return { error: 'Час — хвилини й секунди: наприклад 3:20.' };
  }
  const v = Number(t.replace(',', '.'));
  if (!Number.isFinite(v)) return { error: 'Тут потрібне число.' };
  if (metric !== 'cm' && v < 0) return { error: 'Не може бути менше нуля.' };
  return { value: Math.round(v) };
}

/**
 * Benchmark results from the journal: { exId: [{ date, value, metric, better, label }] }, oldest
 * first. A result is items[ex].result of a test session (seconds for «time»).
 */
export function testResults(history) {
  const out = {};
  for (const { plan, log } of history) {
    for (const s of plan?.sessions ?? []) {
      if (!s.test) continue;
      const r = log?.sessions?.[s.id];
      if (!r || r.status === 'skipped') continue;
      for (const b of s.blocks ?? []) for (const it of b.items) {
        const v = r.items?.[it.ex]?.result;
        if (it.test && v != null && Number.isFinite(Number(v))) (out[it.ex] ??= []).push({ date: s.date, value: Number(v), ...it.test });
      }
    }
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => (a.date < b.date ? -1 : 1));
  return out;
}

/**
 * Personal records, oldest first, from what was actually done: a main-block exercise of a session
 * marked «Виконано» (and not left out according to the watch), or rated on its own in a «Частково»
 * session with all its sets, counts with its planned dose and the journal weight. Rules:
 *   - the first time an exercise is done sets the baseline — no record;
 *   - reps (bodyweight) or seconds (holds) above the best so far → record;
 *   - with a weight: heavier than ever, or the same top weight for more reps → record;
 *   - a harder variation done for the first time after its easier one → «новий щабель»;
 *   - a benchmark result better than every earlier one → test record.
 * Returns { list: [{ date, sessionId, ex, kind, value, prev, unit, text }], best: { exId: {...} } }.
 */
// Stretches, mobility, warm-ups, balance poses and steady cardio: longer is not a record.
const NO_RECORD = new Set(['warmup', 'stretch', 'mobility', 'flex_hip', 'flex_ham', 'flex_spine', 'balance', 'run', 'row_cardio', 'acro']);
export function personalRecords(history, lib) {
  const done = [];
  for (const { plan, log } of history) {
    for (const s of plan?.sessions ?? []) {
      if (s.test || !s.blocks) continue;
      const r = log?.sessions?.[s.id];
      // A partial session counts the exercises rated on their own (the rest were left out).
      if (r?.status !== 'done' && r?.status !== 'partial') continue;
      const seen = new Set();
      for (const b of s.blocks) {
        if (b.kind !== 'main') continue;
        for (const it of b.items) {
          if (it.open || seen.has(it.ex) || !lib.exercises[it.ex] || NO_RECORD.has(lib.exercises[it.ex].pattern) || lib.exercises[it.ex].catalog !== 'strength') continue;
          const ev = evidence({ ex: it.ex, result: r });
          const own = r.items?.[it.ex];
          const full = own?.sets_planned ? own.sets_done >= own.sets_planned : true;
          if (ev.status === 'skipped' || (r.status === 'partial' && !(own?.rating && full))) continue;
          seen.add(it.ex);
          done.push({ date: s.date, sessionId: s.id, it, kg: ev.kg ?? it.kg ?? null });
        }
      }
    }
  }
  done.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const best = {}, list = [], everDone = new Set();
  const num = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  for (const d of done) {
    const ex = lib.exercises[d.it.ex];
    const side = ex.sides ? (ex.alternate ? ' на кожну сторону, по черзі' : ' на кожну сторону') : '';
    const amount = ex.unit === 'seconds' ? d.it.seconds : d.it.reps;
    if (amount == null) continue;
    const unit = ex.unit === 'seconds' ? 'с' : 'повт.';
    const cur = best[d.it.ex];
    const base = { date: d.date, sessionId: d.sessionId, ex: d.it.ex, name: ex.name };
    if (!cur) {
      if (ex.prev && everDone.has(ex.prev)) {
        list.push({ ...base, kind: 'variation', value: amount, prev: null, unit, text: `Новий щабель: ${ex.name.toLowerCase()} замість «${lib.exercises[ex.prev].name.toLowerCase()}»` });
      }
      best[d.it.ex] = { amount, kg: d.kg, date: d.date, first: { amount, kg: d.kg, date: d.date } };
      everDone.add(d.it.ex);
      continue;
    }
    if (ex.load !== 'bodyweight' && d.kg != null) {
      const top = cur.kg ?? 0;
      const kgOf = (v) => `${ex.load === 'each_dumbbell' ? 'по ' : ''}${num(v)} кг`;
      if (d.kg > top + 1e-9) {
        list.push({ ...base, kind: 'kg', value: d.kg, prev: cur.kg, unit: 'кг', amount, text: `${kgOf(d.kg)} × ${amount}${ex.unit === 'seconds' ? ' с' : ''}${side} (було ${cur.kg == null ? '—' : kgOf(cur.kg)})` });
        best[d.it.ex] = { ...cur, amount, kg: d.kg, date: d.date };
      } else if (Math.abs(d.kg - top) < 1e-9 && amount > cur.amount) {
        list.push({ ...base, kind: 'set', value: amount, prev: cur.amount, unit, kg: d.kg, text: `${kgOf(d.kg)} × ${amount}${ex.unit === 'seconds' ? ' с' : ''}${side} (було × ${cur.amount})` });
        best[d.it.ex] = { ...cur, amount, kg: d.kg, date: d.date };
      }
      continue;
    }
    if (amount > cur.amount) {
      list.push({ ...base, kind: ex.unit === 'seconds' ? 'seconds' : 'reps', value: amount, prev: cur.amount, unit, text: ex.unit === 'seconds' ? `${amount} с${side} (було ${cur.amount} с)` : `${amount} ${plural(amount, 'повторення', 'повторення', 'повторень')} у підході${side} (було ${cur.amount})` });
      best[d.it.ex] = { ...cur, amount, date: d.date };
    }
  }
  // Benchmarks: a result better than every earlier one.
  for (const [exId, results] of Object.entries(testResults(history))) {
    let top = null;
    for (const t of results) {
      const better = top == null ? false : t.better === 'less' ? t.value < top.value : t.value > top.value;
      if (better) {
        const fmtV = (v) => (t.metric === 'time' ? `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}` : `${t.signed && v > 0 ? '+' : ''}${num(v)}${t.metric === 'cm' ? ' см' : t.metric === 'seconds' ? ' с' : ''}`);
        list.push({ date: t.date, sessionId: null, ex: exId, name: lib.exercises[exId]?.name ?? t.label, kind: 'test', value: t.value, prev: top.value, unit: t.metric, text: `Контрольний тест · ${t.label ?? lib.exercises[exId]?.name}: ${fmtV(t.value)} (було ${fmtV(top.value)})` });
      }
      if (top == null || (t.better === 'less' ? t.value < top.value : t.value > top.value)) top = t;
    }
  }
  list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { list, best };
}

export function prescriptions(history) {
  const out = [];
  for (const { plan, log } of history) {
    for (const s of plan.sessions) {
      if (s.test) continue; // benchmark sessions are measurements, not doses to progress from
      const result = log?.sessions?.[s.id] ?? null;
      if (s.type === 'cardio') {
        out.push({ kind: 'cardio', key: s.key, session: s, result, block: plan.block, date: s.date });
        continue;
      }
      if (!s.blocks) continue;
      for (const b of s.blocks) {
        if (b.kind !== 'main') continue;
        for (const item of b.items) {
          out.push({ kind: 'item', ex: item.ex, item, blockRounds: b.rounds, session: s, result, block: plan.block, date: s.date });
        }
      }
    }
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** The rating that applies to one exercise in one logged session. */
/** Journal words for a sore or tired ankle, Achilles, shin or knee — what running loads most. */
export const SORE = /гомілкостоп|голеностоп|щиколот|ахіл|гомілк|колін|ankle|achill|shin|knee/i;

export function evidence(p) {
  const r = p.result;
  if (!r) return { status: null, rating: null };
  const own = r.items?.[p.ex ?? '']?.rating ?? null;
  // The watch shows fewer than half of the planned sets done: this exercise was left out, not done.
  const it = r.items?.[p.ex ?? ''];
  const missed = it?.sets_planned && it.sets_done != null && it.sets_done / it.sets_planned < 0.5;
  return {
    status: missed ? 'skipped' : r.status,
    rating: r.status === 'skipped' || missed ? null : own ?? r.difficulty ?? null,
    sets: it?.sets_planned ? { done: it.sets_done, planned: it.sets_planned } : null,
    kg: r.items?.[p.ex ?? '']?.kg ?? null,
    minutes: r.minutes ?? null,
    note: r.note ?? null,
    source: own ? 'вправа' : r.difficulty ? 'заняття' : null,
  };
}

export function summarizeWeek(plan, log, lib, today) {
  const sessions = plan.sessions.map((s) => {
    const r = log?.sessions?.[s.id] ?? null;
    const state = r?.status ?? (s.date > today ? 'upcoming' : 'unmarked');
    return { s, r, state, minutes: sessionMinutes(s, lib) };
  });
  const required = sessions.filter((x) => !x.s.optional);
  const count = (state) => required.filter((x) => x.state === state).length;
  const done = count('done'), partial = count('partial'), skipped = count('skipped');
  const unmarked = count('unmarked'), upcoming = count('upcoming');
  const marked = done + partial + skipped;
  const completion = required.length ? Math.round(((done + 0.5 * partial) / required.length) * 100) : 0;
  const hard = sessions.filter((x) => x.r && x.r.status !== 'skipped' && x.r.difficulty === 'hard').length;
  const byType = {};
  for (const x of sessions) {
    const t = x.s.type;
    byType[t] ??= { planned: 0, actual: 0 };
    if (!x.s.optional) byType[t].planned += x.minutes;
    if (x.r && x.r.status !== 'skipped') {
      const actual = x.r.minutes ?? (x.r.status === 'partial' ? Math.round(x.minutes / 2) : x.minutes);
      byType[t].actual += actual;
    }
  }
  const optionalDone = sessions.filter((x) => x.s.optional && x.r?.status === 'done').length;
  const notes = sessions.filter((x) => x.r?.note).map((x) => ({ date: x.s.date, title: x.s.title, note: x.r.note }));
  return { sessions, required: required.length, done, partial, skipped, unmarked, upcoming, marked, completion, hard, byType, optionalDone, notes };
}

/**
 * Whole-week guard. Progression needs evidence: at least 60 % completion and
 * not more than one session rated "hard". Otherwise doses are held, except
 * exercises rated «Легко», which still get +1 step (see progressExercise).
 */
export function weekMode(summary) {
  if (!summary) return { mode: 'new', reason: 'Попереднього тижня в журналі немає.' };
  if (summary.marked === 0) return { mode: 'hold', reason: 'Попередній тиждень не відмічено — без даних дозування не змінюється.' };
  if (summary.completion < 60) return { mode: 'hold', reason: `Виконано ${summary.completion} % занять тижня (потрібно ≥ 60 %) — повторюємо дозування; вправи з оцінкою «Легко» — +1 крок.` };
  if (summary.hard >= 2) return { mode: 'hold', reason: `${summary.hard} заняття з оцінкою «Важко» — даємо тілу адаптуватися; вправи з оцінкою «Легко» — +1 крок.` };
  return { mode: 'progress', reason: `Виконано ${summary.completion} %, «Важко» — ${summary.hard}. Можна прогресувати.` };
}

// ------------------------------------------------------------ progression --
/** Dumbbells that exist in the gym, lightest first. */
export function dumbbellWeights(lib) {
  const d = lib.dumbbell ?? {};
  if (d.weights?.length) return [...d.weights].sort((a, b) => a - b);
  const out = [];
  for (let w = d.min_kg; w <= (d.max_kg ?? 40) + 1e-9; w += d.step_kg) out.push(Math.round(w * 100) / 100);
  return out;
}
/** The next heavier (dir > 0) or lighter dumbbell; stays put at either end of the rack. */
export function nextDumbbell(kg, lib, dir = 1) {
  const ws = dumbbellWeights(lib);
  if (dir > 0) return ws.find((w) => w > kg + 1e-9) ?? ws.at(-1);
  return [...ws].reverse().find((w) => w < kg - 1e-9) ?? ws[0];
}
const isDumbbell = (ex) => ex.load === 'one_dumbbell' || ex.load === 'each_dumbbell';
/** Loads that come in fixed weights (dumbbells, kettlebells, sandbags, balls): step along what exists. */
const RACK_WORDS = { dumbbell: { next: 'наступна гантель', lighter: 'легша гантель' } };
function rackOf(ex, lib) {
  if (isDumbbell(ex)) return { weights: dumbbellWeights(lib), ...RACK_WORDS.dumbbell };
  const r = lib.racks?.[ex.load];
  return r?.weights?.length ? { ...r, weights: [...r.weights].sort((a, b) => a - b) } : null;
}
function stepRack(kg, rack, dir) {
  if (dir > 0) return rack.weights.find((w) => w > kg + 1e-9) ?? kg;
  return [...rack.weights].reverse().find((w) => w < kg - 1e-9) ?? kg;
}
const kgText = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

function clampKg(kg, ex, lib) {
  if (kg == null) return kg;
  if (ex.load === 'one_dumbbell' || ex.load === 'each_dumbbell') return Math.max(lib.dumbbell.min_kg, kg);
  return Math.max(0, kg);
}

/**
 * One exercise, one decision. Returns { dose, why, ex } where `dose` holds
 * reps/seconds/kg and `ex` may switch to the harder variation.
 * Rules (shown to the user in Settings → Rules):
 *   easy  → with a weight: the next weight now, same reps; without: +2 steps.
 *   right → +1 step; hard → hold; hard twice → −1 step.
 *   Over the top of the range: +load step (weights) or the next variation.
 *   Partial/skipped/unknown → hold. The weekly guard holds everything except
 *   «Легко», which still gets +1 step (no weight jump).
 *   `raised`: the user already took a heavier weight than planned; it becomes
 *   the base and «Легко» adds reps instead of another weight jump.
 */
export function progressExercise({ exId, dose, lib, ev, hardStreak, mode, raised = false }) {
  const ex = lib.exercises[exId];
  const key = ex.unit === 'seconds' ? 'seconds' : 'reps';
  const unitWord = ex.unit === 'seconds' ? 'с' : 'повт';
  const next = { ...dose };
  // The first days after an illness or a trip: the same weights and reps; only «Важко» still counts.
  if (mode === 'return' && ev.rating !== 'hard') return { ex: exId, dose: next, why: null };
  const held = mode === 'hold';
  if (held && !(ev.rating === 'easy' && ev.status !== 'skipped')) return { ex: exId, dose: next, why: null };
  if (!ev.rating || ev.status === 'skipped') {
    return { ex: exId, dose: next, why: ev.status === 'skipped' ? 'Пропущено — без змін.' : 'Немає оцінки — без змін.' };
  }
  if (ev.status === 'partial' && ev.rating !== 'easy') {
    return { ex: exId, dose: next, why: 'Заняття виконано частково — без змін.' };
  }
  if (ev.rating === 'hard') {
    if (hardStreak >= 2) {
      if (next[key] - ex.step >= ex.range[0]) {
        next[key] -= ex.step;
        return { ex: exId, dose: next, why: `Двічі поспіль «Важко» — −${ex.step} ${unitWord}.` };
      }
      const rack = rackOf(ex, lib);
      if (next.kg != null && rack && stepRack(next.kg, rack, -1) < next.kg) {
        const lighter = stepRack(next.kg, rack, -1);
        const delta = next.kg - lighter;
        next.kg = lighter;
        return { ex: exId, dose: next, why: `Двічі поспіль «Важко» — ${rack.lighter}, −${kgText(delta)} кг.` };
      }
      if (next.kg != null && ex.load_step && !rack && next.kg - ex.load_step >= 0) {
        next.kg = next.kg - ex.load_step;
        return { ex: exId, dose: next, why: `Двічі поспіль «Важко» — вага −${String(ex.load_step).replace('.', ',')} кг.` };
      }
      return { ex: exId, dose: next, why: 'Двічі поспіль «Важко», але це вже мінімум — заміни вправу на легшу.' };
    }
    return { ex: exId, dose: next, why: '«Важко» — тримаємо те саме дозування.' };
  }
  const label = held ? '«Легко» (попри запобіжник тижня)' : ev.rating === 'easy' ? '«Легко»' : '«Посильно»';
  // «Легко» with a weight: the weight is what is too light, so it goes up now and the reps stay.
  const rack = rackOf(ex, lib);
  if (ev.rating === 'easy' && !held && !raised && next.kg != null && (ex.load_step || rack)) {
    const before = next.kg;
    const heavier = rack ? stepRack(before, rack, 1) : clampKg(before + ex.load_step, ex, lib);
    if (heavier > before + 1e-9) {
      next.kg = heavier;
      if (next[key] != null && next[key] < ex.range[0]) next[key] = ex.range[0];
      return { ex: exId, dose: next, why: `«Легко» — одразу ${rack ? rack.next : 'більша вага'}, +${kgText(heavier - before)} кг, повторення ті самі.` };
    }
  }
  const steps = held ? 1 : ev.rating === 'easy' ? 2 : 1;
  const target = next[key] + steps * ex.step;
  if (target <= ex.range[1]) {
    next[key] = target;
    return { ex: exId, dose: next, why: `${label} — +${steps * ex.step} ${unitWord}.` };
  }
  if (held) {
    if (next[key] < ex.range[1]) { next[key] = ex.range[1]; return { ex: exId, dose: next, why: `${label} — до верхньої межі ${ex.range[1]} ${unitWord}.` }; }
    return { ex: exId, dose: next, why: `${label}, але це верхня межа — вага й варіант зміняться наступного тижня.` };
  }
  if (next.kg != null && ex.load_step) {
    const before = next.kg;
    next.kg = rack ? stepRack(before, rack, 1) : clampKg(before + ex.load_step, ex, lib);
    if (next.kg > before) {
      next[key] = ex.range[0];
      return { ex: exId, dose: next, why: `${label} і досягнуто верхньої межі ${ex.range[1]} — ${rack ? rack.next + ', ' : 'вага '}+${kgText(next.kg - before)} кг, повторення з ${ex.range[0]}.` };
    }
  }
  if (ex.next) {
    const harder = lib.exercises[ex.next];
    const d = { ...next };
    delete d.reps; delete d.seconds;
    d[harder.unit === 'seconds' ? 'seconds' : 'reps'] = harder.range[0];
    return { ex: ex.next, dose: d, why: `${label} на верхній межі — перехід до складнішого варіанта «${harder.name}».` };
  }
  if (next[key] < ex.range[1]) {
    next[key] = ex.range[1];
    return { ex: exId, dose: next, why: `${label} — до верхньої межі ${ex.range[1]} ${unitWord}.` };
  }
  return { ex: exId, dose: next, why: `${label}, але це верхня межа — далі обери складнішу вправу у «Замінити».` };
}

function hardStreakFor(list) {
  let n = 0;
  for (const p of list) {
    const ev = evidence(p);
    if (!ev.rating) continue;
    if (ev.rating === 'hard') n += 1;
    else break;
  }
  return n;
}

/**
 * A template item marked `min: true` is a floor for a carried dose: a lighter
 * weight rises to the template's weight and reps; without a weight, fewer reps
 * or seconds rise to the template's. A heavier carried weight is left alone.
 * Returns true when it changed the item.
 */
export function raiseToMin(item, tpl, ex) {
  const key = ex.unit === 'seconds' ? 'seconds' : 'reps';
  if (tpl.kg != null && item.kg != null && item.kg !== undefined) {
    if (item.kg < tpl.kg - 1e-9) { item.kg = tpl.kg; item[key] = tpl[key] ?? item[key]; return true; }
    if (item.kg > tpl.kg + 1e-9) return false;
  }
  if (tpl[key] != null && (item[key] ?? 0) < tpl[key]) { item[key] = tpl[key]; return true; }
  return false;
}

function doseOf(item) {
  const d = {};
  if (item.reps != null) d.reps = item.reps;
  if (item.seconds != null) d.seconds = item.seconds;
  if (item.kg !== undefined) d.kg = item.kg;
  return d;
}

function describeDose(item) {
  return doseLine(item);
}

/**
 * Generate one week from a block template and history.
 *   history: [{plan, log}] of earlier weeks (any order).
 *   profile.swaps: {fromEx: toEx} chosen by the user.
 *   Template days and items may carry `alt`: used when the profile lacks their equipment.
 * Returns { plan, changes, mode }.
 */
const SLOT_ORDER = { AM: 0, MID: 1, PM: 2 };
// Shadow boxing needs no machine: it stays on home days.
const GYM_CARDIO = new Set(['elliptical', 'treadmill', 'rower', 'treadmill_walk', 'bag', 'mix']);

/**
 * Trips and breaks (profile.away): [{ from, to, mode: 'home' | 'resort' | 'sick', from_slot?, equipment? }].
 * The period starts at `from_slot` of its first day (e.g. 'PM': the gym is there until the evening).
 * 'sick': no training at all on those days; the first RETURN_DAYS after it are lighter.
 */
export const RETURN_DAYS = 4;
export function awayAt(profile, date, slot = 'AM') {
  for (const a of profile?.away ?? []) {
    if (!a?.from || !a?.to || date < a.from || date > a.to) continue;
    if (date === a.from && a.from_slot && (SLOT_ORDER[slot] ?? 0) < (SLOT_ORDER[a.from_slot] ?? 0)) continue;
    return a;
  }
  return null;
}

/**
 * Does a template day need the gym? Main work with equipment outside the period's kit, or a gym cardio
 * machine. Warm-ups, cool-downs and stretching days go anywhere: their kit items are swapped one by one.
 */
function needsGym(day, lib, pools, have) {
  if (day.type === 'cardio') return GYM_CARDIO.has(day.activity);
  if (day.type !== 'strength') return false;
  const ids = (day.blocks ?? []).filter((b) => (b.kind ?? 'main') === 'main')
    .flatMap((b) => b.items.flatMap((it) => (it.pool ? (pools?.[it.pool] ?? []).map((e) => (typeof e === 'string' ? e : e.ex)) : [it.ex])));
  return ids.some((id) => (lib.exercises[id]?.equipment ?? []).some((e) => !have.has(e)));
}

export function generateWeek({ block, lib, meta, week, history, profile = {}, recovery = null, from = null }) {
  const start = weekStartForCycleWeek(meta, week);
  const all = prescriptions(history.filter((h) => h.plan.week < week));
  // Latest benchmark per exercise with the share of the maximum that becomes the working dose.
  const shares = Object.fromEntries((block.tests?.items ?? []).filter((t) => t.calibrate).map((t) => [t.ex, t.calibrate]));
  const calibrations = Object.fromEntries(Object.entries(testResults(history.filter((h) => h.plan.week < week)))
    .filter(([ex]) => shares[ex]).map(([ex, list]) => [ex, { ...list.at(-1), share: shares[ex] }]));
  const previous = history.find((h) => h.plan.week === week - 1);
  const prevSummary = previous ? summarizeWeek(previous.plan, previous.log, lib, addDays(start, -1)) : null;
  let guard = weekMode(prevSummary);
  // Watch data: a week of poor recovery (resting HR, HRV, sleep) holds progression too.
  if (recovery?.hold && guard.mode === 'progress') guard = { mode: 'hold', reason: recovery.reason };
  const swaps = profile.swaps ?? {};
  // After an illness (4 days) or a resort trip (3 days) the first days back are lighter: a round less
  // in strength, a shorter cardio, no records,
  // and the same weights and reps as last time (no step up even after «Легко»).
  const RETURN_TEXT = {
    sick: 'Перші дні після хвороби: легше, ніж звичайно, без рекордів. Незвично високий пульс, важке дихання чи біль у грудях — зупинись.',
    resort: 'Перші дні після курорту: ноги натреновані катанням, але втомлені — на коло менше, без рекордів.',
  };
  const ends = (profile.away ?? []).filter((a) => RETURN_TEXT[a.mode] && a.to).map((a) => ({ to: a.to, mode: a.mode, days: a.mode === 'sick' ? RETURN_DAYS : 3 }));
  const returning = (date) => ends.find((e) => date > e.to && date <= addDays(e.to, e.days));
  const changes = [];
  const sessions = [];
  const weekInBlock = Math.max(0, week - (block.weeks?.[0] ?? week));
  const injured = new Set(profile.injuries ?? []);
  const fromPool = poolPicker(block, weekInBlock);

  // The block's days, then the days of a resort trip (they replace everything on those dates).
  const planned = block.days.map((tpl) => ({ tpl, date: addDays(start, tpl.dow - 1) }));
  const awayNotes = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(start, i);
    if (awayAt(profile, date)?.mode !== 'resort') continue;
    for (const t of block.away?.resort ?? []) if (t.daily || t.dows?.includes(i + 1)) planned.push({ tpl: { ...t, dow: i + 1 }, date, resort: true });
  }
  const resortStarts = (profile.away ?? []).filter((a) => a.mode === 'resort').map((a) => a.from);

  const gone = new Map();
  for (const { tpl, date, resort } of planned) {
    // Equipment owned minus what is temporarily unavailable on this day (profile.unavailable); a session
    // in another place (tpl.place) has only that place's equipment.
    let ownedDay = ownedOn(profile, lib, date, tpl.place ?? null);
    // A session that needs equipment the profile does not have (e.g. the treadmill) uses its stated alternative.
    // Missing equipment: the first alternative whose own equipment is here (the last one is the fallback).
    const alts = [].concat(tpl.alt ?? []);
    const usable = (x) => (x.requires ?? []).every((e) => ownedDay.has(e));
    const altOk = alts.find(usable) ?? alts.at(-1);
    let day = altOk && (tpl.requires ?? []).some((e) => !ownedDay.has(e)) ? { ...tpl, requires: undefined, ...altOk } : tpl;
    // Running loads knees and ankles, rowing the lower back and the bent knee (the catch): with those
    // flagged, the first alternative that spares them; with none, the usual one (gentler than the day).
    const dayStress = SPORT_STRESS[tpl.sport] ?? [];
    const hurtsOf = (d) => (SPORT_STRESS[d.sport] ?? []).filter((a) => injured.has(a));
    const dayHurts = hurtsOf(day);
    let gentler = null;
    if (dayHurts.length && altOk) {
      const safe = alts.find((x) => usable(x) && !hurtsOf({ ...tpl, ...x }).length) ?? (day === tpl ? altOk : null);
      if (safe) {
        const was = day;
        day = { ...tpl, requires: undefined, ...safe };
        gentler = { session: day.title, name: was.title, from: was.title, to: day.title, why: `Обмеження (${areaNames(lib, dayHurts)}): ${was.title.toLowerCase()} замінено щадним кардіо.` };
      }
    }
    let away = resort ? null : awayAt(profile, date, day.slot);
    if (away?.mode === 'resort') { awayNotes.push({ title: day.title, date, what: 'resort' }); continue; }
    if (away?.mode === 'sick') { awayNotes.push({ title: day.title, date, what: 'sick' }); continue; }
    // The day before a resort trip stays light: no strength and no intervals.
    if (!resort && resortStarts.includes(addDays(date, 1)) && !day.optional
      && (day.type === 'strength' || day.phases?.some((p) => p.repeat != null))) {
      awayNotes.push({ title: day.title, date, what: 'taper' }); continue;
    }
    // Only a day that takes place says it was made gentler (not one the resort or an illness took).
    if (gentler) changes.push(gentler);
    // Away from the gym nothing is assumed at hand: only the kit the period names (profile.away[].equipment).
    const period = away;
    const have = new Set(away?.equipment ?? []);
    let note = null;
    if (away && day.place && needsGym(day, lib, block.pools, have)) {
      // A session in another place (the bars) is not there while away: the day's own session covers it.
      awayNotes.push({ title: day.title, date, what: 'dropped' });
      continue;
    }
    if (away && needsGym(day, lib, block.pools, have)) {
      const firstDay = date === away.from && away.from_slot;
      if (firstDay && day.type !== 'cardio') {
        // The gym is there until the period starts: do it in the morning that day (or the slot the period names).
        const earlier = away.earlier_slot ?? 'AM';
        day = { ...day, slot: earlier };
        note = `Зал доступний лише до вечора — це заняття ${earlier === 'AM' ? 'вранці' : 'в обід'}.`;
        awayNotes.push({ title: day.title, date, what: 'earlier', slot: earlier });
        away = null;
      } else if (day.type !== 'cardio') {
        const home = block.away?.home_strength;
        if (!home) { awayNotes.push({ title: day.title, date, what: 'dropped' }); continue; }
        awayNotes.push({ title: day.title, date, what: 'home', to: home.title });
        day = { ...home, dow: day.dow, slot: day.slot, key: `H${day.key}` };
      }
    } else away = null;
    // A home period or the resort: every session then has only the period's kit (the session moved to the
    // gym before the period starts keeps the gym).
    const kit = resort ? awayAt(profile, date) : note ? null : period;
    if (kit) ownedDay = new Set(kit.equipment ?? []);
    const base = {
      id: `${date}-${day.key}`, date, slot: day.slot, key: day.key, type: day.type, sport: day.sport,
      title: day.title, optional: !!day.optional, ...(note ? { note } : {}), ...(day.place && !kit ? { place: day.place } : {}),
    };
    // Gym cardio while away: the run goes outdoors with its own progression, the rest becomes a brisk walk.
    const cardioOut = (phases) => {
      if (!away || day.type !== 'cardio') return { ...base, activity: day.activity, phases };
      if (day.sport === 'running' && !dayStress.some((a) => injured.has(a))) {
        awayNotes.push({ title: day.title, date, what: 'outdoor', to: 'Біг із ходьбою надворі' });
        return { ...base, title: 'Біг із ходьбою надворі', activity: 'outdoor', phases,
          description: 'Надворі: профіль «Біг» на Fenix 7 → меню → «Тренування». Рівна поверхня, розмовний темп, короткі кроки.' };
      }
      const minutes = sessionMinutes({ type: 'cardio', phases }, lib);
      awayNotes.push({ title: day.title, date, what: 'outdoor', to: 'Швидка ходьба надворі' });
      return { ...base, id: `${date}-W${day.key}`, key: `W${day.key}`, sport: 'walking', title: 'Швидка ходьба надворі', activity: 'outdoor',
        phases: [{ phase: 'steady', minutes, text: `Швидка ходьба в розмовному темпі: дихання прискорене, але можеш говорити. ${injured.has('knee') ? 'По рівному або вгору; з гірок — повільно, поки болить коліно.' : 'Пагорби — плюс.'}` }],
        description: 'Надворі: профіль «Ходьба» на Fenix 7 → меню → «Тренування». Рівний швидкий крок.' };
    };
    if (day.type === 'native') {
      sessions.push({ ...base, native: day.native, fold: day.fold ?? null });
      continue;
    }
    if (day.type === 'cardio') {
      const pick = (v) => (Array.isArray(v) ? v[waveIndex(weekInBlock, v.length)] : v);
      const ramped = day.phases.some((p) => Array.isArray(p.minutes) || Array.isArray(p.repeat));
      // Minutes, repeats and the texts may change week by week (the incline of a treadmill walk, say).
      const phases = day.phases.map((p) => ({ ...p, ...Object.fromEntries(['minutes', 'repeat', 'text', 'on_text', 'off_text'].filter((k) => p[k] !== undefined).map((k) => [k, pick(p[k])])) }));
      const last = all.find((p) => p.kind === 'cardio' && p.key === day.key && p.block === block.id);
      const steady = phases.find((p) => p.progress);
      if (ramped) {
        // Planned wave from the block; it only stops growing when the last
        // session of this kind was not done fully or felt hard.
        if (last) {
          const ev = evidence(last);
          // Running: tendons and ankles adapt slower than the heart, so the run grows by at most two
          // repeats at a time, and a sore ankle, shin or knee in the journal steps it back by two.
          const run = day.sport === 'running' ? phases.find((p) => p.repeat != null) : null;
          const lastRun = run ? last.session.phases.find((p) => p.repeat != null) : null;
          if (run && lastRun && SORE.test(ev.note ?? '')) {
            run.repeat = Math.max(4, lastRun.repeat - 2);
            changes.push({ session: day.title, name: day.title, from: `${lastRun.repeat} відрізків`, to: `${run.repeat} відрізків`,
              why: 'У журналі — втома чи біль гомілкостопа, гомілки або коліна. Бігу на 2 відрізки менше, поки нога не звикне.' });
            sessions.push(cardioOut(phases));
            continue;
          }
          if (run && lastRun && run.repeat > lastRun.repeat + 2) run.repeat = lastRun.repeat + 2;
          const prevTotal = sessionMinutes(ownPhases(last.session), lib);
          const newTotal = sessionMinutes({ type: 'cardio', phases }, lib);
          const ok = guard.mode !== 'hold' && ev.status === 'done' && ev.rating && ev.rating !== 'hard'
            && !(ev.minutes != null && ev.minutes < prevTotal - 1);
          if (newTotal > prevTotal && !ok) {
            ownPhases(last.session).phases.forEach((lp, i) => { if (phases[i]) { if (lp.minutes !== undefined) phases[i].minutes = lp.minutes; if (lp.repeat !== undefined) phases[i].repeat = lp.repeat; } });
            changes.push({ session: day.title, name: day.title, from: `${prevTotal} хв`, to: `${prevTotal} хв`, why: 'Минулого разу не повністю, без оцінки або «Важко» — хвилю не підвищуємо.' });
          } else if (newTotal !== prevTotal) {
            changes.push({ session: day.title, name: day.title, from: `${prevTotal} хв`, to: `${newTotal} хв`, why: newTotal > prevTotal ? 'Хвиля блоку: більше хвилин, бо минулого разу виконано повністю.' : 'Хвиля блоку: розвантажувальний тиждень.' });
          }
        }
        sessions.push(cardioOut(phases));
        continue;
      }
      if (last && steady) {
        const prevSteady = last.session.phases.find((p) => p.progress);
        steady.minutes = prevSteady.minutes;
        const ev = evidence(last);
        const plannedTotal = sessionMinutes(ownPhases(last.session), lib);
        let add = 0, why;
        if (guard.mode === 'hold') why = null;
        else if (!ev.rating || ev.status !== 'done') why = 'Немає повного виконання з оцінкою — без змін.';
        else if (ev.minutes != null && ev.minutes < plannedTotal - 1) why = `Фактично ${ev.minutes} хв із ${plannedTotal} — без змін.`;
        else if (ev.rating === 'easy') { add = 3; why = '«Легко» — +3 хв рівного темпу.'; }
        else if (ev.rating === 'right') { add = 2; why = '«Посильно» — +2 хв рівного темпу.'; }
        else why = '«Важко» — без змін.';
        steady.minutes = Math.min(steady.minutes + add, 40);
        if (why) changes.push({ session: day.title, name: day.title, from: `${plannedTotal} хв`, to: `${sessionMinutes({ type: 'cardio', phases }, lib)} хв`, why });
      }
      sessions.push(cardioOut(phases));
      continue;
    }
    // Pools rotate per call, so each slot is resolved exactly once, in order.
    const resolved = day.blocks.map((b) => b.items.map((slot) => fromPool(slot)));
    const inSession = new Set(resolved.flat().map((g) => g.ex));
    const blocks = day.blocks.map((b, bi) => {
      const rounds = Array.isArray(b.rounds) ? b.rounds[waveIndex(weekInBlock, b.rounds.length)] : b.rounds;
      const swappedFrom = new Map();
      const items = b.items.map((slot, ii) => {
        const given = resolved[bi][ii];
        // An exercise whose equipment the profile lacks uses the template's stated alternative.
        const { alt, rotated, ...plain } = given;
        const tpl = alt && (lib.exercises[given.ex]?.equipment ?? []).some((e) => !ownedDay.has(e)) ? { ...plain, ...alt } : plain;
        let exId = swaps[tpl.ex] && lib.exercises[swaps[tpl.ex]] ? swaps[tpl.ex] : tpl.ex;
        // Equipment not at hand (sold, or away for a while): the exercise that trains the same muscles.
        const missing = (lib.exercises[exId]?.equipment ?? []).filter((e) => !ownedDay.has(e));
        const what = missing.map((m) => (lib.equipment[m] ?? m).split(':')[0].toLowerCase()).join(', ');
        // Kept in another place (profile.places): not missing, just not in this session.
        const elsewhere = day.place ? null : (profile.places ?? []).find((pl) => missing.some((m) => pl?.equipment?.includes(m)));
        const hereNot = elsewhere ? `Немає тут: ${what} — ${elsewhere.note ?? 'в іншому місці'}.` : null;
        if (missing.length && b.kind !== 'main') {
          // A warm-up or stretch with kit not at hand: the same kind of move without it, or none.
          const sub = kitSwap(exId, lib, ownedDay, injured, inSession);
          const why = kit ? `Без залу немає: ${what}.` : hereNot ?? `Немає: ${what}.`;
          if (!sub) { changes.push({ session: day.title, name: lib.exercises[exId].name, from: lib.exercises[exId].name, to: 'прибрано', why: `${why} Схожої вправи без нього немає.` }); return null; }
          changes.push({ session: day.title, name: lib.exercises[sub].name, from: lib.exercises[exId].name, to: lib.exercises[sub].name, why: `${why} Схожа вправа без нього.` });
          inSession.add(sub);
          exId = sub;
        }
        if (missing.length && b.kind === 'main') {
          const sub = equipmentSwap(exId, lib, ownedDay, injured, inSession);
          const temp = (profile.unavailable ?? []).some((u) => missing.includes(u.eq));
          const why = kit ? `Без залу немає: ${what}.` : hereNot ?? `${temp ? 'Тимчасово немає' : 'Немає'}: ${what}.`;
          const skill = lib.exercises[exId].pattern === 'acro';
          if (!sub) { changes.push({ session: day.title, name: lib.exercises[exId].name, from: lib.exercises[exId].name, to: 'прибрано', why: `${why} ${skill ? 'Перекати й падіння — лише на матах, без них не робимо.' : 'Заміни з тими самими м’язами немає.'}` }); return null; }
          changes.push({ session: day.title, name: lib.exercises[sub].name, from: lib.exercises[exId].name, to: lib.exercises[sub].name, why: `${why} Заміна на ті самі м’язи.` });
          if (!kit) for (const m of missing) if (!elsewhere?.equipment.includes(m)) gone.set(m, (gone.get(m) ?? 0) + 1);
          // Kept with the swap: when the equipment comes back mid-week, the app restores the original (adaptForEquipment).
          const prev = all.find((p) => p.kind === 'item' && p.ex === exId);
          swappedFrom.set(ii, buildItem({ ...tpl, ex: exId, ...(prev ? doseOf(prev.item) : {}) }, lib));
          inSession.add(sub);
          exId = sub;
        }
        const hurts = (lib.exercises[exId]?.stress ?? []).filter((a) => injured.has(a));
        if (hurts.length) {
          const safe = injurySwap(exId, lib, ownedDay, injured, inSession);
          const why = `Обмеження (${areaNames(lib, hurts)}): ${lib.exercises[exId].name} навантажує це місце.`;
          if (!safe) { changes.push({ session: day.title, name: lib.exercises[exId].name, from: lib.exercises[exId].name, to: 'прибрано', why: `${why} Безпечної заміни з твоїм обладнанням немає.` }); return null; }
          changes.push({ session: day.title, name: lib.exercises[safe].name, from: lib.exercises[exId].name, to: lib.exercises[safe].name, why: `${why} Заміна з тим самим чи спорідненим рухом.` });
          inSession.add(safe);
          exId = safe;
        }
        const swapped = exId !== tpl.ex;
        let item = buildItem({ ...tpl, ex: exId }, lib);
        if (swapped) {
          const ex = lib.exercises[exId];
          const clamp = (v) => Math.min(Math.max(v ?? ex.range[0], ex.range[0]), ex.range[1]);
          if (ex.unit === 'seconds') { item.seconds = clamp(item.seconds); delete item.reps; }
          else { item.reps = clamp(item.reps); delete item.seconds; }
          if (ex.load !== 'bodyweight' && item.kg == null) item.kg = null; // no guess: the first set finds the weight
        }
        if (b.kind !== 'main' || day.optional) return item;
        // Same exercise in different sessions keeps its own dose (e.g. push-ups in A and C).
        const anyKey = all.filter((p) => p.kind === 'item' && p.ex === exId);
        // A bridge week that ran the same sessions counts as this block (block.continues).
        const ownBlock = (id) => id === block.id || (block.continues ?? []).includes(id);
        const sameKey = anyKey.filter((p) => p.session.key === day.key && ownBlock(p.block));
        const mine = sameKey.length ? sameKey : anyKey;
        const last = mine[0];
        if (!last) {
          changes.push({ session: day.title, name: item.name, from: '—', to: describeDose(item), why: swapped ? 'Твоя заміна вправи.' : 'Нова вправа блоку.' });
          return item;
        }
        const ev = evidence(last);
        const sameBlock = ownBlock(last.block);
        if (!sameBlock) {
          // New block: the block's dose is the baseline; keep a real logged weight.
          if (ev.kg != null && item.kg !== undefined) item.kg = clampKg(ev.kg, lib.exercises[exId], lib);
          let why = 'Новий блок: дозування за програмою блоку.';
          if (ev.kg != null && item.kg !== undefined) why += ' Вага — твоя фактична з журналу.';
          if (ev.rating === 'hard') {
            const r = progressExercise({ exId, dose: doseOf(item), lib, ev, hardStreak: 2, mode: 'progress' });
            Object.assign(item, r.dose);
            why += ' Минулого разу «Важко» — на крок легше.';
          }
          changes.push({ session: day.title, name: item.name, from: describeDose(last.item), to: describeDose(item), why });
          return item;
        }
        let dose = doseOf(last.item);
        if (ev.kg != null && dose.kg !== undefined) dose.kg = clampKg(ev.kg, lib.exercises[exId], lib);
        // You took a heavier weight than planned: it is the new base, and «Легко» adds reps, not another jump.
        const raised = ev.kg != null && last.item.kg != null && ev.kg > last.item.kg + 1e-9;
        const back = returning(date);
        const r = progressExercise({ exId, dose, lib, ev, hardStreak: hardStreakFor(mine), mode: back ? 'return' : guard.mode, raised });
        if (r.ex !== exId) item = buildItem({ ex: r.ex, ...r.dose }, lib);
        else Object.assign(item, r.dose);
        let why = r.why;
        if (raised && why) why = `Твоя фактична вага ${kgText(dose.kg)} кг — нова база. ${why}`;
        else if (raised && back) why = `Твоя фактична вага ${kgText(dose.kg)} кг — нова база; перші дні після ${back.mode === 'sick' ? 'хвороби' : 'курорту'} повторення ті самі.`;
        // A benchmark after the last dose recalibrates it: a share of the measured maximum.
        const cal = calibrations[exId];
        if (cal && cal.date >= weekStart(last.date) && r.ex === exId) {
          const exx = lib.exercises[exId], key = exx.unit === 'seconds' ? 'seconds' : 'reps';
          let target = cal.value * cal.share;
          target = key === 'seconds' ? Math.round(target / 5) * 5 : Math.round(target);
          target = Math.min(Math.max(target, exx.range[0]), exx.range[1]);
          if (item[key] != null && Math.abs(target - item[key]) >= exx.step) {
            item[key] = target;
            why = `Контрольний тест ${DM(cal.date)}: максимум ${cal.value}${key === 'seconds' ? ' с' : ''} → робоча доза ~${Math.round(cal.share * 100)} %.`;
          }
        }
        // Like a new block's baseline, the minimum holds even in a holding week; only «Важко» keeps the lighter dose.
        if (tpl.min && !back && r.ex === exId && ev.rating !== 'hard' && raiseToMin(item, tpl, lib.exercises[exId])) {
          why = 'Мінімум програми: попереднє дозування було надто легким, тож піднято до мінімуму. Після «Важко» мінімум не діє.';
        }
        if (why) changes.push({ session: day.title, name: item.name, from: describeDose(last.item), to: describeDose(item), why });
        return item;
      });
      for (const [ii, was] of swappedFrom) if (items[ii]) items[ii].was = was;
      const title = items.some((it) => it?.was) ? `${b.title}${SWAP_MARK}` : b.title;
      return { kind: b.kind, title, format: b.format, rounds, transition: b.transition ?? 0, rest: b.rest ?? 0, ...(b.active ? { active: true } : {}), items: items.filter(Boolean) };
    }).filter((b) => b.items.length);
    sessions.push({ ...base, blocks });
  }

  // A session moved into a slot replaces an optional one there (its warm-up covers the mobility).
  for (const m of awayNotes.filter((n) => n.what === 'earlier')) {
    for (let i = sessions.length - 1; i >= 0; i -= 1) {
      const s = sessions[i];
      if (s.optional && s.date === m.date && s.slot === m.slot) { awayNotes.push({ title: s.title, date: s.date, what: 'replaced' }); sessions.splice(i, 1); }
    }
  }
  // Two walks outdoors at the same time of day — a home Sunday turns the rower and then the treadmill
  // into walks — are one walk: the second's minutes become its second step, not a second walk in a row.
  const isWalk = (x) => x.type === 'cardio' && x.activity === 'outdoor' && x.sport === 'walking' && !x.optional;
  for (let i = sessions.length - 1; i > 0; i -= 1) {
    const s = sessions[i];
    const first = isWalk(s) ? sessions.find((o, j) => j < i && isWalk(o) && o.date === s.date && o.slot === s.slot) : null;
    if (!first) continue;
    first.phases = [...first.phases, ...s.phases.map((p) => ({ ...p, progress: false, merged_from: s.key }))];
    awayNotes.push({ title: first.title, date: s.date, what: 'merged', minutes: sessionMinutes(first, lib) });
    sessions.splice(i, 1);
  }
  for (const s of sessions) s.minutes = sessionMinutes(s, lib);
  sessions.sort((a, b) => (a.date === b.date ? (SLOT_ORDER[a.slot] ?? 0) - (SLOT_ORDER[b.slot] ?? 0) : a.date < b.date ? -1 : 1));
  // The first days back (RETURN_TEXT, returning — defined above): a round less in strength, a shorter cardio.
  for (const s of sessions) {
    const back = returning(s.date);
    if (!back || s.optional || s.type === 'native') continue;
    // The first two days after an illness: no hard intervals — the same minutes, steady and easy.
    if (back.mode === 'sick' && s.date <= addDays(back.to, 2) && s.phases?.some((ph) => ph.intensity === 'hard')) {
      s.phases = s.phases.map((ph) => (ph.intensity === 'hard' ? { phase: 'steady', minutes: ph.repeat * (ph.on + ph.off), text: 'Рівно й легко, розмовний темп, без прискорень — перші два дні після хвороби.' } : ph));
      s.minutes = sessionMinutes(s, lib);
      s.title = s.title.replace(/ · (інтервали|раунди)$/, ' · рівно й легко');
      awayNotes.push({ title: s.title, date: s.date, what: 'return_easy' });
    }
    const lighter = lightenSession(s, 'caution', lib);
    s.note = s.note ? `${s.note} ${RETURN_TEXT[back.mode]}` : RETURN_TEXT[back.mode];
    awayNotes.push({ title: s.title, date: s.date, what: back.mode === 'sick' ? 'return' : 'return_resort', lighter });
  }
  // Benchmark (block.tests): every N weeks, in place of the first ordinary strength session that is
  // not away and not in a lighter return window.
  const tcfg = block.tests;
  if (tcfg && addDays(start, 6) >= tcfg.from) {
    const doneTests = history.flatMap((h) => (h.plan.sessions ?? []).filter((s) => s.test && h.log?.sessions?.[s.id] && h.log.sessions[s.id].status !== 'skipped').map((s) => s.date)).sort();
    const lastTest = doneTests.at(-1);
    const due = !lastTest || addDays(lastTest, (tcfg.every_weeks - 1) * 7) <= start;
    // Not on a day already gone (a week planned or reworked mid-week, `from`): the first strength day ahead.
    // Not in another place either (the bars at lunch have nothing the test needs).
    const slot = due ? sessions.find((s) => s.type === 'strength' && !s.optional && !s.test && !s.place && s.date >= tcfg.from && s.date >= (from ?? start)
      && !awayAt(profile, s.date, s.slot) && !returning(s.date)) : null;
    if (slot) {
      const ownedTest = ownedOn(profile, lib, slot.date);
      const items = tcfg.items.filter((t) => lib.exercises[t.ex].equipment.every((q) => ownedTest.has(q)) && !(lib.exercises[t.ex].stress ?? []).some((a) => injured.has(a)))
        .map((t) => ({ ...buildItem({ ex: t.ex, reps: 1, seconds: 1, note: t.note }, lib), open: true, test: { metric: t.metric, better: t.better, label: t.label, ...(t.signed ? { signed: true } : {}) } }));
      const test = {
        id: `${slot.date}-T`, date: slot.date, slot: slot.slot, key: 'T', type: 'strength', sport: 'strength', title: tcfg.title, optional: false, test: true, note: tcfg.note,
        blocks: [
          { kind: 'warmup', title: 'Розминка', format: 'sequence', rounds: 1, transition: 0, rest: 0, items: tcfg.warmup.map((w) => buildItem(w, lib)) },
          { kind: 'main', title: 'Заміри', format: 'sequence', rounds: 1, transition: 90, rest: 0, items },
        ],
      };
      test.minutes = 45;
      sessions[sessions.indexOf(slot)] = test;
      // The replaced session's own notes (swaps, new exercises) no longer describe anything in the week.
      if (!sessions.some((x) => x.title === slot.title)) for (let i = changes.length - 1; i >= 0; i -= 1) if (changes[i].session === slot.title) changes.splice(i, 1);
      changes.push({ session: tcfg.title, name: tcfg.title, from: slot.title, to: `${items.length} замірів`, why: `Раз на ${tcfg.every_weeks} тижнів: ${items.map((i) => i.test.label.toLowerCase()).join(', ')}. Результати підлаштують дозування й покажуть прогрес.` });
    }
  }
  const away = (profile.away ?? []).filter((a) => a.from <= addDays(start, 6) && a.to >= start);
  if (awayNotes.length) changes.push(...awayChanges(awayNotes, away));
  for (const s of sessions) orderByPosition(s, lib);
  const plan = {
    format: 'mygarmin-plan-v2',
    week, start, end: addDays(start, 6), block: block.id, block_title: block.title,
    created_at: new Date().toISOString(),
    guard,
    rationale: history.some((h) => h.plan.block === block.id) ? [] : block.rationale ?? [],
    changes,
    ...(away.length ? { away } : {}),
    ...(gone.size ? { unavailable: [...gone.keys()] } : {}),
    sessions,
  };
  return { plan, changes, mode: guard.mode };
}

const DM = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
/** One line per kind of change a trip makes, so the week's notes stay short. */
function awayChanges(notes, away) {
  const out = [];
  const of = (what) => notes.filter((n) => n.what === what);
  const list = (ns) => ns.map((n) => `${n.title} (${DM(n.date)})`).join(', ');
  if (of('earlier').length) out.push({ session: 'Тиждень', name: 'Перед перервою', from: list(of('earlier')), to: of('earlier')[0].slot === 'AM' ? 'вранці того ж дня' : 'раніше того ж дня',
    why: `Зал доступний лише до вечора.${of('replaced').length ? ` ${list(of('replaced'))} цього дня не буде — розминка силового її замінює.` : ''}` });
  if (of('home').length) out.push({ session: 'Тиждень', name: 'Без залу', from: list(of('home')), to: of('home')[0].to, why: 'Власна вага вдома: ті самі рухи й корпус без тренажерів.' });
  if (of('outdoor').length) out.push({ session: 'Тиждень', name: 'Кардіо надворі', from: list(of('outdoor')), to: [...new Set(of('outdoor').map((n) => n.to))].join(', '), why: 'Тренажерів немає — біг і ходьба надворі.' });
  if (of('merged').length) out.push({ session: 'Тиждень', name: 'Одна прогулянка', from: list(of('merged')), to: of('merged').map((n) => `${n.minutes} хв`).join(', '),
    why: 'Два кардіо поспіль (у залі — гребний, потім доріжка) надворі обидва стали ходьбою: одна довша прогулянка замість двох підряд.' });
  if (of('taper').length) out.push({ session: 'Тиждень', name: 'Перед поїздкою', from: list(of('taper')), to: '—', why: 'Напередодні курорту — без силових та інтервалів: ноги мають бути свіжими.' });
  if (of('dropped').length) out.push({ session: 'Тиждень', name: 'Без залу', from: list(of('dropped')), to: '—', why: 'Немає варіанта без тренажерів.' });
  if (of('return_easy').length) out.push({ session: 'Тиждень', name: 'Після хвороби', from: list(of('return_easy')), to: 'рівне легке кардіо', why: 'Перші два дні після хвороби — без інтенсивних інтервалів: ті самі хвилини рівно й легко, інтенсивність повернеться з третього дня.' });
  const sick = of('sick');
  if (sick.length) out.push({ session: 'Тиждень', name: 'Хвороба', from: sick.length > 4 ? `${sick.length} занять (${DM(sick[0].date)}–${DM(sick.at(-1).date)})` : list(sick), to: 'відпочинок',
    why: 'Хворієш — не тренуємося зовсім. З температурою навантаження шкодить; повертаємося, коли 2–3 дні без температури.' });
  if (of('return_resort').length) out.push({ session: 'Тиждень', name: 'Після курорту', from: list(of('return_resort')), to: 'легше',
    why: 'Перші 3 дні після курорту: у силових на коло менше, інтервали й рівне кардіо коротші. Ваги й повторення ті самі.' });
  if (of('return').length) out.push({ session: 'Тиждень', name: 'Після хвороби', from: list(of('return')), to: 'легше',
    why: 'Перші дні після хвороби: у силових на коло менше, інтервали й рівне кардіо коротші. Ваги й повторення ті самі.' });
  const resort = away.find((a) => a.mode === 'resort');
  const replaced = of('resort');
  if (resort || replaced.length) out.push({ session: 'Тиждень', name: 'Курорт', from: replaced.length > 4 ? `${replaced.length} занять блоку` : replaced.length ? list(replaced) : '—', to: 'розминка перед схилом, розтяжка після катання, 2 силові в номері',
    why: `${resort ? `${DM(resort.from)}–${DM(resort.to)}: ` : ''}катання — головне навантаження; програма тримає суглоби рухливими й верх тіла та корпус у тонусі.` });
  return out;
}

// ------------------------------------------------------------ alternatives --
export const DEFAULT_WEIGHTS = { calisthenics: 3, familiarity: 2, preference: 2, level: 2 };
export const CRITERIA = {
  calisthenics: 'Калістеніка',
  familiarity: 'Знайома вправа',
  preference: 'Твоя вподобайка',
  level: 'Близька складність',
};

/**
 * Score alternatives for one exercise. Equipment and exclusions are hard
 * filters; the rest is a transparent weighted sum (0–100) with its parts.
 */
/**
 * Weekly working sets per muscle group, from the main blocks: a primary muscle counts the whole
 * set, a secondary one half. `planned` covers the required sessions; `done` counts what the journal
 * marks done (a partial session as half), optional sessions included.
 */
export const VOLUME_TARGETS = {
  chest: [6, 20], back: [6, 20], shoulders: [4, 18], biceps: [2, 14], triceps: [2, 14], core: [6, 24],
  lower_back: [2, 12], glutes: [6, 20], quads: [6, 20], hamstrings: [6, 20], calves: [2, 16],
};
export function weekVolume(plan, lib, log = null) {
  const out = Object.fromEntries(Object.keys(lib.muscles ?? VOLUME_TARGETS).map((m) => [m, { planned: 0, done: 0 }]));
  for (const s of plan?.sessions ?? []) {
    if (s.test) continue;
    const status = log?.sessions?.[s.id]?.status;
    const doneShare = status === 'done' ? 1 : status === 'partial' ? 0.5 : 0;
    for (const b of s.blocks ?? []) {
      if (b.kind !== 'main') continue;
      const sets = b.rounds ?? 1;
      for (const it of b.items) {
        const m = lib.exercises[it.ex]?.muscles;
        if (!m) continue;
        for (const [list, w] of [[m.p, 1], [m.s, 0.5]]) {
          for (const g of list) {
            if (!out[g]) continue;
            if (!s.optional) out[g].planned += sets * w;
            out[g].done += sets * w * doneShare;
          }
        }
      }
    }
  }
  return out;
}
/** Each group against its weekly range: 'short' below, 'over' above, 'ok' inside. */
export function volumeRows(vol, lib) {
  return Object.entries(vol).map(([g, v]) => {
    const [min, max] = VOLUME_TARGETS[g] ?? [null, null];
    const load = Math.round(v.planned * 2) / 2;
    const state = min != null && load < min ? 'short' : max != null && load > max ? 'over' : 'ok';
    return { key: g, name: lib.muscles?.[g] ?? g, load, done: Math.round(v.done * 2) / 2, min, max, state };
  });
}

/** A session without the steps merged into it from another one (a second walk), for progression. */
const ownPhases = (s) => ({ ...s, phases: (s.phases ?? []).filter((p) => !p.merged_from) });

/** Whole-session sports and the joints they load (rowing: the lower back and the deeply bent knee at the catch). */
export const SPORT_STRESS = { running: ['knee', 'ankle'], rowing: ['back', 'knee'] };

/**
 * Injury flags (profile.injuries: 'knee' | 'ankle' | 'back' | 'shoulder' | 'wrist'). An exercise
 * whose `stress` names a flagged area is replaced by the closest one with the same movement (then a
 * related one), with the equipment at hand and no flagged stress; without one it is left out.
 */
const INJURY_FALLBACK = {
  squat: ['hinge'], lunge: ['hinge', 'squat'], lunge_lateral: ['hinge', 'lunge'], plyo: ['coordination', 'core_anti_ext', 'core_lat'],
  agility: ['coordination', 'core_lat'], push_dip: ['push_h', 'shoulder_health'], push_v: ['shoulder_health', 'push_h'], push_h: ['shoulder_health'],
  pull_v: ['pull_h', 'shoulder_health'], core_flex: ['core_anti_ext', 'core_lat'], core_rotation: ['core_anti_rot', 'core_lat'],
  knee_flex: ['hinge'], core_anti_rot: ['core_lat', 'core_anti_ext'], core_anti_ext: ['core_lat', 'core_anti_rot'], hinge: ['core_anti_ext'], coordination: ['core_anti_ext', 'core_lat'], mobility: ['flex_spine', 'flex_hip'],
};
export function injurySwap(exId, lib, owned, injured, avoid = new Set()) {
  const cur = lib.exercises[exId];
  for (const pattern of [cur.pattern, ...(INJURY_FALLBACK[cur.pattern] ?? [])]) {
    const pick = Object.entries(lib.exercises)
      .filter(([id, e]) => id !== exId && !avoid.has(id) && e.pattern === pattern && e.catalog === cur.catalog
        && e.equipment.every((q) => owned.has(q)) && !(e.stress ?? []).some((a) => injured.has(a)))
      .sort(([, a], [, b]) => (!!a.mat - !!b.mat) * (cur.mat ? 0 : 1) || Math.abs(a.level - cur.level) - Math.abs(b.level - cur.level));
    if (pick.length) return pick[0][0];
  }
  return null;
}
/**
 * A warm-up, mobility or stretching move with kit not at hand: the move of the same kind (pattern) that
 * works the most of the same muscles with what is here, sparing flagged areas. Null: leave it out.
 */
export function kitSwap(exId, lib, owned, injured = new Set(), avoid = new Set()) {
  const cur = lib.exercises[exId];
  if (!cur) return null;
  const P = cur.muscles?.p ?? [], S = cur.muscles?.s ?? [];
  let best = null, top = 0;
  for (const [id, e] of Object.entries(lib.exercises)) {
    if (id === exId || avoid.has(id) || e.pattern !== cur.pattern || e.catalog !== cur.catalog) continue;
    if (!e.equipment.every((q) => owned.has(q)) || (e.stress ?? []).some((a) => injured.has(a))) continue;
    const m = [...(e.muscles?.p ?? []), ...(e.muscles?.s ?? [])];
    const score = 3 * P.filter((x) => m.includes(x)).length + S.filter((x) => m.includes(x)).length - 0.25 * Math.abs((e.level ?? 1) - (cur.level ?? 1));
    if (score > top || (score === top && best && id < best && score > 0)) { best = id; top = score; }
  }
  return best;
}
const areaNames = (lib, areas) => areas.map((a) => (lib.injury_areas?.[a] ?? a).toLowerCase()).join(', ');
/**
 * Equipment missing (not owned, or temporarily unavailable): the exercise that trains the same muscles
 * best with what is at hand. Score: main muscles shared 3 each, a main muscle as helper (either way)
 * 1, shared helpers 0.5; the same movement +4, a related one (INJURY_FALLBACK) +2; level difference
 * −0.5 each. A candidate must share a main muscle (or, for an exercise without one, a helper). Mat
 * work does not replace standing work unless nothing else fits. Returns the id or null.
 */
// Rolls and falls ('acro') are a skill on mats: without mats they are left out, never imitated.
const NOT_SUBSTITUTE = new Set(['warmup', 'stretch', 'mobility', 'flex_hip', 'flex_ham', 'flex_spine', 'run', 'row_cardio', 'balance', 'acro']);
export function equipmentSwap(exId, lib, owned, injured = new Set(), avoid = new Set()) {
  const cur = lib.exercises[exId];
  if (!cur?.muscles || cur.pattern === 'acro') return null;
  const P = cur.muscles.p ?? [], S = cur.muscles.s ?? [];
  const related = new Set(INJURY_FALLBACK[cur.pattern] ?? []);
  const scored = [];
  for (const [id, e] of Object.entries(lib.exercises)) {
    if (id === exId || avoid.has(id) || e.catalog !== cur.catalog || !e.muscles || NOT_SUBSTITUTE.has(e.pattern)) continue;
    if (!e.equipment.every((q) => owned.has(q)) || (e.stress ?? []).some((a) => injured.has(a))) continue;
    const p2 = e.muscles.p ?? [], s2 = e.muscles.s ?? [];
    const shareMain = P.filter((m) => p2.includes(m) || s2.includes(m)).length;
    if (P.length ? !shareMain : !S.some((m) => p2.includes(m) || s2.includes(m))) continue;
    let score = 3 * P.filter((m) => p2.includes(m)).length + P.filter((m) => s2.includes(m)).length + S.filter((m) => p2.includes(m)).length + 0.5 * S.filter((m) => s2.includes(m)).length;
    if (!P.length) score += 2 * S.filter((m) => p2.includes(m) || s2.includes(m)).length;
    score += e.pattern === cur.pattern ? 4 : related.has(e.pattern) ? 2 : 0;
    score -= 0.5 * Math.abs((e.level ?? 1) - (cur.level ?? 1));
    if (e.mat && !cur.mat) score -= 3;
    scored.push({ id, score });
  }
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored[0]?.id ?? null;
}
/**
 * A planned session after the equipment changed, in place: an exercise whose equipment is not at hand
 * is swapped for the one with the same muscles (equipmentSwap), dose clamped to its range, weight
 * found on the first set; the original is kept in `was` and comes back once its equipment does.
 * Returns the notes, or [] when nothing changed.
 */
/** A block whose exercise was swapped for missing equipment says so in its title. */
export const SWAP_MARK = ' · заміна';
export function adaptForEquipment(s, lib, owned, injured = new Set()) {
  const notes = [];
  if (!s.blocks) return notes;
  const inSession = new Set(s.blocks.flatMap((b) => b.items.map((i) => i.ex)));
  for (const b of s.blocks) {
    if (b.kind !== 'main') continue;
    b.items = b.items.map((it) => {
      if (it.was && (lib.exercises[it.was.ex]?.equipment ?? []).every((q) => owned.has(q))) {
        notes.push(`${it.name} → ${it.was.name} (обладнання повернулось)`);
        return it.was;
      }
      const missing = (lib.exercises[it.ex]?.equipment ?? []).filter((q) => !owned.has(q));
      if (!missing.length) return it;
      const sub = equipmentSwap(it.ex, lib, owned, injured, inSession);
      if (!sub) return it;
      const nx = lib.exercises[sub];
      const item = buildItem({ ex: sub, reps: it.reps, seconds: it.seconds }, lib);
      const clamp = (v) => Math.min(Math.max(v ?? nx.range[0], nx.range[0]), nx.range[1]);
      if (nx.unit === 'seconds') { item.seconds = clamp(item.seconds ?? it.seconds); delete item.reps; } else { item.reps = clamp(item.reps ?? it.reps); delete item.seconds; }
      if (nx.load !== 'bodyweight') item.kg = null;
      item.was = it.was ?? it;
      inSession.add(sub);
      notes.push(`${it.name} → ${nx.name} (немає: ${missing.map((m) => (lib.equipment[m] ?? m).toLowerCase()).join(', ')})`);
      return item;
    });
  }
  for (const b of s.blocks) {
    if (b.kind !== 'main') continue;
    const base = b.title.endsWith(SWAP_MARK) ? b.title.slice(0, -SWAP_MARK.length) : b.title;
    b.title = b.items.some((it) => it.was) ? `${base}${SWAP_MARK}` : base;
  }
  if (notes.length) s.minutes = sessionMinutes(s, lib);
  return notes;
}
/**
 * Owned equipment minus what is temporarily unavailable on `date` (profile.unavailable).
 * Equipment kept in another place (profile.places: [{ id, title, equipment, note }], e.g. the pull-up
 * bar and dip bars elsewhere, only at lunch) is there only for a session held in that place
 * (template day `place`), and such a session has nothing else.
 */
export function ownedOn(profile, lib, date, place = null) {
  let owned = new Set(profile?.equipment ?? Object.keys(lib.equipment));
  for (const u of profile?.unavailable ?? []) {
    if (!u?.eq || (u.from && date < u.from) || (u.to && date > u.to)) continue;
    owned.delete(u.eq);
  }
  const places = (profile?.places ?? []).filter((pl) => pl?.id && Array.isArray(pl.equipment));
  const here = place ? places.find((pl) => pl.id === place) : null;
  if (here) return new Set(here.equipment.filter((e) => owned.has(e)));
  for (const pl of places) for (const e of pl.equipment) owned.delete(e);
  return owned;
}


export function alternatives(exId, lib, profile, history) {
  const current = lib.exercises[exId];
  const weights = { ...DEFAULT_WEIGHTS, ...(profile.weights ?? {}) };
  const have = new Set(profile.equipment ?? Object.keys(lib.equipment));
  const excluded = new Set(profile.excluded ?? []);
  const liked = new Set(profile.liked ?? []);
  const counts = {};
  for (const p of prescriptions(history)) if (p.kind === 'item' && p.result && p.result.status !== 'skipped') counts[p.ex] = (counts[p.ex] ?? 0) + 1;
  const total = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
  const out = [];
  for (const [id, ex] of Object.entries(lib.exercises)) {
    if (id === exId || ex.pattern !== current.pattern || ex.catalog !== current.catalog) continue;
    const missing = ex.equipment.filter((e) => !have.has(e));
    const hurts = (ex.stress ?? []).filter((a) => (profile.injuries ?? []).includes(a));
    if (missing.length || excluded.has(id) || hurts.length) {
      out.push({ id, ex, score: null, blocked: missing.length ? `Немає: ${missing.map((m) => lib.equipment[m] ?? m).join(', ')}` : hurts.length ? `Навантажує: ${areaNames(lib, hurts)}` : 'Виключено тобою' });
      continue;
    }
    const parts = {
      calisthenics: ex.calisthenics ? 1 : 0,
      familiarity: Math.min(1, (counts[id] ?? 0) / 4),
      preference: liked.has(id) ? 1 : 0.5,
      level: Math.max(0, 1 - Math.abs(ex.level - current.level) / 3),
    };
    const score = Math.round((Object.entries(parts).reduce((s, [k, v]) => s + v * weights[k], 0) / total) * 100);
    out.push({ id, ex, score, parts, blocked: null });
  }
  return out.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

// ------------------------------------------------------------- week report --
export function weekReport(plan, log, lib, today) {
  const sum = summarizeWeek(plan, log, lib, today);
  const lines = [];
  lines.push(`# Тиждень ${plan.week} · ${plan.start} – ${plan.end}`);
  lines.push(`Виконано ${sum.done}, частково ${sum.partial}, пропущено ${sum.skipped}, не відмічено ${sum.unmarked} з ${sum.required} обов’язкових (${sum.completion} %). Необов’язкових виконано: ${sum.optionalDone}.`);
  for (const [type, m] of Object.entries(sum.byType)) lines.push(`- ${TYPE_NAMES[type] ?? type}: план ${m.planned} хв, факт ${m.actual} хв`);
  lines.push('');
  for (const x of sum.sessions) {
    const r = x.r;
    const status = r ? STATUSES[r.status] : x.state === 'upcoming' ? 'попереду' : 'не відмічено';
    lines.push(`## ${x.s.date} · ${x.s.title}${x.s.optional ? ' (необов’язково)' : ''} — ${status}${r?.difficulty ? ', ' + RATINGS[r.difficulty] : ''}`);
    if (x.s.blocks) {
      for (const b of x.s.blocks) {
        if (b.kind !== 'main') continue;
        for (const it of b.items) {
          const ir = r?.items?.[it.ex];
          const extra = [ir?.rating ? RATINGS[ir.rating] : null, ir?.kg != null ? `факт ${formatKg(ir.kg)}` : null].filter(Boolean).join(', ');
          lines.push(`- ${it.name}: ${b.rounds}× ${doseLine(it)}${extra ? ' — ' + extra : ''}`);
        }
      }
    }
    if (r?.minutes != null) lines.push(`- Фактично ${r.minutes} хв`);
    if (r?.note) lines.push(`- Коментар: ${r.note}`);
  }
  return { text: lines.join('\n'), summary: sum };
}

export const TYPE_NAMES = { strength: 'Сила', cardio: 'Орбітрек', flex: 'Гнучкість', native: 'Готові комплекси Garmin' };
