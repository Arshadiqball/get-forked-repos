# GitHub Fork Automation Service

A production-ready web application that automatically searches GitHub repositories by keyword and forks matching repositories on a fixed schedule.

## Features

- 🔍 **Automated Search**: Search GitHub repositories using configurable keywords
- 🍴 **Auto-Forking**: Automatically fork discovered repositories
- ⏰ **Scheduled Jobs**: Runs every 10 minutes (configurable)
- 🎯 **Smart Filtering**: Avoids reforking the same repository
- 📊 **Dashboard**: Monitor job runs, forks, and activity
- ⚙️ **Configurable**: Manage keywords, settings, and intervals from UI

## Prerequisites

- Node.js (v16 or higher)
- npm or yarn
- GitHub Personal Access Token (PAT) with `public_repo` scope

## Installation

1. Clone or navigate to this directory:
```bash
cd forked-repos
```

2. Install dependencies:
```bash
npm install
```

3. Initialize the database:
```bash
npm run init-db
```

4. Create a `.env` file (optional, defaults to port 3000):
```bash
cp .env.example .env
```

## Configuration

1. Start the server:
```bash
npm start
```

2. Open your browser to `http://localhost:3000`

3. Navigate to **Settings** and add your GitHub Personal Access Token

4. Add keywords in the **Keywords** page

5. The scheduler will automatically start running every 10 minutes

## GitHub Personal Access Token

To create a GitHub PAT:

1. Go to GitHub Settings → Developer settings → Personal access tokens → Tokens (classic)
2. Generate new token (classic)
3. Select scope: `public_repo`
4. Copy the token and paste it in the Settings page

## Project Structure

```
.
├── server.js              # Main Express server
├── config/
│   └── database.js        # SQLite database setup
├── services/
│   ├── github.js          # GitHub API service
│   └── scheduler.js       # Background job scheduler
├── routes/
│   └── api.js             # API endpoints
├── public/
│   ├── index.html         # Dashboard
│   ├── keywords.html      # Keywords management
│   ├── settings.html      # Settings page
│   ├── logs.html          # Activity logs
│   ├── css/
│   │   └── style.css      # Laravel-inspired styles
│   └── js/
│       └── app.js         # Frontend JavaScript
└── scripts/
    └── init-db.js         # Database initialization
```

## API Endpoints

- `GET /api/dashboard` - Get dashboard statistics
- `GET /api/keywords` - List all keywords
- `POST /api/keywords` - Add new keyword
- `PUT /api/keywords/:id` - Update keyword
- `DELETE /api/keywords/:id` - Delete keyword
- `GET /api/settings` - Get settings
- `PUT /api/settings` - Update settings
- `GET /api/logs` - Get job run logs
- `POST /api/jobs/run` - Manually trigger a job run

## Rate Limiting

The service respects GitHub's rate limits:
- 5,000 requests/hour for authenticated requests
- Automatic retry with exponential backoff
- Rate limit tracking and warnings

## Security

- GitHub token is never exposed to the frontend
- Token stored securely in SQLite database
- Input validation on all endpoints
- CORS enabled for local development

## License

MIT

