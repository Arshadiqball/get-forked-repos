/**
 * Frontend Application JavaScript
 * Handles API calls and UI interactions
 */

const API_BASE = '/api';

/**
 * API Helper Functions
 */
async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const config = {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers
    },
    ...options
  };

  if (config.body && typeof config.body === 'object') {
    config.body = JSON.stringify(config.body);
  }

  try {
    const response = await fetch(url, config);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'An error occurred');
    }

    return data;
  } catch (error) {
    console.error('API Error:', error);
    throw error;
  }
}

// API methods
const api = {
  dashboard: () => apiRequest('/dashboard'),
  keywords: {
    list: () => apiRequest('/keywords'),
    create: (data) => apiRequest('/keywords', { method: 'POST', body: data }),
    update: (id, data) => apiRequest(`/keywords/${id}`, { method: 'PUT', body: data }),
    delete: (id) => apiRequest(`/keywords/${id}`, { method: 'DELETE' })
  },
  settings: {
    get: () => apiRequest('/settings'),
    update: (data) => apiRequest('/settings', { method: 'PUT', body: data })
  },
  logs: {
    list: (limit = 50, offset = 0) => apiRequest(`/logs?limit=${limit}&offset=${offset}`)
  },
  jobs: {
    run: () => apiRequest('/jobs/run', { method: 'POST' })
  }
};

/**
 * UI Helper Functions
 */
function showAlert(message, type = 'info') {
  const alert = document.createElement('div');
  alert.className = `alert alert-${type}`;
  alert.textContent = message;
  
  const container = document.querySelector('.container');
  if (container) {
    container.insertBefore(alert, container.firstChild);
    
    setTimeout(() => {
      alert.remove();
    }, 5000);
  }
}

function showLoading(element) {
  if (element) {
    element.innerHTML = '<div class="loading"></div>';
  }
}

function formatDate(dateString) {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  return date.toLocaleString();
}

function formatDuration(start, end) {
  if (!start || !end) return 'N/A';
  const startTime = new Date(start);
  const endTime = new Date(end);
  const diff = Math.floor((endTime - startTime) / 1000);
  
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ${diff % 60}s`;
  return `${Math.floor(diff / 3600)}h ${Math.floor((diff % 3600) / 60)}m`;
}

/**
 * Dashboard Page
 */
async function loadDashboard() {
  try {
    const data = await api.dashboard();
    
    // Update stats
    document.getElementById('total-repos').textContent = data.totalRepos || 0;
    document.getElementById('total-keywords').textContent = data.totalKeywords || 0;
    document.getElementById('forks-today').textContent = data.forksToday || 0;
    
    // Update last run
    const lastRunEl = document.getElementById('last-run');
    if (data.lastRun) {
      const status = data.lastRun.status;
      const statusClass = status === 'completed' ? 'success' : status === 'failed' ? 'danger' : 'warning';
      lastRunEl.innerHTML = `
        <div class="stat-value">${formatDate(data.lastRun.started_at)}</div>
        <div class="stat-label">Last Run</div>
        <span class="stat-badge ${statusClass}">${status}</span>
        ${data.lastRun.repos_forked ? `<div class="mt-1" style="font-size: 0.875rem; color: var(--gray-500);">Forked ${data.lastRun.repos_forked} repositories</div>` : ''}
      `;
    } else {
      lastRunEl.innerHTML = `
        <div class="stat-value">Never</div>
        <div class="stat-label">Last Run</div>
      `;
    }
    
    // Update scheduler status
    const schedulerStatus = document.getElementById('scheduler-status');
    if (schedulerStatus) {
      if (data.schedulerStatus?.isRunning) {
        schedulerStatus.innerHTML = '<span class="stat-badge warning">Running</span>';
      } else if (data.schedulerStatus?.hasActiveJob) {
        schedulerStatus.innerHTML = '<span class="stat-badge success">Active</span>';
      } else {
        schedulerStatus.innerHTML = '<span class="stat-badge danger">Inactive</span>';
      }
    }
    
  } catch (error) {
    console.error('Dashboard load error:', error);
    showAlert('Failed to load dashboard: ' + error.message, 'danger');
  }
}

/**
 * Keywords Page
 */
async function loadKeywords() {
  try {
    const keywords = await api.keywords.list();
    const tbody = document.querySelector('#keywords-table tbody');
    
    if (keywords.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center">No keywords found. Add your first keyword below.</td></tr>';
      return;
    }
    
    tbody.innerHTML = keywords.map(keyword => `
      <tr>
        <td>${escapeHtml(keyword.keyword)}</td>
        <td>${keyword.language || '-'}</td>
        <td>${keyword.min_stars || '-'}</td>
        <td>
          <span class="badge ${keyword.enabled ? 'badge-success' : 'badge-danger'}">
            ${keyword.enabled ? 'Enabled' : 'Disabled'}
          </span>
        </td>
        <td>
          <button class="btn btn-sm btn-secondary" onclick="toggleKeyword(${keyword.id}, ${keyword.enabled ? 0 : 1})">
            ${keyword.enabled ? 'Disable' : 'Enable'}
          </button>
          <button class="btn btn-sm btn-danger" onclick="deleteKeyword(${keyword.id})">Delete</button>
        </td>
      </tr>
    `).join('');
  } catch (error) {
    console.error('Keywords load error:', error);
    showAlert('Failed to load keywords: ' + error.message, 'danger');
  }
}

async function addKeyword() {
  const form = document.getElementById('keyword-form');
  const formData = new FormData(form);
  
  const data = {
    keyword: formData.get('keyword'),
    enabled: formData.get('enabled') === 'on' ? 1 : 0,
    language: formData.get('language') || null,
    min_stars: formData.get('min_stars') ? parseInt(formData.get('min_stars')) : null
  };
  
  if (!data.keyword || data.keyword.trim().length === 0) {
    showAlert('Keyword is required', 'danger');
    return;
  }
  
  try {
    await api.keywords.create(data);
    showAlert('Keyword added successfully', 'success');
    form.reset();
    loadKeywords();
  } catch (error) {
    showAlert('Failed to add keyword: ' + error.message, 'danger');
  }
}

async function toggleKeyword(id, enabled) {
  try {
    await api.keywords.update(id, { enabled });
    showAlert('Keyword updated successfully', 'success');
    loadKeywords();
  } catch (error) {
    showAlert('Failed to update keyword: ' + error.message, 'danger');
  }
}

async function deleteKeyword(id) {
  if (!confirm('Are you sure you want to delete this keyword?')) {
    return;
  }
  
  try {
    await api.keywords.delete(id);
    showAlert('Keyword deleted successfully', 'success');
    loadKeywords();
  } catch (error) {
    showAlert('Failed to delete keyword: ' + error.message, 'danger');
  }
}

/**
 * Settings Page
 */
async function loadSettings() {
  try {
    const settings = await api.settings.get();
    
    document.getElementById('run-interval').value = settings.run_interval_minutes || 10;
    document.getElementById('github-token').value = '';
    
    if (settings.has_token) {
      document.getElementById('token-status').innerHTML = '<span class="badge badge-success">Token configured</span>';
    } else {
      document.getElementById('token-status').innerHTML = '<span class="badge badge-danger">No token configured</span>';
    }
  } catch (error) {
    console.error('Settings load error:', error);
    showAlert('Failed to load settings: ' + error.message, 'danger');
  }
}

async function saveSettings() {
  const form = document.getElementById('settings-form');
  const formData = new FormData(form);
  
  const data = {
    run_interval_minutes: parseInt(formData.get('run_interval_minutes')) || 10
  };
  
  const token = formData.get('github_token');
  if (token && token.trim().length > 0) {
    data.github_token = token.trim();
  }
  
  try {
    await api.settings.update(data);
    showAlert('Settings saved successfully', 'success');
    loadSettings();
  } catch (error) {
    showAlert('Failed to save settings: ' + error.message, 'danger');
  }
}

/**
 * Logs Page
 */
async function loadLogs() {
  try {
    const result = await api.logs.list(50, 0);
    const tbody = document.querySelector('#logs-table tbody');
    
    if (result.logs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center">No logs found.</td></tr>';
      return;
    }
    
    tbody.innerHTML = result.logs.map(log => {
      const statusClass = log.status === 'completed' ? 'badge-success' : 
                         log.status === 'failed' ? 'badge-danger' : 'badge-warning';
      
      return `
        <tr>
          <td>${formatDate(log.started_at)}</td>
          <td>${formatDate(log.finished_at)}</td>
          <td>${formatDuration(log.started_at, log.finished_at)}</td>
          <td>${log.repos_found || 0}</td>
          <td>${log.repos_forked || 0}</td>
          <td>
            <span class="badge ${statusClass}">${log.status}</span>
            ${log.error_message ? `<div class="mt-1" style="font-size: 0.75rem; color: var(--danger);">${escapeHtml(log.error_message)}</div>` : ''}
          </td>
        </tr>
      `;
    }).join('');
  } catch (error) {
    console.error('Logs load error:', error);
    showAlert('Failed to load logs: ' + error.message, 'danger');
  }
}

/**
 * Manual Job Trigger
 */
async function runJob() {
  const btn = document.getElementById('run-job-btn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="loading"></span> Running...';
  }
  
  try {
    await api.jobs.run();
    showAlert('Job started successfully', 'success');
    setTimeout(() => {
      if (window.location.pathname === '/') {
        loadDashboard();
      }
    }, 2000);
  } catch (error) {
    showAlert('Failed to start job: ' + error.message, 'danger');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = 'Run Job Now';
    }
  }
}

/**
 * Utility Functions
 */
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function setActiveNavLink() {
  const path = window.location.pathname;
  document.querySelectorAll('.nav-links a').forEach(link => {
    link.classList.remove('active');
    if (link.getAttribute('href') === path || 
        (path === '/' && link.getAttribute('href') === '/index.html')) {
      link.classList.add('active');
    }
  });
}

/**
 * Initialize page based on current route
 */
function initPage() {
  setActiveNavLink();
  
  const path = window.location.pathname;
  
  if (path === '/' || path.includes('index.html')) {
    loadDashboard();
    // Auto-refresh dashboard every 30 seconds
    setInterval(loadDashboard, 30000);
  } else if (path.includes('keywords')) {
    loadKeywords();
  } else if (path.includes('settings')) {
    loadSettings();
  } else if (path.includes('logs')) {
    loadLogs();
  }
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPage);
} else {
  initPage();
}

// Export for use in HTML
window.api = api;
window.addKeyword = addKeyword;
window.toggleKeyword = toggleKeyword;
window.deleteKeyword = deleteKeyword;
window.saveSettings = saveSettings;
window.runJob = runJob;
window.loadDashboard = loadDashboard;
window.loadKeywords = loadKeywords;
window.loadLogs = loadLogs;

