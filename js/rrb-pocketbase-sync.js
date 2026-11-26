/**
 * RRB PocketBase sync adapter — additive by design.
 *
 * DO NOT replace exam.js, state.js, timer.js, storage.js, security.js,
 * renderer.js, or result.js with a cloud controller.
 * This file only mirrors the original Storage layer after the original code runs.
 * Local exam behavior is authoritative for the preview (including -1/3 marking).
 * The new PocketBase collection is user-private; it is not server-graded.
 */
(function () {
  'use strict';

  const BASE = 'https://api.rrbsm.practiceking.in';
  const COLLECTION = 'rrbsm_client_attempts';
  const AUTH_SESSION = 'rrbsm_pb_account_session_v1';
  const AUTH_PERSIST = 'rrbsm_pb_account_remember_v1';
  const PENDING_PREFIX = 'rrbsm_pb_outbox_v1_';
  const OWNER_MAP_KEY = 'rrbsm_pb_local_attempt_owners_v1';
  const ACTIVE_META_PREFIX = 'rrbsm_pb_active_sync_state_v4_';
  const AUTO_CHECK_MS = 30000;
  const MIN_AUTO_RECHECK_MS = 5000;
  const MAX_SNAPSHOT_BYTES = 10 * 1024 * 1024;
  const API_TIMEOUT_MS = 20000;
  const IN_EXAM = /(?:^|\/)exam\.html$/.test(location.pathname) && new URLSearchParams(location.search).get('mode') !== 'analyse';
  const IN_HOME = /(?:^|\/)(?:index\.html)?$/.test(location.pathname);
  const IN_RESULT = /(?:^|\/)result\.html$/.test(location.pathname);
  const COMPARE = new URLSearchParams(location.search).has('compare');
  let suppression = false;
  let flushTimer = null;
  let busy = null;
  let lastIssue = '';
  let reconciliation = null;
  let lastReconciled = 0;
  let lastReconciledUser = '';
  let scheduledAuto = null;
  let autoCheckTimer = null;
  let activeReconciliation = null;

  function safeGet(store, key) { try { return store.getItem(key) || ''; } catch (_) { return ''; } }
  function safeSet(store, key, value) { try { store.setItem(key, value); return true; } catch (_) { return false; } }
  function safeRemove(store, key) { try { store.removeItem(key); } catch (_) { /* no-op */ } }
  function parse(raw, fallback) { try { return JSON.parse(raw); } catch (_) { return fallback; } }
  function validAuth(auth) { return !!(auth && typeof auth.token === 'string' && auth.token && auth.user && /^[a-z0-9]{15}$/.test(auth.user.id || '')); }
  function auth() {
    const temporary = parse(safeGet(sessionStorage, AUTH_SESSION), null);
    if (validAuth(temporary)) return temporary;
    const remembered = parse(safeGet(localStorage, AUTH_PERSIST), null);
    return validAuth(remembered) ? remembered : null;
  }
  function owners() {
    const data = parse(safeGet(localStorage, OWNER_MAP_KEY), {});
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  }
  function isForCurrentUser(attemptId) {
    const stored = owners()[attemptId];
    return !stored || stored === currentUser()?.id;
  }
  function claim(attemptId, ownerId) {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(attemptId || '') || !ownerId) return false;
    const map = owners();
    if (map[attemptId] && map[attemptId] !== ownerId) return false;
    if (map[attemptId] === ownerId) return true;
    map[attemptId] = ownerId;
    return safeSet(localStorage, OWNER_MAP_KEY, JSON.stringify(map));
  }
  function notifyHistory() {
    try { window.dispatchEvent(new CustomEvent('rrbsm:history-updated')); } catch (_) { /* no-op */ }
  }
  function notifyUnfinished() {
    try { window.dispatchEvent(new CustomEvent('rrbsm:unfinished-updated')); } catch (_) { /* no-op */ }
  }
  // Metadata is separate from the original saved exam state: none of the original
  // question status, timer, or result objects are modified for cloud sync.
  function activeMeta() {
    const id = currentUser()?.id;
    const map = parse(id ? safeGet(localStorage, ACTIVE_META_PREFIX + id) : '{}', {});
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  }
  function updateActiveMeta(id, patch) {
    if (!currentUser() || !id) return;
    const map = activeMeta();
    map[id] = { ...(map[id] || {}), ...patch };
    safeSet(localStorage, ACTIVE_META_PREFIX + currentUser().id, JSON.stringify(map));
  }
  function touchActive(id) { updateActiveMeta(id, { localWrite: Date.now() }); }

  function saveAuth(value, remember) {
    safeRemove(sessionStorage, AUTH_SESSION);
    safeRemove(localStorage, AUTH_PERSIST);
    safeSet(remember ? localStorage : sessionStorage, remember ? AUTH_PERSIST : AUTH_SESSION, JSON.stringify(value));
  }
  function logout() { safeRemove(sessionStorage, AUTH_SESSION); safeRemove(localStorage, AUTH_PERSIST); lastReconciled = 0; lastReconciledUser = ''; signal(); }
  function currentUser() { return auth()?.user || null; }
  function pendingKey() { const id = currentUser()?.id; return id ? PENDING_PREFIX + id : ''; }
  function pending() {
    const key = pendingKey();
    const p = parse(key ? safeGet(localStorage, key) : '{}', {});
    return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  }
  function setPending(next) {
    const key = pendingKey();
    if (!key || !safeSet(localStorage, key, JSON.stringify(next))) {
      lastIssue = 'Browser storage could not hold the cloud sync queue. Export a local backup.';
      return false;
    }
    return true;
  }
  function signal() {
    try { window.dispatchEvent(new CustomEvent('rrbsm:cloud-sync')); } catch (_) { /* no-op */ }
  }
  function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

  async function request(method, path, body, requireAuth = true) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (requireAuth) {
      const a = auth();
      if (!a) throw Error('Sign in on the Cloud Sync page first.');
      headers.Authorization = a.token;
    }
    const ctl = new AbortController();
    const timeout = setTimeout(() => ctl.abort(), API_TIMEOUT_MS);
    let response;
    try {
      response = await fetch(BASE + path, {
        method, headers, cache: 'no-store', signal: ctl.signal,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch (err) {
      throw Error(err && err.name === 'AbortError' ? 'PocketBase request timed out.' : 'Cannot connect to PocketBase. Check your API address, connection and CORS settings.');
    } finally { clearTimeout(timeout); }
    let data = {};
    try { data = await response.json(); } catch (_) { /* response without JSON */ }
    if (!response.ok) {
      const detail = typeof data.message === 'string' ? data.message : 'Request failed';
      const message = response.status === 404 && path.includes('/collections/' + COLLECTION + '/')
        ? 'The private sync collection is not installed on PocketBase yet. See POCKETBASE_SETUP.md.'
        : response.status === 401 ? 'PocketBase authentication expired or failed. Sign in again.'
        : `PocketBase HTTP ${response.status}: ${detail}`;
      const error = Error(message); error.status = response.status; error.details = data;
      throw error;
    }
    return data;
  }
  async function login(identity, password, remember) {
    if (!identity || !password) throw Error('Email and password are required.');
    const data = await request('POST', '/api/collections/users/auth-with-password', { identity, password }, false);
    if (!data.token || !data.record?.id) throw Error('PocketBase returned an incomplete login response.');
    const record = data.record;
    const a = { token: data.token, user: { id: record.id, email: record.email || identity } };
    saveAuth(a, !!remember);
    signal();
    scheduleAuto(0, true);
    return a.user;
  }
  async function refreshAuth() {
    const a = auth();
    if (!a) return null;
    const data = await request('POST', '/api/collections/users/auth-refresh', {});
    if (!data.token || !data.record?.id || data.record.id !== a.user.id) throw Error('Your sign-in session could not be verified.');
    const remember = !!safeGet(localStorage, AUTH_PERSIST);
    saveAuth({ token: data.token, user: { id: data.record.id, email: data.record.email || a.user.email } }, remember);
    return currentUser();
  }

  // Only the record id is queued synchronously on every original Storage write.
  // The large snapshot is captured immediately before an asynchronous upload.
  function enqueue(attemptId, kind) {
    if (suppression || COMPARE || !currentUser() || typeof attemptId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(attemptId) || !isForCurrentUser(attemptId)) return false;
    if (!claim(attemptId, currentUser().id)) return false;
    const p = pending();
    if (p[attemptId]?.kind === 'completed' && kind !== 'completed') return true;
    p[attemptId] = { kind, when: Date.now() };
    if (setPending(p)) { signal(); scheduleFlush(kind === 'completed' ? 100 : 2500); return true; }
    return false;
  }
  function scheduleFlush(ms) {
    if (flushTimer !== null) clearTimeout(flushTimer);
    flushTimer = setTimeout(() => { flushTimer = null; flush().catch(err => { lastIssue = err.message; signal(); }); }, ms);
  }
  function getCompleted(id) { return typeof Storage !== 'undefined' ? Storage.getAttemptById(id) : null; }
  function makeSnapshot(id, kind) {
    if (typeof Storage === 'undefined') return null;
    const record = getCompleted(id);
    if (record) {
      // Keep exact exam and analysis data without duplicating the testData tree.
      const clean = JSON.parse(JSON.stringify(record));
      if (clean.state?.testData && clean.testData) delete clean.testData;
      return { version: 1, kind: 'completed', attemptId: id, record: clean };
    }
    if (kind === 'completed') return null; // Do not downgrade a completed attempt.
    const state = Storage.loadActiveAttempt();
    if (!state || state.attemptId !== id || state.submitted) return null;
    return { version: 1, kind: 'active', attemptId: id, state };
  }
  async function listRaw(params) {
    const query = new URLSearchParams(params).toString();
    return request('GET', '/api/collections/' + COLLECTION + '/records?' + query);
  }
  function quoteFilter(str) { return '"' + String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }
  async function findRemote(id) {
    const filter = 'attempt_key = ' + quoteFilter(id);
    let result;
    try {
      result = await listRaw({ page:'1', perPage:'1', fields:'id,attempt_key,kind,updated', filter });
    } catch (err) {
      if (err.status !== 400) throw err;
      // Retain compatibility with the simpler query known to work on v3.
      result = await listRaw({ page:'1', perPage:'1', fields:'id,attempt_key,kind', filter });
    }
    const record = (result.items || [])[0] || null;
    if (record && !record.updated) return readOne(record.id);
    return record;
  }
  async function upload(id, kind) {
    const user = currentUser();
    if (!user) throw Error('Not signed in.');
    if (!isForCurrentUser(id)) return 'older';
    const snapshot = makeSnapshot(id, kind);
    if (!snapshot) return 'missing';
    const json = JSON.stringify(snapshot);
    if (new Blob([json]).size > MAX_SNAPSHOT_BYTES) throw Error('An attempt exceeds the sync limit (10 MB). It remains saved locally; export a backup.');
    const remote = await findRemote(id);
    if (currentUser()?.id !== user.id) throw Error('Account changed; upload cancelled to protect attempt ownership.');
    if (remote?.kind === 'completed' && snapshot.kind === 'active') return 'older';
    if (remote && snapshot.kind === 'active') {
      const meta = activeMeta()[id];
      if (!meta?.cloudUpdated || Date.parse(remote.updated || 0) > Date.parse(meta.cloudUpdated || 0)) {
        throw Error('Unfinished drill changed on another browser. Your local answers were kept; open Cloud Sync to resolve the conflict before uploading.');
      }
    }
    // Keep a local write-revision so incoming cloud changes never overwrite
    // answers edited here while an upload was still in flight.
    const localWriteAtStart = activeMeta()[id]?.localWrite || 0;
    const payload = { kind: snapshot.kind, snapshot };
    let written = null;
    if (remote) {
      written = await request('PATCH', '/api/collections/' + COLLECTION + '/records/' + encodeURIComponent(remote.id), payload);
    } else {
      try {
        written = await request('POST', '/api/collections/' + COLLECTION + '/records', { owner: user.id, attempt_key: id, ...payload });
      } catch (err) {
        if (err.status !== 400) throw err;
        // Could be a concurrent create: retry only if the record now exists.
        const concurrent = await findRemote(id);
        if (!concurrent) throw err;
        if (concurrent.kind !== 'completed' || snapshot.kind === 'completed') {
          written = await request('PATCH', '/api/collections/' + COLLECTION + '/records/' + encodeURIComponent(concurrent.id), payload);
        }
      }
    }
    if (snapshot.kind === 'active' && written?.updated) {
      updateActiveMeta(id, { cloudUpdated: written.updated, syncedWrite: localWriteAtStart });
    }
    return 'uploaded';
  }
  async function flush() {
    if (busy) return busy;
    if (!currentUser() || typeof Storage === 'undefined') return { uploaded: 0, pending: Object.keys(pending()).length };
    const userId = currentUser().id;
    busy = (async () => {
      let uploaded = 0;
      const list = Object.entries(pending());
      for (const [id, entry] of list) {
        if (currentUser()?.id !== userId) break;
        try {
          const outcome = await upload(id, entry.kind);
          // Only clear if not modified during the network request.
          const next = pending();
          if (next[id]?.when === entry.when && next[id]?.kind === entry.kind) { delete next[id]; setPending(next); }
          if (outcome === 'uploaded') uploaded++;
          lastIssue = '';
        } catch (err) {
          lastIssue = err.message;
          signal();
          // Stop early on network/permission errors; records remain queued.
          throw err;
        }
      }
      signal();
      return { uploaded, pending: Object.keys(pending()).length };
    })();
    try { return await busy; } finally { busy = null; }
  }
  async function readOne(id) {
    // PocketBase's record-detail route is supported independently of its list filters.
    // Request the whole record: the older v2 fields selector caused 400 on some servers.
    try {
      return await request('GET', '/api/collections/' + COLLECTION + '/records/' + encodeURIComponent(id));
    } catch (err) {
      if (err.status !== 400) throw err;
      // Query-only fallback for reverse proxies/API versions that reject record-detail reads.
      const res = await listRaw({ page:'1', perPage:'1', filter:'id = ' + quoteFilter(id) });
      if (res.items?.length) return res.items[0];
      throw err;
    }
  }
  async function listMetas(kind) {
    const metas = [];
    let page = 1;
    while (true) {
      // Counts already work on the user's real PocketBase; use that exact, simple
      // list/filter/fields pattern, with no sort= parameter and small page sizes.
      const q = { page: String(page), perPage: '20', fields: 'id,attempt_key,kind' };
      if (kind) q.filter = 'kind = ' + quoteFilter(kind);
      let response;
      try {
        response = await listRaw(q);
      } catch (err) {
        if (err.status !== 400) throw err;
        // A few custom PocketBase builds reject multiple fields in the selector.
        // Retry without fields so a single list-parameter mismatch cannot block sync.
        const fallback = { page: String(page), perPage: '10' };
        if (kind) fallback.filter = 'kind = ' + quoteFilter(kind);
        response = await listRaw(fallback);
      }
      if (!Array.isArray(response.items)) throw Error('Unexpected PocketBase collection response.');
      metas.push(...response.items);
      if (page >= (response.totalPages || 1)) break;
      if (page >= 200) throw Error('Cloud history exceeds the 200-page safety limit.');
      page++;
    }
    return metas;
  }
  async function readAll(kind) {
    const metas = await listMetas(kind);
    const items = [];
    for (const meta of metas) {
      if (meta?.snapshot) items.push(meta);
      else if (meta?.id) items.push(await readOne(meta.id));
      else throw Error('PocketBase returned a record without an ID.');
    }
    return items;
  }
  function validCompleted(item) {
    const snap = item?.snapshot;
    const record = snap?.record;
    const testData = record?.testData || record?.state?.testData;
    return item?.kind === 'completed' && snap?.kind === 'completed'
      && typeof item.attempt_key === 'string' && snap?.attemptId === item.attempt_key
      && record?.attemptId === item.attempt_key && !!record?.state?.submitted
      && /rrb/i.test(testData?.meta?.examName || record?.examName || '');
  }
  async function importCompleted(metas, expectedUserId = currentUser()?.id) {
    if (!expectedUserId) throw Error('Sign in before importing attempts.');
    if (typeof Storage === 'undefined') throw Error('Original Storage module is unavailable.');
    const existing = new Set(Storage.loadAttempts().map(a => a.attemptId));
    let imported = 0, skipped = 0;
    suppression = true;
    try {
      for (const meta of metas) {
        if (currentUser()?.id !== expectedUserId) throw Error('Student account changed during synchronization; retry with the current account.');
        if (!meta?.attempt_key || !meta?.id) { skipped++; continue; }
        // Existing local attempt is never overwritten, preserving reattempts and
        // anything not yet uploaded from this browser.
        if (existing.has(meta.attempt_key)) {
          claim(meta.attempt_key, currentUser()?.id);
          continue;
        }
        const item = meta.snapshot ? meta : await readOne(meta.id);
        if (currentUser()?.id !== expectedUserId) throw Error('Student account changed during synchronization; import cancelled.');
        if (!validCompleted(item)) { skipped++; continue; }
        const rec = JSON.parse(JSON.stringify(item.snapshot.record));
        if (!rec.testData) rec.testData = rec.state?.testData;
        Storage.saveCompletedAttempt(rec);
        if (!Storage.getAttemptById(rec.attemptId)) throw Error('Browser storage is full; cloud history cannot be stored. Export a local backup and free space.');
        claim(rec.attemptId, currentUser()?.id);
        existing.add(rec.attemptId);
        imported++;
      }
    } finally {
      suppression = false;
      if (imported) notifyHistory();
    }
    signal();
    return { imported, skipped, total: metas.length };
  }
  async function downloadCompleted() {
    if (!currentUser()) throw Error('Sign in first.');
    const expectedUserId = currentUser().id;
    return importCompleted(await listMetas('completed'), expectedUserId);
  }
  function validActive(item) {
    const snap = item?.snapshot;
    const state = snap?.state;
    return item?.kind === 'active' && snap?.kind === 'active'
      && typeof item.attempt_key === 'string' && snap?.attemptId === item.attempt_key
      && state?.attemptId === item.attempt_key && state.submitted === false
      && Array.isArray(state.questions) && Array.isArray(state.testData?.sections)
      && state.testData.sections.length > 0;
  }
  function installCloudActive(item) {
    if (!validActive(item)) return false;
    const state = JSON.parse(JSON.stringify(item.snapshot.state));
    suppression = true;
    try {
      Storage.saveTestData(state.testData);
      Storage.saveOriginalTestData(state.testData);
      Storage.saveActiveAttempt(state);
      if (Storage.loadActiveAttempt()?.attemptId !== state.attemptId) {
        throw Error('Not enough browser storage to restore unfinished test.');
      }
      claim(state.attemptId, currentUser().id);
      updateActiveMeta(state.attemptId, {
        cloudUpdated: item.updated || '', localWrite: 0, syncedWrite: 0,
      });
      const queue = pending();
      if (queue[state.attemptId]) { delete queue[state.attemptId]; setPending(queue); }
    } finally { suppression = false; }
    notifyUnfinished();
    signal();
    return true;
  }
  async function latestCloudActive() {
    const metas = await listMetas('active');
    const entries = [];
    for (const meta of metas) {
      const record = meta.snapshot ? meta : await readOne(meta.id);
      if (validActive(record)) entries.push(record);
    }
    entries.sort((a, b) => Date.parse(b.updated || 0) - Date.parse(a.updated || 0));
    return entries[0] || null;
  }
  async function reconcileActive() {
    if (!currentUser() || typeof Storage === 'undefined' || IN_EXAM || IN_RESULT) return { restored:0, conflict:false };
    if (activeReconciliation) return activeReconciliation;
    const userId = currentUser().id;
    activeReconciliation = (async () => {
      const latest = await latestCloudActive();
      if (currentUser()?.id !== userId) return { restored:0, conflict:false };
      const local = Storage.loadActiveAttempt();
      const unfinished = local && !local.submitted ? local : null;
      if (latest && !Storage.getAttemptById(latest.attempt_key)) {
        if (!unfinished) {
          return { restored: installCloudActive(latest) ? 1 : 0, conflict:false };
        }
        if (unfinished.attemptId !== latest.attempt_key) {
          // Different drills: never replace the current browser's unfinished exam.
          return { restored:0, conflict:true };
        }
        let meta = activeMeta()[unfinished.attemptId];
        // Upgrade from the previous staging version: identical snapshots are
        // already synchronized, even if the new revision metadata is missing.
        if (!meta?.cloudUpdated && JSON.stringify(unfinished) === JSON.stringify(latest.snapshot.state)) {
          updateActiveMeta(unfinished.attemptId, {cloudUpdated:latest.updated || '', localWrite:0, syncedWrite:0});
          meta = activeMeta()[unfinished.attemptId];
        }
        const editedLocally = !meta || (meta.localWrite || 0) > (meta.syncedWrite || 0);
        const newerCloud = !meta?.cloudUpdated || Date.parse(latest.updated || 0) > Date.parse(meta.cloudUpdated || 0);
        if (!editedLocally && newerCloud) {
          return { restored: installCloudActive(latest) ? 1 : 0, conflict:false };
        }
        if (editedLocally && newerCloud) {
          lastIssue = 'Both browsers changed the same unfinished drill. Your local answers have been preserved; open Cloud Sync before overwriting either version.';
          signal();
          return { restored:0, conflict:true };
        }
      }
      if (unfinished && isForCurrentUser(unfinished.attemptId)) {
        // Existing active data from an older ZIP still gets backed up.
        if (!latest || latest.attempt_key !== unfinished.attemptId) enqueue(unfinished.attemptId, 'active');
      }
      return { restored:0, conflict:false };
    })();
    try { return await activeReconciliation; }
    finally { activeReconciliation = null; }
  }
  async function reconcileCompleted() {
    if (!currentUser() || typeof Storage === 'undefined') return { imported:0, uploaded:0, pending:0 };
    if (reconciliation) return reconciliation;
    const userId = currentUser().id;
    reconciliation = (async () => {
      // Download first. Never queue/upload historical data until a successful
      // remote read, to avoid replacing a newer cloud record with a stale local copy.
      const metas = await listMetas('completed');
      if (currentUser()?.id !== userId) return { imported:0, uploaded:0, pending:0 };
      const imported = await importCompleted(metas, userId);
      // Read incomplete work before flushing local pending writes, so an older
      // browser can't silently replace a newer cloud snapshot.
      const active = await reconcileActive();
      const remote = new Set(metas.map(x => x.attempt_key));
      let queued = 0;
      for (const record of Storage.loadAttempts()) {
        const id = record?.attemptId;
        if (!id || remote.has(id) || !isForCurrentUser(id)) continue;
        if (enqueue(id, 'completed')) queued++;
      }
      // Never upload stale unfinished answers over newer cloud changes.
      if (active.conflict) {
        return { ...imported, ...active, queued, uploaded:0, pending:Object.keys(pending()).length };
      }
      // Include normal pending changes that were saved before the connection returned.
      const sync = await flush();
      if (currentUser()?.id !== userId) return { imported:imported.imported, uploaded:0, pending:0 };
      lastReconciled = Date.now();
      lastReconciledUser = userId;
      lastIssue = '';
      signal();
      return { ...imported, ...active, queued, ...sync };
    })();
    try { return await reconciliation; }
    catch (err) { lastIssue = err.message || String(err); signal(); throw err; }
    finally { reconciliation = null; }
  }
  function scheduleAuto(delayMs = 0, force = false) {
    if (!currentUser() || COMPARE || IN_EXAM || IN_RESULT || typeof Storage === 'undefined') return;
    if (scheduledAuto !== null) clearTimeout(scheduledAuto);
    scheduledAuto = setTimeout(() => {
      scheduledAuto = null;
      if (!currentUser() || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
      if (!force && currentUser().id === lastReconciledUser && Date.now()-lastReconciled < MIN_AUTO_RECHECK_MS) return;
      reconcileCompleted().catch(err => { lastIssue=err.message || String(err); signal(); });
    }, delayMs);
  }
  async function uploadExistingHistory() {
    if (typeof Storage === 'undefined') throw Error('Original Storage module is unavailable.');
    const records = Storage.loadAttempts().filter(x => x && /^[a-zA-Z0-9_-]{1,128}$/.test(x.attemptId || '') && isForCurrentUser(x.attemptId));
    for (const record of records) enqueue(record.attemptId, 'completed');
    const res = await flush();
    return { queued: records.length, ...res };
  }
  async function getCloudCounts() {
    const completed = await listRaw({page:'1',perPage:'1',fields:'id',filter:'kind = "completed"'});
    const active = await listRaw({page:'1',perPage:'1',fields:'id',filter:'kind = "active"'});
    return { completed: completed.totalItems || 0, active: active.totalItems || 0 };
  }
  async function restoreLatestActive() {
    if (typeof Storage === 'undefined') throw Error('Original Storage module is unavailable.');
    const match = await latestCloudActive();
    if (!match) throw Error('No usable unfinished attempt is stored in this account.');
    const old = Storage.loadActiveAttempt();
    if (old && !old.submitted) {
      const different = old.attemptId !== match.attempt_key;
      const meta = activeMeta()[old.attemptId];
      const localChanges = !meta || (meta.localWrite || 0) > (meta.syncedWrite || 0);
      if (different || localChanges) {
        if (!window.confirm('Restore the cloud unfinished drill? The current browser has unfinished answers. Export a backup first if you need its local version.')) return false;
      }
    }
    return installCloudActive(match);
  }

  // Use the original functions and return values, without rewriting the exam engine.
  if (typeof Storage !== 'undefined' && !COMPARE) {
    const originalCompleted = Storage.saveCompletedAttempt;
    const originalActive = Storage.saveActiveAttempt;
    const originalReattempt = Storage.addReattemptToAttempt;
    Storage.saveCompletedAttempt = function (record) {
      const result = originalCompleted.apply(Storage, arguments);
      if (record?.attemptId && Storage.getAttemptById(record.attemptId)) enqueue(record.attemptId, 'completed');
      return result;
    };
    Storage.saveActiveAttempt = function (state) {
      const result = originalActive.apply(Storage, arguments);
      if (state?.attemptId && !state.submitted && !suppression && currentUser()) {
        touchActive(state.attemptId);
        enqueue(state.attemptId, 'active');
      }
      return result;
    };
    Storage.addReattemptToAttempt = function (id) {
      const result = originalReattempt.apply(Storage, arguments);
      if (result) enqueue(id, 'completed');
      return result;
    };
    // Catch the active / just-completed state created before this adapter was loaded.
    const finished = IN_RESULT ? Storage.loadActiveAttempt() : null;
    if (finished?.submitted && Storage.getAttemptById(finished.attemptId)) enqueue(finished.attemptId, 'completed');
    if (IN_EXAM && !Storage.loadActiveAttempt()?.submitted) {
      const current = Storage.loadActiveAttempt();
      if (current?.attemptId) enqueue(current.attemptId, 'active');
    }
  }
  window.addEventListener('online', () => { scheduleFlush(500); scheduleAuto(800, true); });
  window.addEventListener('focus', () => scheduleAuto(100, true));
  window.addEventListener('pageshow', () => scheduleAuto(100, true));
  window.addEventListener('hashchange', () => scheduleAuto(100, true));
  window.addEventListener('storage', e => {
    if (e.key === AUTH_PERSIST || e.key === 'bmt_attempts') scheduleAuto(200, true);
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') scheduleAuto(200, true);
    });
    // Poll only on visible non-exam pages, so cross-device tests show up even
    // when the browser is left on History / Performance.
    autoCheckTimer = setInterval(() => {
      if (document.visibilityState === 'visible') scheduleAuto(0, false);
    }, AUTO_CHECK_MS);
  }
  if (auth() && !COMPARE) {
    if (IN_EXAM || IN_RESULT) scheduleFlush(400);
    scheduleAuto(700, true);
  }

  window.RRBPocketBaseSync = {
    BASE, COLLECTION, auth, currentUser, login, logout, refreshAuth,
    getCloudCounts, downloadCompleted, reconcileCompleted, reconcileActive, uploadExistingHistory,
    restoreLatestActive, flush, pendingCount: () => Object.keys(pending()).length,
    lastError: () => lastIssue,
    // These are test-only inspection hooks, not part of original exam code.
    _test: { enqueue, makeSnapshot, readAll, listMetas, scheduleAuto, owners, validActive, activeMeta }
  };
})();
