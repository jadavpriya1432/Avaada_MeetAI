# ⚡ Avaada_meet — AI Meeting Intelligence

> Full-stack app that auto-joins meetings, transcribes in real-time, generates MOM using Claude AI, and emails action items to every participant.

---

## 🏗️ Architecture

```
Google Calendar ──→ Detect Meetings ──→ Extract Participants
                                              ↓
Meeting Link ──→ Recall.ai Bot ──→ Audio Recording
                                              ↓
                              OpenAI Whisper ──→ Transcript
                                              ↓
                                Claude AI ──→ MOM + Action Items
                                              ↓
                              SendGrid ──→ Email each Participant
```

---

## 📁 Project Structure

```
avaada_meet/
├── backend/
│   ├── server.js              ← Express + Socket.io entry point
│   ├── routes/index.js        ← All API routes
│   ├── services/
│   │   ├── calendarService.js ← Google Calendar OAuth + sync
│   │   ├── botService.js      ← Recall.ai bot (joins meetings)
│   │   ├── transcriptionService.js ← OpenAI Whisper
│   │   ├── aiService.js       ← Claude AI → MOM generation
│   │   ├── emailService.js    ← SendGrid email templates
│   │   ├── meetingPipeline.js ← Orchestrates full flow
│   │   └── schedulerService.js ← Auto-deploy bots via cron
│   ├── middleware/auth.js      ← JWT authentication
│   └── db/
│       ├── index.js           ← PostgreSQL pool
│       └── migrate.js         ← Database schema
└── frontend/
    └── src/
        ├── App.jsx            ← Router + auth
        ├── pages/
        │   ├── Dashboard.jsx  ← Stats + overview
        │   ├── Capture.jsx    ← Core: join/upload/paste
        │   ├── MeetingDetail.jsx ← MOM + transcript + tasks
        │   ├── Meetings.jsx   ← All meetings list
        │   ├── Tasks.jsx      ← Kanban task tracker
        │   ├── Calendar.jsx   ← Calendar events + bot scheduling
        │   └── Login.jsx      ← Google OAuth login
        ├── hooks/
        │   ├── useAuth.js     ← Auth context
        │   └── useSocket.js   ← Real-time websocket
        ├── components/
        │   ├── Sidebar.jsx    ← Navigation
        │   └── UI.jsx         ← Shared components
        └── utils/api.js       ← Axios API client
```

---

## 🚀 Setup Instructions

### 1. Prerequisites
- Node.js 18+
- PostgreSQL 14+
- Accounts: Google Cloud Console, Recall.ai, OpenAI, Anthropic, SendGrid

---

### 2. Google Cloud Setup

1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Create a new project (or select the one that will own the OAuth client).
3. Enable **Google Calendar API** and **Google People API** (or **Google+ API** if still available):
   - **APIs & Services** → **Library** → search and enable both.
4. **OAuth consent screen** (required before creating credentials):
   - **APIs & Services** → **OAuth consent screen**.
   - Choose **External** (or Internal for Workspace-only).
   - Fill App name, User support email, Developer contact.
   - **Scopes**: Add `.../calendar.readonly`, `.../userinfo.email`, `.../userinfo.profile`.
   - If the app is in **Testing**: add each login email (e.g. `jadav.priya@avaada.com`) under **Test users**; only test users can sign in until you publish.
5. **Credentials**:
   - **APIs & Services** → **Credentials** → **Create credentials** → **OAuth client ID**.
   - Application type: **Web application**.
   - **Authorized redirect URIs**: add exactly (no trailing slash):
     - `http://localhost:5000/api/auth/google/callback`
   - Copy **Client ID** and **Client Secret** into `backend/.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`; set `GOOGLE_REDIRECT_URI=http://localhost:5000/api/auth/google/callback`.

**If you see "The OAuth client was not found" or "Error 401: invalid_client":**

- The **Client ID** in `.env` must match the OAuth client in the same Google Cloud project (no typos, no client from another project).
- **Redirect URI** in Google Console must match exactly: `http://localhost:5000/api/auth/google/callback` (http, port 5000, path `/api/auth/google/callback`).
- If the app is in **Testing**, your Google account must be listed under **Test users** on the OAuth consent screen.
- If the client was deleted, create a new OAuth 2.0 Client ID (Web application) and update `.env` with the new Client ID and Secret.

---

### 3. Recall.ai Setup (Meeting Bot)

1. Sign up at [recall.ai](https://www.recall.ai)
2. Get your **API Key** from the dashboard
3. Set up a webhook endpoint (use [ngrok](https://ngrok.com) for local dev):
   ```bash
   ngrok http 5000
   # Copy the https URL → set as RECALLAI_WEBHOOK_URL in .env
   ```

---

### 4. Get Other API Keys

- **OpenAI**: [platform.openai.com](https://platform.openai.com) → API Keys
- **Anthropic**: [console.anthropic.com](https://console.anthropic.com) → API Keys
- **SendGrid**: [app.sendgrid.com](https://app.sendgrid.com) → Settings → API Keys (verify sender email)

---

### 5. Backend Setup

```bash
cd backend
cp .env.example .env
# Fill in all values in .env

npm install

# Database: set DATABASE_URL in .env (or DB_HOST, DB_USER, DB_PASSWORD, DB_NAME).
# For AWS RDS, SSL is enabled automatically. Run migrations:
node db/migrate.js

npm run dev
# → Running on http://localhost:5000
```

**Database connection:** The app uses `DATABASE_URL` from `.env`. If your password has special characters and connection fails, use the optional `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` (and optionally `DB_PORT`) instead; the password will be encoded correctly. For AWS RDS, SSL is turned on automatically.

---

### 6. Frontend Setup

```bash
cd frontend
npm install
npm start
# → Running on http://localhost:3000
```

---

## 🔄 Full Flow (End-to-End)

### Flow 1: Bot Auto-Join (Production)
```
1. User signs in with Google OAuth
2. Calendar syncs every 15 minutes (automatic)
3. Meetings with Meet/Zoom links appear in Calendar tab
4. User clicks "Schedule Bot" → bot queued
5. 2 minutes before meeting: bot auto-deploys
6. Bot joins meeting, announces itself, starts recording
7. Transcript streams to frontend in real-time via WebSocket
8. Meeting ends → bot uploads recording
9. Pipeline triggers: Whisper transcribes → Claude generates MOM
10. SendGrid sends personalized email to each participant
11. Meeting appears in dashboard with full MOM + action items
```

### Flow 2: Upload Recording
```
1. Create meeting → upload MP3/MP4/WAV
2. Whisper API transcribes the file
3. Claude generates MOM + action items
4. Emails sent to all participants
```

### Flow 3: Paste Transcript
```
1. Create meeting → paste transcript text
2. Claude generates MOM + action items
3. Emails sent to all participants
```

---

## 📡 API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/auth/google` | Get Google OAuth URL |
| GET | `/api/auth/google/callback` | OAuth callback |
| GET | `/api/auth/me` | Get current user |
| POST | `/api/calendar/sync` | Sync Google Calendar |
| GET | `/api/calendar/upcoming` | Get upcoming meetings |
| POST | `/api/calendar/events/:id/schedule-bot` | Schedule bot for event |
| GET | `/api/meetings` | List all meetings |
| POST | `/api/meetings` | Create meeting |
| GET | `/api/meetings/:id` | Get meeting details |
| POST | `/api/meetings/:id/join` | Deploy bot now |
| POST | `/api/meetings/:id/upload-audio` | Upload audio file |
| POST | `/api/meetings/:id/transcript` | Paste transcript |
| POST | `/api/meetings/:id/generate-mom` | Generate MOM with Claude |
| POST | `/api/meetings/:id/send-emails` | Send emails to participants |
| PATCH | `/api/action-items/:id` | Update task status |
| GET | `/api/dashboard/stats` | Dashboard statistics |
| POST | `/api/webhooks/recall` | Recall.ai webhook receiver |

---

## 🌐 Production Deployment

### Backend (Railway / Render / Fly.io)
```bash
# Set all environment variables in the dashboard
# Deploy from GitHub or Docker
```

### Frontend (Vercel / Netlify)
```bash
cd frontend
npm run build
# Deploy /build folder
```

### Database (Supabase / Railway Postgres)
```
DATABASE_URL=postgresql://...
node db/migrate.js
```

### Expose Webhooks (ngrok for dev)
```bash
ngrok http 5000
# Set RECALLAI_WEBHOOK_URL=https://xxxx.ngrok.io/api/webhooks/recall
```

---

## 💡 Estimated Costs (per 100 meetings/month)

| Service | Usage | Cost |
|---------|-------|------|
| Recall.ai | ~500 bot-minutes | ~$5 |
| OpenAI Whisper | ~500 min transcription | ~$3 |
| Anthropic Claude | ~100 MOM generations | ~$1 |
| SendGrid | ~400 emails | Free |
| **Total** | | **~$9/month** |

---

## 📬 Email Template Preview

Each participant receives:
- **Personalized subject**: `"📋 MOM: Q2 Planning — You have 3 action items"`
- **Their specific tasks** highlighted at the top
- **Full meeting summary** and decisions
- **All action items** table (for reference)
- **Next steps** section
