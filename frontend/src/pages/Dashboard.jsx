// src/pages/Dashboard.jsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { dashboard, meetings as meetingsAPI, calendar as calendarAPI } from '../utils/api';
import { Card, Button, Avatar, StatusDot, Spinner, EmptyState, Badge } from '../components/UI';
import { useAuth } from '../hooks/useAuth';
import { useSocket } from '../hooks/useSocket';

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [recentMeetings, setRecentMeetings] = useState([]);
  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const { onBotDeployed } = useSocket(user?.id);

  useEffect(() => { loadData(); }, []);
  useEffect(() => { const u = onBotDeployed(() => loadData()); return u; }, []);

  async function loadData() {
    try {
      const [s, m, c] = await Promise.all([
        dashboard.stats(),
        meetingsAPI.list({ limit: 5 }),
        calendarAPI.getUpcoming().catch(() => []),
      ]);
      setStats(s); setRecentMeetings(m); setUpcomingEvents(c.slice(0, 4));
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const statCards = [
    { label: 'Total Meetings', value: stats?.totalMeetings || 0, icon: '📹', color: '#4f6ef7', bg: '#eef1fe' },
    { label: 'Completed', value: stats?.meetings?.completed || 0, icon: '✅', color: '#10b981', bg: '#ecfdf5' },
    { label: 'Open Tasks', value: (stats?.tasks?.pending || 0) + (stats?.tasks?.['in-progress'] || 0), icon: '⚡', color: '#f59e0b', bg: '#fffbeb' },
    { label: 'Participants', value: stats?.totalParticipants || 0, icon: '👥', color: '#7c4dff', bg: '#f5f3ff' },
  ];

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 10 }}>
      <Spinner /> <span style={{ color: '#8891aa' }}>Loading...</span>
    </div>
  );

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1200, animation: 'fadeIn 0.3s ease' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0f1623', marginBottom: 2 }}>
            {greeting}, {user?.name?.split(' ')[0]} 👋
          </h1>
          <p style={{ fontSize: 13, color: '#8891aa' }}>
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="secondary" size="sm" onClick={async () => { setSyncing(true); await calendarAPI.sync(); await loadData(); setSyncing(false); }} loading={syncing}>
            🔄 Sync Calendar
          </Button>
          <Button variant="primary" size="sm" onClick={() => navigate('/capture')}>
            ● Start Recording
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14, marginBottom: 28 }}>
        {statCards.map((s, i) => (
          <Card key={s.label} style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: s.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>
                {s.icon}
              </div>
            </div>
            <div style={{ fontSize: 30, fontWeight: 800, color: s.color, lineHeight: 1, letterSpacing: '-0.03em' }}>{s.value}</div>
            <div style={{ fontSize: 12, color: '#8891aa', marginTop: 4, fontWeight: 500 }}>{s.label}</div>
          </Card>
        ))}
      </div>

      {/* Two columns */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        {/* Recent Meetings */}
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: '#0f1623' }}>Recent Meetings</h3>
            <button onClick={() => navigate('/meetings')} style={{ background: 'none', border: 'none', color: '#4f6ef7', fontSize: 12, cursor: 'pointer', fontWeight: 600, fontFamily: 'var(--font)' }}>View all →</button>
          </div>
          {recentMeetings.length === 0 ? (
            <EmptyState icon="📹" title="No meetings yet" description="Start your first recording" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {recentMeetings.map(m => (
                <div key={m.id} onClick={() => navigate(`/meetings/${m.id}`)}
                  style={{
                    padding: '11px 14px', borderRadius: 10, cursor: 'pointer',
                    background: '#f8f9fc', border: '1px solid #e4e7ef',
                    transition: 'all 0.15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = '#c7d0fb'; e.currentTarget.style.background = '#fff'; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = '#e4e7ef'; e.currentTarget.style.background = '#f8f9fc'; }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#0f1623' }} className="truncate">{m.title}</span>
                    <StatusDot status={m.status} />
                  </div>
                  <div style={{ fontSize: 11, color: '#8891aa' }}>
                    {m.scheduled_at ? new Date(m.scheduled_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }) : '—'}
                    {m.duration_seconds ? ` · ${Math.round(m.duration_seconds / 60)} min` : ''}
                    {` · ${m.participant_count || 0} participants`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Upcoming */}
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: '#0f1623' }}>Upcoming Meetings</h3>
            <span style={{ fontSize: 11, color: '#10b981', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />
              Synced
            </span>
          </div>
          {upcomingEvents.length === 0 ? (
            <EmptyState icon="📅" title="No upcoming meetings" description="Sync your calendar to see upcoming meetings"
              action={<Button variant="secondary" size="sm" onClick={async () => { setSyncing(true); await calendarAPI.sync(); await loadData(); setSyncing(false); }}>Sync Calendar</Button>}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {upcomingEvents.map(ev => {
                const attendees = typeof ev.attendees === 'string' ? JSON.parse(ev.attendees) : (ev.attendees || []);
                return (
                  <div key={ev.id} style={{ padding: '11px 14px', borderRadius: 10, background: '#f8f9fc', border: '1px solid #e4e7ef' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: '#0f1623', flex: 1 }} className="truncate">{ev.title}</span>
                      {ev.bot_scheduled && <Badge color="green" size="sm">🤖 Scheduled</Badge>}
                    </div>
                    <div style={{ fontSize: 11, color: '#8891aa', marginBottom: 8 }}>
                      {ev.start_time ? new Date(ev.start_time).toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'TBD'}
                    </div>
                    <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                      {attendees.slice(0, 4).map(a => <Avatar key={a.email} name={a.name} email={a.email} size={22} />)}
                      {attendees.length > 4 && <span style={{ fontSize: 11, color: '#8891aa' }}>+{attendees.length - 4}</span>}
                      {!ev.bot_scheduled && ev.meet_link && (
                        <button onClick={async () => { await calendarAPI.scheduleBot(ev.id); loadData(); }}
                          style={{ marginLeft: 'auto', background: '#eef1fe', color: '#4f6ef7', border: 'none', padding: '3px 10px', borderRadius: 8, fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font)' }}>
                          + Schedule Bot
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
