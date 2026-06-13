const express = require('express');
const router = express.Router();
const db = require('../config/database');
const Scheduler = require('../services/scheduler');

// Store scheduler instance (will be initialized in server.js)
let schedulerInstance = null;

// Set scheduler instance (called from server.js)
function setScheduler(scheduler) {
  schedulerInstance = scheduler;
}

/**
 * Dashboard statistics
 */
router.get('/dashboard', async (req, res) => {
  try {
    // Get total repositories forked
    const totalRepos = await db.get('SELECT COUNT(*) as count FROM repositories');
    
    // Get total keywords
    const totalKeywords = await db.get('SELECT COUNT(*) as count FROM keywords WHERE enabled = 1');
    
    // Get last job run
    const lastRun = await db.get(`
      SELECT * FROM job_runs 
      ORDER BY started_at DESC 
      LIMIT 1
    `);
    
    // Get total forks today
    const today = new Date().toISOString().split('T')[0];
    const forksToday = await db.get(`
      SELECT COUNT(*) as count FROM repositories 
      WHERE DATE(forked_at) = DATE('now')
    `);
    
    // Get scheduler status
    const schedulerStatus = schedulerInstance ? schedulerInstance.getStatus() : { isRunning: false, hasActiveJob: false };

    res.json({
      totalRepos: totalRepos?.count || 0,
      totalKeywords: totalKeywords?.count || 0,
      forksToday: forksToday?.count || 0,
      lastRun: lastRun || null,
      schedulerStatus
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Keywords endpoints
 */
router.get('/keywords', async (req, res) => {
  try {
    const keywords = await db.all('SELECT * FROM keywords ORDER BY created_at DESC');
    res.json(keywords);
  } catch (error) {
    console.error('Get keywords error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/keywords', async (req, res) => {
  try {
    const { keyword, enabled, language, min_stars } = req.body;

    // Validation
    if (!keyword || typeof keyword !== 'string' || keyword.trim().length === 0) {
      return res.status(400).json({ error: 'Keyword is required' });
    }

    if (keyword.length > 100) {
      return res.status(400).json({ error: 'Keyword must be 100 characters or less' });
    }

    if (min_stars !== undefined && (isNaN(min_stars) || min_stars < 0)) {
      return res.status(400).json({ error: 'Minimum stars must be a non-negative number' });
    }

    const result = await db.run(
      'INSERT INTO keywords (keyword, enabled, language, min_stars) VALUES (?, ?, ?, ?)',
      [keyword.trim(), enabled ? 1 : 0, language || null, min_stars || null]
    );

    const newKeyword = await db.get('SELECT * FROM keywords WHERE id = ?', [result.lastID]);
    res.status(201).json(newKeyword);
  } catch (error) {
    if (error.message.includes('UNIQUE constraint')) {
      return res.status(400).json({ error: 'Keyword already exists' });
    }
    console.error('Create keyword error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.put('/keywords/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { keyword, enabled, language, min_stars } = req.body;

    // Validation
    if (keyword !== undefined) {
      if (typeof keyword !== 'string' || keyword.trim().length === 0) {
        return res.status(400).json({ error: 'Keyword cannot be empty' });
      }
      if (keyword.length > 100) {
        return res.status(400).json({ error: 'Keyword must be 100 characters or less' });
      }
    }

    if (min_stars !== undefined && (isNaN(min_stars) || min_stars < 0)) {
      return res.status(400).json({ error: 'Minimum stars must be a non-negative number' });
    }

    // Build update query dynamically
    const updates = [];
    const params = [];

    if (keyword !== undefined) {
      updates.push('keyword = ?');
      params.push(keyword.trim());
    }
    if (enabled !== undefined) {
      updates.push('enabled = ?');
      params.push(enabled ? 1 : 0);
    }
    if (language !== undefined) {
      updates.push('language = ?');
      params.push(language || null);
    }
    if (min_stars !== undefined) {
      updates.push('min_stars = ?');
      params.push(min_stars || null);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id);

    await db.run(
      `UPDATE keywords SET ${updates.join(', ')} WHERE id = ?`,
      params
    );

    const updated = await db.get('SELECT * FROM keywords WHERE id = ?', [id]);
    if (!updated) {
      return res.status(404).json({ error: 'Keyword not found' });
    }

    res.json(updated);
  } catch (error) {
    console.error('Update keyword error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.delete('/keywords/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await db.run('DELETE FROM keywords WHERE id = ?', [id]);
    
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Keyword not found' });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Delete keyword error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Settings endpoints
 */
router.get('/settings', async (req, res) => {
  try {
    const settings = await db.get('SELECT run_interval_minutes, github_token FROM settings LIMIT 1');
    
    // Never expose the token to frontend, just check if it exists
    const hasToken = settings?.github_token && settings.github_token.trim().length > 0;
    
    res.json({
      run_interval_minutes: settings?.run_interval_minutes || 10,
      has_token: hasToken
    });
  } catch (error) {
    console.error('Get settings error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.put('/settings', async (req, res) => {
  try {
    const { github_token, run_interval_minutes } = req.body;

    // Validation
    if (run_interval_minutes !== undefined) {
      if (isNaN(run_interval_minutes) || run_interval_minutes < 1 || run_interval_minutes > 1440) {
        return res.status(400).json({ error: 'Run interval must be between 1 and 1440 minutes' });
      }
    }

    // Build update query
    const updates = [];
    const params = [];

    if (github_token !== undefined) {
      if (typeof github_token !== 'string' || github_token.trim().length === 0) {
        return res.status(400).json({ error: 'GitHub token cannot be empty' });
      }
      updates.push('github_token = ?');
      params.push(github_token.trim());
    }

    if (run_interval_minutes !== undefined) {
      updates.push('run_interval_minutes = ?');
      params.push(run_interval_minutes);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');

    // Check if settings exist
    const existing = await db.get('SELECT id FROM settings LIMIT 1');
    
    if (existing) {
      await db.run(`UPDATE settings SET ${updates.join(', ')}`, params);
    } else {
      // Insert new settings
      const insertFields = updates.map(u => u.split(' = ')[0]).join(', ');
      const insertValues = updates.map(() => '?').join(', ');
      await db.run(`INSERT INTO settings (${insertFields}) VALUES (${insertValues})`, params);
    }

    // Update scheduler interval if changed
    if (run_interval_minutes !== undefined && schedulerInstance) {
      await schedulerInstance.updateInterval();
    }

    // Get updated settings to check if token exists
    const updated = await db.get('SELECT run_interval_minutes, github_token FROM settings LIMIT 1');
    const hasToken = updated?.github_token && updated.github_token.trim().length > 0;
    
    res.json({
      run_interval_minutes: updated?.run_interval_minutes || 10,
      has_token: hasToken
    });
  } catch (error) {
    console.error('Update settings error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Job logs endpoints
 */
router.get('/logs', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const offset = parseInt(req.query.offset) || 0;

    const logs = await db.all(`
      SELECT * FROM job_runs 
      ORDER BY started_at DESC 
      LIMIT ? OFFSET ?
    `, [limit, offset]);

    const total = await db.get('SELECT COUNT(*) as count FROM job_runs');

    res.json({
      logs,
      total: total?.count || 0,
      limit,
      offset
    });
  } catch (error) {
    console.error('Get logs error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Manual job trigger
 */
router.post('/jobs/run', async (req, res) => {
  try {
    if (!schedulerInstance) {
      return res.status(500).json({ error: 'Scheduler not initialized' });
    }

    if (schedulerInstance.isRunning) {
      return res.status(409).json({ error: 'Job is already running' });
    }

    // Run job asynchronously
    schedulerInstance.runJob().catch(err => {
      console.error('Manual job run error:', err);
    });

    res.json({ success: true, message: 'Job started' });
  } catch (error) {
    console.error('Manual job trigger error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Stop all jobs (scheduler and running job)
 */
router.post('/jobs/stop', async (req, res) => {
  try {
    if (!schedulerInstance) {
      return res.status(500).json({ error: 'Scheduler not initialized' });
    }

    schedulerInstance.stop();

    res.json({ 
      success: true, 
      message: 'All jobs stopped',
      wasRunning: schedulerInstance.isRunning
    });
  } catch (error) {
    console.error('Stop jobs error:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = { router, setScheduler };

