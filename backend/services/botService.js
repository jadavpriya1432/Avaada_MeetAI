// services/botService.js
const axios = require('axios');
const db = require('../db');
require('dotenv').config();

const RECALL_REGION = process.env.RECALLAI_REGION || 'ap-northeast-1';
const RECALL_BASE_URL = `https://${RECALL_REGION}.recall.ai/api/v1`;

const getHeaders = () => ({
  'Authorization': `Token ${process.env.RECALLAI_API_KEY}`,
  'Content-Type': 'application/json',
});

/**
 * recallai_streaming works for ALL platforms (Google Meet, Zoom, Teams)
 * with zero manual steps — it uses the bot's audio directly, no host action needed.
 * meeting_captions requires the host to manually enable captions — we never use it.
 */
function getTranscriptProvider() {
  // No language specified = auto-detect any language (Hindi, English, mix, etc.)
  // Recall.ai recallai_streaming supports multilingual auto-detection
  return { recallai_streaming: {} };
}

function detectPlatform(meetLink) {
  if (!meetLink) return 'unknown';
  if (meetLink.includes('meet.google.com'))      return 'google_meet';
  if (meetLink.includes('zoom.us'))              return 'zoom';
  if (meetLink.includes('teams.microsoft.com') ||
      meetLink.includes('teams.live.com'))       return 'teams';
  if (meetLink.includes('webex.com'))            return 'webex';
  return 'other';
}

async function deployBot(meetingId, meetLink, meetingTitle) {
  try {
    // ── Guard 1: Already has a bot ──
    const existing = await db.query(
      'SELECT recall_bot_id, status FROM meetings WHERE id = $1', [meetingId]
    );
    if (existing.rows[0]?.recall_bot_id) {
      console.log(`⚠️  Bot already deployed for meeting ${meetingId} — skipping`);
      return { botId: existing.rows[0].recall_bot_id, alreadyDeployed: true };
    }

    // ── Guard 2: Another bot already in same URL ──
    const sameLink = await db.query(
      `SELECT id, recall_bot_id, title FROM meetings
       WHERE meet_link = $1 AND recall_bot_id IS NOT NULL
         AND status IN ('recording', 'processing') AND id != $2`,
      [meetLink, meetingId]
    );
    if (sameLink.rows[0]) {
      console.log(`⚠️  Bot already in this URL (${sameLink.rows[0].title}) — sharing`);
      await db.query(
        'UPDATE meetings SET recall_bot_id = $1, status = $2 WHERE id = $3',
        [sameLink.rows[0].recall_bot_id, 'recording', meetingId]
      );
      return { botId: sameLink.rows[0].recall_bot_id, sharedBot: true };
    }

    const platform = detectPlatform(meetLink);
    const transcriptProvider = getTranscriptProvider();

    console.log(`🤖 Deploying bot to: ${meetLink}`);
    console.log(`   Platform: ${platform}`);
    console.log(`   Transcript provider: ${Object.keys(transcriptProvider)[0]}`);
    console.log(`   Webhook URL: ${process.env.RECALLAI_WEBHOOK_URL}`);

    const payload = {
      meeting_url: meetLink,
      bot_name: 'Avaada Meet AI',
      recording_config: {
        transcript: {
          provider: transcriptProvider,
        },
        realtime_endpoints: [
          {
            type: 'webhook',
            url: process.env.RECALLAI_WEBHOOK_URL,
            events: [
              'transcript.data',
              'transcript.partial_data',
              'participant_events.join',
            ],
          },
        ],
      },
    };

    const response = await axios.post(`${RECALL_BASE_URL}/bot`, payload, {
      headers: getHeaders(),
    });

    const bot = response.data;
    console.log(`✅ Bot deployed! Bot ID: ${bot.id} | Platform: ${platform}`);

    await db.query(
      'UPDATE meetings SET recall_bot_id = $1, status = $2, platform = $3 WHERE id = $4',
      [bot.id, 'recording', platform, meetingId]
    );

    return { botId: bot.id, platform, status: bot.status_changes?.[0]?.code };

  } catch (error) {
    const errData = error.response?.data;
    console.error('❌ Bot deployment failed:');
    console.error('   Status:', error.response?.status);
    console.error('   Error:', JSON.stringify(errData, null, 2));
    await db.query("UPDATE meetings SET status = 'failed' WHERE id = $1", [meetingId]);
    throw new Error(JSON.stringify(errData) || error.message);
  }
}

async function getBotStatus(botId) {
  const response = await axios.get(`${RECALL_BASE_URL}/bot/${botId}`, { headers: getHeaders() });
  return response.data;
}

async function stopBot(botId) {
  try {
    await axios.delete(`${RECALL_BASE_URL}/bot/${botId}`, { headers: getHeaders() });
    console.log(`🛑 Bot ${botId} stopped`);
  } catch (error) {
    console.error('Error stopping bot:', error.response?.data || error.message);
  }
}

async function getRecordingTranscript(botId) {
  try {
    const response = await axios.get(`${RECALL_BASE_URL}/bot/${botId}`, { headers: getHeaders() });
    const bot = response.data;
    if (bot.recordings?.[0]) {
      const transcriptResponse = await axios.get(
        `${RECALL_BASE_URL}/bot/${botId}/transcript`,
        { headers: getHeaders() }
      );
      return {
        recordingId: bot.recordings[0].id,
        transcript: transcriptResponse.data,
        videoUrl: bot.recordings[0]?.media_shortcuts?.video_mixed?.download_url,
      };
    }
    return null;
  } catch (error) {
    console.error('Error fetching transcript:', error.response?.data || error.message);
    return null;
  }
}

async function scheduleBotForMeeting(calendarEventId, userId) {
  const result = await db.query(
    'SELECT * FROM calendar_events WHERE id = $1 AND user_id = $2',
    [calendarEventId, userId]
  );
  if (!result.rows[0]) throw new Error('Calendar event not found');
  const event = result.rows[0];
  if (!event.meet_link) throw new Error('No meeting link found for this event');

  const platform = detectPlatform(event.meet_link);

  const meetingResult = await db.query(
    `INSERT INTO meetings (user_id, title, google_event_id, meet_link, platform, status, scheduled_at)
     VALUES ($1, $2, $3, $4, $5, 'scheduled', $6) RETURNING *`,
    [userId, event.title, event.google_event_id, event.meet_link, platform, event.start_time]
  );
  const meeting = meetingResult.rows[0];

  const attendees = typeof event.attendees === 'string' ? JSON.parse(event.attendees) : (event.attendees || []);
  for (const attendee of attendees) {
    if (!attendee.email) continue;
    await db.query(
      `INSERT INTO participants (meeting_id, name, email, google_calendar_attendee)
       VALUES ($1, $2, $3, true) ON CONFLICT DO NOTHING`,
      [meeting.id, attendee.name || attendee.email.split('@')[0], attendee.email]
    );
  }

  await db.query(
    'UPDATE calendar_events SET bot_scheduled = true, meeting_id = $1 WHERE id = $2',
    [meeting.id, calendarEventId]
  );

  console.log(`📅 Bot scheduled for: ${meeting.title} (${platform})`);
  return meeting;
}

module.exports = { deployBot, getBotStatus, stopBot, getRecordingTranscript, scheduleBotForMeeting, detectPlatform };
