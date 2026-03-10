// src/components/Sidebar.jsx
import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Avatar } from './UI';
import avaadaLogo from '../assets/avaada-logo.png';

const navItems = [
  { path: '/',         label: 'Dashboard', icon: <HomeIcon /> },
  { path: '/meetings', label: 'Meetings',  icon: <MeetingsIcon /> },
  { path: '/capture',  label: 'Capture',   icon: <CaptureIcon />, highlight: true },
  { path: '/tasks',    label: 'Tasks',     icon: <TasksIcon /> },
  { path: '/calendar', label: 'Calendar',  icon: <CalendarIcon /> },
];

const COLLAPSED_WIDTH = 64;
const EXPANDED_WIDTH = 240;

export default function Sidebar() {
  const { user, logout } = useAuth();
  const [expanded, setExpanded] = useState(false);

  return (
    <aside
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        height: '100vh',
        width: expanded ? EXPANDED_WIDTH : COLLAPSED_WIDTH,
        background: '#fff',
        borderRight: '1px solid #e4e7ef',
        boxShadow: '4px 0 24px rgba(15, 23, 42, 0.08)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 100,
        transition: 'width 0.2s ease',
        overflow: 'hidden',
      }}
    >
      {/* Logo */}
      <div style={{ padding: expanded ? '20px 20px 16px' : '20px 14px 16px', borderBottom: '1px solid #e4e7ef', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <img src={avaadaLogo} alt="Avaada logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </div>
          {expanded && (
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#0f1623', letterSpacing: '-0.03em' }}>Avaada MeetAI</div>
              <div style={{ fontSize: 10, color: '#8891aa', fontWeight: 500, letterSpacing: '0.05em' }}>AI MEETING INTELLIGENCE</div>
            </div>
          )}
        </div>
      </div>

      {/* Nav */}
      <nav style={{ flex: 1, padding: '12px 10px', overflowY: 'auto' }}>
        {expanded && (
          <div style={{ fontSize: 10, fontWeight: 700, color: '#8891aa', letterSpacing: '0.08em', padding: '0 10px', marginBottom: 8 }}>MENU</div>
        )}
        {navItems.map(item => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            title={!expanded ? item.label : undefined}
            style={({ isActive }) => ({
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: expanded ? '8px 12px' : '10px 14px',
              borderRadius: 10,
              marginBottom: 2,
              background: isActive ? (item.highlight ? '#1e3a8a' : '#eef1fe') : 'transparent',
              color: isActive ? (item.highlight ? '#fff' : '#1e3a8a') : '#4a5578',
              textDecoration: 'none',
              fontWeight: isActive ? 600 : 500,
              fontSize: 13,
              transition: 'all 0.15s',
              justifyContent: expanded ? 'flex-start' : 'center',
            })}
          >
            {({ isActive }) => (
              <>
                <span style={{ opacity: isActive ? 1 : 0.6, display: 'flex', flexShrink: 0 }}>{item.icon}</span>
                {expanded && (
                  <>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                    {item.highlight && (
                      <span style={{
                        marginLeft: 'auto', fontSize: 9, fontWeight: 700,
                        background: isActive ? 'rgba(255,255,255,0.25)' : '#1e3a8a',
                        color: '#fff', padding: '2px 6px', borderRadius: 20,
                      }}>LIVE</span>
                    )}
                  </>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* User profile */}
      {user && (
        <div style={{ padding: '12px 10px', borderTop: '1px solid #e4e7ef', flexShrink: 0 }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: expanded ? '8px 12px' : '8px 10px',
            borderRadius: 10,
            background: '#f8f9fc',
            justifyContent: expanded ? 'flex-start' : 'center',
          }}>
            <Avatar name={user.name} email={user.email} size={30} src={user.avatar_url} />
            {expanded && (
              <>
                <div style={{ flex: 1, overflow: 'hidden', minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: '#0f1623', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.name}</div>
                  <div style={{ fontSize: 11, color: '#8891aa', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</div>
                </div>
                <button
                  onClick={logout}
                  title="Sign out"
                  style={{
                    background: 'none', border: 'none', color: '#8891aa', cursor: 'pointer',
                    padding: 4, borderRadius: 6, display: 'flex', alignItems: 'center',
                    transition: 'color 0.15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.color = '#ef4444'; }}
                  onMouseLeave={e => { e.currentTarget.style.color = '#8891aa'; }}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                    <polyline points="16 17 21 12 16 7"/>
                    <line x1="21" y1="12" x2="9" y2="12"/>
                  </svg>
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}

function HomeIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>;
}
function MeetingsIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
}
function CaptureIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>;
}
function TasksIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>;
}
function CalendarIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>;
}
