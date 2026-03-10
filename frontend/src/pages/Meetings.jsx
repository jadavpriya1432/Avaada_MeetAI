// src/pages/Meetings.jsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { meetings as meetingsAPI } from '../utils/api';
import { Button, StatusDot, Spinner, EmptyState } from '../components/UI';

const FILTERS = ['all', 'scheduled', 'recording', 'processing', 'completed', 'failed'];

export default function Meetings() {
  const navigate = useNavigate();
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    meetingsAPI.list({ limit: 50 }).then(setList).finally(() => setLoading(false));
  }, []);

  const filtered = filter === 'all' ? list : list.filter(m => m.status === filter);

  return (
    <div style={{ padding: '28px 32px', maxWidth: 900, animation: 'fadeIn 0.3s ease' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0f1623' }}>Meetings</h1>
          <p style={{ fontSize: 13, color: '#8891aa', marginTop: 2 }}>{list.length} total meetings</p>
        </div>
        <Button variant="primary" size="sm" onClick={() => navigate('/capture')}>● New Recording</Button>
      </div>

      {/* Filter tabs */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 20, flexWrap: 'wrap' }}>
        {FILTERS.map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{
            padding: '5px 14px', borderRadius: 20,
            border: `1.5px solid ${filter === f ? '#4f6ef7' : '#e4e7ef'}`,
            background: filter === f ? '#eef1fe' : '#fff',
            color: filter === f ? '#4f6ef7' : '#4a5578',
            cursor: 'pointer', fontSize: 12, fontWeight: 600,
            fontFamily: 'var(--font)', textTransform: 'capitalize',
            transition: 'all 0.15s',
          }}>{f}</button>
        ))}
      </div>

      {/* List */}
      {loading ? (
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', padding: 60 }}>
          <Spinner /> <span style={{ color: '#8891aa' }}>Loading meetings...</span>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon="📹" title="No meetings found" description="Start capturing meetings to see them here"
          action={<Button variant="primary" onClick={() => navigate('/capture')}>● Start Recording</Button>} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filtered.map(m => (
            <div key={m.id} onClick={() => navigate(`/meetings/${m.id}`)}
              style={{
                background: '#fff', border: '1px solid #e4e7ef', borderRadius: 12,
                padding: '14px 18px', cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 16,
                transition: 'all 0.15s', boxShadow: '0 1px 3px rgba(15,22,35,0.04)',
              }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = '#c7d0fb'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(15,22,35,0.08)'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = '#e4e7ef'; e.currentTarget.style.boxShadow = '0 1px 3px rgba(15,22,35,0.04)'; e.currentTarget.style.transform = 'none'; }}
            >
              {/* Icon */}
              <div style={{ width: 42, height: 42, borderRadius: 10, background: '#eef1fe', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>
                {m.status === 'completed' ? '✅' : m.status === 'recording' ? '🔴' : m.status === 'processing' ? '⚙️' : '📅'}
              </div>
              {/* Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#0f1623', marginBottom: 3 }} className="truncate">{m.title}</div>
                <div style={{ fontSize: 12, color: '#8891aa' }}>
                  {m.scheduled_at ? new Date(m.scheduled_at).toLocaleString('en-IN', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                  {m.duration_seconds ? ` · ${Math.round(m.duration_seconds / 60)} min` : ''}
                  {` · ${m.participant_count || 0} participants`}
                </div>
              </div>
              <StatusDot status={m.status} />
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8891aa" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
