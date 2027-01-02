// Body check-ins without counting food: progress photos every 4 weeks and the
// waist every 2 weeks. Only dates and centimetres are stored (body.json in the
// data branch); the photos stay in the phone's gallery.

export const BODY_RULE = { photoDays: 28, waistDays: 14, waistShare: 0.45 };

const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function emptyBody() {
  return { format: 'mygarmin-body-v1', height_cm: null, photos: [], waist: [], bought: {} };
}

/** What is due today: the next photo and waist dates, the waist target (0.45 × height). */
export function bodyDue(body, today) {
  const b = { ...emptyBody(), ...(body ?? {}) };
  const photos = [...b.photos].filter((d) => d <= today).sort();
  const waist = [...b.waist].filter((w) => w?.date <= today && w.cm > 0).sort((x, y) => (x.date < y.date ? -1 : 1));
  const lastPhoto = photos.at(-1) ?? null;
  const lastWaist = waist.at(-1) ?? null;
  const photoNext = lastPhoto ? addDays(lastPhoto, BODY_RULE.photoDays) : today;
  const waistNext = lastWaist ? addDays(lastWaist.date, BODY_RULE.waistDays) : today;
  const target = b.height_cm ? Math.round(b.height_cm * BODY_RULE.waistShare) : null;
  const first = waist[0] ?? null;
  return {
    photo: { last: lastPhoto, next: photoNext, due: photoNext <= today, count: photos.length },
    waist: {
      last: lastWaist, next: waistNext, due: waistNext <= today, count: waist.length,
      change: first && lastWaist && first !== lastWaist ? +(lastWaist.cm - first.cm).toFixed(1) : null,
      toGo: target && lastWaist ? +(lastWaist.cm - target).toFixed(1) : null,
    },
    target,
  };
}

/** Record a photo day or a waist measurement (one per day: a new value replaces that day's). */
export function withPhoto(body, date) {
  const b = { ...emptyBody(), ...(body ?? {}) };
  return { ...b, photos: [...new Set([...b.photos, date])].sort() };
}
export function withWaist(body, date, cm) {
  const b = { ...emptyBody(), ...(body ?? {}) };
  if (!(cm >= 40 && cm <= 200)) throw new Error('Талія — від 40 до 200 см');
  return { ...b, waist: [...b.waist.filter((w) => w.date !== date), { date, cm: Math.round(cm * 10) / 10 }].sort((x, y) => (x.date < y.date ? -1 : 1)) };
}
export function withBought(body, id, date) {
  const b = { ...emptyBody(), ...(body ?? {}) };
  const bought = { ...b.bought };
  if (date) bought[id] = date; else delete bought[id];
  return { ...b, bought };
}
