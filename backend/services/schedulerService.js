// services/schedulerService.js
// Runs every minute to check for upcoming meetings and deploy bots
const cron = require('node-cron');
const db = require('../db');
const botService = require('./botService');
const calendarService = require('./calendarService');

function startScheduler(io) {
  console.log('⏰ Meeting scheduler started');

  // Every minute: check for meetings starting in the next 2 minutes
  cron.schedule('* * * * *', async () => {
    try {
      await deployBotsForUpcomingMeetings(io);
    } catch (err) {
      console.error('Scheduler error:', err.message);
    }
  });

  // Every 15 minutes: sync all users' Google Calendars
  cron.schedule('*/15 * * * *', async () => {
    try {
      await syncAllUserCalendars();
    } catch (err) {
      console.error('Calendar sync error:', err.message);
    }
  });
}

async function deployBotsForUpcomingMeetings(io) {
  // Find meetings that:
  // 1. Are scheduled to start within next 2 minutes
  // 2. Don't already have a bot deployed (recall_bot_id IS NULL)
  // 3. No OTHER meeting with same meet_link already has a bot running
  const result = await db.query(`
    SELECT m.*, u.id as uid
    FROM meetings m
    JOIN users u ON u.id = m.user_id
    WHERE m.status = 'scheduled'
      AND m.meet_link IS NOT NULL
      AND m.recall_bot_id IS NULL
      AND m.scheduled_at BETWEEN NOW() AND NOW() + INTERVAL '2 minutes'
      AND NOT EXISTS (
        SELECT 1 FROM meetings m2
        WHERE m2.meet_link = m.meet_link
          AND m2.recall_bot_id IS NOT NULL
          AND m2.status IN ('recording', 'processing')
      )
  `);

  for (const meeting of result.rows) {
    console.log(`⏰ Auto-deploying bot for: ${meeting.title}`);
    try {
      const deployResult = await botService.deployBot(meeting.id, meeting.meet_link, meeting.title);
      if (deployResult?.alreadyDeployed || deployResult?.sharedBot) continue;
      if (io) {
        io.to(`user:${meeting.uid}`).emit('meeting:bot_deployed', {
          meetingId: meeting.id,
          title: meeting.title,
          message: `Bot joining "${meeting.title}" now`,
        });
      }
    } catch (err) {
      console.error(`Failed to deploy bot for meeting ${meeting.id}:`, err.message);
    }
  }
}

async function syncAllUserCalendars() {
  const users = await db.query(
    "SELECT id FROM users WHERE google_refresh_token IS NOT NULL AND calendar_sync_enabled = true"
  );
  for (const user of users.rows) {
    try {
      await calendarService.syncCalendarEvents(user.id);
      // Auto-schedule bots for new meetings with meet links
      await autoScheduleBotsFromCalendar(user.id);
    } catch (err) {
      console.error(`Calendar sync failed for user ${user.id}:`, err.message);
    }
  }
}

async function autoScheduleBotsFromCalendar(userId) {
  const result = await db.query(`
    SELECT ce.* FROM calendar_events ce
    WHERE ce.user_id = $1
      AND ce.bot_scheduled = false
      AND ce.meet_link IS NOT NULL
      AND ce.start_time > NOW()
      AND ce.start_time < NOW() + INTERVAL '24 hours'
  `, [userId]);

  for (const event of result.rows) {
    try {
      await botService.scheduleBotForMeeting(event.id, userId);
    } catch (err) {
      console.error(`Failed to schedule bot for event ${event.id}:`, err.message);
    }
  }
}

module.exports = { startScheduler };
