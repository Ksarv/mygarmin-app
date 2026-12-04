// Small dependency-free charts: SVG bar/line charts, small multiples, a
// calendar heatmap, sparklines and a shared tap/hover tooltip.
// Colours are CSS variables (app.css) so light and dark mode each use their
// own validated steps. Text always uses the text inks, never series colours.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Categorical slots in fixed order (validated: scripts/validate_palette.js). */
export const SERIES_COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'];
/** Session families. Three slots pass the all-pairs check, so ready-made Garmin
 * mobility/pilates complexes share the mobility colour. */
export const TYPE_FAMILY = { strength: 'strength', cardio: 'cardio', flex: 'flex', native: 'flex' };
export const FAMILY = {
  strength: { name: 'Сила', color: 'var(--c1)' },
  cardio: { name: 'Кардіо', color: 'var(--c2)' },
  flex: { name: 'Рухливість і гнучкість', color: 'var(--c3)' },
};
/** Sequential one-hue ramp for the heatmap, light→dark (dark mode: dark→light). */
export const HEAT_BINS = [
  { max: 0, color: 'var(--heat0)', label: '0' },
  { max: 20, color: 'var(--heat1)', label: '1–20' },
  { max: 45, color: 'var(--heat2)', label: '21–45' },
  { max: 75, color: 'var(--heat3)', label: '46–75' },
  { max: Infinity, color: 'var(--heat4)', label: '76+' },
];
export function heatBin(minutes) { return HEAT_BINS.findIndex((b) => minutes <= b.max); }

const fmt = (v) => (typeof v === 'number' ? String(+v.toFixed(1)).replace('.', ',') : String(v));

export function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/** Tooltip payload: a title and rows of {v, label, color}. Encoded into one
 * attribute and rendered with textContent only. */
export function tip(title, rows = []) {
  return esc(JSON.stringify({ t: title, r: rows }));
}

function frame(el, draw) {
  const svg = el.querySelector('svg');
  const render = () => { svg.innerHTML = draw(el.clientWidth, el.clientHeight); };
  render();
  if ('ResizeObserver' in window) new ResizeObserver(render).observe(el);
}

function axes(W, H, m, max, ticks, yTitle, labels, xTitle, min = 0) {
  let out = '';
  for (let i = 0; i <= ticks; i += 1) {
    const v = min + ((max - min) / ticks) * i;
    const y = H - m.b - ((H - m.t - m.b) * i) / ticks;
    out += `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" stroke="currentColor" stroke-opacity="${i === 0 ? '.3' : '.1'}"/>`;
    out += `<text x="${m.l - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".65">${esc(fmt(v))}</text>`;
  }
  const step = (W - m.l - m.r) / labels.length;
  const fit = Math.max(1, Math.floor((W - m.l - m.r) / 34));
  const every = Math.ceil(labels.length / fit);
  labels.forEach((l, i) => {
    if (i % every && i !== labels.length - 1) return;
    out += `<text x="${m.l + step * (i + 0.5)}" y="${H - m.b + 16}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity=".75">${esc(l)}</text>`;
  });
  if (yTitle) out += `<text x="${m.l}" y="${m.t - 8}" font-size="11" fill="currentColor" fill-opacity=".75">${esc(yTitle)}</text>`;
  if (xTitle) out += `<text x="${W - m.r}" y="${H - 2}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".75">${esc(xTitle)}</text>`;
  return { out, step };
}

// ---------------------------------------------------------------- events --
const dayNo = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
export const EVENT_KINDS = { sick: 'хвороба', resort: 'курорт', home: 'вдома', test: 'тест', tired: 'втома' };
/**
 * Life events as spans over a chart's x slots. `slots`: [{ from, to }] (ISO dates, one per x label:
 * a day, or a week from Monday to Sunday). `events`: [{ from, to, kind, label? }]. Returns
 * [{ i0, i1, kind, label }] in slot units (a week slot is split into 7 days), clipped to the chart.
 */
export function eventSpans(slots, events) {
  const out = [];
  for (const e of events ?? []) {
    const a = dayNo(e.from), b = dayNo(e.to ?? e.from) + 1;
    let i0 = null, i1 = null;
    slots.forEach((sl, i) => {
      const s0 = dayNo(sl.from), s1 = dayNo(sl.to ?? sl.from) + 1;
      const lo = Math.max(a, s0), hi = Math.min(b, s1);
      if (hi <= lo) return;
      const f0 = i + (lo - s0) / (s1 - s0), f1 = i + (hi - s0) / (s1 - s0);
      i0 = i0 == null ? f0 : Math.min(i0, f0); i1 = i1 == null ? f1 : Math.max(i1, f1);
    });
    if (i0 != null) out.push({ i0, i1, kind: e.kind, label: e.label ?? EVENT_KINDS[e.kind] ?? e.kind });
  }
  return out;
}
/** Event bands behind the data, labelled above the plot; a one-day test is a dashed line. */
function eventLayer(spans, W, H, m, step) {
  if (!spans?.length) return '';
  let out = '', lastEnd = -Infinity;
  for (const e of [...spans].sort((a, b) => a.i0 - b.i0)) {
    const x0 = m.l + step * e.i0, x1 = m.l + step * e.i1, cx = (x0 + x1) / 2;
    if (e.kind === 'test') out += `<line class="ev-line" x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${m.t}" y2="${H - m.b}"/>`;
    else out += `<rect class="ev ev-${e.kind}" x="${x0.toFixed(1)}" y="${m.t}" width="${Math.max(2, x1 - x0).toFixed(1)}" height="${H - m.t - m.b}"/>`;
    const w = e.label.length * 5.6;
    const lx = Math.min(W - m.r - w / 2, Math.max(m.l + w / 2, cx));
    if (lx - w / 2 > lastEnd + 4) { out += `<text class="ev-label" x="${lx.toFixed(1)}" y="${m.t - 8}" text-anchor="middle">${esc(e.label)}</text>`; lastEnd = lx + w / 2; }
  }
  return out;
}
const eventRows = (spans, i) => (spans ?? []).filter((e) => e.i0 < i + 1 && e.i1 > i).map((e) => ({ v: e.label, label: '' }));

/** A bar with 4px rounded data end and a square base on the baseline. */
function barPath(x, y, w, h) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
}

/** Invisible full-height column per x label: the tap/hover target and, for
 * line charts, the crosshair. One readout lists every series at that x. */
function columns(W, H, m, step, labels, series, unit, crosshair, spans = null) {
  return labels.map((l, i) => {
    const x = m.l + step * i;
    const rows = [...series.map((s) => ({ v: s.values[i] == null ? '—' : `${fmt(s.values[i])}${unit ? ' ' + unit : ''}`, label: s.name, color: s.color })), ...eventRows(spans, i)];
    return `<g class="col" tabindex="0" data-tip="${tip(l, rows)}">${crosshair ? `<line class="xh" x1="${x + step / 2}" x2="${x + step / 2}" y1="${m.t}" y2="${H - m.b}"/>` : ''}<rect x="${x}" y="${m.t}" width="${step}" height="${H - m.t - m.b}" fill="transparent"/></g>`;
  }).join('');
}


/** Grouped bars: series = [{name, values, color}] over labels. */
export function barChart(el, { labels, series, yTitle, xTitle = 'тиждень', max, unit = '', events = null }) {
  frame(el, (W, H) => {
    const m = { l: 36, r: 8, t: 22, b: 34 };
    const top = Math.max(4, niceMax(max ?? Math.max(1, ...series.flatMap((s) => s.values.map((v) => v ?? 0)))));
    const { out, step } = axes(W, H, m, top, 4, yTitle, labels, xTitle);
    let bars = '';
    const bw = Math.max(4, Math.min(26, (step * 0.72) / series.length));
    series.forEach((s, si) => {
      s.values.forEach((v, i) => {
        if (!v) return;
        const h = ((H - m.t - m.b) * Math.min(v, top)) / top;
        const x = m.l + step * i + step / 2 - (bw * series.length) / 2 + bw * si + 1;
        bars += `<path d="${barPath(x, H - m.b - h, bw - 2, h)}" style="fill:${s.color}"/>`;
      });
    });
    return out + eventLayer(events, W, H, m, step) + bars + columns(W, H, m, step, labels, series, unit, false, events);
  });
}

/** Lines with ≥8px markers; null values break the line. The last value of
 * each series is labelled in text ink. */
export function lineChart(el, { labels, series, yTitle, xTitle = 'тиждень', unit = '', events = null }) {
  frame(el, (W, H) => {
    const m = { l: 36, r: 30, t: 22, b: 34 };
    const top = Math.max(4, niceMax(Math.max(1, ...series.flatMap((s) => s.values.map((v) => v ?? 0)))));
    const { out, step } = axes(W, H, m, top, 4, yTitle, labels, xTitle);
    let lines = '', dots = '', ends = [];
    for (const s of series) {
      let d = '', pen = false, last = null;
      s.values.forEach((v, i) => {
        if (v == null) { pen = false; return; }
        const x = m.l + step * (i + 0.5);
        const y = H - m.b - ((H - m.t - m.b) * v) / top;
        d += `${pen ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
        pen = true;
        last = { x, y, v };
        dots += `<circle cx="${x}" cy="${y}" r="4" style="fill:${s.color}" stroke="var(--card)" stroke-width="2"/>`;
      });
      lines += `<path d="${d}" fill="none" style="stroke:${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      if (last) ends.push(last);
    }
    // Selective direct labels: last value only, nudged apart when they collide.
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i += 1) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
    const labelsOut = ends.map((e) => `<text x="${e.x + 8}" y="${e.y + 4}" font-size="11" fill="currentColor" fill-opacity=".8">${esc(fmt(e.v))}</text>`).join('');
    return out + eventLayer(events, W, H, m, step) + lines + dots + labelsOut + columns(W, H, m, step, labels, series, unit, true, events);
  });
}

/** One small multiple: a single daily series on its own scale (no dual axes). */
/** A small single-series line. `band: [lo, hi]` shades a target range behind the line (recessive, labelled). */
export function miniLine(el, { points, unit, name, color = 'var(--c1)', decimals = 0, band = null, bandLabel = '', lo: fixLo = null, hi: fixHi = null, flagged = false, events = null }) {
  frame(el, (W, H) => {
    const m = { l: 34, r: 8, t: events?.length ? 20 : 10, b: 22 };
    const vals = points.map((p) => p.value).filter((v) => v != null);
    if (!vals.length) return `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="currentColor" fill-opacity=".6">Немає даних</text>`;
    let lo = Math.min(...vals, ...(band ?? [])), hi = Math.max(...vals, ...(band ?? []));
    const pad = Math.max(band ? 0.1 : 1, (hi - lo) * 0.15);
    lo = fixLo ?? (band ? Math.max(0, Math.floor((lo - pad) * 10) / 10) : Math.floor(lo - pad));
    hi = fixHi ?? (band ? Math.ceil((hi + pad) * 10) / 10 : Math.ceil(hi + pad));
    const labels = points.map((p) => p.label);
    const { out, step } = axes(W, H, m, hi, 2, '', labels, '', lo);
    const y = (v) => H - m.b - ((H - m.t - m.b) * (v - lo)) / (hi - lo);
    const bandSvg = band ? `<rect x="${m.l}" y="${y(band[1]).toFixed(1)}" width="${W - m.l - m.r}" height="${(y(band[0]) - y(band[1])).toFixed(1)}" fill="currentColor" fill-opacity=".07"/>${bandLabel ? `<text x="${W - m.r - 4}" y="${(y(band[1]) + 12).toFixed(1)}" text-anchor="end" font-size="10.5" fill="currentColor" fill-opacity=".6">${esc(bandLabel)}</text>` : ''}` : '';
    let d = '', pen = false, dots = '';
    points.forEach((p, i) => {
      if (p.value == null) { pen = false; return; }
      const x = m.l + step * (i + 0.5);
      d += `${pen ? 'L' : 'M'}${x.toFixed(1)} ${y(p.value).toFixed(1)}`;
      pen = true;
      if (flagged && p.flag) dots += `<circle cx="${x}" cy="${y(p.value)}" r="3.6" style="fill:var(--amber)" stroke="var(--card)" stroke-width="1.5"/>`;
      else if (points.length <= 21) dots += `<circle cx="${x}" cy="${y(p.value)}" r="3" style="fill:${color}"/>`;
    });
    const cols = points.map((p, i) => {
      const x = m.l + step * i;
      return `<g class="col" tabindex="0" data-tip="${tip(p.title ?? p.label, [{ v: p.value == null ? '—' : `${fmt(+p.value.toFixed(decimals))} ${unit}`, label: name, color }, ...(p.flag ? [{ v: 'поза нормою', label: '' }] : []), ...eventRows(events, i)])}"><line class="xh" x1="${x + step / 2}" x2="${x + step / 2}" y1="${m.t}" y2="${H - m.b}"/><rect x="${x}" y="${m.t}" width="${step}" height="${H - m.t - m.b}" fill="transparent"/></g>`;
    }).join('');
    return out + bandSvg + eventLayer(events, W, H, m, step) + `<path d="${d}" fill="none" style="stroke:${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` + dots + cols;
  });
}

/** Compact per-exercise trend: only weeks with data, plan as a line (it
 * carries over gaps), facts as dots, week labels underneath. SVG markup. */
export function sparkline(plan, facts, labels, { w = 132, h = 44 } = {}) {
  const idx = labels.map((_, i) => i).filter((i) => plan[i] != null || facts[i] != null);
  if (!idx.length) return '';
  const all = idx.flatMap((i) => [plan[i], facts[i]]).filter((v) => v != null);
  const lo = Math.min(...all), hi = Math.max(...all);
  const top = 6, bottom = 28;
  const x = (k) => (idx.length === 1 ? w / 2 : 10 + ((w - 20) * k) / (idx.length - 1));
  const y = (v) => (hi === lo ? (top + bottom) / 2 : bottom - ((bottom - top) * (v - lo)) / (hi - lo));
  let d = '';
  idx.forEach((i, k) => { if (plan[i] != null) d += `${d ? 'L' : 'M'}${x(k).toFixed(1)} ${y(plan[i]).toFixed(1)}`; });
  let marks = '';
  idx.forEach((i, k) => {
    if (plan[i] != null) marks += `<circle cx="${x(k).toFixed(1)}" cy="${y(plan[i]).toFixed(1)}" r="3" style="fill:var(--c1)"/>`;
    if (facts[i] != null) marks += `<circle cx="${x(k).toFixed(1)}" cy="${y(facts[i]).toFixed(1)}" r="3.5" style="fill:var(--c2)" stroke="var(--card)" stroke-width="1.5"/>`;
    marks += `<text x="${x(k).toFixed(1)}" y="${h - 3}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity=".6">${esc(labels[i])}</text>`;
  });
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="${d}" fill="none" style="stroke:var(--c1)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${marks}</svg>`;
}

/** Calendar heatmap: rows = weeks, columns = Mon..Sun, cell = minutes. */
export function heatmap(weeks, { days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'] } = {}) {
  let html = `<div class="heat" role="table" aria-label="Хвилини тренувань по днях"><div role="row" class="heat-row head"><span></span>${days.map((d) => `<span role="columnheader">${esc(d)}</span>`).join('')}</div>`;
  for (const w of weeks) {
    html += `<div role="row" class="heat-row"><span role="rowheader" class="heat-label">${esc(w.label)}</span>`;
    for (const c of w.cells) {
      if (c.future) { html += `<span role="cell" class="heat-cell future" aria-label="${esc(c.title)}: попереду"></span>`; continue; }
      const bin = heatBin(c.minutes);
      html += `<span role="cell" tabindex="0" class="heat-cell${c.today ? ' today' : ''}" style="background:${HEAT_BINS[bin].color}" aria-label="${esc(c.title)}: ${c.minutes} хв" data-tip="${tip(c.title, c.rows)}"></span>`;
    }
    html += '</div>';
  }
  html += `</div><div class="legend heat-legend"><span>хв за день:</span>${HEAT_BINS.map((b) => `<span><i style="background:${b.color}"></i>${b.label}</span>`).join('')}</div>`;
  return html;
}

export function legend(series) {
  return `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
}

/** The table view every chart offers: same numbers, no colour needed. */
export function tableView(labels, series, { unit = '', head = 'Тиждень' } = {}) {
  return `<details class="tbl"><summary>Таблиця</summary><div class="tbl-wrap"><table><thead><tr><th>${esc(head)}</th>${series.map((s) => `<th>${esc(s.name)}</th>`).join('')}</tr></thead><tbody>${labels.map((l, i) =>
    `<tr><th>${esc(l)}</th>${series.map((s) => `<td>${s.values[i] == null ? '—' : esc(fmt(s.values[i])) + (unit ? ' ' + esc(unit) : '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}

/** One shared tooltip for every [data-tip] mark: hover, focus and tap. */
export function installTooltips(root = document) {
  if (installTooltips.done) return;
  installTooltips.done = true;
  const box = document.createElement('div');
  box.className = 'tip';
  box.setAttribute('role', 'status');
  box.hidden = true;
  document.body.append(box);
  let current = null;
  const hide = () => { box.hidden = true; current?.classList.remove('on'); current = null; };
  const show = (el) => {
    if (current === el) return;
    current?.classList.remove('on');
    current = el;
    el.classList.add('on');
    let data;
    try { data = JSON.parse(el.getAttribute('data-tip')); } catch { return; }
    box.replaceChildren();
    const t = document.createElement('div');
    t.className = 'tip-title';
    t.textContent = data.t;
    box.append(t);
    for (const r of data.r ?? []) {
      const row = document.createElement('div');
      row.className = 'tip-row';
      if (r.color) { const k = document.createElement('i'); k.style.borderColor = r.color; row.append(k); }
      const v = document.createElement('b'); v.textContent = r.v;
      const l = document.createElement('span'); l.textContent = r.label ?? '';
      row.append(v, l);
      box.append(row);
    }
    box.hidden = false;
    const rect = el.getBoundingClientRect();
    const bw = box.offsetWidth, bh = box.offsetHeight;
    let left = rect.left + rect.width / 2 - bw / 2;
    left = Math.max(8, Math.min(window.innerWidth - bw - 8, left));
    let top = rect.top - bh - 8;
    if (top < 8) top = rect.bottom + 8;
    box.style.left = `${left + window.scrollX}px`;
    box.style.top = `${top + window.scrollY}px`;
  };
  const target = (e) => e.target.closest?.('[data-tip]');
  root.addEventListener('pointerover', (e) => { const el = target(e); if (el && e.pointerType === 'mouse') show(el); });
  root.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && target(e) && !e.relatedTarget?.closest?.('[data-tip]')) hide(); });
  root.addEventListener('pointerdown', (e) => {
    const el = target(e);
    if (!el) { hide(); return; }
    if (el.tagName === 'A' && e.pointerType !== 'mouse') return; // a tap on a link opens it
    if (current === el) hide(); else show(el);
  });
  root.addEventListener('focusin', (e) => { const el = target(e); if (el) show(el); });
  root.addEventListener('focusout', (e) => { if (target(e)) hide(); });
  window.addEventListener('scroll', hide, { passive: true });
  window.addEventListener('hashchange', hide);
}

/** Five heart-rate zones as one segmented bar (sequential ramp, 2px gaps), with a tooltip per zone. */
export const ZONE_COLORS = ['var(--z1)', 'var(--z2)', 'var(--z3)', 'var(--z4)', 'var(--z5)'];
export function zoneBar(minutes, floors = []) {
  const total = minutes.reduce((a, b) => a + b, 0) || 1;
  return `<div class="zbar" role="img" aria-label="${esc(minutes.map((v, i) => `зона ${i + 1}: ${v} хв`).join(', '))}">${minutes.map((v, i) => (v ? `<i style="flex:${v};background:${ZONE_COLORS[i]}" data-tip="${tip(`Зона ${i + 1}${floors[i] ? ` · від ${floors[i]} уд/хв` : ''}`, [{ v: `${v} хв`, label: `${Math.round((v / total) * 100)} % часу` }])}"></i>` : '')).join('')}</div>
    <div class="zkeys small muted">${minutes.map((v, i) => (v ? `<span><i style="background:${ZONE_COLORS[i]}"></i>зона ${i + 1}: ${v} хв</span>` : '')).join('')}</div>`;
}
/**
 * Value bar against the target range bracket (load focus, weekly sets per muscle). Rows outside the
 * range carry a text badge, so the state never rests on colour alone.
 */
export function focusBars(rows, { loadLabel = 'навантаження за 4 тижні', rangeLabel = 'норма Garmin', rangeWord = 'норма', decimals = 0, badges = null } = {}) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.load ?? 0, r.max ?? 0))) * 1.08;
  const pc = (v) => `${((v / max) * 100).toFixed(1)}%`;
  const n = (v) => (v == null ? '—' : (decimals ? String(Math.round(v * 10) / 10).replace('.', ',') : String(Math.round(v))));
  return `<div class="focus">${rows.map((r) => `<div class="row"><b class="fname">${esc(r.name)}${badges?.[r.state] ? ` <span class="badge ${r.state}">${esc(badges[r.state])}</span>` : ''}</b><span class="num small">${n(r.load)}${r.min != null ? ` <span class="muted">/ ${rangeWord} ${n(r.min)}–${n(r.max)}</span>` : ''}</span></div>
    ${r.short ? `<div class="small muted">${esc(r.short)}</div>` : ''}
    <div class="fbar ${r.state}" data-tip="${tip(r.name, [{ v: n(r.load), label: loadLabel }, { v: `${n(r.min)}–${n(r.max)}`, label: rangeLabel }, ...(r.extra ?? [])])}">${r.min != null ? `<span class="target" style="left:${pc(r.min)};width:${pc(r.max - r.min)}"></span>` : ''}<i style="width:${pc(r.load ?? 0)}"></i></div>`).join('')}</div>`;
}

// ------------------------------------------------------------ infographics --
/** Progress ring for one number against its maximum (a stat with a sense of "how full"). */
export function ring(value, max, { size = 72, stroke = 8, color = 'var(--teal)', label = '', sub = '' } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const share = Math.max(0, Math.min(1, max ? value / max : 0));
  return `<svg class="ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${esc(`${label} ${value} з ${max}`)}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".12" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" style="stroke:${color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${(c * share).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="${sub ? '47%' : '53%'}" text-anchor="middle" dominant-baseline="middle" font-size="${size / 3.6}" font-weight="700" fill="currentColor">${esc(label)}</text>
    ${sub ? `<text x="50%" y="70%" text-anchor="middle" font-size="${size / 7.5}" fill="currentColor" fill-opacity=".65">${esc(sub)}</text>` : ''}</svg>`;
}

/**
 * One overnight vital: today's value, how far from the personal norm, and the last two weeks as a
 * sparkline over the norm band. Points outside the band are marked; the newest point carries the
 * status colour, and the status is also an icon and words (never colour alone).
 */
export function vitalTile({ label, value, unit, decimals = 0, level = 'info', icon = 'i', delta = '', series = [], band = null, title = '' }) {
  const w = 148, h = 38, pad = 3;
  const vs = series.map((p) => p.value).filter((v) => v != null);
  let svg = '';
  if (vs.length >= 3) {
    let lo = Math.min(...vs, ...(band ?? [])), hi = Math.max(...vs, ...(band ?? []));
    if (hi === lo) { hi += 1; lo -= 1; }
    const x = (i) => pad + ((w - 2 * pad) * i) / Math.max(1, series.length - 1);
    const y = (v) => h - pad - ((h - 2 * pad) * (v - lo)) / (hi - lo);
    let d = '', pen = false, marks = '';
    series.forEach((p, i) => {
      if (p.value == null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`; pen = true;
      const out = band && (p.value < band[0] || p.value > band[1]);
      const lastPt = i === series.length - 1 || series.slice(i + 1).every((q) => q.value == null);
      if (lastPt) marks += `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="4" class="dot-${level}" stroke="var(--card)" stroke-width="2"/>`;
      else if (out) marks += `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="2.6" style="fill:var(--amber)"/>`;
    });
    const bandSvg = band ? `<rect x="0" y="${y(band[1]).toFixed(1)}" width="${w}" height="${Math.max(1, y(band[0]) - y(band[1])).toFixed(1)}" rx="3" fill="currentColor" fill-opacity=".08"/>` : '';
    svg = `<svg class="vspark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${bandSvg}<path d="${d}" fill="none" stroke="currentColor" stroke-opacity=".55" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>${marks}</svg>`;
  }
  const v = value == null ? '—' : String(+Number(value).toFixed(decimals)).replace('.', ',');
  return `<div class="vital ${level}" tabindex="0" data-tip="${tip(title || label, [{ v: `${v} ${unit}`, label: 'сьогодні' }, ...(delta ? [{ v: delta, label: '' }] : [])])}">
    <div class="v-head"><span>${esc(label)}</span><span class="lvl ${level}" aria-hidden="true">${esc(icon)}</span></div>
    <div class="v-val">${esc(v)}<small> ${esc(unit)}</small></div>
    <div class="v-delta">${esc(delta)}</div>${svg}</div>`;
}

/** Sets per week → one of the heat bins (one hue, light → dark). */
const VOL_BINS = [
  { max: 0, color: 'var(--heat0)', label: '0' }, { max: 3, color: 'var(--heat1)', label: '1–3' }, { max: 7, color: 'var(--heat2)', label: '4–7' },
  { max: 13, color: 'var(--heat3)', label: '8–13' }, { max: Infinity, color: 'var(--heat4)', label: '14+' },
];
const volColor = (v) => VOL_BINS.find((b) => v <= b.max).color;
// Stylised front and back figures; every shape names the muscle group it shows (null = not counted).
const BODY = {
  front: [
    ['ellipse', { cx: 80, cy: 22, rx: 13, ry: 15 }, null], ['rect', { x: 74, y: 35, width: 12, height: 9, rx: 3 }, null],
    ['ellipse', { cx: 52, cy: 56, rx: 11, ry: 10 }, 'shoulders'], ['ellipse', { cx: 108, cy: 56, rx: 11, ry: 10 }, 'shoulders'],
    ['rect', { x: 57, y: 46, width: 22, height: 26, rx: 8 }, 'chest'], ['rect', { x: 81, y: 46, width: 22, height: 26, rx: 8 }, 'chest'],
    ['ellipse', { cx: 45, cy: 85, rx: 7.5, ry: 15 }, 'biceps'], ['ellipse', { cx: 115, cy: 85, rx: 7.5, ry: 15 }, 'biceps'],
    ['ellipse', { cx: 40, cy: 117, rx: 6.5, ry: 15 }, null], ['ellipse', { cx: 120, cy: 117, rx: 6.5, ry: 15 }, null],
    ['rect', { x: 64, y: 75, width: 32, height: 50, rx: 9 }, 'core'],
    ['rect', { x: 57, y: 76, width: 6, height: 40, rx: 3 }, 'core'], ['rect', { x: 97, y: 76, width: 6, height: 40, rx: 3 }, 'core'],
    ['rect', { x: 60, y: 126, width: 40, height: 16, rx: 7 }, null],
    ['ellipse', { cx: 68, cy: 172, rx: 12.5, ry: 29 }, 'quads'], ['ellipse', { cx: 92, cy: 172, rx: 12.5, ry: 29 }, 'quads'],
    ['ellipse', { cx: 68, cy: 232, rx: 8, ry: 25 }, null], ['ellipse', { cx: 92, cy: 232, rx: 8, ry: 25 }, null],
  ],
  back: [
    ['ellipse', { cx: 80, cy: 22, rx: 13, ry: 15 }, null], ['rect', { x: 74, y: 35, width: 12, height: 9, rx: 3 }, null],
    ['path', { d: 'M62 44 L98 44 L104 60 L80 72 L56 60 Z' }, 'back'],
    ['ellipse', { cx: 52, cy: 56, rx: 11, ry: 10 }, 'shoulders'], ['ellipse', { cx: 108, cy: 56, rx: 11, ry: 10 }, 'shoulders'],
    ['path', { d: 'M57 63 L78 75 L76 104 L63 100 Z' }, 'back'], ['path', { d: 'M103 63 L82 75 L84 104 L97 100 Z' }, 'back'],
    ['ellipse', { cx: 45, cy: 85, rx: 7.5, ry: 15 }, 'triceps'], ['ellipse', { cx: 115, cy: 85, rx: 7.5, ry: 15 }, 'triceps'],
    ['ellipse', { cx: 40, cy: 117, rx: 6.5, ry: 15 }, null], ['ellipse', { cx: 120, cy: 117, rx: 6.5, ry: 15 }, null],
    ['rect', { x: 68, y: 104, width: 24, height: 22, rx: 6 }, 'lower_back'],
    ['ellipse', { cx: 70, cy: 138, rx: 11, ry: 11 }, 'glutes'], ['ellipse', { cx: 90, cy: 138, rx: 11, ry: 11 }, 'glutes'],
    ['ellipse', { cx: 68, cy: 177, rx: 11.5, ry: 25 }, 'hamstrings'], ['ellipse', { cx: 92, cy: 177, rx: 11.5, ry: 25 }, 'hamstrings'],
    ['ellipse', { cx: 68, cy: 228, rx: 8.5, ry: 21 }, 'calves'], ['ellipse', { cx: 92, cy: 228, rx: 8.5, ry: 21 }, 'calves'],
  ],
};
/**
 * Body map of weekly working sets: fill = sets (one-hue ramp), outline = below (amber) or above
 * (red) the group's range, and each part has its own tooltip. rows: volumeRows() output.
 */
export function bodyMap(rows, { fmt = (v) => String(v).replace('.', ','), colorOf = null, tipOf = null, legend = null, aria = 'Карта м’язів: підходи за тиждень', strokeOf = null } = {}) {
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  const fig = (side, dx) => BODY[side].map(([tag, attrs, key]) => {
    const r = key ? by[key] : null;
    const a = Object.entries(attrs).map(([k, v]) => `${k}="${k === 'd' ? String(v).replace(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g, (m, x, y) => `${+x + dx} ${y}`) : k === 'cx' || k === 'x' ? v + dx : v}"`).join(' ');
    if (!r) return `<${tag} ${a} class="body-off"/>`;
    const stroke = strokeOf ? strokeOf(r) : r.state === 'short' ? 'var(--amber)' : r.state === 'over' ? 'var(--bad)' : 'var(--card)';
    const w = strokeOf ? (stroke === 'var(--card)' ? 1.5 : 2.6) : r.state === 'ok' ? 1.5 : 2.6;
    if (colorOf) return `<${tag} ${a} class="mus" tabindex="0" style="fill:${colorOf(r)};stroke:${stroke};stroke-width:${w}" data-tip="${tip(r.name, tipOf(r))}"/>`;
    return `<${tag} ${a} class="mus" tabindex="0" style="fill:${volColor(r.load)};stroke:${stroke};stroke-width:${w}" data-tip="${tip(r.name, [{ v: `${fmt(r.load)} підх.`, label: 'у плані тижня' }, { v: `${r.min}–${r.max}`, label: 'орієнтир' }, ...(r.done ? [{ v: fmt(r.done), label: 'виконано' }] : []), ...(r.state !== 'ok' ? [{ v: r.state === 'short' ? 'мало' : 'забагато', label: '' }] : [])])}"/>`;
  }).join('');
  return `<figure class="bodymap"><svg viewBox="0 0 330 268" role="img" aria-label="${esc(aria)}">
      ${fig('front', 0)}${fig('back', 170)}
      <text x="80" y="266" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity=".6">спереду</text><text x="250" y="266" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity=".6">ззаду</text></svg>
    <figcaption class="legend">${legend ?? `${VOL_BINS.map((b) => `<span><i style="background:${b.color}"></i>${b.label}</span>`).join('')}<span class="small muted">підх./тиж.</span>
      <span><i class="ring-amber"></i>менше орієнтиру</span><span><i class="ring-bad"></i>більше</span>`}</figcaption></figure>`;
}

/**
 * The year as 365 thin stripes: one per day, coloured by training minutes on the heatmap ramp; days
 * still to come are left blank. Life events (illness, trips) sit as a thin band underneath. Month
 * names below, each as wide as its days. Returns HTML.
 */
export function yearStripes(year, days, { today, events = [] } = {}) {
  const y = +year, first = Date.UTC(y, 0, 1), n = (Date.UTC(y + 1, 0, 1) - first) / 864e5;
  const iso = (i) => new Date(first + i * 864e5).toISOString().slice(0, 10);
  let bars = '';
  for (let i = 0; i < n; i += 1) {
    const d = iso(i);
    if (d > today) continue;
    const m = days[d]?.minutes ?? 0;
    bars += `<rect x="${i}" y="0" width="1.05" height="60" fill="${HEAT_BINS[heatBin(m)].color}"/>`;
  }
  const spans = eventSpans(Array.from({ length: n }, (_, i) => ({ from: iso(i) })), events.filter((e) => e.kind !== 'test'));
  const marks = spans.map((e) => `<rect class="ev-${e.kind}-mark" x="${e.i0}" y="64" width="${Math.max(1.5, e.i1 - e.i0)}" height="6" rx="1"/>`).join('');
  const monthDays = Array.from({ length: 12 }, (_, k) => (Date.UTC(y, k + 1, 1) - Date.UTC(y, k, 1)) / 864e5);
  const names = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
  return `<div class="stripes"><svg viewBox="0 0 ${n} 70" preserveAspectRatio="none" role="img" aria-label="Хвилини тренувань за кожен день ${year} року">${bars}${marks}</svg>
    <div class="months" style="grid-template-columns:${monthDays.map((d) => `${d}fr`).join(' ')}">${names.map((x) => `<span>${x}</span>`).join('')}</div></div>`;
}

/** Freshness on the body: the more tired, the warmer (one hue, amber); fresh muscles stay neutral. */
export const FRESH_BINS = [
  { min: 90, color: 'var(--heat0)', label: '90–100 %' },
  { min: 70, color: 'color-mix(in srgb, var(--amber) 30%, var(--heat0))', label: '70–89 %' },
  { min: 50, color: 'color-mix(in srgb, var(--amber) 60%, var(--heat0))', label: '50–69 %' },
  { min: 0, color: 'var(--amber)', label: 'нижче 50 %' },
];
export function freshnessMap(rows, { sore = [] } = {}) {
  const color = (r) => FRESH_BINS.find((b) => r.fresh >= b.min).color;
  return bodyMap(rows, {
    aria: 'Свіжість м’язів зараз',
    colorOf: color,
    strokeOf: (r) => (sore.includes(r.key) ? 'var(--bad)' : 'var(--card)'),
    tipOf: (r) => [{ v: `${r.fresh} %`, label: 'свіжість' }, ...r.sources.slice(0, 3).map((x) => ({ v: `−${x.pct} %`, label: `${x.name}, ${x.date.slice(8, 10)}.${x.date.slice(5, 7)}` })), ...(sore.includes(r.key) ? [{ v: 'болить', label: 'твоя позначка' }] : [])],
    legend: `${FRESH_BINS.map((b) => `<span><i style="background:${b.color}"></i>${b.label}</span>`).join('')}${sore.length ? '<span><i class="ring-bad"></i>болить</span>' : ''}`,
  });
}

/** «Що на тебе впливає»: one row per effect, a bar out from the centre — left worse, right better. */
export function effectRows(rows, { fmt = (v) => String(v).replace('.', ',') } = {}) {
  const top = Math.max(5, ...rows.map((r) => Math.abs(r.pct ?? 0)));
  return `<ul class="effects">${rows.map((r) => {
    const w = (Math.abs(r.pct ?? 0) / top) * 50;
    const sign = r.diff > 0 ? '+' : r.diff < 0 ? '−' : '';
    return `<li tabindex="0" data-tip="${tip(r.cause, [{ v: `${sign}${fmt(Math.abs(r.diff))} ${r.unit}`, label: 'в середньому' }, { v: `${r.n[0]} проти ${r.n[1]}`, label: 'ночей / днів' }])}">
      <div class="eff-head"><b>${esc(r.cause)}</b><span class="small muted">${r.n[0]} проти ${r.n[1]}</span></div>
      <div class="eff-bar"><span class="axis"></span><i class="${r.good ? 'better' : 'worse'}" style="${r.good ? 'left:50%' : `left:${50 - w}%`};width:${w}%"></i></div>
      <div class="small">${esc(`${sign}${fmt(Math.abs(r.diff))} ${r.unit}`)}${r.pct != null ? ` (${sign}${Math.abs(r.pct)} %)` : ''} · <span class="${r.good ? 'ok-t' : 'warn-t'}">${r.good ? 'краще' : 'гірше'}</span></div></li>`;
  }).join('')}</ul><div class="eff-scale small muted"><span>← гірше</span><span>краще →</span></div>`;
}

/** Sleep window: each night a bar from bedtime to wake-up on a 18:00 → 12:00 axis, shaded by the night's score. */
export function sleepWindowSvg(nights) {
  const W = 330, rowH = 16, top = 18, left = 40, right = 34, span = 18 * 60;
  const x = (m) => left + ((W - left - right) * Math.min(span, Math.max(0, m))) / span;
  const ticks = [[3 * 60, '21'], [6 * 60, '00'], [9 * 60, '03'], [12 * 60, '06'], [15 * 60, '09'], [18 * 60, '12']];
  const H = top + nights.length * rowH + 8;
  const shade = (s) => (s == null ? 'var(--line)' : s >= 80 ? 'var(--teal)' : s >= 60 ? 'color-mix(in srgb, var(--teal) 55%, var(--line))' : 'var(--amber)');
  let out = ticks.map(([m, l]) => `<line x1="${x(m)}" x2="${x(m)}" y1="${top - 4}" y2="${H - 6}" stroke="currentColor" stroke-opacity="${l === '00' ? '.25' : '.08'}"/><text x="${x(m)}" y="${top - 7}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity=".6">${l}</text>`).join('');
  nights.forEach((n, i) => {
    const y = top + i * rowH;
    out += `<text x="${left - 6}" y="${y + 11}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".65">${esc(`${n.date.slice(8, 10)}.${n.date.slice(5, 7)}`)}</text>`;
    out += `<g tabindex="0" data-tip="${tip(`Ніч на ${n.date.slice(8, 10)}.${n.date.slice(5, 7)}`, [{ v: `${n.bedText} → ${n.wakeText}`, label: 'відбій → підйом' }, { v: n.hours != null ? `${String(n.hours).replace('.', ',')} год` : '—', label: 'сон' }, { v: n.score ?? '—', label: 'оцінка сну' }])}"><rect x="${x(n.bed).toFixed(1)}" y="${y + 3}" width="${Math.max(3, x(n.wake) - x(n.bed)).toFixed(1)}" height="${rowH - 6}" rx="4" fill="${shade(n.score)}"/></g>`;
    if (n.hours != null) out += `<text x="${W - right + 4}" y="${y + 11}" font-size="10" fill="currentColor" fill-opacity=".75">${String(n.hours).replace('.', ',')}</text>`;
  });
  return `<svg class="sleepwin" viewBox="0 0 ${W} ${H}" role="img" aria-label="Вікно сну: відбій і підйом за ночами">${out}</svg>
    <div class="legend"><span><i style="background:var(--teal)"></i>оцінка 80+</span><span><i style="background:color-mix(in srgb, var(--teal) 55%, var(--line))"></i>60–79</span><span><i style="background:var(--amber)"></i>нижче 60</span><span class="small muted">справа — годин сну</span></div>`;
}

/** Zone minutes per week as stacked columns (zone 1 at the bottom), with a 2px gap between segments. */
export function zoneWeeks(el, weeks, labels) {
  frame(el, (W, H) => {
    const m = { l: 36, r: 8, t: 22, b: 34 };
    const top = Math.max(10, niceMax(Math.max(1, ...weeks.map((w) => w.total))));
    const { out, step } = axes(W, H, m, top, 4, 'хв', labels, 'тиждень');
    const bw = Math.min(30, step * 0.6);
    let bars = '';
    weeks.forEach((w, i) => {
      let y = H - m.b;
      w.minutes.forEach((v, z) => {
        if (!v) return;
        const h = ((H - m.t - m.b) * v) / top;
        bars += `<rect x="${(m.l + step * i + step / 2 - bw / 2).toFixed(1)}" y="${(y - h + 1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, h - 2).toFixed(1)}" rx="2" fill="var(--z${z + 1})"/>`;
        y -= h;
      });
    });
    const cols = labels.map((l, i) => `<g class="col" tabindex="0" data-tip="${tip(l, [...weeks[i].minutes.map((v, z) => ({ v: `${v} хв`, label: `зона ${z + 1}`, color: `var(--z${z + 1})` })).reverse(), { v: weeks[i].easy != null ? `${weeks[i].easy} % / ${weeks[i].hard} %` : '—', label: 'легке / інтенсивне' }])}"><rect x="${m.l + step * i}" y="${m.t}" width="${step}" height="${H - m.t - m.b}" fill="transparent"/></g>`).join('');
    return out + bars + cols;
  });
}

/** An exercise's dose over time as steps: the line holds until the rules change it. */
export function staircase(points, { unit = '' } = {}) {
  if (points.length < 2) return '';
  const W = 330, H = 120, m = { l: 30, r: 34, t: 14, b: 22 };
  const vals = points.map((p) => p.value);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max(1, (hi - lo) * 0.2);
  const y = (v) => H - m.b - ((H - m.t - m.b) * (v - (lo - pad))) / (hi + pad - (lo - pad));
  const x = (i) => m.l + ((W - m.l - m.r) * i) / (points.length - 1);
  let d = `M${x(0)} ${y(vals[0])}`;
  for (let i = 1; i < points.length; i += 1) d += `H${x(i).toFixed(1)}V${y(vals[i]).toFixed(1)}`;
  const dots = points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="4" fill="${p.done ? 'var(--teal)' : 'var(--card)'}" stroke="var(--teal)" stroke-width="2" tabindex="0" data-tip="${tip(p.label, [{ v: `${String(p.value).replace('.', ',')} ${unit}`, label: p.what ?? '' }, { v: p.state, label: '' }])}"/>`).join('');
  const lab = (i) => `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity=".6">${esc(points[i].short)}</text>`;
  const every = Math.ceil(points.length / 6);
  return `<svg class="stairs" viewBox="0 0 ${W} ${H}" role="img" aria-label="Як змінювалась доза">
    <text x="${m.l - 6}" y="${y(hi) + 4}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".65">${String(hi).replace('.', ',')}</text>
    <text x="${m.l - 6}" y="${y(lo) + 4}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".65">${String(lo).replace('.', ',')}</text>
    <path d="${d}" fill="none" stroke="var(--teal)" stroke-width="2" stroke-linejoin="round"/>${dots}
    <text x="${x(points.length - 1) + 8}" y="${y(vals.at(-1)) + 4}" font-size="11" fill="currentColor">${String(vals.at(-1)).replace('.', ',')}</text>
    ${points.map((_, i) => (i % every === 0 || i === points.length - 1 ? lab(i) : '')).join('')}</svg>`;
}

/**
 * Athlete profile from benchmark results: one axis per test, each scaled to the best result ever on
 * it (time inverted: faster = further out). The latest test is the filled shape, the one before it
 * a dashed outline. Needs two tests for a comparison; values are written at the tips.
 */
export function athleteRadar(axes) {
  const n = axes.length;
  if (n < 3) return '';
  const W = 330, H = 270, cx = W / 2, cy = 142, R = 92;
  const pt = (i, f) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [cx + Math.cos(a) * R * f, cy + Math.sin(a) * R * f]; };
  const poly = (fs) => fs.map((f, i) => pt(i, Math.max(0.04, f)).map((v) => v.toFixed(1)).join(',')).join(' ');
  let out = [0.25, 0.5, 0.75, 1].map((f) => `<polygon points="${poly(axes.map(() => f))}" fill="none" stroke="currentColor" stroke-opacity="${f === 1 ? '.25' : '.1'}"/>`).join('');
  out += axes.map((_, i) => { const [x, y] = pt(i, 1); return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-opacity=".12"/>`; }).join('');
  if (axes.some((a) => a.prev != null)) out += `<polygon class="radar-prev" points="${poly(axes.map((a) => a.prev ?? 0))}"/>`;
  out += `<polygon class="radar-now" points="${poly(axes.map((a) => a.now ?? 0))}"/>`;
  out += axes.map((a, i) => { const [x, y] = pt(i, a.now ?? 0); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="var(--teal)" stroke="var(--card)" stroke-width="1.5"/>`; }).join('');
  out += axes.map((a, i) => {
    const [x, y] = pt(i, 1.2);
    const anchor = Math.abs(x - cx) < 8 ? 'middle' : x > cx ? 'start' : 'end';
    return `<text x="${x.toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="${anchor}" font-size="10.5" fill="currentColor" fill-opacity=".75">${esc(a.label)}</text><text x="${x.toFixed(1)}" y="${(y + 9).toFixed(1)}" text-anchor="${anchor}" font-size="11" font-weight="700" fill="currentColor">${esc(a.text)}</text>`;
  }).join('');
  return `<svg class="radar" viewBox="0 0 ${W} ${H}" role="img" aria-label="Профіль атлета за контрольними тестами">${out}</svg>
    <div class="legend"><span><i style="background:var(--teal)"></i>останній тест</span>${axes.some((a) => a.prev != null) ? '<span><i class="radar-key"></i>попередній</span>' : ''}<span class="small muted">край — твій найкращий результат</span></div>`;
}

/** Body Battery per day: charged up, drained down from the middle line; training days get a dot. */
export function batteryDays(days) {
  if (!days.length) return '';
  const W = 330, H = 150, m = { l: 26, r: 6, t: 10, b: 20 }, mid = (H - m.b + m.t) / 2;
  const top = Math.max(50, ...days.map((d) => Math.max(d.up ?? 0, d.down ?? 0)));
  const step = (W - m.l - m.r) / days.length, bw = Math.min(14, step * 0.6);
  const h = (v) => ((mid - m.t) * v) / top;
  let out = `<line x1="${m.l}" x2="${W - m.r}" y1="${mid}" y2="${mid}" stroke="currentColor" stroke-opacity=".3"/>
    <text x="${m.l - 4}" y="${m.t + 8}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".6">+${top}</text><text x="${m.l - 4}" y="${H - m.b}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".6">−${top}</text>`;
  days.forEach((d, i) => {
    const x = m.l + step * i + step / 2 - bw / 2;
    if (d.up) out += `<rect x="${x.toFixed(1)}" y="${(mid - h(d.up)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, h(d.up) - 1).toFixed(1)}" rx="2" fill="var(--teal)"/>`;
    if (d.down) out += `<rect x="${x.toFixed(1)}" y="${(mid + 1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, h(d.down) - 1).toFixed(1)}" rx="2" fill="var(--amber)"/>`;
    if (d.trained) out += `<circle cx="${(x + bw / 2).toFixed(1)}" cy="${H - m.b + 4}" r="2.6" fill="var(--ink)"/>`;
    const every = Math.ceil(days.length / 7);
    if (i % every === 0 || (i === days.length - 1 && i % every >= every / 2)) out += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 2}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity=".6">${esc(d.label)}</text>`;
    out += `<rect x="${(m.l + step * i).toFixed(1)}" y="${m.t}" width="${step.toFixed(1)}" height="${H - m.t - m.b}" fill="transparent" tabindex="0" data-tip="${tip(d.title, [{ v: `+${d.up ?? '—'}`, label: 'заряд', color: 'var(--teal)' }, { v: `−${d.down ?? '—'}`, label: 'витрата', color: 'var(--amber)' }, ...(d.trained ? [{ v: `${d.trained} хв`, label: 'тренування' }] : [])])}"/>`;
  });
  return `<svg class="battery" viewBox="0 0 ${W} ${H}" role="img" aria-label="Body Battery: заряд і витрата по днях">${out}</svg>
    <div class="legend"><span><i style="background:var(--teal)"></i>заряд за добу</span><span><i style="background:var(--amber)"></i>витрата</span><span><i style="background:var(--ink);border-radius:50%"></i>день із тренуванням</span></div>`;
}
