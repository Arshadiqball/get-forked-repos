const axios = require('axios');

/**
 * GitHub API Service
 * Handles all GitHub API interactions with rate limiting
 */
class GitHubService {
  constructor(token) {
    this.token = token;
    this.baseURL = 'https://api.github.com';
    this.rateLimitRemaining = 5000;
    this.rateLimitReset = null;
    this.searchRateLimitRemaining = 10;
    this.searchRateLimitReset = null;
    this.requestQueue = [];
    this.isProcessingQueue = false;
  }

  /**
   * Check rate limits from GitHub API
   * @returns {Promise<object>}
   */
  async checkRateLimits() {
    try {
      const response = await axios.get(`${this.baseURL}/rate_limit`, {
        headers: {
          'Authorization': `token ${this.token}`,
          'Accept': 'application/vnd.github.v3+json',
          'User-Agent': 'GitHub-Fork-Automation'
        }
      });

      const resources = response.data.resources;
      
      // Update core rate limit
      this.rateLimitRemaining = resources.core?.remaining || 0;
      this.rateLimitReset = resources.core?.reset || null;
      
      // Update search rate limit (critical - only 10 requests per window)
      this.searchRateLimitRemaining = resources.search?.remaining || 0;
      this.searchRateLimitReset = resources.search?.reset || null;

      return {
        core: {
          remaining: resources.core?.remaining || 0,
          limit: resources.core?.limit || 0,
          reset: resources.core?.reset || null
        },
        search: {
          remaining: resources.search?.remaining || 0,
          limit: resources.search?.limit || 0,
          reset: resources.search?.reset || null
        }
      };
    } catch (error) {
      console.error('Error checking rate limits:', error.message);
      // Return safe defaults if check fails
      return {
        core: { remaining: 0, limit: 0, reset: null },
        search: { remaining: 0, limit: 0, reset: null }
      };
    }
  }

  /**
   * Wait for rate limit reset if needed
   * @param {string} resourceType - 'core' or 'search'
   * @returns {Promise<void>}
   */
  async waitForRateLimit(resourceType = 'core') {
    const remaining = resourceType === 'search' ? this.searchRateLimitRemaining : this.rateLimitRemaining;
    const reset = resourceType === 'search' ? this.searchRateLimitReset : this.rateLimitReset;

    if (remaining <= 0 && reset) {
      const resetTime = reset * 1000;
      const waitTime = Math.max(0, resetTime - Date.now() + 2000); // Add 2s buffer
      
      if (waitTime > 0) {
        const minutes = Math.floor(waitTime / 60000);
        const seconds = Math.floor((waitTime % 60000) / 1000);
        console.log(`⏳ ${resourceType.toUpperCase()} rate limit exhausted. Waiting ${minutes}m ${seconds}s until reset...`);
        await this.sleep(waitTime);
        // Refresh rate limits after waiting
        await this.checkRateLimits();
      }
    }
  }

  /**
   * Make an authenticated request to GitHub API
   * @param {string} endpoint - API endpoint
   * @param {string} method - HTTP method
   * @param {object} data - Request body
   * @param {boolean} isSearchRequest - Whether this is a search API request
   * @returns {Promise<any>}
   */
  async request(endpoint, method = 'GET', data = null, isSearchRequest = false) {
    // Check and wait for rate limits if needed
    if (isSearchRequest) {
      // For search requests, check search rate limit
      if (this.searchRateLimitRemaining <= 0) {
        await this.waitForRateLimit('search');
      }
    } else {
      // For other requests, check core rate limit
      if (this.rateLimitRemaining <= 0) {
        await this.waitForRateLimit('core');
      }
    }

    try {
      const config = {
        method,
        url: `${this.baseURL}${endpoint}`,
        headers: {
          'Authorization': `token ${this.token}`,
          'Accept': 'application/vnd.github.v3+json',
          'User-Agent': 'GitHub-Fork-Automation'
        }
      };

      if (data) {
        config.data = data;
      }

      const response = await axios(config);

      // Update rate limit info from headers
      const remaining = parseInt(response.headers['x-ratelimit-remaining'] || '0');
      const reset = parseInt(response.headers['x-ratelimit-reset'] || '0');
      
      if (isSearchRequest) {
        this.searchRateLimitRemaining = remaining;
        this.searchRateLimitReset = reset;
      } else {
        this.rateLimitRemaining = remaining;
        this.rateLimitReset = reset;
      }

      return response.data;
    } catch (error) {
      if (error.response) {
        // Update rate limit even on error
        const remaining = parseInt(error.response.headers['x-ratelimit-remaining'] || '0');
        const reset = parseInt(error.response.headers['x-ratelimit-reset'] || '0');
        
        if (isSearchRequest) {
          this.searchRateLimitRemaining = remaining;
          this.searchRateLimitReset = reset;
        } else {
          this.rateLimitRemaining = remaining;
          this.rateLimitReset = reset;
        }

        // Handle rate limit exceeded
        if (error.response.status === 403) {
          const resourceType = isSearchRequest ? 'search' : 'core';
          await this.waitForRateLimit(resourceType);
          // Retry the request
          return this.request(endpoint, method, data, isSearchRequest);
        }

        throw new Error(`GitHub API Error: ${error.response.status} - ${error.response.data?.message || error.message}`);
      }
      throw error;
    }
  }

  /**
   * Search repositories
   * @param {string} keyword - Search keyword
   * @param {string} language - Optional language filter
   * @param {number} minStars - Optional minimum stars
   * @param {number} page - Page number (default: 1)
   * @param {number} perPage - Results per page (max 100, default: 30)
   * @returns {Promise<object>}
   */
  async searchRepositories(keyword, language = null, minStars = null, page = 1, perPage = 30) {
    // Check rate limits before search (search has only 10 requests per window)
    await this.checkRateLimits();
    
    if (this.searchRateLimitRemaining <= 0) {
      await this.waitForRateLimit('search');
    }

    // Build search query
    let query = keyword;
    
    if (language) {
      query += ` language:${language}`;
    }
    
    if (minStars) {
      query += ` stars:>=${minStars}`;
    }

    // Sort by recently updated
    query += ' sort:updated';

    const endpoint = `/search/repositories?q=${encodeURIComponent(query)}&page=${page}&per_page=${Math.min(perPage, 100)}`;
    
    try {
      console.log(`   🔍 Search rate limit: ${this.searchRateLimitRemaining}/10 remaining`);
      const data = await this.request(endpoint, 'GET', null, true); // true = isSearchRequest
      return {
        total: data.total_count,
        items: data.items.map(repo => ({
          id: repo.id,
          full_name: repo.full_name,
          url: repo.html_url,
          description: repo.description,
          stars: repo.stargazers_count,
          language: repo.language,
          updated_at: repo.updated_at,
          owner: repo.owner.login
        })),
        hasMore: data.items.length === perPage
      };
    } catch (error) {
      console.error('Error searching repositories:', error.message);
      throw error;
    }
  }

  /**
   * Fork a repository
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @returns {Promise<object>}
   */
  async forkRepository(owner, repo) {
    const endpoint = `/repos/${owner}/${repo}/forks`;
    
    try {
      const data = await this.request(endpoint, 'POST');
      return {
        id: data.id,
        full_name: data.full_name,
        url: data.html_url,
        forked_at: new Date().toISOString()
      };
    } catch (error) {
      // Check if already forked (409 conflict)
      if (error.message.includes('409')) {
        throw new Error('Repository already forked');
      }
      throw error;
    }
  }

  /**
   * Check if repository is already forked by the authenticated user
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @returns {Promise<boolean>}
   */
  async isForked(owner, repo) {
    try {
      // Try to get the fork
      await this.request(`/repos/${owner}/${repo}`);
      return false; // If we can access it, it might not be forked yet
    } catch (error) {
      // Check user's forks to see if this repo is forked
      try {
        const user = await this.getAuthenticatedUser();
        const forks = await this.request(`/repos/${owner}/${repo}/forks`);
        return forks.some(fork => fork.owner.login === user.login);
      } catch {
        return false;
      }
    }
  }

  /**
   * Get authenticated user info
   * @returns {Promise<object>}
   */
  async getAuthenticatedUser() {
    return this.request('/user');
  }

  /**
   * Get current rate limit status
   * @returns {object}
   */
  getRateLimitStatus() {
    return {
      core: {
        remaining: this.rateLimitRemaining,
        reset: this.rateLimitReset,
        resetTime: this.rateLimitReset ? new Date(this.rateLimitReset * 1000).toISOString() : null
      },
      search: {
        remaining: this.searchRateLimitRemaining,
        reset: this.searchRateLimitReset,
        resetTime: this.searchRateLimitReset ? new Date(this.searchRateLimitReset * 1000).toISOString() : null
      }
    };
  }

  /**
   * Sleep utility
   * @param {number} ms - Milliseconds to sleep
   * @returns {Promise<void>}
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = GitHubService;

