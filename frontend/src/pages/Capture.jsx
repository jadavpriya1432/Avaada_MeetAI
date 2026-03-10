// src/pages/Capture.jsx
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { meetings as meetingsAPI } from '../utils/api';
import { Button, Spinner, Avatar, Input } from '../components/UI';
import { useAuth } from '../hooks/useAuth';
import { useSocket } from '../hooks/useSocket';

const STAGES = { SETUP: 'setup', JOINING: 'joining', RECORDING: 'recording', PROCESSING: 'processing', DONE: 'done' };

export default function Capture() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [stage, setStage] = useState(STAGES.SETUP);
  const [captureMode, setCaptureMode] = useState('link');
  const [meetLink, setMeetLink] = useState('');
  const [meetTitle, setMeetTitle] = useState('');
  const [participantEmails, setParticipantEmails] = useState('');
  const [transcript, setTranscript] = useState([]);
  const [pipelineStatus, setPipelineStatus] = useState('');
  const [pipelineProgress, setPipelineProgress] = useState(0);
  const [meetingId, setMeetingId] = useState(null);
  const [result, setResult] = useState(null);
  const [manualTranscript, setManualTranscript] = useState('');
  const [audioFile, setAudioFile] = useState(null);
  const [error, setError] = useState('');
  const [elapsedTime, setElapsedTime] = useState(0);
  const transcriptRef = useRef(null);
  const timerRef = useRef(null);
  const { joinMeeting, onTranscript, onPipelineStatus, onBotStatus } = useSocket(user?.id);
  const [botStage, setBotStage] = useState('joining'); // joining|waiting|joined|recording
  const [botMessage, setBotMessage] = useState('Deploying bot to the meeting...');

  useEffect(() => {
    const calMeetingId = searchParams.get('meetingId');
    const fromCalendar = searchParams.get('fromCalendar');
    if (calMeetingId && fromCalendar === 'true') {
      setMeetingId(calMeetingId);
      setStage(STAGES.RECORDING);
    }
  }, []);

  useEffect(() => {
    if (!meetingId) return;
    const unsub = onTranscript((seg) => {
      setTranscript(prev => [...prev, seg]);
      setTimeout(() => { if (transcriptRef.current) transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight; }, 50);
    });
    setTimeout(() => joinMeeting(meetingId), 500);
    return unsub;
  }, [meetingId]);

  useEffect(() => {
    if (!meetingId) return;
    const unsub = onBotStatus((data) => {
      console.log('🤖 Bot status update:', data);
      setBotStage(data.stage);
      setBotMessage(data.message);
      // When bot starts recording, switch UI to RECORDING stage
      if (data.stage === 'recording') {
        setStage(STAGES.RECORDING);
      }
      // If bot errored, go back to setup
      if (data.stage === 'error') {
        setError('Bot failed to join. ' + data.message);
        setStage(STAGES.SETUP);
      }
    });
    return unsub;
  }, [meetingId]);

  useEffect(() => {
    if (!meetingId) return;
    const unsub = onPipelineStatus((data) => {
      setPipelineStatus(data.status);
      if (data.progress) setPipelineProgress(data.progress);
      if (data.progress === 100) { setResult(data); setStage(prev => prev === STAGES.PROCESSING ? STAGES.DONE : prev); }
    });
    return unsub;
  }, [meetingId]);

  useEffect(() => {
    if (stage === STAGES.RECORDING) {
      timerRef.current = setInterval(() => setElapsedTime(t => t + 1), 1000);
    } else { clearInterval(timerRef.current); if (stage === STAGES.SETUP) setElapsedTime(0); }
    return () => clearInterval(timerRef.current);
  }, [stage]);

  function formatTime(s) { return `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`; }

  async function handleJoinWithBot() {
    if (!meetLink.trim()) { setError('Please enter a meeting link'); return; }
    if (!meetTitle.trim()) { setError('Please enter a meeting title'); return; }
    setError(''); setStage(STAGES.JOINING);
    try {
      const emails = participantEmails.split(',').map(e => e.trim()).filter(Boolean);
      const meeting = await meetingsAPI.create({ title: meetTitle, meetLink: meetLink.trim(), participantEmails: emails, scheduledAt: new Date().toISOString() });
      setMeetingId(meeting.id);
      await meetingsAPI.join(meeting.id);
      // Stay in JOINING — bot:status webhook will move us to RECORDING when bot is actually in the call
      setBotStage('joining');
      setBotMessage('Bot is connecting to the meeting...');
    } catch (err) { setError(err.response?.data?.error || err.message); setStage(STAGES.SETUP); }
  }

  async function handleEndMeeting() {
    setStage(STAGES.PROCESSING); setPipelineStatus('Fetching transcript...'); setPipelineProgress(15);
    try {
      await meetingsAPI.generateMOM(meetingId);
      setPipelineStatus('Claude AI is analyzing...'); setPipelineProgress(30);
      let attempts = 0;
      const poll = setInterval(async () => {
        attempts++;
        try {
          const data = await meetingsAPI.get(meetingId);
          const status = data.meeting?.status;
          if (status === 'completed') {
            clearInterval(poll); setPipelineProgress(100); setPipelineStatus('Done!');
            setResult({ actionItems: data.mom?.action_items || [], emailsSent: 0 }); setStage(STAGES.DONE);
          } else if (status === 'failed') {
            clearInterval(poll); setError('Processing failed. Please try again.'); setStage(STAGES.RECORDING);
          } else {
            setPipelineProgress(Math.min(90, 30 + attempts * 5));
            setPipelineStatus(attempts < 5 ? 'Analyzing transcript...' : attempts < 10 ? 'Generating action items...' : 'Sending emails...');
          }
        } catch (e) { console.warn(e.message); }
        if (attempts > 60) { clearInterval(poll); setError('Timed out. Check Meetings page.'); setStage(STAGES.SETUP); }
      }, 4000);
    } catch (err) { setError(err.response?.data?.error || err.message); setStage(STAGES.RECORDING); }
  }

  async function handleAudioUpload() {
    if (!audioFile || !meetTitle.trim()) { setError('Please enter a title and select a file'); return; }
    setError(''); setStage(STAGES.PROCESSING); setPipelineStatus('Uploading...'); setPipelineProgress(10);
    try {
      const emails = participantEmails.split(',').map(e => e.trim()).filter(Boolean);
      const meeting = await meetingsAPI.create({ title: meetTitle, participantEmails: emails, scheduledAt: new Date().toISOString() });
      setMeetingId(meeting.id);
      await meetingsAPI.uploadAudio(meeting.id, audioFile, (e) => { setPipelineProgress(10 + Math.round(e.loaded / e.total * 40)); });
      setPipelineStatus('Transcribing with Whisper AI...'); setPipelineProgress(55);
      let attempts = 0;
      const poll = setInterval(async () => {
        attempts++;
        const data = await meetingsAPI.get(meeting.id);
        if (data.meeting.status === 'completed') { clearInterval(poll); setResult({ actionItems: data.mom?.action_items || [], emailsSent: 0 }); setStage(STAGES.DONE); }
        else if (data.meeting.status === 'failed') { clearInterval(poll); setError('Failed. Please try again.'); setStage(STAGES.SETUP); }
        else setPipelineProgress(Math.min(90, 55 + attempts * 3));
        if (attempts > 40) { clearInterval(poll); setError('Timed out.'); setStage(STAGES.SETUP); }
      }, 5000);
    } catch (err) { setError(err.response?.data?.error || err.message); setStage(STAGES.SETUP); }
  }

  async function handleManualTranscript() {
    if (!manualTranscript.trim() || !meetTitle.trim()) { setError('Please enter a title and transcript'); return; }
    setError(''); setStage(STAGES.PROCESSING); setPipelineProgress(10);
    try {
      const emails = participantEmails.split(',').map(e => e.trim()).filter(Boolean);
      const meeting = await meetingsAPI.create({ title: meetTitle, participantEmails: emails, scheduledAt: new Date().toISOString() });
      setMeetingId(meeting.id); setPipelineProgress(25);
      await meetingsAPI.addTranscript(meeting.id, manualTranscript); setPipelineProgress(45);
      const momResult = await meetingsAPI.generateMOM(meeting.id); setPipelineProgress(80);
      const emailResult = await meetingsAPI.sendEmails(meeting.id).catch(() => ({ emailsSent: 0 })); setPipelineProgress(100);
      setResult({ actionItems: momResult.actionItems || [], emailsSent: emailResult.emailsSent || 0 }); setStage(STAGES.DONE);
    } catch (err) { setError(err.response?.data?.error || err.message); setStage(STAGES.SETUP); }
  }

  // ─── RENDER ───────────────────────────────────────────────────────────────────

  return (
    <div style={{ padding: '28px 32px', maxWidth: 800, animation: 'fadeIn 0.3s ease' }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0f1623' }}>Capture Meeting</h1>
        <p style={{ fontSize: 13, color: '#8891aa', marginTop: 2 }}>Deploy a bot to join, record and transcribe your meeting automatically</p>
      </div>

      {/* ── SETUP ── */}
      {stage === STAGES.SETUP && (
        <div>
          {/* Mode tabs */}
          <div style={{ display: 'flex', background: '#f1f3f8', borderRadius: 10, padding: 4, marginBottom: 24, width: 'fit-content' }}>
            {[
              { key: 'link', label: '🔗 Meeting Link' },
              { key: 'audio', label: '🎵 Upload Audio' },
              { key: 'manual', label: '📝 Paste Transcript' },
            ].map(m => (
              <button key={m.key} onClick={() => setCaptureMode(m.key)} style={{
                padding: '7px 16px', borderRadius: 8, border: 'none', cursor: 'pointer',
                fontFamily: 'var(--font)', fontWeight: 600, fontSize: 13,
                background: captureMode === m.key ? '#fff' : 'transparent',
                color: captureMode === m.key ? '#0f1623' : '#8891aa',
                boxShadow: captureMode === m.key ? '0 1px 4px rgba(15,22,35,0.1)' : 'none',
                transition: 'all 0.15s',
              }}>{m.label}</button>
            ))}
          </div>

          {error && (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '10px 14px', borderRadius: 10, marginBottom: 16, fontSize: 13 }}>
              {error}
            </div>
          )}

          {/* Fields */}
          <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 16, boxShadow: '0 1px 3px rgba(15,22,35,0.06)' }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#4a5578', display: 'block', marginBottom: 6 }}>Meeting Title *</label>
              <Input value={meetTitle} onChange={e => setMeetTitle(e.target.value)} placeholder="e.g. Q3 Planning Session" />
            </div>

            {captureMode === 'link' && (
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#4a5578', display: 'block', marginBottom: 6 }}>Google Meet Link *</label>
                <Input value={meetLink} onChange={e => setMeetLink(e.target.value)} placeholder="https://meet.google.com/abc-defg-hij" />
              </div>
            )}

            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#4a5578', display: 'block', marginBottom: 6 }}>Participant Emails <span style={{ fontWeight: 400, color: '#8891aa' }}>(comma separated)</span></label>
              <Input value={participantEmails} onChange={e => setParticipantEmails(e.target.value)} placeholder="alice@company.com, bob@company.com" />
            </div>

            {captureMode === 'audio' && (
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#4a5578', display: 'block', marginBottom: 6 }}>Audio File</label>
                <div style={{ border: '1.5px dashed #e4e7ef', borderRadius: 10, padding: '20px', textAlign: 'center', cursor: 'pointer', background: '#f8f9fc' }}
                  onClick={() => document.getElementById('audio-input').click()}>
                  <input id="audio-input" type="file" accept="audio/*" style={{ display: 'none' }} onChange={e => setAudioFile(e.target.files[0])} />
                  <div style={{ fontSize: 24, marginBottom: 6 }}>🎵</div>
                  <div style={{ fontSize: 13, color: '#4a5578', fontWeight: 500 }}>{audioFile ? audioFile.name : 'Click to select audio file'}</div>
                  <div style={{ fontSize: 11, color: '#8891aa', marginTop: 4 }}>mp3, mp4, wav, m4a — max 25MB</div>
                </div>
              </div>
            )}

            {captureMode === 'manual' && (
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#4a5578', display: 'block', marginBottom: 6 }}>Meeting Transcript</label>
                <textarea value={manualTranscript} onChange={e => setManualTranscript(e.target.value)}
                  placeholder="Paste your transcript here&#10;&#10;Format: SpeakerName: what they said&#10;Alice: I'll handle the Q3 report..."
                  style={{ width: '100%', minHeight: 160, padding: '10px 13px', background: '#fff', border: '1.5px solid #e4e7ef', borderRadius: 10, fontSize: 13, color: '#0f1623', resize: 'vertical', outline: 'none', fontFamily: 'var(--mono)', lineHeight: 1.6 }}
                  onFocus={e => e.target.style.borderColor = '#4f6ef7'}
                  onBlur={e => e.target.style.borderColor = '#e4e7ef'}
                />
              </div>
            )}

            <Button variant="primary" size="lg" onClick={captureMode === 'link' ? handleJoinWithBot : captureMode === 'audio' ? handleAudioUpload : handleManualTranscript}
              style={{ alignSelf: 'flex-start', width: '100%', justifyContent: 'center' }}>
              {captureMode === 'link' ? '🤖 Deploy Bot & Start Recording' : captureMode === 'audio' ? '⬆️ Upload & Transcribe' : '✨ Generate MOM from Transcript'}
            </Button>
          </div>
        </div>
      )}

      {/* ── JOINING ── */}
      {stage === STAGES.JOINING && (
        <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: '32px 40px', boxShadow: '0 1px 3px rgba(15,22,35,0.06)' }}>
          {/* Meeting name */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: '#eef1fe', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22 }}>🤖</div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#0f1623' }}>Avaada Meet AI Bot</div>
              <div style={{ fontSize: 12, color: '#8891aa' }}>Joining: {meetTitle}</div>
            </div>
          </div>

          {/* Status steps */}
          {[
            { key: 'joining',   icon: '🚀', label: 'Deploying bot',           sub: 'Connecting to meeting server' },
            { key: 'waiting',   icon: '⏳', label: 'In waiting room',         sub: 'Please admit the bot from the meeting' },
            { key: 'joined',    icon: '✅', label: 'Bot joined',              sub: 'Starting recording...' },
            { key: 'recording', icon: '🎙️', label: 'Recording started',       sub: 'Live transcription active' },
          ].map((step, i) => {
            const stageOrder = ['joining', 'waiting', 'joined', 'recording'];
            const currentIdx = stageOrder.indexOf(botStage);
            const stepIdx = stageOrder.indexOf(step.key);
            const isDone = stepIdx < currentIdx;
            const isActive = stepIdx === currentIdx;
            const isPending = stepIdx > currentIdx;
            return (
              <div key={step.key} style={{ display: 'flex', gap: 14, alignItems: 'flex-start', marginBottom: i < 3 ? 16 : 0 }}>
                {/* Icon/indicator */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16,
                    background: isDone ? '#ecfdf5' : isActive ? '#eef1fe' : '#f8f9fc',
                    border: `2px solid ${isDone ? '#a7f3d0' : isActive ? '#4f6ef7' : '#e4e7ef'}`,
                    transition: 'all 0.3s',
                  }}>
                    {isDone ? '✓' : isActive ? <Spinner size={16} /> : <span style={{ opacity: 0.3 }}>{step.icon}</span>}
                  </div>
                  {i < 3 && <div style={{ width: 2, height: 16, background: isDone ? '#a7f3d0' : '#e4e7ef', margin: '4px 0', transition: 'background 0.3s' }} />}
                </div>
                {/* Text */}
                <div style={{ paddingTop: 6, opacity: isPending ? 0.4 : 1, transition: 'opacity 0.3s' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: isDone ? '#059669' : isActive ? '#4f6ef7' : '#0f1623' }}>{step.label}</div>
                  {isActive && <div style={{ fontSize: 12, color: '#8891aa', marginTop: 2 }}>{botMessage || step.sub}</div>}
                  {isDone && <div style={{ fontSize: 12, color: '#10b981', marginTop: 2 }}>Done</div>}
                </div>
              </div>
            );
          })}

          {/* Waiting room alert */}
          {botStage === 'waiting' && (
            <div style={{ marginTop: 24, background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 12, padding: '14px 16px', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <span style={{ fontSize: 20, flexShrink: 0 }}>⚠️</span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#92400e', marginBottom: 4 }}>Action required — admit the bot</div>
                <div style={{ fontSize: 12, color: '#78350f', lineHeight: 1.6 }}>
                  <strong>Avaada Meet AI</strong> is waiting in the meeting lobby.<br />
                  Open your meeting and click <strong>\"Admit\"</strong> to let the bot in.
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── RECORDING ── */}
      {stage === STAGES.RECORDING && (
        <div>
          {/* Status bar */}
          <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: '16px 20px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 16, boxShadow: '0 1px 3px rgba(15,22,35,0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#ef4444', animation: 'pulse 1.5s infinite', flexShrink: 0 }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: '#ef4444' }}>RECORDING</span>
            </div>
            <div style={{ background: '#f1f3f8', color: '#4a5578', padding: '4px 12px', borderRadius: 8, fontSize: 13, fontWeight: 600, fontFamily: 'var(--mono)' }}>
              {formatTime(elapsedTime)}
            </div>
            <div style={{ flex: 1 }} />
            <Button variant="danger" size="sm" onClick={handleEndMeeting}>
              ■ End & Generate MOM
            </Button>
          </div>

          {/* Live transcript */}
          <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, overflow: 'hidden', boxShadow: '0 1px 3px rgba(15,22,35,0.06)' }}>
            <div style={{ padding: '14px 20px', borderBottom: '1px solid #e4e7ef', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: '#0f1623' }}>Live Transcript</span>
              <span style={{ fontSize: 11, color: '#8891aa' }}>· {transcript.length} segments</span>
            </div>
            <div ref={transcriptRef} style={{ height: 400, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {transcript.length === 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 28 }}>
                    {[0,1,2,3,4].map(i => (
                      <div key={i} style={{ width: 4, background: '#4f6ef7', borderRadius: 2, animation: `waveform 1s ease-in-out ${i * 0.1}s infinite`, height: 8 }} />
                    ))}
                  </div>
                  <span style={{ fontSize: 13, color: '#8891aa' }}>Waiting for speech...</span>
                </div>
              ) : transcript.map((seg, i) => (
                <div key={i} style={{ display: 'flex', gap: 12, animation: 'slideIn 0.2s ease' }}>
                  <Avatar name={seg.speakerName} email={seg.speakerEmail} size={28} />
                  <div style={{ flex: 1, background: '#f8f9fc', borderRadius: 10, padding: '10px 14px' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#4f6ef7', marginBottom: 4 }}>{seg.speakerName}</div>
                    <div style={{ fontSize: 13, color: '#0f1623', lineHeight: 1.5 }}>{seg.text}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── PROCESSING ── */}
      {stage === STAGES.PROCESSING && (
        <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: 40, textAlign: 'center', boxShadow: '0 1px 3px rgba(15,22,35,0.06)' }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: '#eef1fe', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, margin: '0 auto 16px' }}>✨</div>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0f1623', marginBottom: 8 }}>Generating Minutes of Meeting</h3>
          <p style={{ fontSize: 13, color: '#8891aa', marginBottom: 24 }}>{pipelineStatus || 'Claude AI is analyzing your meeting...'}</p>
          {/* Progress bar */}
          <div style={{ background: '#f1f3f8', borderRadius: 8, height: 8, overflow: 'hidden', marginBottom: 8 }}>
            <div style={{ height: '100%', background: 'linear-gradient(90deg, #4f6ef7, #7c4dff)', borderRadius: 8, width: `${pipelineProgress}%`, transition: 'width 0.5s ease' }} />
          </div>
          <div style={{ fontSize: 12, color: '#8891aa' }}>{pipelineProgress}% complete</div>
        </div>
      )}

      {/* ── DONE ── */}
      {stage === STAGES.DONE && (
        <div>
          <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 14, padding: 24, marginBottom: 16, textAlign: 'center' }}>
            <div style={{ fontSize: 36, marginBottom: 8 }}>🎉</div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#059669', marginBottom: 6 }}>Meeting Captured Successfully!</h3>
            <p style={{ fontSize: 13, color: '#065f46' }}>
              {result?.actionItems?.length || 0} action items generated
              {result?.emailsSent ? ` · ${result.emailsSent} emails sent` : ''}
            </p>
          </div>

          {result?.actionItems?.length > 0 && (
            <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: 20, marginBottom: 16, boxShadow: '0 1px 3px rgba(15,22,35,0.06)' }}>
              <h4 style={{ fontSize: 13, fontWeight: 700, color: '#0f1623', marginBottom: 14 }}>Action Items</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {result.actionItems.map((item, i) => (
                  <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '10px 14px', background: '#f8f9fc', borderRadius: 10 }}>
                    <div style={{ width: 20, height: 20, borderRadius: '50%', background: '#eef1fe', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#4f6ef7', flexShrink: 0, marginTop: 1 }}>{i + 1}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#0f1623', marginBottom: 2 }}>{item.task}</div>
                      {item.owner_name && <div style={{ fontSize: 11, color: '#8891aa' }}>→ {item.owner_name}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            <Button variant="primary" onClick={() => navigate(`/meetings/${meetingId}`)}>View Full MOM →</Button>
            <Button variant="secondary" onClick={() => { setStage(STAGES.SETUP); setMeetingId(null); setTranscript([]); setResult(null); setMeetLink(''); setMeetTitle(''); }}>
              Start New Recording
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
