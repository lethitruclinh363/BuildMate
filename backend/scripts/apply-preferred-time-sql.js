const fs = require('fs');
const path = require('path');
require('../src/config/prisma');
const { Client } = require('pg');

async function main() {
  const sql = fs.readFileSync(
    path.resolve(__dirname, '../prisma/migrations/20261109_add_preferred_repair_time/migration.sql'),
    'utf8'
  );
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(sql);
    const columns = await client.query(`
      SELECT column_name, data_type, udt_name, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'repair_requests'
        AND column_name LIKE 'preferred%'
      ORDER BY column_name
    `);
    const constraint = await client.query(`
      SELECT conname
      FROM pg_constraint
      WHERE conname = 'chk_repair_requests_preferred_time'
    `);
    process.stdout.write(`${JSON.stringify({ columns: columns.rows, constraint: constraint.rows })}\n`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
});
