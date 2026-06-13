# How to Run the GitHub Fork Automation Service

## Quick Start Guide

### Step 1: Install Dependencies

```bash
npm install
```

This will install all required packages:
- `express` - Web server
- `sqlite3` - Database
- `node-cron` - Job scheduler
- `axios` - HTTP client for GitHub API
- `cors` - CORS middleware
- `dotenv` - Environment variables

### Step 2: Initialize Database

```bash
npm run init-db
```

This creates the SQLite database file at `data/app.db` with all required tables:
- `settings` - Configuration (GitHub token, interval)
- `keywords` - Search keywords
- `repositories` - Forked repositories tracking
- `job_runs` - Execution history

### Step 3: Start the Server

```bash
npm start
```

Or for development with auto-reload:

```bash
npm run dev
```

The server will start on `http://localhost:3000` (or the port specified in `.env`).

### Step 4: Configure the Service

1. **Open the web interface**: Navigate to `http://localhost:3000` in your browser

2. **Add GitHub Token**:
   - Go to **Settings** page
   - Generate a GitHub Personal Access Token:
     - Visit: https://github.com/settings/tokens
     - Click "Generate new token (classic)"
     - Select scope: `public_repo`
     - Copy the token (starts with `ghp_`)
   - Paste the token in the Settings page
   - Set your desired run interval (default: 10 minutes)
   - Click "Save Settings"

3. **Add Keywords**:
   - Go to **Keywords** page
   - Add search keywords (e.g., "jobs", "scheduler", "automation")
   - Optionally set language filter and minimum stars
   - Enable/disable keywords as needed

### Step 5: Monitor Activity

- **Dashboard**: View statistics and trigger manual runs
- **Logs**: See detailed execution history
- **Keywords**: Manage your search terms

## Project Structure

```
forked-repos/
├── server.js              # Main Express server
├── config/
│   └── database.js        # SQLite database utilities
├── services/
│   ├── github.js          # GitHub API service with rate limiting
│   └── scheduler.js       # Background job scheduler
├── routes/
│   └── api.js             # REST API endpoints
├── public/
│   ├── index.html         # Dashboard page
│   ├── keywords.html      # Keywords management
│   ├── settings.html      # Settings page
│   ├── logs.html          # Activity logs
│   ├── css/
│   │   └── style.css      # Laravel-inspired styles
│   └── js/
│       └── app.js         # Frontend JavaScript
├── scripts/
│   └── init-db.js         # Database initialization
└── data/
    └── app.db             # SQLite database (created after init-db)
```

## Environment Variables

Create a `.env` file (optional):

```env
PORT=5000
NODE_ENV=development
```

## API Endpoints

- `GET /api/dashboard` - Dashboard statistics
- `GET /api/keywords` - List keywords
- `POST /api/keywords` - Add keyword
- `PUT /api/keywords/:id` - Update keyword
- `DELETE /api/keywords/:id` - Delete keyword
- `GET /api/settings` - Get settings
- `PUT /api/settings` - Update settings
- `GET /api/logs` - Get job run logs
- `POST /api/jobs/run` - Manually trigger job

## How It Works

1. **Scheduler**: Runs automatically every N minutes (configurable)
2. **Search**: For each enabled keyword, searches GitHub repositories
3. **Filter**: Skips repositories already in the database
4. **Fork**: Forks new repositories into your GitHub account
5. **Track**: Records all activity in the database
6. **Rate Limiting**: Automatically handles GitHub API rate limits

## Features

✅ **Automatic Scheduling**: Runs on a fixed interval  
✅ **Rate Limit Safe**: Respects GitHub API limits  
✅ **Idempotent**: Never forks the same repo twice  
✅ **Error Handling**: Graceful error handling and logging  
✅ **Web UI**: Clean, Laravel-inspired interface  
✅ **Secure**: Token never exposed to frontend  

## Troubleshooting

### Database Issues
- Delete `data/app.db` and run `npm run init-db` again

### GitHub Authentication Errors
- Verify your token has `public_repo` scope
- Check token hasn't expired
- Regenerate token if needed

### Rate Limit Errors
- The service automatically handles rate limits
- Wait for the reset time if you see warnings
- Consider increasing the run interval

### Port Already in Use
- Change `PORT` in `.env` file
- Or kill the process using port 3000

## Production Deployment

For production:

1. Set `NODE_ENV=production` in `.env`
2. Use a process manager like PM2:
   ```bash
   npm install -g pm2
   pm2 start server.js --name github-fork-automation
   ```
3. Set up reverse proxy (nginx/Apache)
4. Use HTTPS
5. Regular database backups

## Security Notes

- GitHub token is stored in SQLite (encrypt database file for production)
- Token is never sent to frontend
- All inputs are validated
- SQL injection protection via parameterized queries

## Support

Check the logs page for detailed error messages if something goes wrong.

