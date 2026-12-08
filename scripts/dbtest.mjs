import pg from 'pg';
const url = process.env.DATABASE_URL;
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
const r = await c.query('select version() as v, current_database() as db');
console.log('OK', r.rows[0].db, r.rows[0].v.slice(0, 30));
await c.end();
