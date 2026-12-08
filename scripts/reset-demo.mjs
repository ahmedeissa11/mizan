import pg from 'pg';
import fs from 'node:fs';
const url = fs.readFileSync('.env.local','utf8').split('\n')[0].split('=').slice(1).join('=').replace(/"/g,'');
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query("DELETE FROM batches WHERE id = 'demo'");
console.log('demo cleared');
await c.end();
