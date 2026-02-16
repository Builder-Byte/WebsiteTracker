/**
 * BrowseTracker — Dashboard Script
 * Full analytics dashboard with charts and data management.
 */

// ── Helpers ──
function formatDuration(seconds) {
  if (!seconds || seconds < 1) return '0s';
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function faviconURL(domain) {
  return `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
}

const COLORS = ['#6c5ce7', '#74b9ff', '#00b894', '#fdcb6e', '#e17055', '#fd79a8', '#00cec9', '#e84393'];

function sendMessage(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (res) => resolve(res || { success: false }));
  });
}

function getToday() {
  return new Date().toISOString().split('T')[0];
}

function getDateRange(range) {
  const today = new Date();
  const todayStr = today.toISOString().split('T')[0];

  switch (range) {
    case 'today':
      return { start: todayStr, end: todayStr };
    case 'week': {
      const d = new Date(today);
      d.setDate(d.getDate() - 6);
      return { start: d.toISOString().split('T')[0], end: todayStr };
    }
    case 'month': {
      const d = new Date(today);
      d.setDate(d.getDate() - 29);
      return { start: d.toISOString().split('T')[0], end: todayStr };
    }
    case 'all':
      return { start: '2000-01-01', end: todayStr };
    default:
      return { start: todayStr, end: todayStr };
  }
}

function formatDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDateFull(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTimestamp(ts) {
  return new Date(ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

// ── State ──
let currentRange = 'today';
let allDailyStats = [];
let allVisits = [];

// ── Data Loading ──
async function loadData() {
  const { start, end } = getDateRange(currentRange);

  const [statsRes, visitsRes] = await Promise.all([
    sendMessage({ action: 'getDailyStats', startDate: start, endDate: end }),
    sendMessage({ action: 'getVisits', startDate: start, endDate: end }),
  ]);

  allDailyStats = statsRes.success ? statsRes.data : [];
  allVisits = visitsRes.success ? visitsRes.data : [];

  renderAll();
}

// ── Aggregation ──
function aggregateStats() {
  let totalTime = 0;
  let totalVisits = 0;
  const domainMap = {};

  for (const day of allDailyStats) {
    totalTime += day.totalTime || 0;
    totalVisits += day.totalVisits || 0;
    for (const [domain, data] of Object.entries(day.domains || {})) {
      if (!domainMap[domain]) domainMap[domain] = { visits: 0, totalTime: 0 };
      domainMap[domain].visits += data.visits;
      domainMap[domain].totalTime += data.totalTime;
    }
  }

  const days = Math.max(allDailyStats.length, 1);
  const avgPerDay = Math.round(totalTime / days);

  return {
    totalTime,
    totalVisits,
    uniqueSites: Object.keys(domainMap).length,
    avgPerDay,
    domainMap,
  };
}

// ── Render Functions ──
function renderAll() {
  const stats = aggregateStats();
  renderSummary(stats);
  renderDailyChart();
  renderTopSites(stats);
  renderHourlyBreakdown();
  renderDonut(stats);
  renderRecentVisits();
  renderAllSites(stats);
  renderTimeline();
}

function renderSummary(stats) {
  document.getElementById('summaryTime').textContent = formatDuration(stats.totalTime);
  document.getElementById('summaryVisits').textContent = stats.totalVisits.toLocaleString();
  document.getElementById('summarySites').textContent = stats.uniqueSites;
  document.getElementById('summaryAvg').textContent = formatDuration(stats.avgPerDay);
}

function renderDailyChart() {
  const container = document.getElementById('dailyChart');
  const todayStr = getToday();

  if (allDailyStats.length === 0) {
    container.innerHTML = '<div class="empty">No data for this period</div>';
    return;
  }

  const maxTime = Math.max(...allDailyStats.map(d => d.totalTime || 0), 1);

  container.innerHTML = allDailyStats.map(day => {
    const height = Math.max(4, ((day.totalTime || 0) / maxTime) * 110);
    const isToday = day.date === todayStr;
    return `
      <div class="day-col">
        <div class="day-bar ${isToday ? 'today' : ''}" style="height: ${height}px">
          <div class="day-tooltip">${formatDateFull(day.date)}<br>${formatDuration(day.totalTime)} · ${day.totalVisits} visits</div>
        </div>
        <span class="day-label">${formatDate(day.date)}</span>
      </div>
    `;
  }).join('');
}

function renderTopSites(stats) {
  const container = document.getElementById('topSitesList');
  const sorted = Object.entries(stats.domainMap)
    .map(([domain, data]) => ({ domain, ...data }))
    .sort((a, b) => b.totalTime - a.totalTime)
    .slice(0, 10);

  if (sorted.length === 0) {
    container.innerHTML = '<div class="empty">No sites visited</div>';
    return;
  }

  const maxTime = sorted[0].totalTime;

  container.innerHTML = sorted.map((site, i) => `
    <div class="tsl-row">
      <span class="tsl-rank">${i + 1}</span>
      <img class="tsl-favicon" src="${faviconURL(site.domain)}" alt="" onerror="this.style.display='none'">
      <div class="tsl-info">
        <div class="tsl-domain">${site.domain}</div>
        <div class="tsl-bar-wrap">
          <div class="tsl-bar" style="width: ${Math.max(5, (site.totalTime / maxTime) * 100)}%; background: ${COLORS[i % COLORS.length]}"></div>
        </div>
      </div>
      <div class="tsl-meta">
        <div class="tsl-time">${formatDuration(site.totalTime)}</div>
        <div class="tsl-visits">${site.visits} visits</div>
      </div>
    </div>
  `).join('');
}

function renderHourlyBreakdown() {
  const container = document.getElementById('hourlyBreakdown');
  const hourData = new Array(24).fill(0);

  for (const visit of allVisits) {
    if (visit.hour >= 0 && visit.hour < 24) {
      hourData[visit.hour] += visit.duration || 0;
    }
  }

  const maxVal = Math.max(...hourData, 1);
  const currentHour = new Date().getHours();

  container.innerHTML = hourData.map((val, h) => {
    const height = Math.max(2, (val / maxVal) * 220);
    const isNow = h === currentHour;
    return `
      <div class="hb-col">
        <div class="hb-bar ${isNow ? 'now' : ''}" style="height: ${height}px">
          <div class="tooltip">${h}:00 — ${formatDuration(val)}</div>
        </div>
        <span class="hb-label">${h}:00</span>
      </div>
    `;
  }).join('');
}

function renderDonut(stats) {
  const container = document.getElementById('donutChart');
  const sorted = Object.entries(stats.domainMap)
    .map(([domain, data]) => ({ domain, ...data }))
    .sort((a, b) => b.totalTime - a.totalTime)
    .slice(0, 6);

  if (sorted.length === 0) {
    container.innerHTML = '<div class="empty">No data to display</div>';
    return;
  }

  const total = sorted.reduce((sum, s) => sum + s.totalTime, 0);
  const otherTime = stats.totalTime - total;

  // Build SVG donut
  const size = 160;
  const cx = size / 2, cy = size / 2, r = 55, strokeW = 20;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  const segments = sorted.map((s, i) => {
    const pct = s.totalTime / stats.totalTime;
    const dashLen = pct * circumference;
    const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${COLORS[i]}" 
      stroke-width="${strokeW}" stroke-dasharray="${dashLen} ${circumference - dashLen}" 
      stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
    offset += dashLen;
    return seg;
  });

  if (otherTime > 0) {
    const pct = otherTime / stats.totalTime;
    const dashLen = pct * circumference;
    segments.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#3a3e52" 
      stroke-width="${strokeW}" stroke-dasharray="${dashLen} ${circumference - dashLen}" 
      stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`);
  }

  const svg = `<svg class="donut-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    ${segments.join('')}
    <text x="${cx}" y="${cy - 6}" text-anchor="middle" fill="#e4e4e7" font-size="16" font-weight="700">${formatDuration(stats.totalTime)}</text>
    <text x="${cx}" y="${cy + 12}" text-anchor="middle" fill="#a1a1aa" font-size="10">total</text>
  </svg>`;

  const legend = sorted.map((s, i) => {
    const pct = ((s.totalTime / stats.totalTime) * 100).toFixed(1);
    return `<div class="legend-item">
      <div class="legend-color" style="background: ${COLORS[i]}"></div>
      <span class="legend-domain">${s.domain}</span>
      <span class="legend-pct">${pct}%</span>
    </div>`;
  }).join('');

  container.innerHTML = `${svg}<div class="donut-legend">${legend}</div>`;
}

function renderRecentVisits() {
  const container = document.getElementById('recentVisits');
  const recent = [...allVisits].sort((a, b) => b.timestamp - a.timestamp).slice(0, 20);

  if (recent.length === 0) {
    container.innerHTML = '<div class="empty">No recent visits</div>';
    return;
  }

  container.innerHTML = recent.map(v => `
    <div class="rv-row">
      <span class="rv-time">${formatTimestamp(v.timestamp)}</span>
      <img class="rv-favicon" src="${faviconURL(v.domain)}" alt="" onerror="this.style.display='none'">
      <span class="rv-title">${v.title || v.domain}</span>
      <span class="rv-duration">${formatDuration(v.duration)}</span>
    </div>
  `).join('');
}

function renderAllSites(stats) {
  const container = document.getElementById('allSitesTable');
  const sorted = Object.entries(stats.domainMap)
    .map(([domain, data]) => ({ domain, ...data }))
    .sort((a, b) => b.totalTime - a.totalTime);

  if (sorted.length === 0) {
    container.innerHTML = '<div class="empty">No sites data</div>';
    return;
  }

  const header = `<div class="ast-row header">
    <span>#</span><span></span><span>Domain</span><span>Time</span><span>Visits</span><span>Avg/Visit</span>
  </div>`;

  const rows = sorted.map((site, i) => {
    const avg = site.visits > 0 ? Math.round(site.totalTime / site.visits) : 0;
    return `<div class="ast-row" data-domain="${site.domain}">
      <span class="ast-rank">${i + 1}</span>
      <img class="ast-favicon" src="${faviconURL(site.domain)}" alt="" onerror="this.style.display='none'">
      <span class="ast-domain">${site.domain}</span>
      <span class="ast-time">${formatDuration(site.totalTime)}</span>
      <span class="ast-visits">${site.visits}</span>
      <span class="ast-avg">${formatDuration(avg)}</span>
    </div>`;
  }).join('');

  container.innerHTML = header + rows;
}

function renderTimeline() {
  const container = document.getElementById('timelineContent');
  const sorted = [...allVisits].sort((a, b) => b.timestamp - a.timestamp);

  if (sorted.length === 0) {
    container.innerHTML = '<div class="empty">No visits recorded</div>';
    return;
  }

  // Group by date
  const groups = {};
  for (const visit of sorted) {
    const date = visit.date || new Date(visit.timestamp).toISOString().split('T')[0];
    if (!groups[date]) groups[date] = [];
    groups[date].push(visit);
  }

  container.innerHTML = Object.entries(groups).map(([date, visits]) => `
    <div class="timeline-day">
      <div class="timeline-day-header">${formatDateFull(date)} · ${visits.length} visits</div>
      ${visits.slice(0, 50).map(v => `
        <div class="timeline-entry">
          <span class="te-time">${formatTimestamp(v.timestamp)}</span>
          <img class="te-favicon" src="${faviconURL(v.domain)}" alt="" onerror="this.style.display='none'">
          <div class="te-info">
            <div class="te-title">${v.title || v.url}</div>
            <div class="te-domain">${v.domain}</div>
          </div>
          <span class="te-duration">${formatDuration(v.duration)}</span>
        </div>
      `).join('')}
    </div>
  `).join('');
}

// ── Navigation ──
document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    const view = btn.dataset.view;
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById(`view-${view}`).classList.add('active');
  });
});

// ── Date Range ──
document.querySelectorAll('.range-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.range-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentRange = btn.dataset.range;
    loadData();
  });
});

// ── Site Search ──
document.getElementById('siteSearch').addEventListener('input', (e) => {
  const query = e.target.value.toLowerCase();
  document.querySelectorAll('.ast-row:not(.header)').forEach(row => {
    const domain = row.dataset.domain || '';
    row.style.display = domain.includes(query) ? '' : 'none';
  });
});

// ── Export ──
document.getElementById('exportBtn').addEventListener('click', async () => {
  const res = await sendMessage({ action: 'exportData' });
  if (res.success) {
    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `browse-tracker-export-${getToday()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
});

// ── Import ──
document.getElementById('importInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const res = await sendMessage({ action: 'importData', data });
    if (res.success) {
      alert('Data imported successfully!');
      loadData();
    } else {
      alert('Import failed: ' + (res.error || 'Unknown error'));
    }
  } catch (err) {
    alert('Invalid JSON file: ' + err.message);
  }
});

// ── Clear Data ──
document.getElementById('clearBtn').addEventListener('click', async () => {
  if (!confirm('Are you sure you want to delete ALL browsing data? This cannot be undone.')) return;
  if (!confirm('This is permanent. Really delete everything?')) return;

  const res = await sendMessage({ action: 'clearData' });
  if (res.success) {
    alert('All data cleared.');
    loadData();
  }
});

// ── Init ──
document.addEventListener('DOMContentLoaded', loadData);
