import React, { useState, useEffect, useMemo } from 'react';
import { PinGate, FindBox } from './BoxFind';
import { CheckIn, Move, TakePieces, CheckOut, History } from './BoxActions';
import { newState, listInside } from './boxStore';

// BoxFinder, in testing. The box list comes from /data/boxfinder.json (made by load_box_list.py).
// Moves are saved on this phone only, until the shared database is connected.
// These PINs keep staff out during testing. They are not real security; real ones will live in the database.
const TEST_STAFF = {
  1111: { name: 'Air', admin: true },
  2222: { name: 'Vannaret', admin: true },
  3333: { name: 'Test staff', admin: false },
};
const checkPin = async (pin) => TEST_STAFF[pin] || null;

const KEY = 'bf_test_state';
const load = (version) => {
  try { const x = JSON.parse(localStorage.getItem(KEY)); return x && x.version === version ? x.state : null; } catch { return null; }
};
const save = (version, state) => { try { localStorage.setItem(KEY, JSON.stringify({ version, state })); } catch { /* still works until the app is closed */ } };

const VIEWS = { checkin: CheckIn, move: Move, take: TakePieces, checkout: CheckOut, history: History };

export default function BoxFinder({ mode, onBack, products, staff, setStaff }) {
  const [list, setList] = useState(null);
  const [state, setRaw] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch('/data/boxfinder.json')
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((data) => { setList(data); setRaw(load(data.version) || newState(data.boxes, data.racks)); })
      .catch(() => setFailed(true));
  }, []);

  const setState = (next) => { setRaw(next); save(list.version, next); };
  const inside = useMemo(() => (state ? listInside(state) : []), [state]);
  const gone = useMemo(() => Object.fromEntries(
    Object.values(state?.boxes || {}).filter((x) => x.st === 'Out').map((x) => [x.b, x.to])
  ), [state]);

  const common = { staff, products, onBack, onLock: () => setStaff(null) };
  const View = VIEWS[mode];
  let screen = null;
  if (staff && failed) screen = <Message onBack={onBack} text="The box list didn't load. Check your connection, then go back and try again." />;
  else if (staff && !state) screen = <Message onBack={onBack} text="Loading boxes…" />;
  else if (staff && mode === 'find') {
    screen = <FindBox boxes={inside} gone={gone} listNote={`${inside.length.toLocaleString('en-AU')} audited boxes. List loaded ${list.asAt}.`} {...common} />;
  } else if (staff) {
    screen = <View state={state} setState={setState} onReset={() => setState(newState(list.boxes, list.racks))} {...common} />;
  }

  return (
    <div className="bf-app">
      <PinGate checkPin={checkPin} staff={staff} setStaff={setStaff} onBack={onBack}
        hint="BoxFinder is being tested and isn't open to the team yet.">
        <p className="bf-test">TEST MODE. Saved on this phone only.</p>
        {screen}
      </PinGate>
    </div>
  );
}

const Message = ({ text, onBack }) => (
  <div className="result-screen"><button className="back-btn" onClick={onBack}>Back</button><p>{text}</p></div>
);

export function BoxIcon({ kind }) {
  const common = {
    width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
  };
  if (kind === 'checkin') {
    return (
      <svg {...common}>
        <path d="M21 8l-9-5-9 5v8l9 5 9-5z" />
        <line x1="12" y1="8" x2="12" y2="15" />
        <polyline points="9 12 12 15 15 12" />
      </svg>
    );
  }
  if (kind === 'move') {
    return (
      <svg {...common}>
        <path d="M21 8l-9-5-9 5v8l9 5 9-5z" />
        <line x1="7.5" y1="12" x2="16.5" y2="12" />
        <polyline points="10 9.5 7.5 12 10 14.5" />
        <polyline points="14 9.5 16.5 12 14 14.5" />
      </svg>
    );
  }
  if (kind === 'checkout') {
    return (
      <svg {...common}>
        <path d="M21 8l-9-5-9 5v8l9 5 9-5z" />
        <line x1="12" y1="15" x2="12" y2="8" />
        <polyline points="9 11 12 8 15 11" />
      </svg>
    );
  }
  if (kind === 'take') {
    return (
      <svg {...common}>
        <path d="M21 8l-9-5-9 5v8l9 5 9-5z" />
        <line x1="9" y1="12" x2="15" y2="12" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M21 8l-9-5-9 5v8l9 5 9-5z" />
      <circle cx="12" cy="12" r="3" />
      <line x1="14.2" y1="14.2" x2="16.5" y2="16.5" />
    </svg>
  );
}
