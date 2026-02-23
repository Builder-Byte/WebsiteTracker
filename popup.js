/**
 * BrowseTracker - Popup Script
 * Renders today's browsing summary in the popup.
 */

// ── Helpers ──
function formatDuration(seconds) {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatDurationLong(seconds) {
  if (seconds < 60) return `${seconds} sec`;
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s > 0 ? `${m}m ${s}s` : `${m} min`;
  }
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function faviconURL(domain) {
  return `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
}

const BAR_COLORS = ['bar-color-1', 'bar-color-2', 'bar-color-3', 'bar-color-4', 'bar-color-5'];

function sendMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      resolve(response || { success: false });
    });
  });
}

// ── Render Functions ──
function renderCurrentSession(session, backgroundSessions = []) {
  const domainEl = document.getElementById('currentDomain');
  const elapsedEl = document.getElementById('currentElapsed');
  const faviconEl = document.getElementById('currentFavicon');
  const bgContainer = document.getElementById('backgroundSessions');

  if (session) {
    domainEl.textContent = session.domain;
    elapsedEl.textContent = formatDurationLong(session.elapsed);
    faviconEl.src = faviconURL(session.domain);
    faviconEl.style.display = 'block';
  } else {
    domainEl.textContent = 'No active page';
    elapsedEl.textContent = '—';
    faviconEl.style.display = 'none';
  }

  // Render background audible sessions
  if (bgContainer) {
    if (backgroundSessions.length > 0) {
      bgContainer.innerHTML = backgroundSessions.map(s => `
        <div class="bg-session-row">
          <img class="bg-favicon" src="${faviconURL(s.domain)}" alt="" onerror="this.style.display='none'">
          <span class="bg-domain">${s.domain}</span>
          <span class="bg-badge">${s.isAudible ? '🔊' : ''}</span>
          <span class="bg-time">${formatDuration(s.elapsed)}</span>
        </div>
      `).join('');
      bgContainer.style.display = 'block';
    } else {
      bgContainer.innerHTML = '';
      bgContainer.style.display = 'none';
    }
  }
}

function renderTodaySummary(stats) {
  document.getElementById('totalTime').textContent = formatDuration(stats.totalTime || 0);
  document.getElementById('totalVisits').textContent = stats.totalVisits || 0;
  document.getElementById('totalSites').textContent = Object.keys(stats.domains || {}).length;
}

function renderTopSites(stats) {
  const container = document.getElementById('topSites');
  const domains = stats.domains || {};
  const sorted = Object.entries(domains)
    .map(([domain, data]) => ({ domain, ...data }))
    .sort((a, b) => b.totalTime - a.totalTime)
    .slice(0, 8);

  if (sorted.length === 0) {
    container.innerHTML = '<div class="empty-state">No browsing data yet</div>';
    return;
  }

  const maxTime = sorted[0].totalTime;

  container.innerHTML = sorted.map((site, i) => `
    <div class="site-row">
      <span class="site-rank">${i + 1}</span>
      <img class="site-favicon" src="${faviconURL(site.domain)}" alt="" onerror="this.style.display='none'">
      <div class="site-info">
        <div class="site-domain">${site.domain}</div>
        <div class="site-bar-container">
          <div class="site-bar ${BAR_COLORS[i % BAR_COLORS.length]}" style="width: ${Math.max(5, (site.totalTime / maxTime) * 100)}%"></div>
        </div>
      </div>
      <span class="site-time">${formatDuration(site.totalTime)}</span>
    </div>
  `).join('');
}

function renderHourlyChart(visits) {
  const container = document.getElementById('hourlyChart');
  const hourData = new Array(24).fill(0);

  // Aggregate time by hour
  for (const visit of visits) {
    if (visit.hour >= 0 && visit.hour < 24) {
      hourData[visit.hour] += visit.duration || 0;
    }
  }

  const maxVal = Math.max(...hourData, 1);
  const currentHour = new Date().getHours();

  container.innerHTML = hourData.map((val, h) => {
    const height = Math.max(2, (val / maxVal) * 48);
    const isActive = h === currentHour;
    return `
      <div class="hour-bar-wrap">
        <div class="tooltip">${h}:00 — ${formatDuration(val)}</div>
        <div class="hour-bar ${isActive ? 'active' : ''}" style="height: ${height}px"></div>
      </div>
    `;
  }).join('');
}

// ── Initialize ──
async function init() {
  // Get current session (active tab + background audible tabs)
  const sessionRes = await sendMessage({ action: 'getActiveSession' });
  renderCurrentSession(
    sessionRes.success ? sessionRes.data : null,
    sessionRes.backgroundSessions || []
  );

  // Get today's stats
  const statsRes = await sendMessage({ action: 'getTodayStats' });
  if (statsRes.success) {
    renderTodaySummary(statsRes.data);
    renderTopSites(statsRes.data);
  }

  // Get today's visits for hourly chart
  const today = new Date().toISOString().split('T')[0];
  const visitsRes = await sendMessage({ action: 'getVisits', startDate: today, endDate: today });
  if (visitsRes.success) {
    renderHourlyChart(visitsRes.data);
  } else {
    renderHourlyChart([]);
  }

  // Auto-refresh current session timer (includes background sessions)
  setInterval(async () => {
    const res = await sendMessage({ action: 'getActiveSession' });
    renderCurrentSession(
      res.success ? res.data : null,
      res.backgroundSessions || []
    );
  }, 1000);
}

// ── Event Listeners ──
document.getElementById('dashboardBtn').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
});

document.addEventListener('DOMContentLoaded', init);
