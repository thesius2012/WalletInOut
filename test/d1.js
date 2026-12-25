// SQLite in memory with the interface of D1, for tests of the services.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function d1(tables) {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(tables).sort()) db.exec(fs.readFileSync(path.join(tables, f), 'utf8'));
  const ask = (sql, given = [], values = /\?1/.test(sql) ? [Object.fromEntries(given.map((v, i) => ['?' + (i + 1), v]))] : given) => ({
    bind: (...v) => { assert.ok(!v.includes(undefined), 'D1 refuses undefined'); return ask(sql, v); },
    first: async () => db.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...values).map(r => ({ ...r })) }),
    run: async () => ({ results: [], meta: { changes: Number(db.prepare(sql).run(...values).changes) } }),
  });
  return { prepare: sql => ask(sql), batch: async list => { const out = []; for (const x of list) out.push(await x.run()); return out; } };
}
