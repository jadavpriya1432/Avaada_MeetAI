// services/transcriptionService.js
const OpenAI = require('openai');
const fs = require('fs');
const db = require('../db');
require('dotenv').config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function transcribeAudioFile(audioFilePath, meetingId) {
  try {
    console.log(`🎙 Transcribing audio: ${audioFilePath}`);
    const audioStream = fs.createReadStream(audioFilePath);
    const transcription = await openai.audio.transcriptions.create({
      file: audioStream,
      model: 'whisper-1',
      response_format: 'verbose_json',
      timestamp_granularities: ['segment', 'word'],
      // No language set = Whisper auto-detects Hindi, English, Hinglish, etc.
    });

    await db.query('UPDATE meetings SET raw_transcript = $1 WHERE id = $2', [transcription.text, meetingId]);

    if (transcription.segments && meetingId) {
      for (let i = 0; i < transcription.segments.length; i++) {
        const seg = transcription.segments[i];
        await db.query(
          `INSERT INTO transcript_segments (meeting_id, text, start_time_ms, end_time_ms, sequence_number)
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
          [meetingId, seg.text.trim(), Math.round(seg.start * 1000), Math.round(seg.end * 1000), i]
        );
      }
    }
    return transcription;
  } catch (error) {
    console.error('❌ Transcription failed:', error.message);
    throw error;
  }
}

/**
 * Process real-time transcript from Recall.ai webhook
 *
 * Recall.ai sends data like:
 * {
 *   data: {
 *     words: [{ text, start_time, end_time, ... }],
 *     speaker: { name: "speaker_0" | "Real Name" }
 *   }
 * }
 *
 * Speaker resolution priority:
 * 1. If speaker.name is a real name (not speaker_N) → use directly
 * 2. If speaker.name is speaker_N → look up participants by index
 * 3. If no speaker info → label as "Speaker 1", "Speaker 2" etc. by order of first appearance
 */

// Per-meeting speaker tracking: meetingId -> Map of rawSpeaker -> resolvedName
const speakerRegistry = {};

async function resolveSpeaker(meetingId, rawSpeaker) {
  if (!rawSpeaker) rawSpeaker = 'speaker_0';

  // Already a real name (Recall sometimes sends actual names)
  if (!/^speaker_?\d+$/i.test(rawSpeaker)) {
    return { name: rawSpeaker, email: null };
  }

  // Init registry for this meeting
  if (!speakerRegistry[meetingId]) speakerRegistry[meetingId] = {};
  const registry = speakerRegistry[meetingId];

  if (!registry[rawSpeaker]) {
    // Get participants ordered by created_at
    const result = await db.query(
      'SELECT name, email FROM participants WHERE meeting_id = $1 ORDER BY created_at ASC',
      [meetingId]
    );
    const participants = result.rows;

    // Map speaker_0 → participant[0], speaker_1 → participant[1], etc.
    participants.forEach((p, i) => {
      const key = `speaker_${i}`;
      if (!registry[key]) {
        registry[key] = {
          name: p.name || p.email?.split('@')[0] || `Speaker ${i + 1}`,
          email: p.email || null,
        };
      }
    });

    // If still unknown, give a sequential label based on how many unique speakers seen
    if (!registry[rawSpeaker]) {
      const speakerCount = Object.keys(registry).length + 1;
      registry[rawSpeaker] = { name: `Speaker ${speakerCount}`, email: null };
    }
  }

  return registry[rawSpeaker];
}

async function processRealtimeTranscript(meetingId, transcriptData, io) {
  // Recall.ai webhook body structure:
  // { event: "transcript.data", data: { words: [...], speaker: { name: "..." } }, bot: {...}, ... }
  const raw = transcriptData?.data;
  if (!raw) {
    console.warn('   ⚠️ No data field in transcript webhook');
    return;
  }

  const segments = Array.isArray(raw) ? raw : [raw];

  for (const segment of segments) {
    const words = segment.words || [];
    if (words.length === 0 && !segment.text) continue;

    // ── Build text from words ──
    const text = words.length > 0
      ? words.map(w => w.text || w.word || '').join(' ').trim()
      : (segment.text || '').trim();

    if (!text) continue;

    // ── Timing ──
    const startMs = words.length > 0
      ? Math.round((words[0].start_time ?? words[0].start ?? 0) * 1000)
      : (segment.start_time_ms || segment.start_timestamp || 0);
    const endMs = words.length > 0
      ? Math.round((words[words.length - 1].end_time ?? words[words.length - 1].end ?? 0) * 1000)
      : (segment.end_time_ms || segment.end_timestamp || startMs + 3000);

    // ── Speaker resolution ──
    const rawSpeaker = segment.speaker?.name
      || segment.speaker?.display_name
      || segment.speaker_name
      || 'speaker_0';
    const { name: speakerName, email: speakerEmail } = await resolveSpeaker(meetingId, rawSpeaker);

    console.log(`   processRealtimeTranscript: [${speakerName}] "${text.substring(0, 60)}" (${startMs}ms)`);

    // ── Save to DB ──
    await db.query(
      `INSERT INTO transcript_segments
       (meeting_id, speaker_name, speaker_email, text, start_time_ms, end_time_ms)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT DO NOTHING`,
      [meetingId, speakerName, speakerEmail, text, startMs, endMs]
    );

    // ── Emit to frontend ──
    if (io) {
      const roomName = `meeting:${meetingId}`;
      const room = io.sockets.adapter.rooms.get(roomName);
      const listenerCount = room ? room.size : 0;
      io.to(roomName).emit('transcript:segment', {
        speakerName,
        speakerEmail,
        text,
        startMs,
        endMs,
        timestamp: new Date().toISOString(),
      });
      console.log(`💬 Transcript emitted to ${roomName} (${listenerCount} listener(s)) [${words.length} word(s)]: [${speakerName}] ${text.substring(0, 60)}`);
    } else {
      console.warn('   ⚠️ No Socket.io instance — cannot emit to frontend!');
    }
  }
}

async function getFullTranscript(meetingId) {
  const result = await db.query(
    `SELECT speaker_name, speaker_email, text, start_time_ms, sequence_number
     FROM transcript_segments
     WHERE meeting_id = $1
     ORDER BY COALESCE(start_time_ms, 0), id`,
    [meetingId]
  );
  return result.rows;
}

function formatTranscriptForAI(segments) {
  if (!segments || segments.length === 0) return '';
  return segments
    .map(seg => {
      const timeStr = seg.start_time_ms
        ? `[${Math.floor(seg.start_time_ms / 60000)}:${String(Math.floor((seg.start_time_ms % 60000) / 1000)).padStart(2, '0')}]`
        : '';
      return `${seg.speaker_name || 'Unknown'} ${timeStr}: ${seg.text}`;
    })
    .join('\n');
}

module.exports = { transcribeAudioFile, processRealtimeTranscript, getFullTranscript, formatTranscriptForAI };
