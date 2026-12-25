// BoxFinder rules, kept apart from the screens so they can move to the database unchanged.
// Every action returns a new state, or throws an Error whose message is shown to staff.
// box: { b, s, w, p: pallet or '', r: rack (only used when there is no pallet), c: [[part, qty, inAudit, checked]], st: 'In' | 'Out', to }

export const DESTINATIONS = ['Warehouse 1', 'Shelves', 'Discard'];
export const clean = (v) => (v || '').trim().toUpperCase();
const fail = (msg) => { throw new Error(msg); };

export function newState(list, racks) {
  const boxes = {}; const pallets = {};
  list.forEach((x) => { boxes[x.b] = { ...x, st: 'In' }; if (x.p) pallets[x.p] = x.r; });
  return { boxes, pallets, racks: [...racks], log: [] };
}

// Easiest to reach first. In rack 1B-06, 1B is the bay and 06 the row; a higher row is higher up.
// Anything that isn't bay-row (such as upstairs shelves, U7-A-4) goes last.
const byText = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const rowOf = (rack) => { const m = /^\d[A-Z]-(\d+)[A-Z]?$/.exec(rack); return m ? Number(m[1]) : Infinity; };
export function byReach(a, b) {
  const x = rowOf(a.r); const y = rowOf(b.r);
  return (x === y ? 0 : x - y) || byText(a.r, b.r) || byText(a.b, b.b);
}

export const rackOf = (s, box) => (box.p ? s.pallets[box.p] : box.r);
export const spot = (s, box) => (box.p ? `Pallet ${box.p}, rack ${rackOf(s, box)}` : `Rack ${box.r}, no pallet`);
export const placeText = (s, place) => (place.type === 'pallet' ? `Pallet ${place.id}, rack ${s.pallets[place.id]}` : `Rack ${place.id}, no pallet`);
export const boxesOn = (s, pallet) => Object.values(s.boxes).filter((x) => x.st === 'In' && x.p === pallet);
export const listInside = (s) => Object.values(s.boxes).filter((x) => x.st === 'In').map((x) => ({ ...x, r: rackOf(s, x) }));

const entry = (staff, act, box, extra) => ({
  t: new Date().toISOString(), who: staff.name, act, b: box.b, items: box.c.map(([part, qty]) => `${qty} x ${part}`).join(', '), ...extra,
});
const checkPlace = (s, place) => {
  if (!place) fail('Choose a pallet or rack from the list.');
  if (place.type === 'pallet' ? !s.pallets[place.id] : !s.racks.includes(place.id)) fail(`${place.id} isn\u2019t on the list.`);
};
const put = (box, place) => ({ ...box, st: 'In', to: undefined, p: place.type === 'pallet' ? place.id : '', r: place.type === 'rack' ? place.id : '' });

// What stops a box being scanned into each action. Returns the box, or null for a new box.
export function scanFor(s, action, raw, staff) {
  const code = clean(raw);
  if (!code) fail('Scan or type a box barcode.');
  const box = s.boxes[code];
  if (action === 'checkin') {
    if (box?.st === 'In') fail(`This box is already in: ${spot(s, box)}. Use Move to change its spot.`);
    if (box && !box.c.some(([, qty]) => qty > 0)) fail('This box was emptied. It can\u2019t be checked in again.');
    if (!box && !staff.admin) fail('Box not found. Ask Air or Vannaret to add it.');
    return box || null;
  }
  if (!box) fail(staff.admin ? 'Box not found. Add it with Check In first.' : 'Box not found. Ask Air or Vannaret to add it.');
  if (box.st === 'Out') fail(`This box is already out (${box.to}).`);
  return box;
}

export function checkIn(s, { code, place, details }, staff) {
  const id = clean(code);
  const known = scanFor(s, 'checkin', id, staff);
  checkPlace(s, place);
  if (!known) {
    if (!details?.part) fail('Choose the part from the list.');
    if (!(Number.isInteger(details.qty) && details.qty > 0)) fail('Enter how many are in the box.');
  }
  const box = put(known || { b: id, s: '', w: 'WH-02', c: [[details.part, details.qty, 1, 1]] }, place);
  const next = { ...s, boxes: { ...s.boxes, [id]: box } };
  return { ...next, log: [entry(staff, known ? 'Check in' : 'Check in, new box', box, { from: known ? known.to : 'Not in list', to: spot(next, box) }), ...s.log] };
}

export function moveBoxes(s, { codes, place }, staff) {
  if (!codes.length) fail('Scan at least one box.');
  checkPlace(s, place);
  const boxes = { ...s.boxes }; const lines = [];
  codes.forEach((code) => {
    const box = scanFor(s, 'move', code, staff);
    boxes[box.b] = put(box, place);
    lines.push(entry(staff, 'Move', box, { from: spot(s, box), to: placeText(s, place) }));
  });
  return { ...s, boxes, log: [...lines, ...s.log] };
}

export function movePallet(s, { pallet, rack }, staff) {
  if (!s.pallets[pallet]) fail('Choose a pallet from the list.');
  if (!s.racks.includes(rack)) fail('Choose a rack from the list.');
  if (s.pallets[pallet] === rack) fail(`Pallet ${pallet} is already on rack ${rack}.`);
  const next = { ...s, pallets: { ...s.pallets, [pallet]: rack } };
  const lines = boxesOn(s, pallet).map((box) => entry(staff, 'Move pallet', box, { from: spot(s, box), to: spot(next, box) }));
  return { ...next, log: [...lines, ...s.log] };
}

export function checkOut(s, { codes, dest }, staff) {
  if (!codes.length) fail('Scan at least one box.');
  if (!DESTINATIONS.includes(dest)) fail('Choose where the boxes are going.');
  const boxes = { ...s.boxes }; const lines = [];
  codes.forEach((code) => {
    const box = scanFor(s, 'checkout', code, staff);
    boxes[box.b] = { ...box, st: 'Out', to: dest };
    lines.push(entry(staff, 'Check out', box, { from: spot(s, box), to: dest }));
  });
  return { ...s, boxes, log: [...lines, ...s.log] };
}

// counted: pieces in the box before taking any. Asked once per part, because the opening figure is from the old listing.
export function takePieces(s, { code, part, take, counted }, staff) {
  const box = scanFor(s, 'take', code, staff);
  const line = box.c.find(([p]) => p === part) || fail('Choose the part.');
  const start = line[3] ? line[1] : counted;
  if (!(Number.isInteger(start) && start >= 0)) fail('Enter how many are in the box now.');
  if (!(Number.isInteger(take) && take > 0)) fail('Enter how many you\u2019re taking.');
  if (take > start) fail(`There are only ${start} in the box.`);
  const left = start - take;
  const c = box.c.map((x) => (x === line ? [part, left, 1, 1] : x));
  const empty = c.every(([, qty]) => qty === 0);
  const after = { ...box, c, ...(empty ? { st: 'Out', to: 'Empty' } : {}) };
  const base = { t: new Date().toISOString(), who: staff.name, b: box.b };
  const lines = [{ ...base, act: 'Take pieces', items: `${take} x ${part}`, from: spot(s, box), to: empty ? 'Taken, box now empty' : `Taken, ${left} left` }];
  if (start !== line[1]) lines.push({ ...base, act: 'Count corrected', items: part, from: `${line[1]} on the list`, to: `${start} counted` });
  return { ...s, boxes: { ...s.boxes, [box.b]: after }, log: [...lines, ...s.log] };
}

export function addPlace(s, { type, id: raw, rack }, staff) {
  if (!staff.admin) fail('Only Air or Vannaret can add a pallet or rack.');
  const id = clean(raw).replace(/^PALLET\s*/, '');
  if (!/^[A-Z0-9][A-Z0-9-]{0,9}$/.test(id)) fail('Use letters and numbers only, like B72 or 3A-07.');
  if (type === 'rack') {
    if (s.racks.includes(id)) fail(`Rack ${id} is already on the list.`);
    return { ...s, racks: [...s.racks, id].sort() };
  }
  if (Object.keys(s.pallets).some((p) => clean(p) === id)) fail(`Pallet ${id} is already on the list.`);
  if (!s.racks.includes(rack)) fail('Choose the rack for this pallet.');
  return { ...s, pallets: { ...s.pallets, [id]: rack } };
}
