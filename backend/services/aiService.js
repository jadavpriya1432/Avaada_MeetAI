const Anthropic = require('@anthropic-ai/sdk');
const db = require('../db');
require('dotenv').config();

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

async function generateMOM(meetingId) {
  console.log(`🤖 Generating MOM for meeting: ${meetingId}`);

  const meetingResult = await db.query('SELECT * FROM meetings WHERE id = $1', [meetingId]);
  if (!meetingResult.rows[0]) throw new Error('Meeting not found');
  const meeting = meetingResult.rows[0];

  const participantsResult = await db.query(
    'SELECT name, email FROM participants WHERE meeting_id = $1 ORDER BY created_at ASC',
    [meetingId]
  );
  const participants = participantsResult.rows;

  const transcriptResult = await db.query(
    `SELECT speaker_name, speaker_email, text, start_time_ms
     FROM transcript_segments
     WHERE meeting_id = $1
     ORDER BY COALESCE(start_time_ms, 0), id`,
    [meetingId]
  );

  // Build transcript — include speaker name so AI knows WHO said WHAT
  let transcriptText = '';
  if (transcriptResult.rows.length > 0) {
    transcriptText = transcriptResult.rows
      .map(seg => `${seg.speaker_name || 'Unknown'}: ${seg.text}`)
      .join('\n');
  } else if (meeting.raw_transcript) {
    transcriptText = meeting.raw_transcript;
  }

  if (!transcriptText || transcriptText.trim().length < 5) {
    console.log('⚠️  No transcript yet — generating placeholder MOM');
    transcriptText = `Meeting titled "${meeting.title}" was recorded but transcript is not yet available.`;
  }

  // Build participant list with emails — AI must use EXACT values from this list
  const participantList = participants.length > 0
    ? participants.map(p => `- Name: "${p.name}" | Email: "${p.email}"`).join('\n')
    : 'No participants recorded';

  const meetingDate = new Date(meeting.scheduled_at || Date.now())
    .toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const prompt = `You are an expert multilingual meeting analyst. Analyze this meeting transcript and generate Minutes of Meeting (MOM).

MEETING TITLE: ${meeting.title}
DATE: ${meetingDate}
DURATION: ${meeting.duration_seconds ? Math.round(meeting.duration_seconds / 60) + ' minutes' : 'Not recorded'}

CONFIRMED PARTICIPANT LIST (use ONLY these exact names and emails for action item owners):
${participantList}

TRANSCRIPT (format is "SpeakerName: what they said"):
${transcriptText}

LANGUAGE INSTRUCTIONS (CRITICAL):
- The transcript may be in Hindi, English, Hinglish (Hindi-English mix), or any other language.
- You MUST detect the language(s) spoken automatically.
- Translate ALL content to English before analysis.
- The final MOM output (summary, discussions, decisions, next steps, action items) MUST be written entirely in clear, professional English regardless of the original language.
- If a speaker used Hindi or Hinglish, translate their statements to English when extracting meaning.

CRITICAL RULES FOR ACTION ITEMS:
1. Only assign a task to someone if the TRANSCRIPT clearly shows THEY committed to it, said they would do it, or were directly asked and agreed.
2. owner_name MUST exactly match a name from the CONFIRMED PARTICIPANT LIST above — do NOT invent names.
3. owner_email MUST exactly match the email paired with that name in the CONFIRMED PARTICIPANT LIST above.
4. If you cannot confidently identify who owns a task, set owner_name to null and owner_email to null.
5. Do NOT guess or infer ownership from context alone — only assign if it is explicit in the transcript.

Return ONLY valid JSON (no markdown, no explanation):
{
  "summary": "2-3 sentence executive summary of what was discussed and decided",
  "key_discussions": ["Discussion point 1", "Discussion point 2"],
  "decisions": ["Decision 1", "Decision 2"],
  "next_steps": ["Next step 1"],
  "action_items": [
    {
      "task": "Specific task title",
      "description": "What needs to be done and why",
      "owner_name": "Exact name from participant list or null",
      "owner_email": "Exact email from participant list or null",
      "deadline": "YYYY-MM-DD or null",
      "priority": "high|medium|low"
    }
  ]
}`;

  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-5',
    max_tokens: 4000,
    messages: [{ role: 'user', content: prompt }],
  });

  const rawContent = response.content[0].text.trim();
  let momData;
  try {
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    momData = JSON.parse(jsonMatch ? jsonMatch[0] : rawContent);
  } catch (e) {
    throw new Error('AI returned invalid JSON: ' + rawContent.substring(0, 200));
  }

  // ── Validate action item owners against actual participant list ──
  // If AI hallucinated a name, clear the owner fields
  const validEmails = new Set(participants.map(p => p.email?.toLowerCase()).filter(Boolean));
  const validNames = new Set(participants.map(p => p.name?.toLowerCase()).filter(Boolean));

  for (const item of (momData.action_items || [])) {
    const emailMatch = item.owner_email && validEmails.has(item.owner_email.toLowerCase());
    const nameMatch = item.owner_name && validNames.has(item.owner_name.toLowerCase());

    if (item.owner_email && !emailMatch) {
      console.warn(`⚠️  AI assigned task to unknown email: ${item.owner_email} — clearing owner`);
      item.owner_email = null;
      item.owner_name = null;
    } else if (item.owner_name && !nameMatch && !emailMatch) {
      console.warn(`⚠️  AI assigned task to unknown person: ${item.owner_name} — clearing owner`);
      item.owner_name = null;
      item.owner_email = null;
    }

    // If email is valid but name is missing, fill name from participants
    if (item.owner_email && !item.owner_name) {
      const p = participants.find(p => p.email?.toLowerCase() === item.owner_email.toLowerCase());
      if (p) item.owner_name = p.name;
    }
  }

  // ── Save MOM ──
  const momResult = await db.query(
    `INSERT INTO minutes_of_meeting (meeting_id, summary, key_discussions, decisions, next_steps)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (meeting_id) DO UPDATE SET
       summary = EXCLUDED.summary,
       key_discussions = EXCLUDED.key_discussions,
       decisions = EXCLUDED.decisions,
       next_steps = EXCLUDED.next_steps,
       generated_at = NOW()
     RETURNING *`,
    [meetingId, momData.summary || '',
     JSON.stringify(momData.key_discussions || []),
     JSON.stringify(momData.decisions || []),
     JSON.stringify(momData.next_steps || [])]
  );
  const mom = momResult.rows[0];

  // ── Save action items ──
  await db.query('DELETE FROM action_items WHERE meeting_id = $1', [meetingId]);
  const savedActionItems = [];
  for (const item of (momData.action_items || [])) {
    const r = await db.query(
      `INSERT INTO action_items
       (meeting_id, mom_id, task, description, owner_name, owner_email, deadline, priority)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [meetingId, mom.id,
       item.task,
       item.description || null,
       item.owner_name || null,
       item.owner_email?.toLowerCase() || null,
       item.deadline || null,
       item.priority || 'medium']
    );
    savedActionItems.push(r.rows[0]);
  }

  await db.query("UPDATE meetings SET status = 'completed' WHERE id = $1", [meetingId]);
  console.log(`✅ MOM generated: ${savedActionItems.length} action items`);
  return { mom, actionItems: savedActionItems };
}

async function getMOMForMeeting(meetingId) {
  const momResult = await db.query('SELECT * FROM minutes_of_meeting WHERE meeting_id = $1', [meetingId]);
  if (!momResult.rows[0]) return null;
  const mom = momResult.rows[0];
  const actionItemsResult = await db.query(
    'SELECT * FROM action_items WHERE meeting_id = $1 ORDER BY priority DESC, created_at',
    [meetingId]
  );
  return {
    ...mom,
    key_discussions: typeof mom.key_discussions === 'string' ? JSON.parse(mom.key_discussions) : mom.key_discussions,
    decisions: typeof mom.decisions === 'string' ? JSON.parse(mom.decisions) : mom.decisions,
    next_steps: typeof mom.next_steps === 'string' ? JSON.parse(mom.next_steps) : mom.next_steps,
    action_items: actionItemsResult.rows,
  };
}

module.exports = { generateMOM, getMOMForMeeting };
