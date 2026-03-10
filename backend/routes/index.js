// routes/index.js
const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../db');
const auth = require('../middleware/auth');
const calendarService = require('../services/calendarService');
const botService = require('../services/botService');
const transcriptionService = require('../services/transcriptionService');
const aiService = require('../services/aiService');
const emailService = require('../services/emailService');
const meetingPipeline = require('../services/meetingPipeline');
require('dotenv').config();

// Multer for audio uploads
const upload = multer({
  dest: path.join(__dirname, '../uploads/'),
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
  fileFilter: (req, file, cb) => {
    const allowed = ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg', 'video/mp4'];
    cb(null, allowed.includes(file.mimetype));
  },
});

// ─── AUTH ROUTES ───────────────────────────────────────────────────────────────

// Get Google OAuth URL
router.get('/auth/google', (req, res) => {
  const url = calendarService.getAuthUrl();
  res.json({ url });
});

// Google OAuth callback
router.get('/auth/google/callback', async (req, res) => {
  const { code } = req.query;
  if (!code) return res.status(400).json({ error: 'No code provided' });

  try {
    const tokens = await calendarService.getTokensFromCode(code);
    const userInfo = await calendarService.getGoogleUserInfo(tokens.access_token);

    // Upsert user
    const result = await db.query(
      `INSERT INTO users (email, name, avatar_url, google_id, google_access_token, google_refresh_token)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (email) DO UPDATE SET
         name = EXCLUDED.name,
         avatar_url = EXCLUDED.avatar_url,
         google_access_token = EXCLUDED.google_access_token,
         google_refresh_token = COALESCE(EXCLUDED.google_refresh_token, users.google_refresh_token),
         updated_at = NOW()
       RETURNING *`,
      [userInfo.email, userInfo.name, userInfo.picture, userInfo.id, tokens.access_token, tokens.refresh_token]
    );

    const user = result.rows[0];
    const jwtToken = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '30d' });

    // Sync calendar immediately
    calendarService.syncCalendarEvents(user.id).catch(console.error);

    // Redirect to frontend with token
    res.redirect(`${process.env.FRONTEND_URL}/auth/callback?token=${jwtToken}`);
  } catch (error) {
    console.error('OAuth callback error:', error);
    res.redirect(`${process.env.FRONTEND_URL}/auth/callback?error=${encodeURIComponent(error.message)}`);
  }
});

// Get current user
router.get('/auth/me', auth, (req, res) => {
  const { google_access_token, google_refresh_token, ...safeUser } = req.user;
  res.json({ user: safeUser });
});

// ─── CALENDAR ROUTES ────────────────────────────────────────────────────────────

// Sync Google Calendar
router.post('/calendar/sync', auth, async (req, res) => {
  try {
    const events = await calendarService.syncCalendarEvents(req.user.id);
    res.json({ success: true, count: events.length, events });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get upcoming meetings from calendar
router.get('/calendar/upcoming', auth, async (req, res) => {
  try {
    const events = await calendarService.getUpcomingMeetings(req.user.id);
    res.json({ events });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Schedule bot for a calendar event
router.post('/calendar/events/:eventId/schedule-bot', auth, async (req, res) => {
  try {
    const meeting = await botService.scheduleBotForMeeting(req.params.eventId, req.user.id);
    res.json({ success: true, meeting });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ─── MEETING ROUTES ─────────────────────────────────────────────────────────────

// Get all meetings for user
router.get('/meetings', auth, async (req, res) => {
  try {
    const { status, limit = 20, offset = 0 } = req.query;
    let query = 'SELECT * FROM meetings WHERE user_id = $1';
    const params = [req.user.id];
    if (status) { query += ` AND status = $${params.length + 1}`; params.push(status); }
    query += ` ORDER BY COALESCE(scheduled_at, created_at) DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limit, offset);

    const result = await db.query(query, params);
    
    // Attach participant counts
    for (const meeting of result.rows) {
      const pCount = await db.query('SELECT COUNT(*) FROM participants WHERE meeting_id = $1', [meeting.id]);
      meeting.participant_count = parseInt(pCount.rows[0].count);
    }

    res.json({ meetings: result.rows });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get single meeting with full details
router.get('/meetings/:id', auth, async (req, res) => {
  try {
    const meetingResult = await db.query(
      'SELECT * FROM meetings WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!meetingResult.rows[0]) return res.status(404).json({ error: 'Meeting not found' });

    const meeting = meetingResult.rows[0];

    const [participantsResult, transcriptResult, mom] = await Promise.all([
      db.query('SELECT * FROM participants WHERE meeting_id = $1', [req.params.id]),
      db.query('SELECT * FROM transcript_segments WHERE meeting_id = $1 ORDER BY COALESCE(start_time_ms, 0)', [req.params.id]),
      aiService.getMOMForMeeting(req.params.id),
    ]);

    const participantRows = participantsResult.rows;
    const transcriptRows = transcriptResult.rows;

    // Collect unique emails from participants and transcript speakers
    const emailSet = new Set();
    for (const p of participantRows) {
      if (p.email) emailSet.add(p.email.toLowerCase());
    }
    for (const seg of transcriptRows) {
      if (seg.speaker_email) emailSet.add(seg.speaker_email.toLowerCase());
    }

    let usersByEmail = {};
    const emails = Array.from(emailSet);
    if (emails.length > 0) {
      const usersResult = await db.query(
        'SELECT email, avatar_url FROM users WHERE LOWER(email) = ANY($1)',
        [emails]
      );
      usersByEmail = usersResult.rows.reduce((acc, row) => {
        const key = row.email.toLowerCase();
        acc[key] = { avatar_url: row.avatar_url || null };
        return acc;
      }, {});
    }

    const participants = participantRows.map(p => {
      const key = p.email ? p.email.toLowerCase() : null;
      const userInfo = key ? usersByEmail[key] : null;
      return {
        ...p,
        avatar_url: userInfo?.avatar_url || null,
        has_account: !!userInfo,
      };
    });

    const transcript = transcriptRows.map(seg => {
      const key = seg.speaker_email ? seg.speaker_email.toLowerCase() : null;
      const userInfo = key ? usersByEmail[key] : null;
      return {
        ...seg,
        avatar_url: userInfo?.avatar_url || null,
        has_account: !!userInfo,
      };
    });

    res.json({
      meeting,
      participants,
      transcript,
      mom,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create meeting manually (without calendar)
router.post('/meetings', auth, async (req, res) => {
  try {
    const { title, meetLink, scheduledAt, participantEmails } = req.body;
    if (!title) return res.status(400).json({ error: 'Title is required' });

    const result = await db.query(
      `INSERT INTO meetings (user_id, title, meet_link, platform, status, scheduled_at)
       VALUES ($1, $2, $3, $4, 'scheduled', $5) RETURNING *`,
      [req.user.id, title, meetLink, botService.detectPlatform(meetLink), scheduledAt || new Date()]
    );
    const meeting = result.rows[0];

    // Add participants
    if (participantEmails?.length > 0) {
      for (const email of participantEmails) {
        await db.query(
          'INSERT INTO participants (meeting_id, email, name) VALUES ($1, $2, $3)',
          [meeting.id, email.toLowerCase(), email.split('@')[0]]
        );
      }
    }

    res.json({ meeting });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Join meeting now (deploy bot immediately — safe, no duplicate bots)
router.post('/meetings/:id/join', auth, async (req, res) => {
  try {
    const meetingResult = await db.query(
      'SELECT * FROM meetings WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!meetingResult.rows[0]) return res.status(404).json({ error: 'Meeting not found' });
    const meeting = meetingResult.rows[0];
    if (!meeting.meet_link) return res.status(400).json({ error: 'No meeting link found' });

    // deployBot() has internal guards — won't deploy if bot already in this meeting or meet URL
    const botResult = await botService.deployBot(meeting.id, meeting.meet_link, meeting.title);

    if (botResult?.alreadyDeployed) {
      return res.json({ success: true, botId: botResult.botId, message: 'Bot already recording this meeting' });
    }
    if (botResult?.sharedBot) {
      return res.json({ success: true, botId: botResult.botId, message: 'A bot is already in this meeting — sharing recording' });
    }
    res.json({ success: true, ...botResult });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Upload audio file for transcription
router.post('/meetings/:id/upload-audio', auth, upload.single('audio'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No audio file uploaded' });

  try {
    const meetingResult = await db.query(
      'SELECT * FROM meetings WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!meetingResult.rows[0]) return res.status(404).json({ error: 'Meeting not found' });

    await db.query("UPDATE meetings SET status = 'processing' WHERE id = $1", [req.params.id]);

    // Start pipeline async
    transcriptionService.transcribeAudioFile(req.file.path, req.params.id)
      .then(() => meetingPipeline.processMeetingRecording(req.params.id))
      .catch(console.error)
      .finally(() => fs.unlink(req.file.path, () => {}));

    res.json({ success: true, message: 'Audio uploaded, processing started' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Manually trigger MOM generation — runs async so frontend doesn't timeout
router.post('/meetings/:id/generate-mom', auth, async (req, res) => {
  try {
    const meetingResult = await db.query(
      'SELECT * FROM meetings WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!meetingResult.rows[0]) return res.status(404).json({ error: 'Meeting not found' });

    // Mark as processing immediately and respond — Claude AI runs in background
    await db.query("UPDATE meetings SET status = 'processing' WHERE id = $1", [req.params.id]);
    res.json({ success: true, message: 'MOM generation started. Check meeting page in ~30 seconds.' });

    // Run pipeline in background (non-blocking)
    meetingPipeline.processMeetingRecording(req.params.id, { io: req.app.get('io') })
      .catch(err => console.error('Background MOM generation failed:', err.message));

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Send MOM emails
router.post('/meetings/:id/send-emails', auth, async (req, res) => {
  try {
    const meetingResult = await db.query(
      'SELECT * FROM meetings WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!meetingResult.rows[0]) return res.status(404).json({ error: 'Meeting not found' });

    const results = await emailService.sendMOMEmails(req.params.id);
    res.json({ success: true, emailsSent: results.length, results });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Add transcript manually (paste text)
router.post('/meetings/:id/transcript', auth, async (req, res) => {
  try {
    const { transcript } = req.body;
    if (!transcript) return res.status(400).json({ error: 'Transcript text required' });

    await db.query('UPDATE meetings SET raw_transcript = $1 WHERE id = $2', [transcript, req.params.id]);

    // Parse lines and save segments
    const lines = transcript.split('\n').filter(l => l.trim());
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const match = line.match(/^(.+?)(?:\s*\[[\d:]+\])?\s*:\s*(.+)$/);
      if (match) {
        await db.query(
          'INSERT INTO transcript_segments (meeting_id, speaker_name, text, sequence_number) VALUES ($1, $2, $3, $4)',
          [req.params.id, match[1].trim(), match[2].trim(), i]
        );
      } else {
        await db.query(
          'INSERT INTO transcript_segments (meeting_id, text, sequence_number) VALUES ($1, $2, $3)',
          [req.params.id, line, i]
        );
      }
    }
    res.json({ success: true, segmentsCreated: lines.length });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get action items
router.get('/meetings/:id/action-items', auth, async (req, res) => {
  try {
    const result = await db.query(
      'SELECT * FROM action_items WHERE meeting_id = $1 ORDER BY priority DESC',
      [req.params.id]
    );
    res.json({ actionItems: result.rows });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update action item status
router.patch('/action-items/:id', auth, async (req, res) => {
  try {
    const { status, priority } = req.body;
    const updates = [];
    const params = [];
    if (status) { updates.push(`status = $${params.length + 1}`); params.push(status); }
    if (priority) { updates.push(`priority = $${params.length + 1}`); params.push(priority); }
    params.push(req.params.id);
    await db.query(
      `UPDATE action_items SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${params.length}`,
      params
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get dashboard stats
router.get('/dashboard/stats', auth, async (req, res) => {
  try {
    const [meetings, tasks, participants] = await Promise.all([
      db.query("SELECT status, COUNT(*) FROM meetings WHERE user_id = $1 GROUP BY status", [req.user.id]),
      db.query(`SELECT ai.status, COUNT(*) FROM action_items ai JOIN meetings m ON m.id = ai.meeting_id WHERE m.user_id = $1 GROUP BY ai.status`, [req.user.id]),
      db.query(`SELECT COUNT(DISTINCT p.email) FROM participants p JOIN meetings m ON m.id = p.meeting_id WHERE m.user_id = $1`, [req.user.id]),
    ]);

    const meetingStats = Object.fromEntries(meetings.rows.map(r => [r.status, parseInt(r.count)]));
    const taskStats = Object.fromEntries(tasks.rows.map(r => [r.status, parseInt(r.count)]));

    res.json({
      meetings: meetingStats,
      tasks: taskStats,
      totalParticipants: parseInt(participants.rows[0]?.count || 0),
      totalMeetings: Object.values(meetingStats).reduce((a, b) => a + b, 0),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ─── WEBHOOK ROUTES ─────────────────────────────────────────────────────────────

// Recall.ai webhook (no auth - uses secret header)
router.post('/webhooks/recall', async (req, res) => {
  res.status(200).json({ received: true });

  const body = req.body;
  const event = body.event;
  const data = body.data;

  if (!event) return;

  // Recall.ai puts bot_id in different places depending on event type
  // Log full body to find exact location
  const bot_id = data?.bot_id || body?.bot_id || data?.data?.bot_id || body?.data?.bot?.id || data?.bot?.id;

  console.log(`📨 Recall webhook received: event=${event} bot_id=${bot_id}`);
  console.log(`   Full body keys: ${Object.keys(body)}`);
  console.log(`   data keys: ${data ? Object.keys(data) : 'no data'}`);
  if (!bot_id) console.log(`   RAW body: ${JSON.stringify(body).substring(0, 500)}`);

  try {
    if (event === 'bot.status_change') {
      const statusCode = data?.status?.code || data?.code;
      console.log(`   🤖 Bot status: ${statusCode}`);
      if (bot_id && statusCode) {
        await meetingPipeline.handleBotStatusChange(bot_id, statusCode);

        // Emit bot status to frontend so UI can show real-time bot state
        const io = req.app.get('io');
        if (io) {
          const meetingResult = await db.query(
            'SELECT id FROM meetings WHERE recall_bot_id = $1', [bot_id]
          );
          if (meetingResult.rows[0]) {
            const meetingId = meetingResult.rows[0].id;
            const statusMessages = {
              'in_waiting_room':         { message: 'Bot is in the waiting room — please admit it', stage: 'waiting' },
              'joining_call':            { message: 'Bot is joining the meeting...', stage: 'joining' },
              'in_call_not_recording':   { message: 'Bot joined — starting recording...', stage: 'joined' },
              'in_call_recording':       { message: 'Bot is recording', stage: 'recording' },
              'call_ended':              { message: 'Meeting ended', stage: 'ended' },
              'done':                    { message: 'Processing complete', stage: 'ended' },
              'fatal':                   { message: 'Bot encountered an error', stage: 'error' },
            };
            const info = statusMessages[statusCode] || { message: `Bot status: ${statusCode}`, stage: 'unknown' };
            console.log(`   📡 Emitting bot:status to meeting:${meetingId} → ${statusCode}`);
            io.to(`meeting:${meetingId}`).emit('bot:status', {
              statusCode,
              stage: info.stage,
              message: info.message,
            });
          }
        }
      }

    } else if (event === 'transcript.data' || event === 'transcript.partial_data') {
      if (!bot_id) {
        console.warn('   ⚠️ No bot_id in transcript webhook');
        return;
      }

      const meetingResult = await db.query(
        'SELECT id FROM meetings WHERE recall_bot_id = $1',
        [bot_id]
      );

      if (meetingResult.rows[0]) {
        const meetingId = meetingResult.rows[0].id;
        await transcriptionService.processRealtimeTranscript(meetingId, data, req.app.get('io'));
      } else {
        console.warn(`   ⚠️ No meeting found for bot: ${bot_id}`);
      }

    } else if (event === 'participant_events.join') {
      // A real human joined — save them as a participant so they get MOM emails
      console.log(`   👤 Participant joined (bot_id=${bot_id})`);

      if (bot_id) {
        const meetingResult = await db.query(
          'SELECT id FROM meetings WHERE recall_bot_id = $1', [bot_id]
        );
        if (meetingResult.rows[0]) {
          const meetingId = meetingResult.rows[0].id;
          // Recall sends participant info in data.participant
          const participant = data?.participant || data?.data?.participant || {};
          const name  = participant.name  || participant.display_name || null;
          const email = participant.email || null;

          console.log(`   💾 Saving participant: ${name || 'unknown'} <${email || 'no email'}>`);

          if (email) {
            await db.query(
              `INSERT INTO participants (meeting_id, name, email)
               VALUES ($1, $2, $3)
               ON CONFLICT DO NOTHING`,
              [meetingId, name || email.split('@')[0], email.toLowerCase()]
            );
          } else if (name && name.toLowerCase() !== 'avaada meet ai' && name.toLowerCase() !== 'meetmind ai') {
            // Save by name only (no email) — still useful for transcript speaker mapping
            await db.query(
              `INSERT INTO participants (meeting_id, name)
               VALUES ($1, $2)
               ON CONFLICT DO NOTHING`,
              [meetingId, name]
            );
          }
        }
      }

    } else {
      console.log(`   ℹ️ Unhandled event: ${event}`);
    }

  } catch (err) {
    console.error('Webhook processing error:', err.message);
  }
});

module.exports = router;
