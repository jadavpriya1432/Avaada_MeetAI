// src/pages/Login.jsx
import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import avaadaLogo from '../assets/avaada-logo.png';

const ACCENT = '#1e3a8a';
const ACCENT_RING = 'rgba(30, 58, 138, 0.2)';

const CARD_BG = '#f8fafc';  // same light colour for both panels inside card

export default function Login() {
  const { login } = useAuth();
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    setLoading(true);
    await login();
  }

  const features = [
    { icon: '📅', text: 'Auto-detects meetings from Google Calendar' },
    { icon: '🤖', text: 'Bot joins & records your Google Meet' },
    { icon: '🎙️', text: 'Live transcription with speaker names' },
    { icon: '✨', text: 'AI generates Minutes of Meeting instantly' },
    { icon: '✉️', text: 'Emails each participant their action items' },
  ];

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 40,
      background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 45%, #1e40af 100%)',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {/* Subtle circular patterns on blue background */}
      <div style={{ position: 'absolute', width: 320, height: 320, borderRadius: '50%', background: 'rgba(15, 23, 42, 0.4)', top: -80, left: -80 }} />
      <div style={{ position: 'absolute', width: 240, height: 240, borderRadius: '50%', background: 'rgba(30, 64, 175, 0.25)', bottom: -60, right: -60 }} />
      <div style={{ position: 'absolute', width: 160, height: 160, borderRadius: '50%', background: 'rgba(15, 23, 42, 0.35)', bottom: '20%', right: '15%' }} />

      {/* Single centered card — both panels share same light background inside */}
      <div style={{
        position: 'relative',
        zIndex: 1,
        width: '100%',
        maxWidth: 960,
        minHeight: 560,
        display: 'flex',
        borderRadius: 24,
        overflow: 'hidden',
        boxShadow: '0 24px 64px rgba(0,0,0,0.25), 0 8px 24px rgba(0,0,0,0.15)',
        background: CARD_BG,
      }}>
        {/* Left panel — hero (same bg as card) */}
        <div style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '48px 56px',
          background: CARD_BG,
          borderRight: '1px solid rgba(0,0,0,0.06)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 40 }}>
            <div style={{ width: 56, height: 56, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              <img src={avaadaLogo} alt="Avaada logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
            <span style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.03em' }}>Avaada MeetAI</span>
          </div>

          <h1 style={{ fontSize: 32, fontWeight: 800, color: '#0f172a', lineHeight: 1.2, letterSpacing: '-0.03em', marginBottom: 16 }}>
            Never miss a meeting detail
          </h1>
          <p style={{ fontSize: 15, color: '#64748b', lineHeight: 1.65, marginBottom: 36, maxWidth: 360 }}>
            AI-powered meeting intelligence that joins, records, transcribes, and summarizes your meetings automatically.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {features.map((f, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 34, height: 34, borderRadius: 10, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, flexShrink: 0, boxShadow: '0 1px 4px rgba(0,0,0,0.06)' }}>
                  {f.icon}
                </div>
                <span style={{ fontSize: 13, color: '#475569', fontWeight: 500 }}>{f.text}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right panel — login (same bg as card) */}
        <div style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '48px 56px',
          background: CARD_BG,
        }}>
          <div style={{ width: '100%', maxWidth: 320 }}>
            <h2 style={{ fontSize: 26, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.03em', marginBottom: 8 }}>
              Welcome
            </h2>
            <p style={{ fontSize: 14, color: '#64748b', marginBottom: 32 }}>
              Sign in to access your meeting intelligence
            </p>

            <button
              onClick={handleLogin}
              disabled={loading}
              style={{
                width: '100%', padding: '14px 20px',
                background: loading ? '#e2e8f0' : ACCENT,
                border: 'none',
                borderRadius: 12,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
                cursor: loading ? 'not-allowed' : 'pointer',
                fontSize: 15, fontWeight: 600, color: '#fff',
                fontFamily: 'var(--font)',
                transition: 'all 0.2s',
                boxShadow: loading ? 'none' : '0 2px 8px rgba(30, 58, 138, 0.4)',
              }}
              onMouseEnter={e => {
                if (!loading) {
                  e.currentTarget.style.background = '#172554';
                  e.currentTarget.style.boxShadow = '0 4px 14px rgba(30, 58, 138, 0.4)';
                }
              }}
              onMouseLeave={e => {
                e.currentTarget.style.background = loading ? '#e2e8f0' : ACCENT;
                e.currentTarget.style.boxShadow = loading ? 'none' : '0 2px 8px rgba(30, 58, 138, 0.4)';
              }}
            >
              {loading ? (
                <div style={{ width: 20, height: 20, border: '2px solid #fff', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
              )}
              {loading ? 'Signing in...' : 'Continue with Google'}
            </button>

            <p style={{ fontSize: 12, color: '#64748b', marginTop: 20, lineHeight: 1.6 }}>
              By continuing, you allow Avaada MeetAI to access your Google Calendar to detect and record meetings.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
