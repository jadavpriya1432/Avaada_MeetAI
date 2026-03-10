// db/check.js - Quick database connectivity and schema check
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const db = require('./index');

async function check() {
  console.log('🔍 Checking Avaada_meet database...\n');
  try {
    // 1. Connection test
    await db.testConnection();

    // 2. Current schema/search_path
    const pathRes = await db.query('SHOW search_path');
    console.log('   search_path:', pathRes.rows[0].search_path);

    // 3. Tables in current schema
    const tablesRes = await db.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = current_schema()
        AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);
    console.log('\n📋 Tables:', tablesRes.rows.length);
    tablesRes.rows.forEach((r) => console.log('   -', r.table_name));

    // 4. Row counts for main tables
    const tables = ['users', 'meetings', 'participants', 'action_items', 'calendar_events'];
    console.log('\n📊 Row counts:');
    for (const table of tables) {
      try {
        const countRes = await db.query(`SELECT COUNT(*) AS n FROM ${table}`);
        console.log(`   ${table}: ${countRes.rows[0].n}`);
      } catch (e) {
        console.log(`   ${table}: (table missing or error)`);
      }
    }

    // 5. Sample users (last 3)
    try {
      const usersRes = await db.query(
        'SELECT id, email, name, created_at FROM users ORDER BY created_at DESC LIMIT 3'
      );
      if (usersRes.rows.length) {
        console.log('\n👤 Latest users:');
        usersRes.rows.forEach((u) =>
          console.log(`   ${u.email} | ${u.name || '-'} | ${u.created_at}`)
        );
      }
    } catch (e) {
      console.log('\n👤 users table:', e.message);
    }

    console.log('\n✅ Database check complete.');
  } catch (err) {
    console.error('\n❌ Error:', err.message);
    process.exit(1);
  }
  process.exit(0);
}

check();
