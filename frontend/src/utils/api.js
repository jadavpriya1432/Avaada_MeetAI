// src/utils/api.js
import axios from 'axios';

const API = axios.create({
  baseURL: process.env.REACT_APP_API_URL || '/api',
  timeout: 120000, // 2 minutes — AI processing takes time
});

// Attach JWT token to every request
API.interceptors.request.use((config) => {
  const token = localStorage.getItem('Avaada_meet_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Handle 401 globally
API.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('Avaada_meet_token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export const auth = {
  getGoogleUrl: () => API.get('/auth/google').then(r => r.data.url),
  getMe: () => API.get('/auth/me').then(r => r.data.user),
};

export const calendar = {
  sync: () => API.post('/calendar/sync').then(r => r.data),
  getUpcoming: () => API.get('/calendar/upcoming').then(r => r.data.events),
  scheduleBot: (eventId) => API.post(`/calendar/events/${eventId}/schedule-bot`).then(r => r.data),
};

export const meetings = {
  list: (params) => API.get('/meetings', { params }).then(r => r.data.meetings),
  get: (id) => API.get(`/meetings/${id}`).then(r => r.data),
  create: (data) => API.post('/meetings', data).then(r => r.data.meeting),
  join: (id) => API.post(`/meetings/${id}/join`).then(r => r.data),
  uploadAudio: (id, file, onProgress) => {
    const form = new FormData();
    form.append('audio', file);
    return API.post(`/meetings/${id}/upload-audio`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: onProgress,
    }).then(r => r.data);
  },
  addTranscript: (id, transcript) => API.post(`/meetings/${id}/transcript`, { transcript }).then(r => r.data),
  generateMOM: (id) => API.post(`/meetings/${id}/generate-mom`, {}, { timeout: 180000 }).then(r => r.data),
  sendEmails: (id) => API.post(`/meetings/${id}/send-emails`).then(r => r.data),
  getActionItems: (id) => API.get(`/meetings/${id}/action-items`).then(r => r.data.actionItems),
};

export const actionItems = {
  update: (id, data) => API.patch(`/action-items/${id}`, data).then(r => r.data),
};

export const dashboard = {
  stats: () => API.get('/dashboard/stats').then(r => r.data),
};

export default API;
