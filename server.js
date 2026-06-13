require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { router: apiRouter, setScheduler } = require('./routes/api');
const Scheduler = require('./services/scheduler');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api', apiRouter);

// Serve frontend pages
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/keywords', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'keywords.html'));
});

app.get('/settings', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'settings.html'));
});

app.get('/logs', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'logs.html'));
});

// Initialize scheduler
const scheduler = new Scheduler();
setScheduler(scheduler);

// Start scheduler
scheduler.start().catch(err => {
  console.error('Failed to start scheduler:', err);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully...');
  scheduler.stop();
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully...');
  scheduler.stop();
  process.exit(0);
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📊 Dashboard: http://localhost:${PORT}`);
  console.log(`🔑 Settings: http://localhost:${PORT}/settings`);
  console.log(`📝 Keywords: http://localhost:${PORT}/keywords`);
  console.log(`📋 Logs: http://localhost:${PORT}/logs`);
});

