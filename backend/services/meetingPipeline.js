const db = require('../db');
const botService = require('./botService');
const transcriptionService = require('./transcriptionService');
const aiService = require('./aiService');
const emailService = require('./emailService');

async function processMeetingRecording(meetingId, options = {}) {
  const { io } = options;
  console.log(`\n🚀 Starting meeting pipeline for: ${meetingId}`);

  const emitStatus = (status, data = {}) => {
    if (io) io.to(`meeting:${meetingId}`).emit('pipeline:status', { status, ...data });
    console.log(`  [Pipeline] ${status}`);
  };

  try {
    const meetingResult = await db.query('SELECT * FROM meetings WHERE id = $1', [meetingId]);
    if (!meetingResult.rows[0]) throw new Error('Meeting not found');
    const meeting = meetingResult.rows[0];

    // Fetch final transcript from Recall.ai bot
    if (meeting.recall_bot_id) {
      emitStatus('Fetching recording from bot...');
      await db.query("UPDATE meetings SET status = 'processing' WHERE id = $1", [meetingId]);

      try {
        const recordingData = await botService.getRecordingTranscript(meeting.recall_bot_id);
        if (recordingData?.transcript && Array.isArray(recordingData.transcript)) {
          emitStatus('Processing transcript segments...');
          for (let i = 0; i < recordingData.transcript.length; i++) {
            const seg = recordingData.transcript[i];
            const text = seg.words?.map(w => w.text).join(' ') || seg.text || '';
            if (!text.trim()) continue;
            // Safe insert — ignore duplicates
            await db.query(
              `INSERT INTO transcript_segments
               (meeting_id, speaker_name, text, start_time_ms, end_time_ms, sequence_number)
               VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
              [meetingId, seg.speaker?.name || 'Unknown', text,
               seg.start_timestamp ? Math.round(seg.start_timestamp * 1000) : i * 1000,
               seg.end_timestamp ? Math.round(seg.end_timestamp * 1000) : (i + 1) * 1000, i]
            );
          }

          const rawText = recordingData.transcript
            .map(s => `${s.speaker?.name || 'Unknown'}: ${s.words?.map(w => w.text).join(' ') || s.text}`)
            .join('\n');
          if (rawText.trim()) {
            await db.query('UPDATE meetings SET raw_transcript = $1 WHERE id = $2', [rawText, meetingId]);
          }
        }
      } catch (recallError) {
        console.log('Note: Could not fetch Recall transcript, using realtime segments:', recallError.message);
      }
    }

    emitStatus('Generating Minutes of Meeting with AI...', { progress: 60 });
    const { mom, actionItems } = await aiService.generateMOM(meetingId);
    emitStatus('MOM generated successfully', { progress: 80, actionItemCount: actionItems.length });

    emitStatus('Sending emails to participants...', { progress: 90 });
    let emailResults = [];
    try {
      emailResults = await emailService.sendMOMEmails(meetingId);
    } catch (emailErr) {
      console.warn('Email sending failed (non-fatal):', emailErr.message);
    }

    await db.query(
      "UPDATE meetings SET status = 'completed', ended_at = COALESCE(ended_at, NOW()) WHERE id = $1",
      [meetingId]
    );

    emitStatus('Pipeline complete! ✅', {
      progress: 100,
      actionItemCount: actionItems.length,
      emailsSent: emailResults.length,
    });

    console.log(`✅ Meeting pipeline complete: ${actionItems.length} tasks, ${emailResults.length} emails\n`);
    return { success: true, meetingId, mom, actionItems, emailResults };

  } catch (error) {
    console.error(`❌ Pipeline failed for meeting ${meetingId}:`, error.message);
    await db.query("UPDATE meetings SET status = 'failed' WHERE id = $1", [meetingId]);
    if (io) io.to(`meeting:${meetingId}`).emit('pipeline:error', { error: error.message });
    throw error;
  }
}

async function handleBotStatusChange(botId, newStatus) {
  const meetingResult = await db.query(
    'SELECT * FROM meetings WHERE recall_bot_id = $1', [botId]
  );
  if (!meetingResult.rows[0]) {
    console.warn(`No meeting found for bot: ${botId}`);
    return;
  }
  const meeting = meetingResult.rows[0];
  console.log(`🤖 Bot status: ${newStatus} for meeting: ${meeting.title}`);

  switch (newStatus) {
    case 'in_waiting_room':
    case 'joining_call':
    case 'in_call_not_recording':
      await db.query("UPDATE meetings SET status = 'recording' WHERE id = $1", [meeting.id]);
      break;

    case 'in_call_recording':
      await db.query(
        "UPDATE meetings SET status = 'recording', started_at = COALESCE(started_at, NOW()) WHERE id = $1",
        [meeting.id]
      );
      break;

    case 'call_ended':
    case 'done':
    case 'recording_done': {
      const durationResult = await db.query(
        "SELECT EXTRACT(EPOCH FROM (NOW() - COALESCE(started_at, NOW()))) as duration FROM meetings WHERE id = $1",
        [meeting.id]
      );
      const duration = Math.round(durationResult.rows[0]?.duration || 0);
      await db.query(
        "UPDATE meetings SET status = 'processing', ended_at = NOW(), duration_seconds = $1 WHERE id = $2",
        [duration, meeting.id]
      );
      console.log(`⏳ Meeting ended — waiting 30s before generating MOM`);
      setTimeout(() => processMeetingRecording(meeting.id), 30000);
      break;
    }

    default:
      console.log(`   ℹ️ Unhandled bot status: ${newStatus} — ignoring`);
  }
}

module.exports = { processMeetingRecording, handleBotStatusChange };
