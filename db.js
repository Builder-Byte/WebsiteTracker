/**
 * BrowseTracker - IndexedDB Storage Layer
 * Provides long-term persistent storage for browsing data.
 */

const DB_NAME = 'BrowseTrackerDB';
const DB_VERSION = 1;

const STORES = {
  visits: 'visits',       // individual page visits
  sessions: 'sessions',   // browsing sessions per domain
  daily: 'daily_stats',   // aggregated daily stats
};

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      // Store individual visits: { id, url, domain, title, timestamp, duration }
      if (!db.objectStoreNames.contains(STORES.visits)) {
        const visitStore = db.createObjectStore(STORES.visits, { keyPath: 'id', autoIncrement: true });
        visitStore.createIndex('domain', 'domain', { unique: false });
        visitStore.createIndex('timestamp', 'timestamp', { unique: false });
        visitStore.createIndex('date', 'date', { unique: false });
      }

      // Store sessions: { id, domain, startTime, endTime, duration }
      if (!db.objectStoreNames.contains(STORES.sessions)) {
        const sessionStore = db.createObjectStore(STORES.sessions, { keyPath: 'id', autoIncrement: true });
        sessionStore.createIndex('domain', 'domain', { unique: false });
        sessionStore.createIndex('date', 'date', { unique: false });
      }

      // Aggregated daily stats: { date, domains: { domain: { visits, totalTime } } }
      if (!db.objectStoreNames.contains(STORES.daily)) {
        const dailyStore = db.createObjectStore(STORES.daily, { keyPath: 'date' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function addVisit(visitData) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.visits, 'readwrite');
    const store = tx.objectStore(STORES.visits);
    const request = store.add(visitData);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

async function addSession(sessionData) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.sessions, 'readwrite');
    const store = tx.objectStore(STORES.sessions);
    const request = store.add(sessionData);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

async function updateDailyStats(domain, duration, date) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.daily, 'readwrite');
    const store = tx.objectStore(STORES.daily);
    const getReq = store.get(date);

    getReq.onsuccess = () => {
      let record = getReq.result || { date, domains: {}, totalTime: 0, totalVisits: 0 };
      if (!record.domains[domain]) {
        record.domains[domain] = { visits: 0, totalTime: 0 };
      }
      record.domains[domain].visits += 1;
      record.domains[domain].totalTime += duration;
      record.totalTime += duration;
      record.totalVisits += 1;
      store.put(record);
    };

    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function getVisitsByDateRange(startDate, endDate) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.visits, 'readonly');
    const store = tx.objectStore(STORES.visits);
    const index = store.index('date');
    const range = IDBKeyRange.bound(startDate, endDate);
    const results = [];

    index.openCursor(range).onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        results.push(cursor.value);
        cursor.continue();
      }
    };

    tx.oncomplete = () => { db.close(); resolve(results); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function getDailyStatsByRange(startDate, endDate) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.daily, 'readonly');
    const store = tx.objectStore(STORES.daily);
    const range = IDBKeyRange.bound(startDate, endDate);
    const results = [];

    store.openCursor(range).onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        results.push(cursor.value);
        cursor.continue();
      }
    };

    tx.oncomplete = () => { db.close(); resolve(results); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function getTodayStats() {
  const today = new Date().toISOString().split('T')[0];
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.daily, 'readonly');
    const store = tx.objectStore(STORES.daily);
    const request = store.get(today);
    request.onsuccess = () => resolve(request.result || { date: today, domains: {}, totalTime: 0, totalVisits: 0 });
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

async function getAllDailyStats() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.daily, 'readonly');
    const store = tx.objectStore(STORES.daily);
    const results = [];

    store.openCursor().onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        results.push(cursor.value);
        cursor.continue();
      }
    };

    tx.oncomplete = () => { db.close(); resolve(results); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function exportAllData() {
  const db = await openDB();
  const data = { visits: [], sessions: [], daily: [] };

  const getAll = (storeName) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  data.visits = await getAll(STORES.visits);
  data.sessions = await getAll(STORES.sessions);
  data.daily = await getAll(STORES.daily);
  db.close();
  return data;
}

async function importData(data) {
  const db = await openDB();
  const storeNames = [STORES.visits, STORES.sessions, STORES.daily];
  const tx = db.transaction(storeNames, 'readwrite');

  for (const item of (data.visits || [])) {
    tx.objectStore(STORES.visits).put(item);
  }
  for (const item of (data.sessions || [])) {
    tx.objectStore(STORES.sessions).put(item);
  }
  for (const item of (data.daily || [])) {
    tx.objectStore(STORES.daily).put(item);
  }

  return new Promise((resolve, reject) => {
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function clearAllData() {
  const db = await openDB();
  const storeNames = [STORES.visits, STORES.sessions, STORES.daily];
  const tx = db.transaction(storeNames, 'readwrite');
  for (const name of storeNames) {
    tx.objectStore(name).clear();
  }
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

// Export for use in modules
if (typeof globalThis !== 'undefined') {
  globalThis.BrowseDB = {
    openDB,
    addVisit,
    addSession,
    updateDailyStats,
    getVisitsByDateRange,
    getDailyStatsByRange,
    getTodayStats,
    getAllDailyStats,
    exportAllData,
    importData,
    clearAllData,
  };
}
