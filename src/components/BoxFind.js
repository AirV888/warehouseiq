import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import BarcodeModal from './BarcodeModal';

// BoxFinder: Find a Box. Reads the audited box list; nothing is written back yet.
// box = { b: barcode, s: supplier, w: warehouse, p: pallet, r: rack, c: [[partId, qty, audited]] }

const LOCK_AFTER_MS = 10 * 60 * 1000;
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const clean = (v) => (v || '').trim().toUpperCase();
const plural = (n, one, many) => `${n.toLocaleString('en-AU')} ${n === 1 ? one : many}`;

// ─── PIN gate ─────────────────────────────────────────────
// checkPin(pin) resolves to a staff member { name } or null.
export function PinGate({ checkPin, hint, staff, setStaff, onBack, children }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!staff) return undefined;
    let timer;
    const reset = () => { clearTimeout(timer); timer = setTimeout(() => setStaff(null), LOCK_AFTER_MS); };
    reset();
    const events = ['pointerdown', 'keydown'];
    events.forEach((e) => window.addEventListener(e, reset));
    return () => { clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, reset)); };
  }, [staff, setStaff]);

  if (staff) return children;

  const submit = async (e) => {
    e.preventDefault();
    const found = await checkPin(pin);
    setPin('');
    if (found) { setError(''); setStaff(found); } else setError('That PIN isn\u2019t right. Try again.');
  };

  return (
    <div className="result-screen">
      <button className="back-btn" onClick={onBack}>Back</button>
      <div className="bin-run-header">
        <h2 className="bin-run-title">ENTER YOUR PIN</h2>
        <p className="bin-run-sub">BoxFinder uses it to record who did what. It locks again after 10 minutes without use.</p>
      </div>
      <form className="search-form" onSubmit={submit}>
        <input
          className="search-input bf-pin" type="password" inputMode="numeric" autoComplete="off"
          maxLength={4} value={pin} autoFocus aria-label="PIN"
          onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setError(''); }}
        />
        {error && <p className="bf-error" role="alert">{error}</p>}
        <button className="search-btn" type="submit" disabled={pin.length < 4}>UNLOCK</button>
      </form>
      {hint && <p className="box-soon">{hint}</p>}
    </div>
  );
}

// ─── Find a Box ───────────────────────────────────────────
export function FindBox({ boxes, gone = {}, products, staff, onLock, onBack, listNote }) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState(null); // { type: 'box' | 'part' | 'none', id }
  const [letters, setLetters] = useState(false);
  const [camera, setCamera] = useState(false);
  const inputRef = useRef(null);

  const { byBarcode, byPart } = useMemo(() => {
    const barcodes = new Map(); const parts = new Map();
    boxes.forEach((box) => {
      barcodes.set(box.b, box);
      box.c.forEach(([part, qty]) => { if (!qty) return; if (!parts.has(part)) parts.set(part, []); parts.get(part).push(box); });
    });
    return { byBarcode: barcodes, byPart: parts };
  }, [boxes]);
  const productById = useMemo(() => new Map(products.map((p) => [p.PartID_upper, p])), [products]);

  // Every PartFinder part, plus any audited part PartFinder doesn't know. Audited parts come first.
  const partIds = useMemo(() => (
    [...new Set([...byPart.keys(), ...productById.keys()])]
      .sort((a, b) => (byPart.has(b) - byPart.has(a)) || natural(a, b))
  ), [byPart, productById]);
  const matchParts = useCallback((q) => partIds.filter((p) => p.includes(q)), [partIds]);

  const search = useCallback((raw) => {
    const q = clean(raw);
    if (!q) return;
    setQuery(q);
    if (byBarcode.has(q)) setPicked({ type: 'box', id: q });
    else if (gone[q]) setPicked({ type: 'gone', id: q });
    else if (byPart.has(q)) setPicked({ type: 'part', id: q });
    else if (productById.has(q)) setPicked({ type: 'none', id: q });
    else {
      // Part of a number: open the only match, or list them all.
      const matches = q.length >= 2 ? matchParts(q) : [];
      if (matches.length === 1) { search(matches[0]); return; }
      setPicked(matches.length ? { type: 'many', id: q, matches } : { type: 'none', id: q });
    }
    // Select the text so the next scan or typed number replaces it.
    setTimeout(() => inputRef.current?.select(), 0);
  }, [byBarcode, byPart, productById, matchParts, gone]);

  const suggestions = useMemo(() => {
    const q = clean(query);
    if (picked || q.length < 2) return [];
    const parts = matchParts(q).slice(0, 8).map((p) => ({
      id: p, note: byPart.has(p) ? plural(byPart.get(p).length, 'box', 'boxes') : 'Not audited yet',
    }));
    const codes = [];
    for (const box of boxes) {
      if (parts.length + codes.length >= 8) break;
      if (box.b.includes(q)) codes.push({ id: box.b, note: `Rack ${box.r}` });
    }
    return [...parts, ...codes];
  }, [query, picked, byPart, boxes, matchParts]);

  const toggleKeys = () => {
    setLetters((v) => !v);
    inputRef.current?.blur();
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  return (
    <div className="result-screen">
      {camera && (
        <BarcodeModal hint="Point your camera at the box label" onClose={() => setCamera(false)}
          onDetect={(code) => { setCamera(false); search(code); }} />
      )}
      <div className="bf-top">
        <button className="back-btn" onClick={onBack}>Back</button>
        <button className="bf-user" onClick={onLock}>{staff.name} · Lock</button>
      </div>
      <div className="bin-run-header">
        <h2 className="bin-run-title">FIND A BOX</h2>
        <p className="bin-run-sub">Type a part number or box barcode, or scan the label.</p>
        {listNote && <p className="bf-hint">{listNote}</p>}
      </div>

      <form className="search-form" onSubmit={(e) => { e.preventDefault(); search(query); }}>
        <div className="typeahead-group">
          <div className="search-row">
            <input
              ref={inputRef} id="bf-search" className="search-input" type="search" value={query} autoFocus
              inputMode={letters ? 'text' : 'numeric'} autoCapitalize="characters" autoCorrect="off"
              autoComplete="off" spellCheck={false} placeholder="Part or barcode"
              aria-label="Part number or box barcode"
              onChange={(e) => { setQuery(e.target.value); setPicked(null); }}
            />
            <button type="button" className="icon-btn bf-keys" onClick={toggleKeys}
              aria-label={letters ? 'Switch to number keypad' : 'Switch to letter keyboard'}>{letters ? '123' : 'ABC'}</button>
            <button type="button" className="icon-btn bf-keys" onClick={() => setCamera(true)} aria-label="Scan with camera">SCAN</button>
          </div>
          {suggestions.length > 0 && (
            <ul className="suggestions" aria-label="Matches">
              {suggestions.map((s) => (
                <li key={s.id}>
                  <button type="button" className="suggestion-item bf-sug" onClick={() => search(s.id)}>
                    <span className="sug-id">{s.id}</span><span className="sug-desc">{s.note}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="submit" className="search-btn">FIND</button>
      </form>

      <div className="bf-results" aria-live="polite">
        {picked?.type === 'box' && <BoxCard box={byBarcode.get(picked.id)} productById={productById} onPart={search} />}
        {picked?.type === 'part' && (
          <PartResult part={picked.id} boxes={byPart.get(picked.id)} product={productById.get(picked.id)} onBox={search} />
        )}
        {picked?.type === 'many' && <PartMatches id={picked.id} matches={picked.matches} byPart={byPart} productById={productById} onPart={search} />}
        {picked?.type === 'gone' && (
          <div className="not-found-card bf-none"><p className="not-found-heading">This box is out</p>
            <p className="bf-noneid">{picked.id}</p><p className="not-found-hint">{gone[picked.id] === 'Empty' ? 'It was emptied.' : `Went to: ${gone[picked.id]}`}</p></div>
        )}
        {picked?.type === 'none' && <NotListed id={picked.id} product={productById.get(picked.id)} />}
      </div>
    </div>
  );
}

function PartResult({ part, boxes, product, onBox }) {
  const line = (box) => box.c.find(([p]) => p === part);
  const sorted = [...boxes].sort((a, b) => natural(a.r, b.r) || natural(a.b, b.b));
  const total = boxes.reduce((sum, box) => sum + line(box)[1], 0);
  return (
    <section>
      <h3 className="part-id-label bf-part">{part}</h3>
      {product && <p className="bf-desc">{product.PartDescription}</p>}
      <p className="bf-total">
        <strong>{plural(boxes.length, 'box', 'boxes')}</strong> · <strong>{plural(total, 'piece', 'pieces')}</strong> in the audited list
      </p>
      <ul className="bin-run-list">
        {sorted.map((box) => {
          const [, qty, audited] = line(box);
          return (
            <li key={box.b}>
              <button className="bin-run-row bf-row" onClick={() => onBox(box.b)}>
                <span className="bin-run-bin">{box.r}</span>
                <span className="bin-run-info">
                  <span className="bf-pallet">{box.p ? `Pallet ${box.p}` : 'No pallet'}</span>
                  <span className="bf-code">{box.b}</span>
                  {box.c.length > 1 && <span className="bf-tag">Mixed box</span>}
                  {!audited && <span className="bf-tag bf-tag--warn">From old list</span>}
                </span>
                <span className="bin-run-pick">
                  <span className="bin-run-pick-num">{qty}</span><span className="bf-pcs">pcs</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PartMatches({ id, matches, byPart, productById, onPart }) {
  const shown = matches.slice(0, 50);
  return (
    <section>
      <p className="bf-total">
        <strong>{plural(matches.length, 'part', 'parts')}</strong> with “{id}” in the number
        {matches.length > shown.length && `. Showing the first ${shown.length}; type more to narrow it down.`}
      </p>
      {shown.map((part) => (
        <button key={part} className="bf-line" onClick={() => onPart(part)}>
          <span className="bin-run-info">
            <span className="bin-run-pid">{part}</span>
            <span className="bf-linedesc">{productById.get(part)?.PartDescription || 'Not in PartFinder'}</span>
          </span>
          <span className={byPart.has(part) ? 'bf-tag' : 'bf-tag bf-tag--warn'}>
            {byPart.has(part) ? plural(byPart.get(part).length, 'box', 'boxes') : 'Not audited yet'}
          </span>
        </button>
      ))}
    </section>
  );
}

function BoxCard({ box, productById, onPart }) {
  const mixed = box.c.length > 1;
  return (
    <section className="result-card">
      <div className="bin-section">
        <p className="bf-label">Rack</p>
        <p className="bin-address">{box.r}</p>
      </div>
      <div className="divider" />
      <div className="stock-row">
        <div className="stock-cell"><p className="bf-label">Pallet</p><p className="stock-value">{box.p || 'None'}</p></div>
        <div className="stock-cell stock-cell--right"><p className="bf-label">Warehouse</p><p className="stock-value">{box.w.replace('WH-0', 'W')}</p></div>
      </div>
      <div className="divider" />
      <div className="bf-contents">
        <p className="bf-code">{box.b}{box.s && ` · ${box.s}`}</p>
        {mixed && <p className="bf-mixed">Mixed box: {box.c.length} parts</p>}
        {box.c.map(([part, qty, audited]) => (
          <button key={part} className="bf-line" onClick={() => onPart(part)}>
            <span className="bin-run-info">
              <span className="bin-run-pid">{part}</span>
              <span className="bf-linedesc">{productById.get(part)?.PartDescription || 'Not in PartFinder'}</span>
              {!audited && <span className="bf-tag bf-tag--warn">From old list</span>}
            </span>
            <span className="bin-run-pick"><span className="bin-run-pick-num">{qty}</span><span className="bf-pcs">pcs</span></span>
          </button>
        ))}
      </div>
    </section>
  );
}

function NotListed({ id, product }) {
  return (
    <div className="not-found-card bf-none">
      <p className="not-found-heading">{product ? 'Not audited yet' : 'Not found'}</p>
      <p className="bf-noneid">{id}</p>
      {product && <p className="bf-desc">{product.PartDescription}</p>}
      <p className="not-found-hint">
        {product
          ? `It\u2019s in PartFinder, but no audited box has it. There may be boxes in the part of Warehouse 2 that hasn\u2019t been audited. PartFinder shows ${plural(Number(product.CurrentStock) || 0, 'piece', 'pieces')} in stock.`
          : 'It isn\u2019t a PartFinder part or an audited box. Check the number. If it\u2019s a box barcode, the box may not be audited yet.'}
      </p>
    </div>
  );
}
