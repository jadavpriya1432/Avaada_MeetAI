// server.js - Avaada MeetAI Backend Entry Point
const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const routes = require('./routes');
const db = require('./db');
const { startScheduler } = require('./services/schedulerService');

const app = express();
app.set('trust proxy', 1); // for rate limiter when X-Forwarded-For is present
const httpServer = createServer(app);

// ─── SOCKET.IO ─────────────────────────────────────────────────────────────────
const io = new Server(httpServer, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

// Make io available in routes
app.set('io', io);

io.on('connection', (socket) => {
  console.log(`🔌 Client connected: ${socket.id}`);

  socket.on('join:meeting', (meetingId) => {
    const room = 'meeting:' + String(meetingId);
    socket.join(room);
    console.log(`  → Joined meeting room: ${room}`);
  });

  socket.on('join:user', (userId) => {
    socket.join(`user:${userId}`);
  });

  socket.on('disconnect', () => {
    console.log(`🔌 Client disconnected: ${socket.id}`);
  });
});

// ─── MIDDLEWARE ─────────────────────────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Rate limiting
app.use('/api/', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: { error: 'Too many requests, please try again later.' },
}));

// Uploads directory
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// ─── ROUTES ────────────────────────────────────────────────────────────────────
app.use('/api', routes);

app.get('/health', (req, res) => res.json({
  status: 'ok',
  service: 'Avaada MeetAI API',
  version: '1.0.0',
  time: new Date().toISOString(),
}));

// ─── START ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || '127.0.0.1';

httpServer.listen(PORT, HOST, () => {
  console.log(`
╔══════════════════════════════════════════╗
║          Avaada MeetAI API Server        ║
╠══════════════════════════════════════════╣
║  Host:     ${HOST}                          ║
║  Port:     ${PORT}                          ║
║  Mode:     ${(process.env.NODE_ENV || 'development').padEnd(12)}              ║
║  Frontend: ${(process.env.FRONTEND_URL || 'http://localhost:3000').padEnd(24)} ║
╚══════════════════════════════════════════╝
  `);

  // Test DB connection and start scheduler
  db.testConnection().catch((err) => {
    console.error('❌ Database connection failed:', err.message);
    console.error('   Check DATABASE_URL (or DB_HOST, DB_USER, DB_PASSWORD, DB_NAME) in .env');
  });
  startScheduler(io);
});

module.exports = { app, io };
