// src/pages/MeetingDetail.jsx
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { meetings as meetingsAPI, actionItems as actionItemsAPI } from '../utils/api';
import { Button, Avatar, StatusDot, Spinner, PriorityBadge, Badge } from '../components/UI';

const TABS = ['Summary', 'Transcript', 'Action Items', 'Participants'];

export default function MeetingDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('Summary');
  const [sendingEmails, setSendingEmails] = useState(false);
  const [generatingMOM, setGeneratingMOM] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => { loadMeeting(); }, [id]);

  async function loadMeeting() {
    try { setData(await meetingsAPI.get(id)); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  }

  function showToast(msg, type = 'success') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500); }

  async function handleSendEmails() {
    setSendingEmails(true);
    try { const r = await meetingsAPI.sendEmails(id); showToast(`Emails sent to ${r.emailsSent} participants`); loadMeeting(); }
    catch (e) { showToast(e.response?.data?.error || e.message, 'error'); }
    finally { setSendingEmails(false); }
  }

  async function handleGenerateMOM() {
    setGeneratingMOM(true);
    try { await meetingsAPI.generateMOM(id); showToast('MOM generated successfully!'); loadMeeting(); }
    catch (e) { showToast(e.response?.data?.error || e.message, 'error'); }
    finally { setGeneratingMOM(false); }
  }

  async function updateTaskStatus(taskId, status) { await actionItemsAPI.update(taskId, { status }); loadMeeting(); }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 10 }}>
      <Spinner /> <span style={{ color: '#8891aa' }}>Loading meeting...</span>
    </div>
  );
  if (!data) return <div style={{ padding: 28, color: '#ef4444' }}>Meeting not found</div>;

  const { meeting, participants, transcript, mom } = data;
  const duration = meeting.duration_seconds ? `${Math.round(meeting.duration_seconds / 60)} min` : null;
  const keyDiscussions = mom?.key_discussions ? (typeof mom.key_discussions === 'string' ? JSON.parse(mom.key_discussions) : mom.key_discussions) : [];
  const decisions = mom?.decisions ? (typeof mom.decisions === 'string' ? JSON.parse(mom.decisions) : mom.decisions) : [];
  const nextSteps = mom?.next_steps ? (typeof mom.next_steps === 'string' ? JSON.parse(mom.next_steps) : mom.next_steps) : [];
  const actionItems = mom?.action_items || [];

  return (
    <div style={{ padding: '28px 32px', maxWidth: 960, animation: 'fadeIn 0.3s ease' }}>
      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed', top: 20, right: 20, zIndex: 1000,
          padding: '12px 18px', borderRadius: 12, fontSize: 13, fontWeight: 600,
          background: toast.type === 'error' ? '#fef2f2' : '#ecfdf5',
          color: toast.type === 'error' ? '#dc2626' : '#059669',
          border: `1px solid ${toast.type === 'error' ? '#fecaca' : '#a7f3d0'}`,
          boxShadow: '0 4px 16px rgba(15,22,35,0.12)',
          animation: 'fadeIn 0.2s ease',
        }}>{toast.type === 'error' ? '❌ ' : '✅ '}{toast.msg}</div>
      )}

      {/* Back */}
      <button onClick={() => navigate('/meetings')} style={{ background: 'none', border: 'none', color: '#8891aa', fontSize: 13, cursor: 'pointer', fontFamily: 'var(--font)', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 20, padding: 0 }}>
        ← Back to Meetings
      </button>

      {/* Header card */}
      <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: '20px 24px', marginBottom: 20, boxShadow: '0 1px 3px rgba(15,22,35,0.06)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: 20, fontWeight: 800, color: '#0f1623', letterSpacing: '-0.02em' }}>{meeting.title}</h1>
              <StatusDot status={meeting.status} />
            </div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12, color: '#8891aa' }}>
              {meeting.scheduled_at && (
                <span>📅 {new Date(meeting.scheduled_at).toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span>
              )}
              {duration && <span>⏱ {duration}</span>}
              {participants?.length > 0 && <span>👥 {participants.length} participants</span>}
              {transcript?.length > 0 && <span>💬 {transcript.length} segments</span>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
            {meeting.status === 'completed' && (
              <Button variant="secondary" size="sm" loading={sendingEmails} onClick={handleSendEmails}>✉️ Send Emails</Button>
            )}
            <Button variant="primary" size="sm" loading={generatingMOM} onClick={handleGenerateMOM}>✨ {mom ? 'Regenerate MOM' : 'Generate MOM'}</Button>
          </div>
        </div>

        {/* Participants row */}
        {participants?.length > 0 && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 16, flexWrap: 'wrap' }}>
            {participants.map(p => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#f8f9fc', border: '1px solid #e4e7ef', borderRadius: 20, padding: '4px 10px 4px 4px' }}>
                <Avatar name={p.name} email={p.email} size={22} src={p.avatar_url} />
                <span style={{ fontSize: 12, color: '#4a5578', fontWeight: 500 }}>{p.name || p.email?.split('@')[0]}</span>
                {p.has_account && (
                  <span style={{ marginLeft: 4, fontSize: 9, fontWeight: 600, color: '#059669', background: '#ecfdf5', borderRadius: 999, padding: '1px 6px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    App user
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 0, marginBottom: 20, background: '#fff', border: '1px solid #e4e7ef', borderRadius: 12, padding: 4, width: 'fit-content', boxShadow: '0 1px 3px rgba(15,22,35,0.04)' }}>
        {TABS.map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)} style={{
            padding: '7px 18px', borderRadius: 9, border: 'none', cursor: 'pointer',
            fontFamily: 'var(--font)', fontWeight: 600, fontSize: 13,
            background: activeTab === tab ? '#eef1fe' : 'transparent',
            color: activeTab === tab ? '#4f6ef7' : '#8891aa',
            transition: 'all 0.15s',
          }}>{tab}</button>
        ))}
      </div>

      {/* ── SUMMARY TAB ── */}
      {activeTab === 'Summary' && (
        <div>
          {!mom ? (
            <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: 40, textAlign: 'center' }}>
              <div style={{ fontSize: 36, marginBottom: 12 }}>📄</div>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: '#0f1623', marginBottom: 8 }}>No MOM yet</h3>
              <p style={{ fontSize: 13, color: '#8891aa', marginBottom: 20 }}>Generate the Minutes of Meeting to see the summary, decisions, and action items.</p>
              <Button variant="primary" loading={generatingMOM} onClick={handleGenerateMOM}>✨ Generate MOM Now</Button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Summary */}
              {mom.summary && (
                <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: 20, boxShadow: '0 1px 3px rgba(15,22,35,0.04)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 8, background: '#eef1fe', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>📋</div>
                    <h3 style={{ fontSize: 13, fontWeight: 700, color: '#0f1623' }}>Executive Summary</h3>
                  </div>
                  <p style={{ fontSize: 14, color: '#4a5578', lineHeight: 1.7 }}>{mom.summary}</p>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                {/* Key Discussions */}
                {keyDiscussions.length > 0 && (
                  <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: 20, boxShadow: '0 1px 3px rgba(15,22,35,0.04)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                      <div style={{ width: 28, height: 28, borderRadius: 8, background: '#f5f3ff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>💬</div>
                      <h3 style={{ fontSize: 13, fontWeight: 700, color: '#0f1623' }}>Key Discussions</h3>
                    </div>
                    {keyDiscussions.map((d, i) => (
                      <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 8, fontSize: 13, color: '#4a5578' }}>
                        <span style={{ color: '#7c4dff', fontWeight: 700, flexShrink: 0 }}>·</span>
                        <span style={{ lineHeight: 1.5 }}>{d}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Decisions */}
                {decisions.length > 0 && (
                  <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: 20, boxShadow: '0 1px 3px rgba(15,22,35,0.04)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                      <div style={{ width: 28, height: 28, borderRadius: 8, background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>✅</div>
                      <h3 style={{ fontSize: 13, fontWeight: 700, color: '#0f1623' }}>Decisions Made</h3>
                    </div>
                    {decisions.map((d, i) => (
                      <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 8, fontSize: 13, color: '#4a5578' }}>
                        <span style={{ color: '#10b981', fontWeight: 700, flexShrink: 0 }}>✓</span>
                        <span style={{ lineHeight: 1.5 }}>{d}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Next Steps */}
              {nextSteps.length > 0 && (
                <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: 20, boxShadow: '0 1px 3px rgba(15,22,35,0.04)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 8, background: '#fffbeb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>🔜</div>
                    <h3 style={{ fontSize: 13, fontWeight: 700, color: '#0f1623' }}>Next Steps</h3>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {nextSteps.map((s, i) => (
                      <div key={i} style={{ display: 'flex', gap: 10, fontSize: 13, color: '#4a5578' }}>
                        <span style={{ color: '#f59e0b', fontWeight: 700, flexShrink: 0 }}>→</span>
                        <span style={{ lineHeight: 1.5 }}>{s}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── TRANSCRIPT TAB ── */}
      {activeTab === 'Transcript' && (
        <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, overflow: 'hidden', boxShadow: '0 1px 3px rgba(15,22,35,0.04)' }}>
          {!transcript || transcript.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center' }}>
              <div style={{ fontSize: 32, marginBottom: 12, opacity: 0.3 }}>💬</div>
              <p style={{ color: '#8891aa', fontSize: 13 }}>No transcript available for this meeting.</p>
            </div>
          ) : (
            <div style={{ maxHeight: 600, overflowY: 'auto', padding: '20px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {transcript.map((seg, i) => (
                  <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                    <Avatar name={seg.speaker_name} email={seg.speaker_email} size={30} src={seg.avatar_url} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#4f6ef7' }}>{seg.speaker_name || 'Unknown'}</span>
                        {seg.start_time_ms != null && (
                          <span style={{ fontSize: 11, color: '#8891aa', fontFamily: 'var(--mono)' }}>
                            {Math.floor(seg.start_time_ms / 60000)}:{String(Math.floor((seg.start_time_ms % 60000) / 1000)).padStart(2, '0')}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 13, color: '#0f1623', lineHeight: 1.6, background: '#f8f9fc', borderRadius: 10, padding: '10px 14px' }}>{seg.text}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── ACTION ITEMS TAB ── */}
      {activeTab === 'Action Items' && (
        <div>
          {actionItems.length === 0 ? (
            <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: 40, textAlign: 'center' }}>
              <div style={{ fontSize: 32, marginBottom: 12, opacity: 0.3 }}>⚡</div>
              <p style={{ color: '#8891aa', fontSize: 13 }}>No action items yet. Generate MOM to create them.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {actionItems.map(item => (
                <div key={item.id} style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: '16px 20px', display: 'flex', gap: 16, alignItems: 'flex-start', boxShadow: '0 1px 3px rgba(15,22,35,0.04)' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#0f1623', marginBottom: 6 }}>{item.task}</div>
                    {item.description && <div style={{ fontSize: 13, color: '#8891aa', marginBottom: 8, lineHeight: 1.5 }}>{item.description}</div>}
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                      {item.owner_name && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Avatar name={item.owner_name} email={item.owner_email} size={20} />
                          <span style={{ fontSize: 12, color: '#4a5578', fontWeight: 500 }}>{item.owner_name}</span>
                        </div>
                      )}
                      <PriorityBadge priority={item.priority} />
                      {item.deadline && <span style={{ fontSize: 11, color: '#8891aa' }}>📅 {item.deadline}</span>}
                    </div>
                  </div>
                  <select value={item.status} onChange={e => updateTaskStatus(item.id, e.target.value)}
                    style={{ background: '#f8f9fc', border: '1px solid #e4e7ef', color: '#4a5578', borderRadius: 8, padding: '5px 10px', fontSize: 12, cursor: 'pointer', fontFamily: 'var(--font)', fontWeight: 600, flexShrink: 0 }}>
                    <option value="pending">To Do</option>
                    <option value="in-progress">In Progress</option>
                    <option value="done">Done</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── PARTICIPANTS TAB ── */}
      {activeTab === 'Participants' && (
        <div>
          {!participants || participants.length === 0 ? (
            <div style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: 40, textAlign: 'center' }}>
              <div style={{ fontSize: 32, marginBottom: 12, opacity: 0.3 }}>👥</div>
              <p style={{ color: '#8891aa', fontSize: 13 }}>No participants recorded for this meeting.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
              {participants.map(p => {
                const myTasks = actionItems.filter(t => t.owner_email && t.owner_email.toLowerCase() === p.email?.toLowerCase());
                return (
                  <div key={p.id} style={{ background: '#fff', border: '1px solid #e4e7ef', borderRadius: 14, padding: '16px 18px', boxShadow: '0 1px 3px rgba(15,22,35,0.04)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                      <Avatar name={p.name} email={p.email} size={40} src={p.avatar_url} />
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <div style={{ fontSize: 14, fontWeight: 700, color: '#0f1623' }}>{p.name || 'Unknown'}</div>
                          {p.has_account && (
                            <span style={{ fontSize: 10, fontWeight: 600, color: '#059669', background: '#ecfdf5', borderRadius: 999, padding: '1px 6px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                              Authorized
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: '#8891aa' }}>{p.email}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: 12, color: '#8891aa' }}>{myTasks.length} task{myTasks.length !== 1 ? 's' : ''} assigned</span>
                      {p.email_sent && <span style={{ fontSize: 11, color: '#10b981', fontWeight: 600 }}>✉️ Email sent</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
