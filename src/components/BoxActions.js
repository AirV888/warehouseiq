import React, { useState, useRef, useMemo, useEffect } from 'react';
import * as store from './boxStore';
import BarcodeModal from './BarcodeModal';

const { clean } = store;
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const nBoxes = (n) => `${n} ${n === 1 ? 'box' : 'boxes'}`;
const whole = (v) => (/^\d+$/.test(v) ? Number(v) : NaN);

// ─── Shared pieces ────────────────────────────────────────
export function Screen({ title, sub, staff, onLock, onBack, children }) {
  return (
    <div className="result-screen">
      <div className="bf-top">
        <button className="back-btn" onClick={onBack}>Back</button>
        <button className="bf-user" onClick={onLock}>{staff.name} · Lock</button>
      </div>
      <div className="bin-run-header"><h2 className="bin-run-title">{title}</h2><p className="bin-run-sub">{sub}</p></div>
      {children}
    </div>
  );
}

const ErrorNote = ({ text }) => (text ? <p className="bf-alert" role="alert">{text}</p> : null);

function ScanBox({ onScan, label = 'Box barcode', button = 'ADD' }) {
  const [value, setValue] = useState('');
  const [letters, setLetters] = useState(true);
  const [camera, setCamera] = useState(false);
  const ref = useRef(null);
  return (
    <form className="search-form" onSubmit={(e) => { e.preventDefault(); onScan(value); setValue(''); ref.current?.focus(); }}>
      <div className="search-row">
        <input ref={ref} id="bf-scan" className="search-input" value={value} autoFocus autoComplete="off" autoCorrect="off" spellCheck={false}
          autoCapitalize="characters" inputMode={letters ? 'text' : 'numeric'} placeholder="Scan or type barcode" aria-label={label}
          onChange={(e) => setValue(e.target.value)} />
        <button type="button" className="icon-btn bf-keys" aria-label="Switch keyboard"
          onClick={() => { setLetters((v) => !v); ref.current?.blur(); setTimeout(() => ref.current?.focus(), 60); }}>{letters ? '123' : 'ABC'}</button>
        <button type="button" className="icon-btn bf-keys" onClick={() => setCamera(true)} aria-label="Scan with camera">SCAN</button>
      </div>
      <button className="search-btn" type="submit">{button}</button>
      {camera && (
        <BarcodeModal hint="Point your camera at the box label" onClose={() => setCamera(false)}
          onDetect={(code) => { setCamera(false); onScan(code); }} />
      )}
    </form>
  );
}

const starts = (o, q) => o.search.split(' ').some((w) => w.startsWith(q));

// Type a few characters, then pick. Only known pallets, racks or parts can be chosen.
function Picker({ id, label, options, onPick, placeholder }) {
  const [q, setQ] = useState('');
  const query = clean(q);
  const hits = query ? options.filter((o) => o.search.includes(query))
    .sort((a, b) => (starts(b, query) - starts(a, query)) || natural(a.id, b.id)).slice(0, 8) : [];
  return (
    <div className="bf-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="search-input bf-full" value={q} autoComplete="off" autoCapitalize="characters" placeholder={placeholder} onChange={(e) => setQ(e.target.value)} />
      {hits.length > 0 && (
        <ul className="bf-options">
          {hits.map((o) => (
            <li key={o.type + o.id}><button type="button" onClick={() => { onPick(o); setQ(''); }}><strong>{o.title}</strong><span>{o.note}</span></button></li>
          ))}
        </ul>
      )}
      {query && !hits.length && <p className="bf-hint">Nothing on the list matches {query}.</p>}
    </div>
  );
}

const rackOptions = (s) => {
  const on = {}; Object.entries(s.pallets).forEach(([p, r]) => { (on[r] = on[r] || []).push(p); });
  return s.racks.map((r) => ({ type: 'rack', id: r, search: r, title: `Rack ${r}`, note: on[r] ? `Has pallet ${on[r].join(', ')}` : 'No pallet listed' }));
};
const palletOptions = (s) => Object.entries(s.pallets).map(([p, r]) => ({ type: 'pallet', id: p, search: clean(p), title: `Pallet ${p}`, note: `Rack ${r}` }));

function PlacePicker({ state, staff, run, value, onChange }) {
  const [adding, setAdding] = useState(false);
  // A rack that holds a pallet leads to that pallet, so the box isn't recorded beside it by mistake.
  const options = useMemo(() => {
    const used = new Set(Object.values(state.pallets));
    return [...palletOptions(state).map((o) => ({ ...o, search: `${o.search} ${state.pallets[o.id]}` })), ...rackOptions(state).filter((o) => !used.has(o.id))];
  }, [state]);
  if (value) return <Chosen label="Going to" text={store.placeText(state, value)} onChange={() => onChange(null)} />;
  if (adding) {
    return <AddPlace state={state} staff={staff} run={run} onCancel={() => setAdding(false)} onAdded={(place) => { setAdding(false); onChange(place); }} />;
  }
  return (
    <>
      <Picker id="bf-place" label="Pallet or rack" placeholder="e.g. B72 or 3A-07" options={options} onPick={({ type, id }) => onChange({ type, id })} />
      {staff.admin && <button type="button" className="bin-add-cancel" onClick={() => setAdding(true)}>Add a new pallet or rack</button>}
    </>
  );
}

const Chosen = ({ label, text, onChange }) => (
  <div className="bf-chosen"><span><small>{label}</small><strong>{text}</strong></span><button type="button" className="back-btn" onClick={onChange}>Change</button></div>
);

function AddPlace({ state, staff, run, onCancel, onAdded }) {
  const [type, setType] = useState('pallet'); const [id, setId] = useState(''); const [rack, setRack] = useState(null);
  const save = () => {
    const name = clean(id).replace(/^PALLET\s*/, '');
    if (run(store.addPlace, { type, id, rack })) onAdded({ type, id: name });
  };
  return (
    <div className="bf-panel">
      <Choice options={[['pallet', 'New pallet'], ['rack', 'New rack']]} value={type} onChange={setType} />
      <div className="bf-field"><label htmlFor="bf-newplace">{type === 'pallet' ? 'Pallet number' : 'Rack number'}</label>
        <input id="bf-newplace" className="search-input bf-full" value={id} autoCapitalize="characters" autoComplete="off" onChange={(e) => setId(e.target.value)} /></div>
      {type === 'pallet' && (rack ? <Chosen label="Rack" text={rack} onChange={() => setRack(null)} />
        : <Picker id="bf-newrack" label="Which rack is it on?" options={rackOptions(state)} onPick={(o) => setRack(o.id)} />)}
      <button type="button" className="search-btn bf-full" onClick={save}>ADD {type.toUpperCase()}</button>
      <button type="button" className="bin-add-cancel" onClick={onCancel}>Cancel</button>
    </div>
  );
}

const Choice = ({ options, value, onChange }) => (
  <div className="bf-choice" role="group">
    {options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>)}
  </div>
);

const Contents = ({ box }) => <>{box.c.map(([part, qty]) => `${qty} x ${part}`).join(', ')}</>;

function BoxList({ state, codes, onRemove }) {
  return (
    <ul className="bf-list">
      {codes.map((code) => {
        const box = state.boxes[code];
        return (
          <li key={code}><span><span className="bf-code">{code}</span><strong><Contents box={box} /></strong><small>{store.spot(state, box)}</small></span>
            <button type="button" className="bin-build-remove" aria-label={`Remove ${code}`} onClick={() => onRemove(code)}>×</button></li>
        );
      })}
    </ul>
  );
}

// Opened from a part screen: shows where that part's boxes are, easiest to reach first.
function PartGuide({ state, part, skip = [] }) {
  const rows = store.listInside(state).filter((b) => !skip.includes(b.b) && b.c.some(([p, qty]) => p === part && qty > 0)).sort(store.byReach);
  if (!rows.length) return null;
  return (
    <section className="bf-guide">
      <p className="bf-label">{part} boxes. Scan the one you’re using.</p>
      <ul className="pb-list">
        {rows.map((b) => (
          <li key={b.b} className="pb-row">
            <span className="pb-rack">{b.r}</span>
            <span className="pb-info"><span className="pb-pallet">{b.p ? `Pallet ${b.p}` : 'No pallet'}</span><span className="pb-code">{b.b}</span></span>
            <span className="pb-qty">{b.c.find(([p]) => p === part)[1]}<small> pcs</small></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Stops the wrong box being used when the action was opened for one part.
const mustHold = (box, part) => {
  if (part && !box.c.some(([p, qty]) => p === part && qty > 0)) {
    throw new Error(`Wrong box. This one has ${box.c.map(([p]) => p).join(' and ')}, not ${part}.`);
  }
  return box;
};

const Band = ({ tone, big, text }) => <div className={`bf-band bf-band--${tone}`}><strong>{big}</strong><span>{text}</span></div>;

function Done({ tone, big, text, again, onAgain, onBack, part }) {
  return (
    <div>
      <div role="status"><Band tone={tone} big={big} text={text} /></div>
      <button className="search-btn bf-full" onClick={onAgain} autoFocus>{again}</button>
      <button className="bin-run-open" onClick={onBack}>{part ? `BACK TO ${part}` : 'BACK TO HOME'}</button>
    </div>
  );
}

// run(action, input) applies a store action, shows any error and returns true if it worked.
function useAction({ state, setState, staff }) {
  const [error, setError] = useState('');
  const attempt = (fn) => { try { const v = fn(); setError(''); return v; } catch (e) { setError(e.message); return undefined; } };
  const run = (action, input) => { const next = attempt(() => action(state, input, staff)); if (next) setState(next); return Boolean(next); };
  return { error, setError, attempt, run };
}

// ─── Check In ─────────────────────────────────────────────
export function CheckIn({ state, setState, products, staff, onLock, onBack }) {
  const { error, attempt, run, setError } = useAction({ state, setState, staff });
  const [scan, setScan] = useState(null); // { code, box }
  const [part, setPart] = useState(null); const [qty, setQty] = useState('');
  const [place, setPlace] = useState(null); const [keep, setKeep] = useState(true);
  const [last, setLast] = useState('');
  const partOptions = useMemo(() => products.map((p) => ({ type: 'part', id: p.PartID_upper, search: p.PartID_upper, title: p.PartID_upper, note: p.PartDescription })), [products]);

  const onScan = (raw) => {
    const box = attempt(() => store.scanFor(state, 'checkin', raw, staff));
    if (box === undefined) return;
    setScan({ code: clean(raw), box }); setPart(null); setQty(''); setLast('');
  };
  const confirm = () => {
    if (!run(store.checkIn, { code: scan.code, place, details: { part: part?.id, qty: whole(qty) } })) return;
    setLast(`${scan.code} is in. ${store.placeText(state, place)}.`);
    setScan(null); if (!keep) setPlace(null);
  };
  return (
    <Screen title="CHECK IN" sub="Put a box into the warehouse." {...{ staff, onLock, onBack }}>
      {last && <p className="bf-ok" role="status">{last}</p>}
      {!scan ? (
        <>
          <ScanBox onScan={onScan} button="NEXT" />
          <ErrorNote text={error} />
          {place && keep && <Chosen label="Next box goes to" text={store.placeText(state, place)} onChange={() => setPlace(null)} />}
        </>
      ) : (
        <>
          <div className="bf-panel"><span className="bf-code">{scan.code}</span>
            <strong>{scan.box ? <Contents box={scan.box} /> : 'New box, not on the list yet'}</strong></div>
          {!scan.box && (
            <>
              {part ? <Chosen label="Part" text={`${part.id} · ${part.note}`} onChange={() => setPart(null)} />
                : <Picker id="bf-part" label="Part number" placeholder="e.g. 5205" options={partOptions} onPick={setPart} />}
              <div className="bf-field"><label htmlFor="bf-qty">Pieces in the box</label>
                <input id="bf-qty" className="search-input bf-full" inputMode="numeric" value={qty} autoComplete="off" onChange={(e) => setQty(e.target.value)} /></div>
            </>
          )}
          <PlacePicker {...{ state, staff, run }} value={place} onChange={(v) => { setPlace(v); setError(''); }} />
          <label className="bf-check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Keep this spot for the next box</label>
          <ErrorNote text={error} />
          <button className="search-btn bf-full" onClick={confirm}>CHECK IN</button>
          <button className="bin-add-cancel" onClick={() => { setScan(null); setError(''); }}>Cancel this box</button>
        </>
      )}
    </Screen>
  );
}

// ─── Move and Check Out share the scan-into-a-list step ───
function useBatch({ state, staff, action, attempt, setError, part }) {
  const [codes, setCodes] = useState([]);
  const add = (raw) => {
    const box = attempt(() => mustHold(store.scanFor(state, action, raw, staff), part));
    if (!box) return;
    if (codes.includes(box.b)) setError('That box is already in this batch.');
    else setCodes([box.b, ...codes]);
  };
  return { codes, setCodes, add, remove: (code) => setCodes(codes.filter((c) => c !== code)) };
}

export function Move({ part, state, setState, staff, onLock, onBack }) {
  const { error, attempt, run, setError } = useAction({ state, setState, staff });
  const [kind, setKind] = useState('boxes');
  const batch = useBatch({ state, staff, action: 'move', attempt, setError, part });
  const [place, setPlace] = useState(null); const [pallet, setPallet] = useState(null); const [rack, setRack] = useState(null);
  const [done, setDone] = useState(null);
  const others = rack ? Object.keys(state.pallets).filter((p) => state.pallets[p] === rack && p !== pallet) : [];
  const reset = () => { batch.setCodes([]); setPlace(null); setPallet(null); setRack(null); setDone(null); setError(''); };
  const onPallet = pallet ? store.boxesOn(state, pallet).length : 0;
  const confirm = () => {
    if (kind === 'boxes') { if (run(store.moveBoxes, { codes: batch.codes, place })) setDone([nBoxes(batch.codes.length), `moved to ${store.placeText(state, place)}`]); }
    else if (run(store.movePallet, { pallet, rack })) setDone([`Pallet ${pallet}`, `moved to rack ${rack} with ${nBoxes(onPallet)}`]);
  };
  return (
    <Screen title="MOVE" sub="Shift boxes or a whole pallet to a new spot." {...{ staff, onLock, onBack }}>
      {done ? <Done tone="blue" big={done[0]} text={done[1]} again="MOVE MORE" onAgain={reset} onBack={onBack} part={part} /> : (
        <>
          <Choice options={[['boxes', 'Boxes'], ['pallet', 'Whole pallet']]} value={kind} onChange={(k) => { reset(); setKind(k); }} />
          {kind === 'boxes' ? (
            <>
              <ScanBox onScan={batch.add} />
              <ErrorNote text={error} />
              {batch.codes.length > 0 && (
                <>
                  <BoxList state={state} codes={batch.codes} onRemove={batch.remove} />
                  <PlacePicker {...{ state, staff, run }} value={place} onChange={setPlace} />
                  {place && <Band tone="blue" big={nBoxes(batch.codes.length)} text={`going to ${store.placeText(state, place)}`} />}
                  <button className="search-btn bf-full" disabled={!place} onClick={confirm}>CONFIRM MOVE</button>
                </>
              )}
              {part && <PartGuide state={state} part={part} skip={batch.codes} />}
            </>
          ) : (
            <>
              {pallet ? <Chosen label="Pallet" text={`${pallet}, now on rack ${state.pallets[pallet]}`} onChange={() => setPallet(null)} />
                : <Picker id="bf-pallet" label="Which pallet?" placeholder="e.g. B72" options={palletOptions(state)} onPick={(o) => setPallet(o.id)} />}
              {pallet && (rack ? <Chosen label="New rack" text={rack} onChange={() => setRack(null)} />
                : <Picker id="bf-rack" label="New rack" placeholder="e.g. 3A-07" options={rackOptions(state)} onPick={(o) => setRack(o.id)} />)}
              {others.length > 0 && <p className="box-soon">Pallet {others.join(', ')} is already listed on rack {rack}. If you’re swapping them, move that pallet next.</p>}
              <ErrorNote text={error} />
              {pallet && rack && <Band tone="blue" big={nBoxes(onPallet)} text={`on pallet ${pallet} going to rack ${rack}`} />}
              <button className="search-btn bf-full" disabled={!pallet || !rack} onClick={confirm}>CONFIRM MOVE</button>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

export function CheckOut({ part, state, setState, staff, onLock, onBack }) {
  const { error, attempt, run, setError } = useAction({ state, setState, staff });
  const batch = useBatch({ state, staff, action: 'checkout', attempt, setError, part });
  const [dest, setDest] = useState(null); const [done, setDone] = useState(null);
  const confirm = () => { if (run(store.checkOut, { codes: batch.codes, dest })) setDone([nBoxes(batch.codes.length), dest === 'Discard' ? 'discarded' : `checked out to ${dest}`]); };
  return (
    <Screen title="CHECK OUT" sub="Whole boxes leaving the warehouse." {...{ staff, onLock, onBack }}>
      {done ? <Done tone="amber" big={done[0]} text={done[1]} again="CHECK OUT MORE" onAgain={() => { batch.setCodes([]); setDest(null); setDone(null); }} onBack={onBack} part={part} /> : (
        <>
          <ScanBox onScan={batch.add} />
          <ErrorNote text={error} />
          {batch.codes.length > 0 && (
            <>
              <BoxList state={state} codes={batch.codes} onRemove={batch.remove} />
              <p className="bf-label">Where are they going?</p>
              <Choice options={store.DESTINATIONS.map((d) => [d, d])} value={dest} onChange={setDest} />
              {dest && <Band tone="amber" big={nBoxes(batch.codes.length)} text={dest === 'Discard' ? 'to be discarded' : `going to ${dest}`} />}
              <button className="search-btn bf-full" disabled={!dest} onClick={confirm}>CONFIRM CHECK OUT</button>
            </>
          )}
          {part && <PartGuide state={state} part={part} skip={batch.codes} />}
        </>
      )}
    </Screen>
  );
}

// ─── Take Pieces ──────────────────────────────────────────
export function TakePieces({ part: forPart, state, setState, products, staff, onLock, onBack }) {
  const { error, attempt, run, setError } = useAction({ state, setState, staff });
  const [code, setCode] = useState(null); const [part, setPart] = useState(null);
  const [counted, setCounted] = useState(''); const [take, setTake] = useState(''); const [done, setDone] = useState(null);
  const box = code && state.boxes[code];
  const line = box && box.c.find(([p]) => p === part);
  const start = line ? (line[3] ? line[1] : whole(counted)) : NaN;
  const left = start - whole(take);
  const choose = (p) => { setPart(p); setCounted(''); setTake(''); setError(''); };
  const onScan = (raw) => {
    const found = attempt(() => mustHold(store.scanFor(state, 'take', raw, staff), forPart));
    if (!found) return;
    const live = found.c.filter(([, qty]) => qty > 0);
    setCode(found.b); choose(forPart || (live.length === 1 ? live[0][0] : null));
  };
  const confirm = () => {
    if (!run(store.takePieces, { code, part, take: whole(take), counted: whole(counted) })) return;
    const rest = box.c.some(([p, qty]) => p !== part && qty > 0);
    setDone([`${take} x ${part}`, left ? `taken. ${left} left in the box.` : rest ? 'taken. None of this part left in the box.' : 'taken. The box is now empty and off the list.']);
  };
  const desc = (p) => products.find((x) => x.PartID_upper === p)?.PartDescription || 'Not in PartFinder';
  const restart = () => { setCode(null); setPart(null); setDone(null); setError(''); };
  return (
    <Screen title="TAKE PIECES" sub="Take some out. The box stays where it is." {...{ staff, onLock, onBack }}>
      {done ? <Done tone="amber" big={done[0]} text={done[1]} again="ANOTHER BOX" onAgain={restart} onBack={onBack} part={forPart} /> : !box ? (
        <><ScanBox onScan={onScan} button="NEXT" /><ErrorNote text={error} />{forPart && <PartGuide state={state} part={forPart} />}</>
      ) : (
        <>
          <div className="bf-panel"><span className="bf-code">{code}</span><strong>{store.spot(state, box)}</strong></div>
          {!part && <p className="bf-label">Mixed box. Which part are you taking?</p>}
          {(part ? box.c.filter(([p]) => p === part) : box.c).map(([p, qty]) => (
            <button key={p} className="bf-line" disabled={!qty} onClick={() => choose(p)}>
              <span className="bin-run-info"><span className="bin-run-pid">{p}</span><span className="bf-linedesc">{desc(p)}</span></span>
              <span className="bin-run-pick"><span className="bin-run-pick-num">{qty}</span><span className="bf-pcs">on list</span></span>
            </button>
          ))}
          {part && (
            <>
              {!line[3] && (
                <div className="bf-field"><label htmlFor="bf-count">How many are in the box now?</label>
                  <p className="bf-hint">The list says {line[1]}, from the old listing. Count once and the app keeps track from here.</p>
                  <input id="bf-count" className="search-input bf-full" inputMode="numeric" autoComplete="off" value={counted} onChange={(e) => { setCounted(e.target.value); setError(''); }} />
                  <button type="button" className="bin-run-open bf-same" onClick={() => setCounted(String(line[1]))}>YES, {line[1]} IS RIGHT</button></div>
              )}
              <div className="bf-field"><label htmlFor="bf-take">How many are you taking?</label>
                <input id="bf-take" className="search-input bf-full" inputMode="numeric" autoComplete="off" value={take} onChange={(e) => setTake(e.target.value)} /></div>
              {left >= 0 && whole(take) > 0 && <Band tone="amber" big={`${left} left`} text="in the box after this" />}
              <ErrorNote text={error} />
              <button className="search-btn bf-full" onClick={confirm}>CONFIRM</button>
              {box.c.length > 1 && <button className="bin-add-cancel" onClick={() => choose(null)}>Choose a different part</button>}
            </>
          )}
          <button className="bin-add-cancel" onClick={restart}>Scan a different box</button>
        </>
      )}
    </Screen>
  );
}

// ─── History ──────────────────────────────────────────────
export function History({ state, staff, onLock, onBack, onReset }) {
  const [asking, setAsking] = useState(false);
  const [shown, setShown] = useState(50);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const when = (t) => new Date(t).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <Screen title="HISTORY" sub="Every action, newest first." {...{ staff, onLock, onBack }}>
      {!state.log.length && <p className="bf-panel">Nothing yet. Check in, move or check out a box and it’ll show here.</p>}
      <ul className="bf-list">
        {state.log.slice(0, shown).map((x, i) => (
          <li key={state.log.length - i}><span><strong>{x.act}: {x.items}</strong><span className="bf-code">{x.b}</span>
            <small>From: {x.from}</small><small>To: {x.to}</small><small>{x.who}, {when(x.t)}</small></span></li>
        ))}
      </ul>
      {state.log.length > shown && <button className="bin-run-open" onClick={() => setShown(shown + 50)}>SHOW MORE</button>}
      {onReset && state.log.length > 0 && (asking ? (
        <div className="bf-panel"><strong>Put the test list back to how it started?</strong><p className="bf-hint">This clears your test moves and history on this phone.</p>
          <button className="search-btn bf-full" onClick={() => { onReset(); setAsking(false); }}>RESET</button>
          <button className="bin-add-cancel" onClick={() => setAsking(false)}>Cancel</button></div>
      ) : <button className="bin-add-cancel" onClick={() => setAsking(true)}>Reset the test data</button>)}
    </Screen>
  );
}
