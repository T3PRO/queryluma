// Plain-text SQL helpers: statement splitting, read-only test, highlighting tokens and top-level clause splitting.

export const KEYWORDS = ['SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'BETWEEN', 'LIKE', 'ILIKE', 'AS', 'ON', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL',
  'OUTER', 'CROSS', 'NATURAL', 'USING', 'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC', 'LIMIT', 'OFFSET', 'DISTINCT', 'ALL', 'UNION', 'INTERSECT', 'EXCEPT', 'CASE',
  'WHEN', 'THEN', 'ELSE', 'END', 'WITH', 'RECURSIVE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'VIEW', 'INDEX', 'UNIQUE', 'PRIMARY',
  'KEY', 'FOREIGN', 'REFERENCES', 'DEFAULT', 'CHECK', 'CONSTRAINT', 'DROP', 'ALTER', 'ADD', 'COLUMN', 'RENAME', 'TO', 'IF', 'EXISTS', 'BEGIN', 'COMMIT', 'ROLLBACK',
  'TRANSACTION', 'OVER', 'PARTITION', 'ROWS', 'RANGE', 'PRECEDING', 'FOLLOWING', 'CURRENT', 'ROW', 'UNBOUNDED', 'FILTER', 'WINDOW', 'EXPLAIN', 'QUERY', 'PLAN',
  'TRUE', 'FALSE', 'CAST', 'INTEGER', 'TEXT', 'REAL', 'NUMERIC', 'BLOB', 'VARCHAR', 'BOOLEAN', 'DATE', 'TIMESTAMP', 'FETCH', 'NEXT', 'ONLY', 'TOP', 'RETURNING',
  'REPLACE', 'TEMP', 'TEMPORARY', 'SAVEPOINT', 'RELEASE', 'PRAGMA', 'NULLS', 'FIRST', 'LAST', 'ESCAPE', 'COLLATE', 'AUTOINCREMENT', 'SHOW', 'DESCRIBE', 'ANALYZE'];
export const FUNCTIONS = ['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'ROUND', 'ABS', 'UPPER', 'LOWER', 'LENGTH', 'SUBSTR', 'SUBSTRING', 'TRIM', 'LTRIM', 'RTRIM', 'REPLACE',
  'COALESCE', 'NULLIF', 'IFNULL', 'CAST', 'DATE', 'TIME', 'DATETIME', 'STRFTIME', 'JULIANDAY', 'NOW', 'EXTRACT', 'ROW_NUMBER', 'RANK', 'DENSE_RANK', 'NTILE', 'LAG',
  'LEAD', 'FIRST_VALUE', 'LAST_VALUE', 'GROUP_CONCAT', 'STRING_AGG', 'CONCAT', 'INSTR', 'PRINTF', 'FORMAT', 'TYPEOF', 'RANDOM', 'TOTAL', 'IIF'];
const KW = new Set(KEYWORDS);
const FN = new Set(FUNCTIONS);

export function tokenize(sql) {
  const out = [];
  const re = /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^']|'')*'?)|("(?:[^"]|"")*"?|`[^`]*`?|\[[^\]\n]*\]?)|(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_$]*)|(\s+)|(.)/g;
  let m;
  while ((m = re.exec(sql))) {
    const [t, comment, str, quoted, num, word, space] = m;
    if (comment) out.push({ t, k: 'comment' });
    else if (str) out.push({ t, k: 'string' });
    else if (quoted) out.push({ t, k: 'ident' });
    else if (num) out.push({ t, k: 'number' });
    else if (word) {
      const up = word.toUpperCase();
      const next = sql.slice(re.lastIndex).match(/^\s*\(/);
      out.push({ t, k: FN.has(up) && next ? 'fn' : KW.has(up) ? 'kw' : 'word' });
    } else if (space) out.push({ t, k: 'space' });
    else out.push({ t, k: 'punct' });
  }
  return out;
}

export function splitStatements(sql) {
  const parts = [];
  let cur = '';
  const toks = tokenize(sql);
  let depth = 0, inBlock = 0;
  for (let i = 0; i < toks.length; i++) {
    const { t, k } = toks[i];
    if (k === 'word' || k === 'kw') {
      const up = t.toUpperCase();
      if (up === 'BEGIN' && /CREATE\s+TRIGGER/i.test(cur)) inBlock++;
      if (up === 'END' && inBlock > 0 && !/CASE/i.test(cur.slice(-200))) inBlock--;
    }
    if (k === 'punct' && t === '(') depth++;
    if (k === 'punct' && t === ')') depth = Math.max(0, depth - 1);
    if (k === 'punct' && t === ';' && depth === 0 && inBlock === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += t;
  }
  if (stripComments(cur).trim()) parts.push(cur.trim());
  return parts.filter(p => stripComments(p).trim());
}

export function stripComments(sql) {
  return tokenize(sql).filter(t => t.k !== 'comment').map(t => t.t).join('');
}

export function firstKeyword(sql) {
  const t = tokenize(stripComments(sql)).find(x => x.k !== 'space' && !(x.k === 'punct' && x.t === '('));
  return t ? t.t.toUpperCase() : '';
}

const READ_ONLY = new Set(['SELECT', 'WITH', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'VALUES', 'TABLE']);
export function isReadOnly(sql) {
  return splitStatements(sql).every(s => {
    const k = firstKeyword(s);
    if (!READ_ONLY.has(k)) return false;
    if (k === 'WITH' || k === 'EXPLAIN') return !/\b(INSERT|UPDATE|DELETE|MERGE|CREATE|DROP|ALTER|TRUNCATE|GRANT|REVOKE)\b/i.test(stripComments(s).replace(/'(?:[^']|'')*'/g, "''"));
    return true;
  });
}

const CLAUSE_START = /^(WITH|SELECT|FROM|WHERE|GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT|OFFSET|UNION(\s+ALL)?|INTERSECT|EXCEPT|((NATURAL\s+)?(INNER|LEFT|RIGHT|FULL|CROSS)(\s+OUTER)?\s+)?JOIN|INSERT\s+INTO|VALUES|UPDATE|SET|DELETE\s+FROM)\b/i;

export function topLevelClauses(sql) {
  const text = stripComments(sql).replace(/;\s*$/, '').trim();
  const parts = [];
  let depth = 0, start = 0;
  const toks = tokenize(text);
  let pos = 0;
  for (const tk of toks) {
    if (tk.k === 'punct' && tk.t === '(') depth++;
    else if (tk.k === 'punct' && tk.t === ')') depth--;
    else if (depth === 0 && (tk.k === 'kw' || tk.k === 'word') && pos > start) {
      const rest = text.slice(pos);
      const m = rest.match(CLAUSE_START);
      const prev = text.slice(start, pos);
      const joinTail = /\b(INNER|LEFT|RIGHT|FULL|CROSS|NATURAL|OUTER)\s*$/i.test(prev);
      const unionTail = /\bUNION\s*$/i.test(prev) && /^ALL\b/i.test(rest);
      const groupTail = /^(BY)\b/i.test(rest);
      if (m && !joinTail && !unionTail && !groupTail) {
        parts.push(text.slice(start, pos).trim());
        start = pos;
      }
    }
    pos += tk.t.length;
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
}

export function formatSql(sql) {
  return splitStatements(sql).map(s => topLevelClauses(s).join('\n')).join(';\n\n') + ';';
}
