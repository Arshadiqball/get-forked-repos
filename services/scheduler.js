const cron = require('node-cron');
const GitHubService = require('./github');
const db = require('../config/database');

/**
 * Background Job Scheduler
 * Handles automated repository searching and forking
 */
class Scheduler {
  constructor() {
    this.currentJob = null;
    this.cronJob = null;
    this.isRunning = false;
    this.shouldCancel = false;
  }

  /**
   * Start the scheduler
   */
  async start() {
    // Get interval from settings
    const settings = await db.get('SELECT run_interval_minutes FROM settings LIMIT 1');
    const interval = settings?.run_interval_minutes || 10;

    console.log(`🚀 Scheduler started. Running every ${interval} minutes.`);

    // Run immediately on start (don't await to avoid blocking)
    this.runJob().catch(err => {
      console.error('Initial job run error:', err);
    });

    // Schedule recurring job
    // Convert minutes to cron expression (every N minutes)
    const cronExpression = `*/${interval} * * * *`;
    
    this.cronJob = cron.schedule(cronExpression, () => {
      this.runJob();
    }, {
      scheduled: true,
      timezone: 'UTC'
    });
  }

  /**
   * Stop the scheduler and cancel any running job
   */
  stop() {
    // Cancel any running job
    this.shouldCancel = true;
    
    // Stop the cron job
    if (this.cronJob) {
      this.cronJob.stop();
      console.log('⏹️  Scheduler stopped.');
    }
    
    if (this.isRunning) {
      console.log('🛑 Cancelling running job...');
    }
  }

  /**
   * Update scheduler interval
   */
  async updateInterval() {
    const settings = await db.get('SELECT run_interval_minutes FROM settings LIMIT 1');
    const interval = settings?.run_interval_minutes || 10;

    if (this.cronJob) {
      this.cronJob.stop();
    }

    const cronExpression = `*/${interval} * * * *`;
    this.cronJob = cron.schedule(cronExpression, () => {
      this.runJob();
    }, {
      scheduled: true,
      timezone: 'UTC'
    });

    console.log(`🔄 Scheduler interval updated to ${interval} minutes.`);
  }

  /**
   * Run the forking job
   */
  async runJob() {
    // Prevent concurrent runs
    if (this.isRunning) {
      console.log('⏭️  Job already running, skipping...');
      return;
    }

    // Reset cancellation flag for new job
    this.shouldCancel = false;
    this.isRunning = true;
    const jobRunId = await this.createJobRun();

    try {
      console.log('🔍 Starting repository search and fork job...');

      // Get settings
      const settings = await db.get('SELECT github_token FROM settings LIMIT 1');
      
      if (!settings || !settings.github_token) {
        throw new Error('GitHub token not configured. Please add it in Settings.');
      }

      // Get enabled keywords
      const keywords = await db.all('SELECT * FROM keywords WHERE enabled = 1');

      if (keywords.length === 0) {
        throw new Error('No enabled keywords found. Please add keywords in the Keywords page.');
      }

      // Initialize GitHub service
      const github = new GitHubService(settings.github_token);

      // Verify authentication and check initial rate limits
      try {
        const user = await github.getAuthenticatedUser();
        console.log(`✅ Authenticated as: ${user.login}`);
        
        // Check rate limits before starting
        const rateLimits = await github.checkRateLimits();
        console.log(`📊 Rate limits - Core: ${rateLimits.core.remaining}/${rateLimits.core.limit}, Search: ${rateLimits.search.remaining}/${rateLimits.search.limit}`);
        
        if (rateLimits.search.remaining === 0) {
          console.log('⚠️  Search rate limit exhausted. Waiting for reset...');
          await github.waitForRateLimit('search');
        }
      } catch (error) {
        throw new Error(`GitHub authentication failed: ${error.message}`);
      }

      let totalFound = 0;
      let totalForked = 0;
      const processedRepoIds = new Set();

      // Process each keyword
      for (const keywordRow of keywords) {
        // Check if job should be cancelled
        if (this.shouldCancel) {
          console.log('🛑 Job cancellation requested. Stopping...');
          throw new Error('Job cancelled by user');
        }

        console.log(`\n📝 Processing keyword: "${keywordRow.keyword}"`);

        try {
          // Check search rate limit before each search
          let rateLimits = await github.checkRateLimits();
          if (rateLimits.search.remaining <= 0) {
            console.log(`⚠️  Search rate limit exhausted. Waiting for reset...`);
            await github.waitForRateLimit('search');
          }

          // Search repositories
          const searchResults = await github.searchRepositories(
            keywordRow.keyword,
            keywordRow.language || null,
            keywordRow.min_stars || null,
            1,
            30 // Limit to 30 per keyword to respect rate limits
          );

          totalFound += searchResults.items.length;
          console.log(`   Found ${searchResults.items.length} repositories`);

          // Get already processed repositories
          const existingRepos = await db.all('SELECT repo_id FROM repositories');
          const existingRepoIds = new Set(existingRepos.map(r => r.repo_id));

          // Filter out already processed repos
          const reposToFork = searchResults.items.filter(
            repo => !existingRepoIds.has(repo.id) && !processedRepoIds.has(repo.id)
          );

          // Process each repository with 60 second delay between forks
          for (let i = 0; i < reposToFork.length; i++) {
            // Check if job should be cancelled
            if (this.shouldCancel) {
              console.log('🛑 Job cancellation requested. Stopping...');
              throw new Error('Job cancelled by user');
            }

            const repo = reposToFork[i];

            try {
              // Fork the repository
              const [owner, repoName] = repo.full_name.split('/');
              await github.forkRepository(owner, repoName);

              // Save to database
              await db.run(
                'INSERT INTO repositories (repo_id, full_name, url, keyword_matched) VALUES (?, ?, ?, ?)',
                [repo.id, repo.full_name, repo.url, keywordRow.keyword]
              );

              processedRepoIds.add(repo.id);
              totalForked++;
              console.log(`   ✅ Forked: ${repo.full_name}`);

              // Wait 60 seconds before forking next repository (except for the last one)
              if (i < reposToFork.length - 1) {
                console.log(`   ⏳ Waiting 60 seconds before next fork...`);
                await this.sleep(60000);
              }

            } catch (error) {
              if (error.message.includes('already forked')) {
                // Repository already forked, mark as processed
                await db.run(
                  'INSERT OR IGNORE INTO repositories (repo_id, full_name, url, keyword_matched) VALUES (?, ?, ?, ?)',
                  [repo.id, repo.full_name, repo.url, keywordRow.keyword]
                );
                processedRepoIds.add(repo.id);
                console.log(`   ℹ️  Already forked: ${repo.full_name}`);
              } else {
                console.error(`   ❌ Error forking ${repo.full_name}: ${error.message}`);
              }
            }
          }

          // Check rate limits after each keyword
          rateLimits = await github.checkRateLimits();
          console.log(`   📊 Remaining - Core: ${rateLimits.core.remaining}, Search: ${rateLimits.search.remaining}/10`);
          
          // If search rate limit is low, wait longer or stop
          if (rateLimits.search.remaining <= 1) {
            console.log(`   ⚠️  Search rate limit very low. Waiting before next keyword...`);
            await this.sleep(5000);
          } else {
            // Small delay between keywords
            await this.sleep(2000);
          }

        } catch (error) {
          console.error(`   ❌ Error processing keyword "${keywordRow.keyword}": ${error.message}`);
        }
      }

      // Update job run
      await db.run(
        'UPDATE job_runs SET finished_at = CURRENT_TIMESTAMP, repos_found = ?, repos_forked = ?, status = ? WHERE id = ?',
        [totalFound, totalForked, 'completed', jobRunId]
      );

      console.log(`\n✅ Job completed. Found: ${totalFound}, Forked: ${totalForked}`);

    } catch (error) {
      const isCancelled = this.shouldCancel || error.message.includes('cancelled');
      const status = isCancelled ? 'cancelled' : 'failed';
      const message = isCancelled ? 'Job cancelled by user' : error.message;
      
      console.error(`❌ Job ${status}:`, message);
      
      // Update job run with error
      await db.run(
        'UPDATE job_runs SET finished_at = CURRENT_TIMESTAMP, status = ?, error_message = ? WHERE id = ?',
        [status, message, jobRunId]
      );
    } finally {
      this.isRunning = false;
      // Reset cancellation flag when job completes
      if (this.shouldCancel) {
        this.shouldCancel = false;
      }
    }
  }

  /**
   * Create a new job run record
   * @returns {Promise<number>} Job run ID
   */
  async createJobRun() {
    const result = await db.run(
      'INSERT INTO job_runs (started_at, status) VALUES (CURRENT_TIMESTAMP, ?)',
      ['running']
    );
    return result.lastID;
  }

  /**
   * Sleep utility
   * @param {number} ms - Milliseconds
   * @returns {Promise<void>}
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get scheduler status
   * @returns {object}
   */
  getStatus() {
    return {
      isRunning: this.isRunning,
      hasActiveJob: this.cronJob !== null
    };
  }
}

module.exports = Scheduler;

