// src/hooks/useAuth.js
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { auth as authAPI } from '../utils/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('Avaada_meet_token');
    if (token) {
      authAPI.getMe()
        .then(setUser)
        .catch(() => localStorage.removeItem('Avaada_meet_token'))
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = async () => {
    const url = await authAPI.getGoogleUrl();
    window.location.href = url;
  };

  const logout = () => {
    localStorage.removeItem('Avaada_meet_token');
    setUser(null);
  };

  const setToken = useCallback((token) => {
    localStorage.setItem('Avaada_meet_token', token);
    return authAPI.getMe().then(setUser).catch((err) => {
      console.error(err);
      localStorage.removeItem('Avaada_meet_token');
      throw err;
    });
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, setToken }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
