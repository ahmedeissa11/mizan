import pg from 'pg';
import fs from 'node:fs';
const url = fs.readFileSync('.env.local','utf8').split('\n').find(l=>l.startsWith('DATABASE_URL')).split('=').slice(1).join('=').replace(/"/g,'');
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
const res = await c.query("DELETE FROM batches WHERE id IN ($1,$2)", ['0f6b9464be264045aa91deb6b6022be3','6c031b0b01504e778e1a950fbbdc7e31']);
const left = await c.query("SELECT id, source_name, row_count FROM batches ORDER BY created_at DESC");
console.log('deleted', res.rowCount, '| left:', left.rows.map(r=>`${r.id}:${r.source_name}:${r.row_count}`).join(', '));
await c.end();
