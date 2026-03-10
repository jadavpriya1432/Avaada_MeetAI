// services/emailService.js
// Supports both SendGrid AND Gmail SMTP (nodemailer)
const db = require('../db');
require('dotenv').config();

// Auto-detect: use SendGrid if key exists, otherwise use Gmail/SMTP via nodemailer
let sendEmail;

async function initEmailer() {
  if (process.env.SENDGRID_API_KEY && !process.env.SENDGRID_API_KEY.startsWith('SKIP')) {
    // SendGrid path
    const sgMail = require('@sendgrid/mail');
    sgMail.setApiKey(process.env.SENDGRID_API_KEY);
    sendEmail = async ({ to, subject, html }) => {
      await sgMail.send({
        to,
        from: { email: process.env.SENDGRID_FROM_EMAIL || process.env.FROM_EMAIL, name: process.env.SENDGRID_FROM_NAME || process.env.FROM_NAME || 'MeetMind' },
        subject,
        html,
      });
    };
    console.log('📧 Email provider: SendGrid');
  } else {
    // Gmail / SMTP path via nodemailer
    const nodemailer = require('nodemailer');
    const port = parseInt(process.env.SMTP_PORT) || 587;
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port,
      secure,   // true for 465, false for 587
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
      tls: { rejectUnauthorized: false },
    });
    // Verify connection on startup
    transporter.verify((err) => {
      if (err) console.error('❌ SMTP connection failed:', err.message);
      else console.log('✅ SMTP connection verified — ready to send emails');
    });
    sendEmail = async ({ to, subject, html }) => {
      await transporter.sendMail({
        from: `"${process.env.FROM_NAME || process.env.SMTP_FROM_NAME || 'MeetMind'}" <${process.env.FROM_EMAIL || process.env.SMTP_FROM_EMAIL}>`,
        to: typeof to === 'object' ? to.email : to,
        subject,
        html,
      });
    };
    console.log('📧 Email provider: Gmail SMTP');
  }
}

// Initialize on load
initEmailer().catch(console.error);

/**
 * Send MOM and personalized task assignments to all participants
 */
async function sendMOMEmails(meetingId) {
  console.log(`📧 Sending MOM emails for meeting: ${meetingId}`);

  const meetingResult = await db.query('SELECT * FROM meetings WHERE id = $1', [meetingId]);
  if (!meetingResult.rows[0]) throw new Error('Meeting not found');
  const meeting = meetingResult.rows[0];

  const momResult = await db.query('SELECT * FROM minutes_of_meeting WHERE meeting_id = $1', [meetingId]);
  if (!momResult.rows[0]) throw new Error('MOM not generated yet');
  const mom = momResult.rows[0];

  const participantsResult = await db.query('SELECT * FROM participants WHERE meeting_id = $1', [meetingId]);
  const participants = participantsResult.rows;

  const actionItemsResult = await db.query('SELECT * FROM action_items WHERE meeting_id = $1 ORDER BY priority DESC', [meetingId]);
  const allActionItems = actionItemsResult.rows;

  const keyDiscussions = typeof mom.key_discussions === 'string' ? JSON.parse(mom.key_discussions || '[]') : (mom.key_discussions || []);
  const decisions = typeof mom.decisions === 'string' ? JSON.parse(mom.decisions || '[]') : (mom.decisions || []);
  const nextSteps = typeof mom.next_steps === 'string' ? JSON.parse(mom.next_steps || '[]') : (mom.next_steps || []);

  const meetingDate = meeting.scheduled_at
    ? new Date(meeting.scheduled_at).toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
    : new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const sentEmails = [];

  for (const participant of participants) {
    const myTasks = allActionItems.filter(
      item => item.owner_email && item.owner_email.toLowerCase() === participant.email.toLowerCase()
    );

    const html = buildEmailHTML({
      participantName: participant.name || participant.email.split('@')[0],
      meetingTitle: meeting.title,
      meetingDate,
      summary: mom.summary,
      keyDiscussions,
      decisions,
      nextSteps,
      myTasks,
      allActionItems,
    });

    const subject = myTasks.length > 0
      ? `📋 MOM: ${meeting.title} — You have ${myTasks.length} action item${myTasks.length > 1 ? 's' : ''}`
      : `📋 Minutes of Meeting: ${meeting.title}`;

    try {
      await sendEmail({ to: participant.email, subject, html });
      await db.query('UPDATE participants SET email_sent = true, email_sent_at = NOW() WHERE id = $1', [participant.id]);
      sentEmails.push({ email: participant.email, name: participant.name, taskCount: myTasks.length });
      console.log(`  ✉️  Email sent to ${participant.email} (${myTasks.length} tasks)`);
    } catch (emailError) {
      console.error(`  ❌ Failed to send to ${participant.email}:`, emailError.message);
    }
  }

  console.log(`✅ Emails sent: ${sentEmails.length}/${participants.length}`);
  return sentEmails;
}

function buildEmailHTML({ participantName, meetingTitle, meetingDate, summary, keyDiscussions, decisions, nextSteps, myTasks, allActionItems }) {
  const priorityColor = { high: '#ef4444', medium: '#f59e0b', low: '#10b981' };
  const priorityBg   = { high: '#fef2f2', medium: '#fffbeb', low: '#f0fdf4' };

  const myTasksHTML = myTasks.length > 0 ? `
    <div style="background:linear-gradient(135deg,#667eea11,#764ba211);border:2px solid #667eea33;border-radius:12px;padding:24px;margin:24px 0">
      <h2 style="color:#4c1d95;margin:0 0 16px;font-size:18px">⚡ Your Action Items (${myTasks.length})</h2>
      ${myTasks.map(t => `
        <div style="background:#fff;border-radius:8px;padding:16px;margin-bottom:12px;border-left:4px solid ${priorityColor[t.priority]||'#667eea'}">
          <div style="font-weight:700;font-size:15px;color:#1a1a2e;margin-bottom:6px">${t.task}</div>
          ${t.description ? `<div style="color:#6b7280;font-size:13px;margin-bottom:8px">${t.description}</div>` : ''}
          <div style="display:flex;gap:16px;flex-wrap:wrap">
            ${t.deadline ? `<span style="font-size:12px;color:#374151">📅 Due: <strong>${t.deadline}</strong></span>` : ''}
            <span style="font-size:12px;background:${priorityBg[t.priority]||'#f3f4f6'};color:${priorityColor[t.priority]||'#374151'};padding:2px 10px;border-radius:20px;font-weight:600;text-transform:uppercase">${t.priority||'medium'} priority</span>
          </div>
        </div>`).join('')}
    </div>` : `<div style="background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:16px;margin:16px 0;color:#166534;font-size:14px">✅ No action items assigned to you for this meeting.</div>`;

  const decisionsHTML = decisions.length > 0 ? `
    <div style="margin:20px 0">
      <h3 style="color:#1a1a2e;font-size:16px;margin:0 0 12px">✅ Decisions Made</h3>
      ${decisions.map(d => `<div style="display:flex;gap:10px;margin-bottom:8px;font-size:14px;color:#374151"><span style="color:#10b981;flex-shrink:0;font-weight:700">▸</span><span>${d}</span></div>`).join('')}
    </div>` : '';

  const allTasksHTML = allActionItems.length > 0 ? `
    <div style="margin:20px 0">
      <h3 style="color:#1a1a2e;font-size:16px;margin:0 0 12px">📋 All Action Items</h3>
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead><tr style="background:#f3f4f6">
          <th style="text-align:left;padding:8px 12px;color:#6b7280;font-weight:600">Task</th>
          <th style="text-align:left;padding:8px 12px;color:#6b7280;font-weight:600">Owner</th>
          <th style="text-align:left;padding:8px 12px;color:#6b7280;font-weight:600">Deadline</th>
          <th style="text-align:left;padding:8px 12px;color:#6b7280;font-weight:600">Priority</th>
        </tr></thead>
        <tbody>${allActionItems.map((item,i) => `
          <tr style="background:${i%2===0?'#fff':'#f9fafb'}">
            <td style="padding:10px 12px;color:#1f2937;border-bottom:1px solid #f3f4f6">${item.task}</td>
            <td style="padding:10px 12px;color:#4b5563;border-bottom:1px solid #f3f4f6">${item.owner_name||'—'}</td>
            <td style="padding:10px 12px;color:#4b5563;border-bottom:1px solid #f3f4f6">${item.deadline||'—'}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #f3f4f6"><span style="background:${priorityBg[item.priority]};color:${priorityColor[item.priority]};padding:2px 8px;border-radius:20px;font-size:11px;font-weight:600;text-transform:uppercase">${item.priority||'medium'}</span></td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>` : '';

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>MOM: ${meetingTitle}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
  <div style="max-width:680px;margin:0 auto;padding:24px 16px">
    <div style="background:linear-gradient(135deg,#667eea,#764ba2);border-radius:16px 16px 0 0;padding:32px;text-align:center">
      <div style="font-size:32px;margin-bottom:8px">⚡</div>
      <div style="color:rgba(255,255,255,0.8);font-size:13px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;margin-bottom:8px">Avaada MeetAI</div>
      <h1 style="color:#fff;font-size:22px;font-weight:700;margin:0 0 8px">${meetingTitle}</h1>
      <div style="color:rgba(255,255,255,0.8);font-size:14px">${meetingDate}</div>
    </div>
    <div style="background:#fff;padding:32px;border-radius:0 0 16px 16px;box-shadow:0 4px 24px rgba(0,0,0,.08)">
      <p style="color:#374151;font-size:15px;margin:0 0 20px">Hi ${participantName},</p>
      <div style="background:#f8f7ff;border-left:4px solid #667eea;padding:16px 20px;border-radius:0 8px 8px 0;margin-bottom:24px">
        <div style="font-size:12px;color:#667eea;font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px">Meeting Summary</div>
        <p style="color:#374151;font-size:14px;line-height:1.7;margin:0">${summary}</p>
      </div>
      ${myTasksHTML}
      ${decisionsHTML}
      ${allTasksHTML}
      ${nextSteps.length > 0 ? `<div style="margin:20px 0"><h3 style="color:#1a1a2e;font-size:16px;margin:0 0 12px">🔜 Next Steps</h3>${nextSteps.map(s=>`<div style="display:flex;gap:10px;margin-bottom:8px;font-size:14px;color:#374151"><span style="color:#667eea">→</span><span>${s}</span></div>`).join('')}</div>` : ''}
      <hr style="border:none;border-top:1px solid #f3f4f6;margin:24px 0">
      <p style="color:#9ca3af;font-size:12px;text-align:center;margin:0">This summary was auto-generated by Avaada MeetAI.<br>Reply to the meeting organizer for any corrections.</p>
    </div>
  </div>
</body></html>`;
}

module.exports = { sendMOMEmails };
