/**
 * BrowseTracker - Background Service Worker
 * Tracks active tab changes, page visits, and time spent on each domain.
 */

// ═══════════════════════════════════════════════
// ── IndexedDB Storage Layer (inlined from db.js)
// ═══════════════════════════════════════════════

const DB_NAME = 'BrowseTrackerDB';
const DB_VERSION = 1;

const STORES = {
  visits: 'visits',
  sessions: 'sessions',
  daily: 'daily_stats',
};

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORES.visits)) {
        const visitStore = db.createObjectStore(STORES.visits, { keyPath: 'id', autoIncrement: true });
        visitStore.createIndex('domain', 'domain', { unique: false });
        visitStore.createIndex('timestamp', 'timestamp', { unique: false });
        visitStore.createIndex('date', 'date', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.sessions)) {
        const sessionStore = db.createObjectStore(STORES.sessions, { keyPath: 'id', autoIncrement: true });
        sessionStore.createIndex('domain', 'domain', { unique: false });
        sessionStore.createIndex('date', 'date', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.daily)) {
        db.createObjectStore(STORES.daily, { keyPath: 'date' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const BrowseDB = {
  async addVisit(visitData) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORES.visits, 'readwrite');
      tx.objectStore(STORES.visits).add(visitData);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  },

  async addSession(sessionData) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORES.sessions, 'readwrite');
      tx.objectStore(STORES.sessions).add(sessionData);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  },

  async updateDailyStats(domain, duration, date) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORES.daily, 'readwrite');
      const store = tx.objectStore(STORES.daily);
      const getReq = store.get(date);
      getReq.onsuccess = () => {
        let record = getReq.result || { date, domains: {}, totalTime: 0, totalVisits: 0 };
        if (!record.domains[domain]) record.domains[domain] = { visits: 0, totalTime: 0 };
        record.domains[domain].visits += 1;
        record.domains[domain].totalTime += duration;
        record.totalTime += duration;
        record.totalVisits += 1;
        store.put(record);
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  },

  async getVisitsByDateRange(startDate, endDate) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORES.visits, 'readonly');
      const index = tx.objectStore(STORES.visits).index('date');
      const range = IDBKeyRange.bound(startDate, endDate);
      const results = [];
      index.openCursor(range).onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) { results.push(cursor.value); cursor.continue(); }
      };
      tx.oncomplete = () => { db.close(); resolve(results); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  },

  async getDailyStatsByRange(startDate, endDate) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORES.daily, 'readonly');
      const store = tx.objectStore(STORES.daily);
      const range = IDBKeyRange.bound(startDate, endDate);
      const results = [];
      store.openCursor(range).onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) { results.push(cursor.value); cursor.continue(); }
      };
      tx.oncomplete = () => { db.close(); resolve(results); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  },

  async getTodayStats() {
    const today = new Date().toISOString().split('T')[0];
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORES.daily, 'readonly');
      const request = tx.objectStore(STORES.daily).get(today);
      request.onsuccess = () => resolve(request.result || { date: today, domains: {}, totalTime: 0, totalVisits: 0 });
      request.onerror = () => reject(request.error);
      tx.oncomplete = () => db.close();
    });
  },

  async getAllDailyStats() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORES.daily, 'readonly');
      const results = [];
      tx.objectStore(STORES.daily).openCursor().onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) { results.push(cursor.value); cursor.continue(); }
      };
      tx.oncomplete = () => { db.close(); resolve(results); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  },

  async exportAllData() {
    const db = await openDB();
    const data = { visits: [], sessions: [], daily: [] };
    const getAll = (storeName) => new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    data.visits = await getAll(STORES.visits);
    data.sessions = await getAll(STORES.sessions);
    data.daily = await getAll(STORES.daily);
    db.close();
    return data;
  },

  async importData(data) {
    const db = await openDB();
    const storeNames = [STORES.visits, STORES.sessions, STORES.daily];
    const tx = db.transaction(storeNames, 'readwrite');
    for (const item of (data.visits || [])) tx.objectStore(STORES.visits).put(item);
    for (const item of (data.sessions || [])) tx.objectStore(STORES.sessions).put(item);
    for (const item of (data.daily || [])) tx.objectStore(STORES.daily).put(item);
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  },

  async clearAllData() {
    const db = await openDB();
    const storeNames = [STORES.visits, STORES.sessions, STORES.daily];
    const tx = db.transaction(storeNames, 'readwrite');
    for (const name of storeNames) tx.objectStore(name).clear();
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  },
};

// ═══════════════════════════════════════
// ── Tracking Logic
// ═══════════════════════════════════════

// ── State ──
let activeTab = null;   // { tabId, url, domain, title, startTime }
let idleState = 'active';

// ── Helpers ──
function extractDomain(url) {
  try {
    if (!url || url.startsWith('chrome://') || url.startsWith('chrome-extension://') ||
        url.startsWith('about:') || url.startsWith('edge://') || url.startsWith('brave://')) {
      return null;
    }
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function getToday() {
  return new Date().toISOString().split('T')[0];
}

function getHour() {
  return new Date().getHours();
}

// ── Core Tracking ──
async function endCurrentSession() {
  if (!activeTab || !activeTab.domain) {
    console.log('[BrowseTracker] No active session to end.');
    return;
  }

  // Use a local copy of activeTab to prevent race conditions if activeTab becomes null during await
  const sessionTab = { ...activeTab };
  
  // IMMEDIATELY clear activeTab to prevent concurrent calls from processing the same session
  activeTab = null;

  const now = Date.now();
  const duration = Math.round((now - sessionTab.startTime) / 1000); // seconds

  if (duration < 1) {
    console.log(`[BrowseTracker] Skipping sub-second visit: ${sessionTab.domain}`);
    return;
  }

  console.log(`[BrowseTracker] ⏹ Ending session: ${sessionTab.domain} (${duration}s)`);

  try {
    // Record the visit
    await BrowseDB.addVisit({
      url: sessionTab.url,
      domain: sessionTab.domain,
      title: sessionTab.title || sessionTab.domain,
      timestamp: sessionTab.startTime,
      date: getToday(),
      hour: getHour(),
      duration,
    });

    // Record the session
    await BrowseDB.addSession({
      domain: sessionTab.domain,
      startTime: sessionTab.startTime,
      endTime: now,
      duration,
      date: getToday(),
    });

    // Update daily aggregate
    await BrowseDB.updateDailyStats(sessionTab.domain, duration, getToday());
  } catch (err) {
    console.error('[BrowseTracker] Failed to save session:', err);
  }
}

async function startNewSession(tabId, url, title) {
  const domain = extractDomain(url);
  if (!domain) {
    console.log(`[BrowseTracker] Skipping non-trackable URL: ${url}`);
    activeTab = null;
    return;
  }

  activeTab = {
    tabId,
    url,
    domain,
    title: title || domain,
    startTime: Date.now(),
  };
  console.log(`[BrowseTracker] ▶ Tracking: ${domain} (tab ${tabId}) — "${title || domain}"`);
}

async function handleTabChange(tabId) {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab || !tab.url) {
      console.log(`[BrowseTracker] Tab ${tabId} has no URL, ignoring.`);
      return;
    }
    console.log(`[BrowseTracker] Tab changed → ${tab.url}`);

    // End previous session
    await endCurrentSession();

    // Start new one
    await startNewSession(tabId, tab.url, tab.title);
  } catch (err) {
    // Tab may have been closed
    console.warn('[BrowseTracker] Tab not found:', err.message);
  }
}

// ── Event Listeners ──

// Tab activated (user switches tabs)
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  await handleTabChange(activeInfo.tabId);
});

// Tab updated (navigation within the same tab)
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && activeTab && activeTab.tabId === tabId) {
    await endCurrentSession();
    await startNewSession(tabId, tab.url, tab.title);
  }
});

// Window focus changed
chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    // Browser lost focus
    await endCurrentSession();
  } else {
    // Browser regained focus – find the active tab
    try {
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      if (tab) {
        await endCurrentSession();
        await startNewSession(tab.id, tab.url, tab.title);
      }
    } catch (err) {
      console.warn('[BrowseTracker] Focus change error:', err.message);
    }
  }
});

// Idle detection (pause tracking when user is idle)
chrome.idle.setDetectionInterval(300); // 5 minutes

async function isActiveTabAudible() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab && tab.audible;
  } catch {
    return false;
  }
}

chrome.idle.onStateChanged.addListener(async (state) => {
  idleState = state;
  if (state === 'idle' || state === 'locked') {
    // Don't pause if the active tab is playing audio/video (e.g. YouTube, Spotify, etc.)
    const audible = await isActiveTabAudible();
    if (!audible) {
      await endCurrentSession();
    }
  } else if (state === 'active') {
    // Resume tracking if we paused
    if (!activeTab) {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab) {
          await startNewSession(tab.id, tab.url, tab.title);
        }
      } catch (err) {
        console.warn('[BrowseTracker] Resume error:', err.message);
      }
    }
  }
});

// ── Message Handler (for popup/dashboard communication) ──
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message.action) {
        case 'getTodayStats':
          const todayStats = await BrowseDB.getTodayStats();
          sendResponse({ success: true, data: todayStats });
          break;

        case 'getDailyStats':
          const dailyStats = await BrowseDB.getDailyStatsByRange(message.startDate, message.endDate);
          sendResponse({ success: true, data: dailyStats });
          break;

        case 'getVisits':
          const visits = await BrowseDB.getVisitsByDateRange(message.startDate, message.endDate);
          sendResponse({ success: true, data: visits });
          break;

        case 'getAllStats':
          const allStats = await BrowseDB.getAllDailyStats();
          sendResponse({ success: true, data: allStats });
          break;

        case 'exportData':
          const exported = await BrowseDB.exportAllData();
          sendResponse({ success: true, data: exported });
          break;

        case 'importData':
          await BrowseDB.importData(message.data);
          sendResponse({ success: true });
          break;

        case 'clearData':
          await BrowseDB.clearAllData();
          sendResponse({ success: true });
          break;

        case 'getActiveSession':
          sendResponse({
            success: true,
            data: activeTab ? {
              domain: activeTab.domain,
              title: activeTab.title,
              elapsed: Math.round((Date.now() - activeTab.startTime) / 1000),
            } : null,
          });
          break;

        default:
          sendResponse({ success: false, error: 'Unknown action' });
      }
    } catch (err) {
      console.error('[BrowseTracker] Message handler error:', err);
      sendResponse({ success: false, error: err.message });
    }
  })();
  return true; // keep the message channel open for async response
});

// ── Periodic save via alarms (safety net) ──
chrome.alarms.create('periodicSave', { periodInMinutes: 2 });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'periodicSave' && activeTab && activeTab.domain) {
    const now = Date.now();
    const duration = Math.round((now - activeTab.startTime) / 1000);

    if (duration >= 5) {
      try {
        await BrowseDB.addVisit({
          url: activeTab.url,
          domain: activeTab.domain,
          title: activeTab.title || activeTab.domain,
          timestamp: activeTab.startTime,
          date: getToday(),
          hour: getHour(),
          duration,
        });

        await BrowseDB.updateDailyStats(activeTab.domain, duration, getToday());

        // Reset the timer so we don't double-count
        activeTab.startTime = now;
      } catch (err) {
        console.error('[BrowseTracker] Periodic save error:', err);
      }
    }
  }
});

console.log('[BrowseTracker] Background service worker started.');
