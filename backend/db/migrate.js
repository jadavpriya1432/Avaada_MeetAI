// db/migrate.js - Run this to set up your database schema
const { Pool } = require('pg');
require('dotenv').config();

// Use same schema as app (DB_SCHEMA) so Avaada_meet tables don't clash with other app tables
const DB_SCHEMA = process.env.DB_SCHEMA || 'avaada_meet';
let connectionString = process.env.DATABASE_URL && process.env.DATABASE_URL.trim();
if (connectionString && connectionString.includes('?')) {
  const [base, query] = connectionString.split('?');
  const params = new URLSearchParams(query);
  params.delete('schema');
  const rest = params.toString();
  connectionString = rest ? `${base}?${rest}` : base;
}
const poolConfig = {
  connectionString,
  ...(connectionString && connectionString.includes('rds.amazonaws.com')
    ? { ssl: { rejectUnauthorized: false } }
    : {}),
};
const pool = new Pool(poolConfig);

const schema = `
-- Users table
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  avatar_url TEXT,
  google_id VARCHAR(255) UNIQUE,
  google_access_token TEXT,
  google_refresh_token TEXT,
  calendar_sync_enabled BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Meetings table
CREATE TABLE IF NOT EXISTS meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(500) NOT NULL,
  google_event_id VARCHAR(255),
  meet_link TEXT,
  platform VARCHAR(50) DEFAULT 'google_meet', -- google_meet, zoom, teams
  status VARCHAR(50) DEFAULT 'scheduled', -- scheduled, recording, processing, completed, failed
  scheduled_at TIMESTAMP,
  started_at TIMESTAMP,
  ended_at TIMESTAMP,
  duration_seconds INTEGER,
  recall_bot_id VARCHAR(255),
  recall_recording_id VARCHAR(255),
  audio_url TEXT,
  raw_transcript TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Meeting participants
CREATE TABLE IF NOT EXISTS participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID REFERENCES meetings(id) ON DELETE CASCADE,
  name VARCHAR(255),
  email VARCHAR(255) NOT NULL,
  google_calendar_attendee BOOLEAN DEFAULT false,
  email_sent BOOLEAN DEFAULT false,
  email_sent_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Transcript segments (for real-time display)
CREATE TABLE IF NOT EXISTS transcript_segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID REFERENCES meetings(id) ON DELETE CASCADE,
  speaker_name VARCHAR(255),
  speaker_email VARCHAR(255),
  text TEXT NOT NULL,
  start_time_ms INTEGER,
  end_time_ms INTEGER,
  sequence_number INTEGER,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Minutes of Meeting
CREATE TABLE IF NOT EXISTS minutes_of_meeting (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID REFERENCES meetings(id) ON DELETE CASCADE UNIQUE,
  summary TEXT,
  key_discussions TEXT, -- JSON array
  decisions TEXT,       -- JSON array
  next_steps TEXT,      -- JSON array
  generated_by VARCHAR(50) DEFAULT 'claude-sonnet',
  generated_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Action items / Tasks
CREATE TABLE IF NOT EXISTS action_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID REFERENCES meetings(id) ON DELETE CASCADE,
  mom_id UUID REFERENCES minutes_of_meeting(id) ON DELETE CASCADE,
  task TEXT NOT NULL,
  description TEXT,
  owner_name VARCHAR(255),
  owner_email VARCHAR(255),
  deadline DATE,
  priority VARCHAR(20) DEFAULT 'medium', -- high, medium, low
  status VARCHAR(30) DEFAULT 'pending',  -- pending, in-progress, done
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Calendar sync log
CREATE TABLE IF NOT EXISTS calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  google_event_id VARCHAR(255) UNIQUE,
  meeting_id UUID REFERENCES meetings(id),
  title VARCHAR(500),
  description TEXT,
  meet_link TEXT,
  start_time TIMESTAMP,
  end_time TIMESTAMP,
  attendees TEXT, -- JSON array of {name, email}
  bot_scheduled BOOLEAN DEFAULT false,
  synced_at TIMESTAMP DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_meetings_user_id ON meetings(user_id);
CREATE INDEX IF NOT EXISTS idx_meetings_status ON meetings(status);
CREATE INDEX IF NOT EXISTS idx_participants_meeting_id ON participants(meeting_id);
CREATE INDEX IF NOT EXISTS idx_transcript_meeting_id ON transcript_segments(meeting_id);
CREATE INDEX IF NOT EXISTS idx_action_items_meeting_id ON action_items(meeting_id);
CREATE INDEX IF NOT EXISTS idx_calendar_user_id ON calendar_events(user_id);
`;

async function migrate() {
  const client = await pool.connect();
  try {
    console.log('🚀 Running Avaada_meet database migrations...');
    await client.query(`CREATE SCHEMA IF NOT EXISTS "${DB_SCHEMA}"`);
    await client.query(`SET search_path TO "${DB_SCHEMA}"`);
    await client.query(schema);
    console.log(`✅ Database schema created successfully! (schema: ${DB_SCHEMA})`);
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
