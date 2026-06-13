const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, '..', 'data', 'app.db');
const dataDir = path.dirname(DB_PATH);

// Create data directory if it doesn't exist
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Remove existing database for fresh start (optional - comment out for production)
if (fs.existsSync(DB_PATH)) {
  console.log('Existing database found. Keeping it...');
}

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
    process.exit(1);
  }
  console.log('Connected to SQLite database.');
});

// Create tables
db.serialize(() => {
  // Settings table
  db.run(`
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      github_token TEXT,
      run_interval_minutes INTEGER DEFAULT 10,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `, (err) => {
    if (err) {
      console.error('Error creating settings table:', err.message);
    } else {
      console.log('✓ Settings table created');
    }
  });

  // Keywords table
  db.run(`
    CREATE TABLE IF NOT EXISTS keywords (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      keyword TEXT NOT NULL UNIQUE,
      enabled INTEGER DEFAULT 1,
      language TEXT,
      min_stars INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `, (err) => {
    if (err) {
      console.error('Error creating keywords table:', err.message);
    } else {
      console.log('✓ Keywords table created');
    }
  });

  // Repositories table
  db.run(`
    CREATE TABLE IF NOT EXISTS repositories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repo_id INTEGER UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      url TEXT NOT NULL,
      forked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      keyword_matched TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `, (err) => {
    if (err) {
      console.error('Error creating repositories table:', err.message);
    } else {
      console.log('✓ Repositories table created');
    }
  });

  // Job runs table
  db.run(`
    CREATE TABLE IF NOT EXISTS job_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      finished_at DATETIME,
      repos_found INTEGER DEFAULT 0,
      repos_forked INTEGER DEFAULT 0,
      status TEXT DEFAULT 'running',
      error_message TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `, (err) => {
    if (err) {
      console.error('Error creating job_runs table:', err.message);
    } else {
      console.log('✓ Job runs table created');
    }
  });

  // Create indexes for better performance
  db.run(`CREATE INDEX IF NOT EXISTS idx_repositories_repo_id ON repositories(repo_id)`, (err) => {
    if (err) console.error('Error creating index:', err.message);
  });

  db.run(`CREATE INDEX IF NOT EXISTS idx_keywords_enabled ON keywords(enabled)`, (err) => {
    if (err) console.error('Error creating index:', err.message);
  });

  db.run(`CREATE INDEX IF NOT EXISTS idx_job_runs_started_at ON job_runs(started_at DESC)`, (err) => {
    if (err) console.error('Error creating index:', err.message);
  });

  // Initialize default settings if not exists
  db.get('SELECT COUNT(*) as count FROM settings', (err, row) => {
    if (err) {
      console.error('Error checking settings:', err.message);
    } else if (row.count === 0) {
      db.run('INSERT INTO settings (run_interval_minutes) VALUES (10)', (err) => {
        if (err) {
          console.error('Error inserting default settings:', err.message);
        } else {
          console.log('✓ Default settings initialized');
        }
        db.close((err) => {
          if (err) {
            console.error('Error closing database:', err.message);
          } else {
            console.log('\n✅ Database initialization complete!');
            console.log('Database location:', DB_PATH);
          }
        });
      });
    } else {
      db.close((err) => {
        if (err) {
          console.error('Error closing database:', err.message);
        } else {
          console.log('\n✅ Database initialization complete!');
          console.log('Database location:', DB_PATH);
        }
      });
    }
  });
});

