// src/hooks/useSocket.js
import { useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';

const SOCKET_URL = process.env.REACT_APP_API_URL?.replace('/api', '') || 'http://localhost:5000';

let socket = null;

export function useSocket(userId) {
  const connected = useRef(false);
  const pendingRoom = useRef(null);

  useEffect(() => {
    if (!userId) return;

    // If we already have a live socket, just (re)join the user & any pending room
    if (socket?.connected) {
      socket.emit('join:user', userId);
      if (pendingRoom.current) {
        socket.emit('join:meeting', String(pendingRoom.current));
        pendingRoom.current = null;
      }
      connected.current = true;
      return;
    }

    const token = localStorage.getItem('Avaada_meet_token');
    socket = io(SOCKET_URL, {
      auth: { token },
      reconnection: true,
      reconnectionDelay: 1000,
    });

    socket.on('connect', () => {
      connected.current = true;
      socket.emit('join:user', userId);
      if (pendingRoom.current) {
        socket.emit('join:meeting', String(pendingRoom.current));
        pendingRoom.current = null;
      }
    });

    socket.on('disconnect', () => {
      connected.current = false;
    });

    return () => {};
  }, [userId]);

  const joinMeeting = useCallback((meetingId) => {
    if (!meetingId) return;
    const room = String(meetingId);
    if (socket?.connected) {
      socket.emit('join:meeting', room);
    } else {
      pendingRoom.current = room;
    }
  }, []);

  const onTranscript = useCallback((callback) => {
    if (!socket) return () => {};
    const handler = (seg) => {
      if (process.env.NODE_ENV === 'development') {
        console.log('[Live transcript]', seg);
      }
      callback(seg);
    };
    socket.on('transcript:segment', handler);
    return () => socket.off('transcript:segment', handler);
  }, []);

  const onPipelineStatus = useCallback((callback) => {
    if (!socket) return () => {};
    socket.on('pipeline:status', callback);
    return () => socket.off('pipeline:status', callback);
  }, []);

  const onBotDeployed = useCallback((callback) => {
    if (!socket) return () => {};
    socket.on('meeting:bot_deployed', callback);
    return () => socket.off('meeting:bot_deployed', callback);
  }, []);

  const onMeetingEnded = useCallback((callback) => {
    if (!socket) return () => {};
    socket.on('meeting:ended', callback);
    return () => socket.off('meeting:ended', callback);
  }, []);

  const onBotStatus = useCallback((callback) => {
    if (!socket) return () => {};
    socket.on('bot:status', callback);
    return () => socket.off('bot:status', callback);
  }, []);

  return { joinMeeting, onTranscript, onPipelineStatus, onBotDeployed, onMeetingEnded, onBotStatus };
}
