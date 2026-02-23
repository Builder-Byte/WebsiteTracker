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
// ── Tracking Logic (Multi-Tab Aware)
// ═══════════════════════════════════════

// ── State ──
// Tracks MULTIPLE tabs simultaneously: the focused tab AND any audible background tabs.
// This ensures media-playing tabs (Udemy, YouTube, etc.) keep accumulating time even
// when the user switches to another app (e.g., VS Code) or another browser tab.
const trackedTabs = new Map(); // tabId -> { tabId, url, domain, title, startTime, isActive, isAudible }
let idleState = 'active';
let browserFocused = true;
let lastActiveTabInfo = null; // Remembers the last active tab so the popup always has something to show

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

/**
 * Save accumulated time for a tracked tab and remove it from tracking.
 */
async function saveAndStopTracking(tabId, reason = 'switch') {
  const tracked = trackedTabs.get(tabId);
  if (!tracked || !tracked.domain) {
    trackedTabs.delete(tabId);
    return;
  }

  // Copy data and remove from map BEFORE any async work to prevent races
  const session = { ...tracked };
  trackedTabs.delete(tabId);

  const now = Date.now();
  const duration = Math.round((now - session.startTime) / 1000);

  if (duration < 1) {
    console.log(`[BrowseTracker] Skipping sub-second visit: ${session.domain}`);
    return;
  }

  console.log(`[BrowseTracker] ⏹ Ending: ${session.domain} (${duration}s, reason: ${reason})`);

  try {
    await BrowseDB.addVisit({
      url: session.url,
      domain: session.domain,
      title: session.title || session.domain,
      timestamp: session.startTime,
      date: getToday(),
      hour: getHour(),
      duration,
    });

    await BrowseDB.addSession({
      domain: session.domain,
      startTime: session.startTime,
      endTime: now,
      duration,
      date: getToday(),
    });

    await BrowseDB.updateDailyStats(session.domain, duration, getToday());
  } catch (err) {
    console.error('[BrowseTracker] Failed to save session:', err);
  }
}

/**
 * Start tracking a tab. If already tracked on the same domain, just update flags.
 */
function startTracking(tabId, url, title, isActive, isAudible) {
  const domain = extractDomain(url);
  if (!domain) {
    console.log(`[BrowseTracker] Skipping non-trackable URL: ${url}`);
    return;
  }

  const existing = trackedTabs.get(tabId);
  if (existing && existing.domain === domain) {
    // Same domain — just update flags, keep accumulating time
    existing.isActive = isActive;
    existing.isAudible = isAudible;
    existing.title = title || existing.title;
    existing.url = url;
    return;
  }

  // If tab was tracking a different domain, save that session first
  if (existing) {
    // Fire-and-forget: save old domain session then start new one
    saveAndStopTracking(tabId, 'navigation');
  }

  const entry = {
    tabId,
    url,
    domain,
    title: title || domain,
    startTime: Date.now(),
    isActive,
    isAudible,
  };
  trackedTabs.set(tabId, entry);

  // Remember the last actively-focused tab for popup fallback
  if (isActive) {
    lastActiveTabInfo = { tabId, url, domain, title: title || domain };
  }
  console.log(`[BrowseTracker] ▶ Tracking: ${domain} (tab ${tabId}, active=${isActive}, audible=${isAudible})`);
}

/**
 * Mark all currently-active tabs as inactive.
 * Tabs that are still audible keep tracking; non-audible ones get saved & stopped.
 */
async function deactivateAllTabs() {
  const promises = [];
  for (const [tabId, tracked] of trackedTabs) {
    if (tracked.isActive) {
      tracked.isActive = false;
      if (!tracked.isAudible) {
        promises.push(saveAndStopTracking(tabId, 'deactivated'));
      }
    }
  }
  await Promise.all(promises);
}

// ── Event Listeners ──

// Tab activated (user switches tabs within a window)
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    // Deactivate all previously-active tabs (audible ones keep tracking)
    await deactivateAllTabs();

    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (!tab || !tab.url) return;

    startTracking(tab.id, tab.url, tab.title, true, !!tab.audible);
  } catch (err) {
    console.warn('[BrowseTracker] Tab activation error:', err.message);
  }
});

// Tab updated (navigation, title change, or audible state change)
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  // ── Handle navigation in a tracked tab ──
  if (changeInfo.status === 'complete') {
    const tracked = trackedTabs.get(tabId);
    if (tracked) {
      const newDomain = extractDomain(tab.url);
      if (tracked.domain !== newDomain) {
        // Domain changed — save old session, start new one
        const wasActive = tracked.isActive;
        const wasAudible = tracked.isAudible;
        await saveAndStopTracking(tabId, 'navigation');
        if (newDomain && (wasActive || wasAudible)) {
          startTracking(tabId, tab.url, tab.title, wasActive, !!tab.audible);
        }
      } else {
        // Same domain — update URL / title
        tracked.url = tab.url;
        tracked.title = tab.title || tracked.title;
      }
    }
  }

  // ── Handle audible state changes (KEY for background media tracking) ──
  if ('audible' in changeInfo) {
    const tracked = trackedTabs.get(tabId);

    if (changeInfo.audible) {
      // Tab started playing audio
      if (tracked) {
        tracked.isAudible = true;
        console.log(`[BrowseTracker] 🔊 Tab became audible: ${tracked.domain}`);
      } else {
        // Not currently tracked — start tracking this audible background tab
        try {
          const audibleTab = await chrome.tabs.get(tabId);
          if (audibleTab && audibleTab.url && extractDomain(audibleTab.url)) {
            startTracking(tabId, audibleTab.url, audibleTab.title, false, true);
            console.log(`[BrowseTracker] 🔊 Started tracking audible background tab: ${extractDomain(audibleTab.url)}`);
          }
        } catch (err) {
          console.warn('[BrowseTracker] Could not get audible tab:', err.message);
        }
      }
    } else {
      // Tab stopped playing audio
      if (tracked) {
        tracked.isAudible = false;
        console.log(`[BrowseTracker] 🔇 Tab stopped audio: ${tracked.domain}`);
        // If it's not the active tab either, stop tracking entirely
        if (!tracked.isActive) {
          await saveAndStopTracking(tabId, 'audio-ended');
        }
      }
    }
  }
});

// Tab closed — save any tracked session
chrome.tabs.onRemoved.addListener(async (tabId) => {
  if (trackedTabs.has(tabId)) {
    await saveAndStopTracking(tabId, 'tab-closed');
  }
});

// Window focus changed
chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    // Browser lost focus (e.g. user switched to VS Code)
    // Only stop non-audible tabs — audible tabs keep tracking!
    browserFocused = false;
    await deactivateAllTabs();
    console.log('[BrowseTracker] Browser lost focus. Audible tabs continue tracking.');
  } else {
    // Browser regained focus — activate the focused tab
    browserFocused = true;
    try {
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      if (tab && tab.url) {
        // Deactivate other active-flagged tabs first
        for (const [id, tracked] of trackedTabs) {
          if (tracked.isActive && id !== tab.id) {
            tracked.isActive = false;
            if (!tracked.isAudible) {
              await saveAndStopTracking(id, 'window-switch');
            }
          }
        }
        startTracking(tab.id, tab.url, tab.title, true, !!tab.audible);
      }
    } catch (err) {
      console.warn('[BrowseTracker] Focus change error:', err.message);
    }
  }
});

// Idle detection — shorter interval (2 min) for better accuracy
chrome.idle.setDetectionInterval(120);

chrome.idle.onStateChanged.addListener(async (state) => {
  idleState = state;
  if (state === 'idle' || state === 'locked') {
    // End all NON-audible sessions; audible tabs (videos/music) keep tracking
    const promises = [];
    for (const [tabId, tracked] of trackedTabs) {
      if (!tracked.isAudible) {
        promises.push(saveAndStopTracking(tabId, `idle-${state}`));
      }
    }
    await Promise.all(promises);
    console.log(`[BrowseTracker] User ${state}. Audible tabs continue.`);
  } else if (state === 'active') {
    // Resume tracking the active tab
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.url) {
        const existing = trackedTabs.get(tab.id);
        if (!existing || !existing.isActive) {
          startTracking(tab.id, tab.url, tab.title, true, !!tab.audible);
        }
      }
    } catch (err) {
      console.warn('[BrowseTracker] Resume error:', err.message);
    }
  }
});

// ── Message Handler (for popup/dashboard communication) ──
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message.action) {
        case 'getTodayStats': {
          const todayStats = await BrowseDB.getTodayStats();
          // Include currently-accumulating time from all tracked tabs
          for (const [, tracked] of trackedTabs) {
            if (tracked.domain) {
              const elapsed = Math.round((Date.now() - tracked.startTime) / 1000);
              if (!todayStats.domains[tracked.domain]) {
                todayStats.domains[tracked.domain] = { visits: 0, totalTime: 0 };
              }
              todayStats.domains[tracked.domain].totalTime += elapsed;
              todayStats.totalTime += elapsed;
            }
          }
          sendResponse({ success: true, data: todayStats });
          break;
        }

        case 'getDailyStats': {
          const dailyStats = await BrowseDB.getDailyStatsByRange(message.startDate, message.endDate);
          sendResponse({ success: true, data: dailyStats });
          break;
        }

        case 'getVisits': {
          const visits = await BrowseDB.getVisitsByDateRange(message.startDate, message.endDate);
          sendResponse({ success: true, data: visits });
          break;
        }

        case 'getAllStats': {
          const allStats = await BrowseDB.getAllDailyStats();
          sendResponse({ success: true, data: allStats });
          break;
        }

        case 'exportData': {
          const exported = await BrowseDB.exportAllData();
          sendResponse({ success: true, data: exported });
          break;
        }

        case 'importData':
          await BrowseDB.importData(message.data);
          sendResponse({ success: true });
          break;

        case 'clearData':
          await BrowseDB.clearAllData();
          sendResponse({ success: true });
          break;

        case 'getActiveSession': {
          // Return the primary active tab AND any background audible tabs
          let primarySession = null;
          const backgroundSessions = [];

          for (const [, tracked] of trackedTabs) {
            const elapsed = Math.round((Date.now() - tracked.startTime) / 1000);
            const info = {
              domain: tracked.domain,
              title: tracked.title,
              elapsed,
              isActive: tracked.isActive,
              isAudible: tracked.isAudible,
            };
            if (tracked.isActive) {
              primarySession = info;
            } else {
              backgroundSessions.push(info);
            }
          }

          // Fallback: if no active session found (e.g. service worker restarted,
          // or popup click briefly deactivated everything), query the real active tab
          if (!primarySession) {
            try {
              const [realTab] = await chrome.tabs.query({ active: true, currentWindow: true });
              if (realTab && realTab.url) {
                const domain = extractDomain(realTab.url);
                if (domain) {
                  // Re-start tracking this tab so future queries are instant
                  startTracking(realTab.id, realTab.url, realTab.title, true, !!realTab.audible);
                  const tracked = trackedTabs.get(realTab.id);
                  primarySession = {
                    domain,
                    title: realTab.title || domain,
                    elapsed: tracked ? Math.round((Date.now() - tracked.startTime) / 1000) : 0,
                    isActive: true,
                    isAudible: !!realTab.audible,
                  };
                }
              }
            } catch (e) {
              // If we still can't find one, use lastActiveTabInfo as a last resort
              if (lastActiveTabInfo) {
                primarySession = {
                  domain: lastActiveTabInfo.domain,
                  title: lastActiveTabInfo.title,
                  elapsed: 0,
                  isActive: false,
                  isAudible: false,
                };
              }
            }
          }

          sendResponse({
            success: true,
            data: primarySession,
            backgroundSessions,
          });
          break;
        }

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

// ── Periodic save via alarms (safety net — saves ALL tracked tabs) ──
chrome.alarms.create('periodicSave', { periodInMinutes: 1 });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== 'periodicSave') return;

  const now = Date.now();
  const tabIds = [...trackedTabs.keys()]; // snapshot to avoid mutation issues

  for (const tabId of tabIds) {
    const tracked = trackedTabs.get(tabId);
    if (!tracked || !tracked.domain) continue;

    const duration = Math.round((now - tracked.startTime) / 1000);
    if (duration < 5) continue;

    try {
      // Verify the tab still exists
      try {
        await chrome.tabs.get(tabId);
      } catch {
        console.log(`[BrowseTracker] Tab ${tabId} no longer exists, cleaning up.`);
        await saveAndStopTracking(tabId, 'tab-gone');
        continue;
      }

      await BrowseDB.addVisit({
        url: tracked.url,
        domain: tracked.domain,
        title: tracked.title || tracked.domain,
        timestamp: tracked.startTime,
        date: getToday(),
        hour: getHour(),
        duration,
      });

      await BrowseDB.updateDailyStats(tracked.domain, duration, getToday());

      // Reset the timer so we don't double-count
      tracked.startTime = now;
    } catch (err) {
      console.error(`[BrowseTracker] Periodic save error for ${tracked.domain}:`, err);
    }
  }
});

// ── Startup: begin tracking current active tab + any already-audible tabs ──
(async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url) {
      startTracking(tab.id, tab.url, tab.title, true, !!tab.audible);
    }

    // Also pick up any currently audible background tabs
    const audibleTabs = await chrome.tabs.query({ audible: true });
    for (const aTab of audibleTabs) {
      if (aTab.id !== (tab && tab.id) && aTab.url) {
        startTracking(aTab.id, aTab.url, aTab.title, false, true);
      }
    }
  } catch (err) {
    console.warn('[BrowseTracker] Startup error:', err.message);
  }
})();

console.log('[BrowseTracker] Background service worker started.');
