// src/pages/Calendar.jsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { calendar as calendarAPI, meetings as meetingsAPI } from '../utils/api';
import { Button, Avatar, Spinner, EmptyState, Badge } from '../components/UI';

export default function CalendarPage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [scheduling, setScheduling] = useState({});
  const [joining, setJoining] = useState({});
  const [toast, setToast] = useState(null);
  const navigate = useNavigate();

  useEffect(() => { load(); }, []);

  async function load() {
    try { setEvents(await calendarAPI.getUpcoming()); }
    finally { setLoading(false); }
  }

  function showToast(msg, type = 'success') {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  }

  async function sync() {
    setSyncing(true);
    try { await calendarAPI.sync(); await load(); showToast('Calendar synced successfully'); }
    catch (e) { showToast(e.response?.data?.error || e.message, 'error'); }
    finally { setSyncing(false); }
  }

  async function scheduleBot(eventId) {
    setScheduling(p => ({ ...p, [eventId]: true }));
    try {
      await calendarAPI.scheduleBot(eventId);
      await load();
      showToast('Bot scheduled — will auto-join 2 min before start');
    } catch (e) { showToast(e.response?.data?.error || e.message, 'error'); }
    finally { setScheduling(p => ({ ...p, [eventId]: false })); }
  }

  async function joinNow(ev) {
    setJoining(p => ({ ...p, [ev.id]: true }));
    try {
      const attendees = typeof ev.attendees === 'string' ? JSON.parse(ev.attendees) : (ev.attendees || []);
      let meetingId = ev.meeting_id;
      if (!meetingId) {
        const m = await meetingsAPI.create({
          title: ev.title,
          meetLink: ev.meet_link,
          participantEmails: attendees.map(a => a.email).filter(Boolean),
          scheduledAt: ev.start_time || new Date().toISOString(),
        });
        meetingId = m.id;
      }
      await meetingsAPI.join(meetingId);
      navigate(`/capture?meetingId=${meetingId}&fromCalendar=true`);
    } catch (e) {
      showToast(e.response?.data?.error || e.message, 'error');
      setJoining(p => ({ ...p, [ev.id]: false }));
    }
  }

  function isNow(ev) {
    if (!ev.start_time) return false;
    const start = new Date(ev.start_time);
    const end = ev.end_time ? new Date(ev.end_time) : new Date(start.getTime() + 60 * 60000);
    const now = new Date();
    return now >= new Date(start.getTime() - 10 * 60000) && now <= end;
  }

  function formatTime(ts) {
    return new Date(ts).toLocaleString('en-IN', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  return (
    <div style={{ padding: '28px 32px', maxWidth: 900, animation: 'fadeIn 0.3s ease' }}>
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

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0f1623' }}>Calendar</h1>
          <p style={{ fontSize: 13, color: '#8891aa', marginTop: 2 }}>Upcoming meetings from Google Calendar</p>
        </div>
        <Button variant="secondary" size="sm" onClick={sync} loading={syncing}>🔄 Sync Now</Button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', padding: 60 }}>
          <Spinner /> <span style={{ color: '#8891aa' }}>Loading calendar...</span>
        </div>
      ) : events.length === 0 ? (
        <EmptyState icon="📅" title="No upcoming meetings" description="No meetings with Google Meet links found in the next 7 days"
          action={<Button variant="secondary" onClick={sync}>🔄 Sync Calendar</Button>} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {events.map(ev => {
            const attendees = typeof ev.attendees === 'string' ? JSON.parse(ev.attendees) : (ev.attendees || []);
            const live = isNow(ev);
            return (
              <div key={ev.id} style={{
                background: '#fff',
                border: `1px solid ${live ? '#c7d0fb' : '#e4e7ef'}`,
                borderRadius: 14, padding: '16px 20px',
                boxShadow: live ? '0 0 0 3px rgba(79,110,247,0.08)' : '0 1px 3px rgba(15,22,35,0.04)',
                transition: 'all 0.15s',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {/* Live badge */}
                    {live && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#ef4444', animation: 'pulse 1.5s infinite', flexShrink: 0 }} />
                        <span style={{ fontSize: 11, fontWeight: 700, color: '#ef4444', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Happening Now</span>
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                      <h3 style={{ fontSize: 14, fontWeight: 700, color: '#0f1623' }}>{ev.title}</h3>
                      {ev.bot_scheduled && <Badge color="green" size="sm">🤖 Bot ready</Badge>}
                    </div>
                    <div style={{ fontSize: 12, color: '#8891aa', marginBottom: ev.meet_link ? 6 : 0 }}>
                      📅 {ev.start_time ? formatTime(ev.start_time) : 'TBD'}
                      {ev.end_time && ` → ${new Date(ev.end_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`}
                    </div>
                    {ev.meet_link && (
                      <a href={ev.meet_link} target="_blank" rel="noreferrer"
                        style={{ fontSize: 11, color: '#4f6ef7', fontWeight: 500 }}
                        onClick={e => e.stopPropagation()}>
                        🔗 {ev.meet_link.substring(0, 50)}{ev.meet_link.length > 50 ? '…' : ''}
                      </a>
                    )}
                  </div>

                  {/* Actions */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
                    {live && ev.meet_link && (
                      <Button
                        variant="primary" size="sm"
                        loading={joining[ev.id]}
                        onClick={() => joinNow(ev)}
                        style={{ background: '#ef4444', boxShadow: '0 2px 8px rgba(239,68,68,0.3)' }}
                      >
                        ● Join Now & Record
                      </Button>
                    )}
                    {!ev.bot_scheduled && ev.meet_link && !live && (
                      <Button variant="secondary" size="sm" loading={scheduling[ev.id]} onClick={() => scheduleBot(ev.id)}>
                        🤖 Schedule Bot
                      </Button>
                    )}
                  </div>
                </div>

                {/* Attendees */}
                {attendees.length > 0 && (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
                    {attendees.slice(0, 6).map(a => (
                      <div key={a.email} style={{ display: 'flex', alignItems: 'center', gap: 5, background: '#f8f9fc', borderRadius: 20, padding: '3px 10px 3px 4px' }}>
                        <Avatar name={a.name} email={a.email} size={18} />
                        <span style={{ fontSize: 11, color: '#4a5578', fontWeight: 500 }}>{a.name || a.email?.split('@')[0]}</span>
                      </div>
                    ))}
                    {attendees.length > 6 && <span style={{ fontSize: 11, color: '#8891aa' }}>+{attendees.length - 6} more</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
