import initSqlJs from 'sql.js';
import { buildScript } from '../src/shared/datasets.js';
const SQL = await initSqlJs();
const id = process.argv[2]; const q = process.argv.slice(3);
const db = new SQL.Database(); db.exec(buildScript(id));
for (const s of q) { const r = db.exec(s); for (const x of r) { console.log(x.columns.join(' | ')); for (const v of x.values.slice(0, 40)) console.log(v.join(' | ')); console.log('-- rows', x.values.length); } }
