// src/pages/AuthCallback.jsx
import React, { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Spinner } from '../components/UI';

export default function AuthCallback() {
  const [params] = useSearchParams();
  const { setToken } = useAuth();
  const navigate = useNavigate();
  const didRun = useRef(false);
  const didSetTokenFromUrl = useRef(false);

  // Set token from URL immediately during render so AuthProvider's effect
  // (which runs first) sees the new token and doesn't trigger 401 → redirect to login
  const tokenFromUrl = params.get('token');
  if (tokenFromUrl && !didSetTokenFromUrl.current) {
    didSetTokenFromUrl.current = true;
    localStorage.setItem('Avaada_meet_token', tokenFromUrl);
  }

  useEffect(() => {
    if (didRun.current) return;
    didRun.current = true;

    const token = params.get('token');
    const error = params.get('error');
    if (token) {
      setToken(token)
        .then(() => navigate('/', { replace: true }))
        .catch(() => navigate('/login?error=Session failed', { replace: true }));
    } else {
      navigate(`/login?error=${encodeURIComponent(error || 'Login failed')}`, { replace: true });
    }
  }, [params, setToken, navigate]);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', gap: 14 }}>
      <Spinner size={28} />
      <span style={{ color: '#9898b8', fontSize: 15 }}>Signing you in...</span>
    </div>
  );
}
