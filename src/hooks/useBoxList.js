import { useState, useEffect, useMemo, useCallback } from 'react';
import { newState, listInside } from '../components/boxStore';

// The box list, shared by the part screen (view only) and BoxFinder (actions).
// It comes from /data/boxfinder.json (made by load_box_list.py). While testing,
// moves are saved on this phone only, until the shared database is connected.
const KEY = 'bf_test_state';
const load = (version) => {
  try { const x = JSON.parse(localStorage.getItem(KEY)); return x && x.version === version ? x.state : null; } catch { return null; }
};
const save = (version, state) => { try { localStorage.setItem(KEY, JSON.stringify({ version, state })); } catch { /* still works until the app is closed */ } };

export default function useBoxList() {
  const [list, setList] = useState(null);
  const [state, setRaw] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch('/data/boxfinder.json')
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((data) => { setList(data); setRaw(load(data.version) || newState(data.boxes, data.racks)); })
      .catch(() => setFailed(true));
  }, []);

  const setState = useCallback((next) => { setRaw(next); save(list.version, next); }, [list]);
  const reset = useCallback(() => setState(newState(list.boxes, list.racks)), [list, setState]);
  const inside = useMemo(() => (state ? listInside(state) : []), [state]);

  return { state, setState, reset, inside, failed, asAt: list ? list.asAt : '' };
}
