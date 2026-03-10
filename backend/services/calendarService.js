// services/calendarService.js
const { google } = require('googleapis');
const db = require('../db');
require('dotenv').config();

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI
);

/**
 * Get Google OAuth URL for user consent
 */
function getAuthUrl() {
  const scopes = [
    'https://www.googleapis.com/auth/calendar.readonly',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile',
  ];
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: scopes,
    prompt: 'consent',
  });
}

/**
 * Exchange auth code for tokens
 */
async function getTokensFromCode(code) {
  const { tokens } = await oauth2Client.getToken(code);
  return tokens;
}

/**
 * Get user info from Google
 */
async function getGoogleUserInfo(accessToken) {
  const client = new google.auth.OAuth2();
  client.setCredentials({ access_token: accessToken });
  const oauth2 = google.oauth2({ version: 'v2', auth: client });
  const { data } = await oauth2.userinfo.get();
  return data;
}

/**
 * Sync upcoming meetings from Google Calendar for a user
 * Looks 7 days ahead, extracts Meet links and attendees
 */
async function syncCalendarEvents(userId) {
  const result = await db.query(
    'SELECT google_access_token, google_refresh_token FROM users WHERE id = $1',
    [userId]
  );
  if (!result.rows[0]) throw new Error('User not found');

  const { google_access_token, google_refresh_token } = result.rows[0];
  oauth2Client.setCredentials({
    access_token: google_access_token,
    refresh_token: google_refresh_token,
  });

  // Auto-refresh token if expired
  oauth2Client.on('tokens', async (tokens) => {
    if (tokens.access_token) {
      await db.query(
        'UPDATE users SET google_access_token = $1 WHERE id = $2',
        [tokens.access_token, userId]
      );
    }
  });

  const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

  const now = new Date();
  const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const { data } = await calendar.events.list({
    calendarId: 'primary',
    timeMin: now.toISOString(),
    timeMax: nextWeek.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
    maxResults: 50,
  });

  const events = data.items || [];
  const syncedEvents = [];

  for (const event of events) {
    // Extract Google Meet link from conferenceData or hangoutLink
    let meetLink = event.hangoutLink || null;
    if (event.conferenceData?.entryPoints) {
      const videoEntry = event.conferenceData.entryPoints.find(e => e.entryPointType === 'video');
      if (videoEntry) meetLink = videoEntry.uri;
    }

    // Extract attendees with names and emails
    const attendees = (event.attendees || [])
      .filter(a => a.email && !a.resource)
      .map(a => ({
        name: a.displayName || a.email.split('@')[0],
        email: a.email.toLowerCase(),
        responseStatus: a.responseStatus,
      }));

    const startTime = event.start?.dateTime || event.start?.date;
    const endTime = event.end?.dateTime || event.end?.date;

    // Upsert into calendar_events
    const existing = await db.query(
      'SELECT id FROM calendar_events WHERE google_event_id = $1',
      [event.id]
    );

    if (existing.rows.length === 0) {
      await db.query(
        `INSERT INTO calendar_events 
         (user_id, google_event_id, title, description, meet_link, start_time, end_time, attendees)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          userId,
          event.id,
          event.summary || 'Untitled Meeting',
          event.description || '',
          meetLink,
          startTime ? new Date(startTime) : null,
          endTime ? new Date(endTime) : null,
          JSON.stringify(attendees),
        ]
      );
    } else {
      await db.query(
        `UPDATE calendar_events 
         SET title = $1, meet_link = $2, start_time = $3, end_time = $4, attendees = $5, synced_at = NOW()
         WHERE google_event_id = $6`,
        [event.summary, meetLink, startTime, endTime, JSON.stringify(attendees), event.id]
      );
    }

    if (meetLink) {
      syncedEvents.push({
        googleEventId: event.id,
        title: event.summary || 'Untitled Meeting',
        meetLink,
        startTime,
        attendees,
      });
    }
  }

  console.log(`✅ Calendar sync: ${syncedEvents.length} meetings with Meet links found for user ${userId}`);
  return syncedEvents;
}

/**
 * Get all upcoming meetings from DB for a user
 */
async function getUpcomingMeetings(userId) {
  const result = await db.query(
    `SELECT ce.*, m.id as meeting_id, m.status as meeting_status
     FROM calendar_events ce
     LEFT JOIN meetings m ON m.google_event_id = ce.google_event_id
     WHERE ce.user_id = $1 
       AND ce.start_time > NOW()
       AND ce.meet_link IS NOT NULL
     ORDER BY ce.start_time ASC`,
    [userId]
  );
  return result.rows.map(row => ({
    ...row,
    attendees: typeof row.attendees === 'string' ? JSON.parse(row.attendees) : row.attendees,
  }));
}

module.exports = {
  getAuthUrl,
  getTokensFromCode,
  getGoogleUserInfo,
  syncCalendarEvents,
  getUpcomingMeetings,
};
