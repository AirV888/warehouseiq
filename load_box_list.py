"""Loads the audited boxes from BoxFinder Master.xlsx into the app.

Double-click "Load Box List.bat" to run it. It reads the master (never changes it),
shows what it found, and asks before anything goes live.
"""
import argparse, hashlib, json, os, re, shutil, subprocess, sys, tempfile
from collections import defaultdict
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
BOONMA = os.path.abspath(os.path.join(HERE, *['..'] * 5))
MASTER = os.path.join(BOONMA, 'ALL - General', '01 Parts and Warehouse', 'Part FINDER', '00 Box Finder', 'BoxFinder Master.xlsx')
OUT = os.path.join(HERE, 'public', 'data', 'boxfinder.json')
REF = os.path.join(HERE, 'box_reference.json')
PRODUCTS = os.path.join(HERE, 'public', 'data', 'products.json')

# Columns are found by heading, so order and extra columns don't matter. The first match from the left wins.
NAMES = {'bc': 'BOX BARCODE', 'part': 'PARTID', 'qty': 'QNTY/BOX', 'sup': 'SUPPLIER', 'wh': 'WAREHOUSE', 'pal': 'PALLET', 'rack': 'RACK'}
# Pallet numbers found on two racks in the 26 Dec 2026 audit. Air is relabelling them a and b.
SPLIT = {('B82', '1E-07'): 'a', ('B82', '3A-09'): 'b', ('V13', '2F-04'): 'a', ('V13', '1E-08'): 'b', ('V17', '1D-08'): 'a', ('V17', '1C-01B'): 'b'}


def text(v):
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return '' if v is None else str(v).strip().upper()


def number(v):
    try:
        n = float(v)
        return int(n) if n > 0 and n == int(n) else None
    except (TypeError, ValueError):
        return None


def pallet(v):
    v = re.sub(r'^PALLET+\s*', '', text(v))
    v = re.sub(r'^([A-Z]+\d+)([A-Z])$', lambda m: m[1] + m[2].lower(), v)
    return str(int(v)) if v.isdigit() else v


def natural(s):
    return [(0, int(t), '') if t.isdigit() else (1, 0, t) for t in re.split(r'(\d+)', s) if t]


def read_rows(path):
    import openpyxl
    tmp = os.path.join(tempfile.mkdtemp(), 'master.xlsx')
    shutil.copyfile(path, tmp)
    wb = openpyxl.load_workbook(tmp, read_only=True, data_only=True)
    try:
        for ws in wb.worksheets:
            cols = None
            found = []
            for n, row in enumerate(ws.iter_rows(values_only=True), 1):
                if cols is None:
                    heads = [text(v) for v in row]
                    if all(h in heads for h in NAMES.values()):
                        cols = {k: heads.index(h) for k, h in NAMES.items()}
                    elif n >= 15:
                        break
                    continue
                rec = {k: (row[i] if i < len(row) else None) for k, i in cols.items()}
                blank = not text(rec['bc']) and not text(rec['part']) and not text(rec['qty'])
                if not blank and text(rec['bc']) != 'BOX BARCODE':
                    found.append((n, rec))
            if cols is not None:
                return ws.title, found
    finally:
        wb.close()
        shutil.rmtree(os.path.dirname(tmp), ignore_errors=True)
    sys.exit('  STOPPED: no tab has all of these headings: ' + ', '.join(NAMES.values()))


def build(rows, ref):
    boxes, problems = {}, []
    for n, r in rows:
        code, part, qty, rack, pal = text(r['bc']), text(r['part']), number(r['qty']), text(r['rack']), pallet(r['pal'])
        missing = [name for name, ok in (('barcode', code), ('part', part), ('quantity', qty), ('rack', rack)) if not ok]
        if missing:
            problems.append(f"Row {n}: {code or part or 'this box'} has no {' or '.join(missing)}. LEFT OUT.")
            continue
        pal += SPLIT.get((pal, rack), '')
        box = boxes.get(code)
        if not box:
            boxes[code] = {'b': code, 's': text(r['sup']).title(), 'w': text(r['wh']) or 'WH-02', 'p': pal, 'r': rack, 'c': [[part, qty, 1]]}
        elif (box['p'], box['r']) != (pal, rack):
            problems.append(f"Row {n}: {code} is in two spots, {box['p']} {box['r']} and {pal} {rack}. Kept the first.")
        elif any(c[0] == part for c in box['c']):
            problems.append(f'Row {n}: {code} is listed twice for {part}. Kept the first.')
        else:
            box['c'].append([part, qty, 1])
    added = 0
    for code, parts in ref['mixed'].items():
        if code in boxes:
            have = {c[0] for c in boxes[code]['c']}
            for part, qty in parts:
                if part not in have and number(qty):
                    boxes[code]['c'].append([part, number(qty), 0])
                    added += 1
    racks = defaultdict(set)
    for b in boxes.values():
        if b['p']:
            racks[b['p']].add(b['r'])
    for p, v in sorted(racks.items()):
        if len(v) > 1:
            problems.append(f"Pallet {p} is on more than one rack: {', '.join(sorted(v))}. The app can only show one, so fix this first.")
    out = sorted(boxes.values(), key=lambda b: (natural(b['r']), natural(b['p']), b['b']))
    return out, problems, added


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--master', default=MASTER)
    ap.add_argument('--no-push', action='store_true')
    a = ap.parse_args()
    if not os.path.exists(a.master):
        sys.exit(f'  STOPPED: could not find the master file:\n  {a.master}')
    with open(REF, encoding='utf-8') as f:
        ref = json.load(f)
    print('  Reading BoxFinder Master.xlsx...')
    try:
        tab, rows = read_rows(a.master)
    except PermissionError:
        sys.exit('  STOPPED: the master is open in Excel. Save and close it, then try again.')
    boxes, problems, added = build(rows, ref)
    if not boxes:
        sys.exit('  STOPPED: no usable boxes found. Nothing was changed.')
    racks = sorted(set(ref['racks']) | {b['r'] for b in boxes}, key=natural)
    body = {'boxes': boxes, 'racks': racks}
    version = hashlib.sha1(json.dumps(body, sort_keys=True).encode()).hexdigest()[:10]
    before = None
    if os.path.exists(OUT):
        with open(OUT, encoding='utf-8') as f:
            before = json.load(f)
    with open(PRODUCTS, encoding='utf-8') as f:
        known = {p['PartID_upper'] for p in json.load(f)}
    unknown = sorted({c[0] for b in boxes for c in b['c']} - known)

    print(f'\n  Tab read:              {tab}')
    print(f'  Boxes:                 {len(boxes):,}' + (f"   (app has {len(before['boxes']):,} now)" if before else ''))
    print(f"  Pallets:               {len({b['p'] for b in boxes if b['p']}):,}")
    print(f"  Racks:                 {len({b['r'] for b in boxes}):,}")
    print(f'  Mixed-box parts added: {added}')
    print(f'  Parts not in PartFinder: {len(unknown)}')
    print(f'  Things to fix:         {len(problems)}')
    for p in problems[:20]:
        print('    - ' + p)
    if problems or unknown:
        with open(os.path.join(HERE, 'box_list_problems.txt'), 'w', encoding='utf-8') as f:
            f.write('\n'.join(problems + [f'Part not in PartFinder: {u}' for u in unknown]) + '\n')
        print('  Full list saved to box_list_problems.txt')
    if before and before['version'] == version:
        print('\n  The app already has this list. Nothing to do.')
        return
    if not a.no_push:
        if input('\n  Put this list in the live app? Type Y then Enter: ').strip().upper() != 'Y':
            print('  Cancelled. Nothing was changed.')
            return
    today = date.today()
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump({'version': version, 'asAt': f"{today.day} {today.strftime('%B %Y')}", **body}, f, separators=(',', ':'))
    from update_data import bump_sw_version, clear_stale_git_locks, SW_JS
    print('  Cache version:', bump_sw_version(SW_JS))
    if a.no_push:
        return
    clear_stale_git_locks(HERE)
    try:
        files = ['public/data/boxfinder.json', 'public/sw.js']
        subprocess.run(['git', 'add', '--'] + files, cwd=HERE, check=True)
        subprocess.run(['git', 'commit', '-m', f'BoxFinder list: {len(boxes)} boxes', '--'] + files, cwd=HERE, check=True)
        subprocess.run(['git', 'push'], cwd=HERE, check=True)
    except subprocess.CalledProcessError:
        sys.exit('\n  The list was saved but did not reach GitHub. Take a photo of this window and send it to Claude.')
    print('\n  Done. Wait 2 minutes, then fully close and reopen the app on your phone.')


if __name__ == '__main__':
    main()
