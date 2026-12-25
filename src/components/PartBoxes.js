import React, { useMemo } from 'react';
import { byReach } from './boxStore';
import { BoxIcon } from './BoxFinder';

// Where a part's boxes are, shown at the bottom of the part screen. The list is view only;
// the buttons under it open a BoxFinder action for this part.

const ACTIONS = [['checkout', 'CHECK OUT'], ['move', 'MOVE'], ['take', 'TAKE PIECES']];

export default function PartBoxes({ part, boxList, onAction }) {
  const rows = useMemo(() => boxList.inside
    .map((box) => ({ box, line: box.c.find(([p, qty]) => p === part && qty > 0) }))
    .filter((x) => x.line)
    .sort((a, b) => byReach(a.box, b.box)), [boxList.inside, part]);

  if (!boxList.state && !boxList.failed) return null;
  const pieces = rows.reduce((sum, { line }) => sum + line[1], 0);

  return (
    <section className="pb-section" aria-label="Boxes">
      <div className="pb-head">
        <h2 className="chart-heading pb-title">Boxes</h2>
        {rows.length > 0 && (
          <span className="pb-total">
            {rows.length} {rows.length === 1 ? 'box' : 'boxes'} · {pieces.toLocaleString('en-AU')} pcs
          </span>
        )}
      </div>
      {boxList.failed && <p className="pb-none">The box list didn't load.</p>}
      {!boxList.failed && rows.length === 0 && (
        <p className="pb-none">No audited boxes for this part. Some of Warehouse 2 hasn't been audited yet.</p>
      )}
      <ul className="pb-list">
        {rows.map(({ box, line }) => (
          <li key={box.b} className="pb-row">
            <span className="pb-rack">{box.r}</span>
            <span className="pb-info">
              <span className="pb-pallet">{box.p ? `Pallet ${box.p}` : 'No pallet'}</span>
              <span className="pb-code">{box.b}</span>
              {box.c.filter(([, qty]) => qty > 0).length > 1 && <span className="pb-code">Mixed box</span>}
            </span>
            <span className="pb-qty">{line[1]}<small> pcs</small></span>
          </li>
        ))}
      </ul>
      {rows.length > 0 && (
        <div className="pb-actions">
          {ACTIONS.map(([mode, text]) => (
            <button key={mode} className={`box-tile box-tile--${mode === 'checkout' ? 'out' : mode}`} onClick={() => onAction(mode)}>
              <BoxIcon kind={mode} /><span>{text}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
