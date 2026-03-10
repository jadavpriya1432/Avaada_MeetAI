// src/pages/Tasks.jsx
import React, { useState, useEffect } from 'react';
import { meetings as meetingsAPI, actionItems as actionItemsAPI } from '../utils/api';
import { PriorityBadge, Avatar, Spinner, EmptyState } from '../components/UI';

const COLUMNS = [
  { key: 'pending',     label: 'To Do',      color: '#f59e0b', bg: '#fffbeb', border: '#fde68a' },
  { key: 'in-progress', label: 'In Progress', color: '#4f6ef7', bg: '#eef1fe', border: '#c7d0fb' },
  { key: 'done',        label: 'Done',        color: '#10b981', bg: '#ecfdf5', border: '#a7f3d0' },
];

export default function Tasks() {
  const [allTasks, setAllTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    try {
      const meetings = await meetingsAPI.list({ status: 'completed', limit: 50 });
      const arrays = await Promise.all(meetings.map(m => meetingsAPI.getActionItems(m.id)));
      setAllTasks(arrays.flat().map(t => ({
        ...t,
        meetingTitle: meetings.find(m => m.id === t.meeting_id)?.title || 'Unknown',
      })));
    } finally { setLoading(false); }
  }

  async function updateStatus(id, status) {
    await actionItemsAPI.update(id, { status });
    load();
  }

  const byStatus = {
    pending: allTasks.filter(t => t.status === 'pending'),
    'in-progress': allTasks.filter(t => t.status === 'in-progress'),
    done: allTasks.filter(t => t.status === 'done'),
  };

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 10 }}>
      <Spinner /> <span style={{ color: '#8891aa' }}>Loading tasks...</span>
    </div>
  );

  return (
    <div style={{ padding: '28px 32px', animation: 'fadeIn 0.3s ease' }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0f1623' }}>Task Tracker</h1>
        <p style={{ fontSize: 13, color: '#8891aa', marginTop: 2 }}>{allTasks.length} total action items across all meetings</p>
      </div>

      {allTasks.length === 0 ? (
        <EmptyState icon="✅" title="No tasks yet" description="Complete a meeting to see AI-generated action items here" />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20 }}>
          {COLUMNS.map(col => (
            <div key={col.key}>
              {/* Column header */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14,
                padding: '8px 14px', borderRadius: 10,
                background: col.bg, border: `1px solid ${col.border}`,
              }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: col.color, flexShrink: 0 }} />
                <span style={{ fontSize: 12, fontWeight: 700, color: col.color }}>{col.label}</span>
                <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700, color: col.color, background: col.border, padding: '1px 7px', borderRadius: 20 }}>
                  {byStatus[col.key].length}
                </span>
              </div>

              {/* Task cards */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {byStatus[col.key].length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', fontSize: 12, color: '#8891aa', border: '1px dashed #e4e7ef', borderRadius: 10 }}>
                    No tasks
                  </div>
                ) : byStatus[col.key].map(t => (
                  <div key={t.id} style={{
                    background: '#fff', border: '1px solid #e4e7ef', borderRadius: 12, padding: '14px',
                    boxShadow: '0 1px 3px rgba(15,22,35,0.04)',
                    opacity: col.key === 'done' ? 0.7 : 1,
                    transition: 'all 0.15s',
                  }}>
                    {/* Task title */}
                    <div style={{
                      fontSize: 13, fontWeight: 600, color: '#0f1623', marginBottom: 8,
                      textDecoration: col.key === 'done' ? 'line-through' : 'none',
                      lineHeight: 1.4,
                    }}>{t.task}</div>

                    {/* Meeting source */}
                    <div style={{ fontSize: 11, color: '#8891aa', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
                      {t.meetingTitle}
                    </div>

                    {/* Owner */}
                    {t.owner_name && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 10 }}>
                        <Avatar name={t.owner_name} email={t.owner_email} size={22} />
                        <span style={{ fontSize: 12, color: '#4a5578', fontWeight: 500 }}>{t.owner_name}</span>
                      </div>
                    )}

                    {/* Footer */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <PriorityBadge priority={t.priority} />
                        {t.deadline && (
                          <span style={{ fontSize: 11, color: '#8891aa' }}>📅 {t.deadline}</span>
                        )}
                      </div>
                      <select
                        value={t.status}
                        onChange={e => updateStatus(t.id, e.target.value)}
                        style={{
                          background: '#f8f9fc', border: '1px solid #e4e7ef',
                          color: '#4a5578', borderRadius: 8,
                          padding: '3px 8px', fontSize: 11, cursor: 'pointer',
                          fontFamily: 'var(--font)', fontWeight: 600,
                        }}
                      >
                        <option value="pending">To Do</option>
                        <option value="in-progress">In Progress</option>
                        <option value="done">Done</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
