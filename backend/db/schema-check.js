// db/schema-check.js - Compare app expected columns vs actual DB schema
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const db = require('./index');

// Expected columns per table (from migrate.js + app usage)
const EXPECTED = {
  users: ['id', 'email', 'name', 'avatar_url', 'google_id', 'google_access_token', 'google_refresh_token', 'calendar_sync_enabled', 'created_at', 'updated_at'],
  meetings: ['id', 'user_id', 'title', 'google_event_id', 'meet_link', 'platform', 'status', 'scheduled_at', 'started_at', 'ended_at', 'duration_seconds', 'recall_bot_id', 'recall_recording_id', 'audio_url', 'raw_transcript', 'created_at', 'updated_at'],
  participants: ['id', 'meeting_id', 'name', 'email', 'google_calendar_attendee', 'email_sent', 'email_sent_at', 'created_at'],
  transcript_segments: ['id', 'meeting_id', 'speaker_name', 'speaker_email', 'text', 'start_time_ms', 'end_time_ms', 'sequence_number', 'created_at'],
  minutes_of_meeting: ['id', 'meeting_id', 'summary', 'key_discussions', 'decisions', 'next_steps', 'generated_by', 'generated_at', 'updated_at'],
  action_items: ['id', 'meeting_id', 'mom_id', 'task', 'description', 'owner_name', 'owner_email', 'deadline', 'priority', 'status', 'created_at', 'updated_at'],
  calendar_events: ['id', 'user_id', 'google_event_id', 'meeting_id', 'title', 'description', 'meet_link', 'start_time', 'end_time', 'attendees', 'bot_scheduled', 'synced_at'],
};

const DB_SCHEMA = process.env.DB_SCHEMA || 'public';

async function getActualColumns(tableName) {
  const res = await db.query(
    `SELECT column_name FROM information_schema.columns 
     WHERE table_schema = $1 AND table_name = $2 
     ORDER BY ordinal_position`,
    [DB_SCHEMA, tableName]
  );
  return res.rows.map((r) => r.column_name);
}

async function run() {
  console.log('🔍 Avaada_meet schema check: expected (migrate.js + app) vs actual DB');
  console.log(`   Schema: ${DB_SCHEMA}\n`);
  let hasMismatch = false;

  for (const [table, expectedCols] of Object.entries(EXPECTED)) {
    let actualCols = [];
    try {
      actualCols = await getActualColumns(table);
    } catch (e) {
      console.log(`❌ ${table}: table missing or error - ${e.message}`);
      hasMismatch = true;
      continue;
    }

    const expectedSet = new Set(expectedCols);
    const actualSet = new Set(actualCols);
    const missing = expectedCols.filter((c) => !actualSet.has(c));
    const extra = actualCols.filter((c) => !expectedSet.has(c));

    if (missing.length || extra.length) {
      hasMismatch = true;
      console.log(`⚠️  ${table}:`);
      if (missing.length) console.log(`   Missing in DB (app expects): ${missing.join(', ')}`);
      if (extra.length) console.log(`   Extra in DB (app doesn't use): ${extra.join(', ')}`);
      console.log('');
    } else {
      console.log(`✅ ${table}: columns match (${actualCols.length} columns)`);
    }
  }

  console.log('\n' + (hasMismatch ? '❌ Some tables have column mismatches.' : '✅ All tables match expected schema.'));
  process.exit(hasMismatch ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
