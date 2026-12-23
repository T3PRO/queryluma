// Compares a result set with the expected one. Numbers match to 2 decimals; columns may come in another order when their names match.

const norm = v => {
  if (v === null || v === undefined) return '∅';
  if (typeof v === 'bigint') v = Number(v);
  if (typeof v === 'number') return Number.isInteger(v) ? 'n' + v : 'n' + (Math.round(v * 100) / 100);
  if (typeof v === 'boolean') return 'n' + (v ? 1 : 0);
  if (v instanceof Uint8Array) return 'b' + Array.from(v).join(',');
  const s = String(v);
  if (/^-?\d+(\.\d+)?$/.test(s) && s.length < 16) return 'n' + (Math.round(Number(s) * 100) / 100);
  return 's' + s;
};

const rowKey = row => row.map(norm).join('\u0001');

function sameRows(a, b, ordered) {
  if (a.length !== b.length) return false;
  if (ordered) return a.every((r, i) => rowKey(r) === rowKey(b[i]));
  const count = new Map();
  for (const r of a) { const k = rowKey(r); count.set(k, (count.get(k) || 0) + 1); }
  for (const r of b) {
    const k = rowKey(r);
    const n = count.get(k);
    if (!n) return false;
    count.set(k, n - 1);
  }
  return true;
}

function reorder(got, want) {
  const gl = got.columns.map(c => String(c).toLowerCase());
  const idx = want.columns.map(c => gl.indexOf(String(c).toLowerCase()));
  if (idx.some(i => i < 0) || new Set(idx).size !== idx.length) return null;
  return { columns: idx.map(i => got.columns[i]), rows: got.rows.map(r => idx.map(i => r[i])) };
}

export function compare(got, want, opts = {}) {
  if (!got) return { ok: false, reason: 'Your SQL returned no result set.' };
  const out = { ok: false, rows: [got.rows.length, want.rows.length], cols: [got.columns.length, want.columns.length] };
  if (got.columns.length !== want.columns.length) {
    return { ...out, reason: `Column count: yours ${got.columns.length}, target ${want.columns.length}.` };
  }
  if (opts.names) {
    const bad = want.columns.find((c, i) => String(got.columns[i]).toLowerCase() !== String(c).toLowerCase());
    if (bad !== undefined) return { ...out, reason: `Column names: the target expects ${want.columns.join(', ')}.` };
  }
  if (sameRows(got.rows, want.rows, opts.ordered)) return { ...out, ok: true };
  const moved = reorder(got, want);
  if (moved && sameRows(moved.rows, want.rows, opts.ordered)) return { ...out, ok: true, reordered: true };
  if (got.rows.length !== want.rows.length) {
    return { ...out, reason: `Row count: yours ${got.rows.length}, target ${want.rows.length}.` };
  }
  if (opts.ordered && sameRows(got.rows, want.rows, false)) {
    const i = got.rows.findIndex((r, j) => rowKey(r) !== rowKey(want.rows[j]));
    return { ...out, reason: `Right rows, wrong order: first difference at row ${i + 1}.` };
  }
  const wantKeys = new Set(want.rows.map(rowKey));
  const i = got.rows.findIndex(r => !wantKeys.has(rowKey(r)));
  return { ...out, reason: `Same row count, different values${i >= 0 ? `: your row ${i + 1} is not in the target` : ''}.` };
}

// Indexes of your rows that are not in the target (or, when order matters, not at the same position).
export function missRows(got, want, opts = {}) {
  if (!got || !want || got.columns.length !== want.columns.length) return null;
  const g = reorder(got, want) || got;
  const out = new Set();
  if (opts.ordered && g.rows.length === want.rows.length) {
    g.rows.forEach((r, i) => { if (rowKey(r) !== rowKey(want.rows[i])) out.add(i); });
    return out;
  }
  const count = new Map();
  for (const r of want.rows) { const k = rowKey(r); count.set(k, (count.get(k) || 0) + 1); }
  g.rows.forEach((r, i) => { const k = rowKey(r); const n = count.get(k); if (n) count.set(k, n - 1); else out.add(i); });
  return out;
}

export function mustUseMissing(sql, words = []) {
  const text = ' ' + String(sql).toUpperCase().replace(/--.*$/gm, ' ').replace(/'(?:[^']|'')*'/g, "''") + ' ';
  return words.filter(w => !new RegExp('\\b' + w.replace(/ /g, '\\s+') + '\\b').test(text));
}
