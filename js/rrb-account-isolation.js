/**
 * RRB v6 account-local storage boundary.
 *
 * Loaded BEFORE the existing classic exam scripts. The global lexical bindings
 * below shadow localStorage and indexedDB for those scripts, not window.* APIs.
 * Only bmt_* local keys are virtualised; PocketBase auth/session/outbox keys
 * remain in the native store. Nothing in the original exam controller changes.
 *
 * This is *local profile isolation*, NOT a security boundary around public
 * static JS or a defence against malicious scripts executing on this origin.
 */
(function () {
  'use strict';
  const raw = window.localStorage;
  const rawIDB = window.indexedDB;
  const SESSION = 'rrbsm_pb_account_session_v1';
  const REMEMBER = 'rrbsm_pb_account_remember_v1';
  const OWNER_MAP = 'rrbsm_pb_local_attempt_owners_v1';
  const PREFIX = 'rrbsm_local_v6_';
  const ID = /^[a-z0-9]{15}$/;

  function parsed(str, fallback) { try { return JSON.parse(str); } catch (_) { return fallback; } }
  function session() {
    const a = parsed(window.sessionStorage.getItem(SESSION), null);
    if (a?.token && ID.test(a?.user?.id || '')) return a;
    const b = parsed(raw.getItem(REMEMBER), null);
    return b?.token && ID.test(b?.user?.id || '') ? b : null;
  }
  function userId() { return session()?.user?.id || ''; }
  function scoped(key, id) { return PREFIX + id + '_' + key; }
  function isPersonal(key) { return typeof key === 'string' && key.startsWith('bmt_'); }
  function isForeignNamespace(key) { return key.startsWith(PREFIX); }
  function failClosed() { throw new Error('Student sign-in is required before saving exam data.'); }
  function ownerMap() {
    const value = parsed(raw.getItem(OWNER_MAP), {});
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }
  // V5's "owner map" was itself filled by auto-sync of shared browser data.
  // It cannot be treated as independent evidence of ownership. Never copy
  // *any* legacy bmt_* data automatically. Verified per-account cloud records
  // will be downloaded by the existing PocketBase sync layer. The original
  // legacy keys are preserved untouched for owner-confirmed manual recovery.
  function keyFor(key) {
    const id = userId();
    if (!id) return null;
    return scoped(key, id);
  }
  const store = {
    getItem(key) {
      key = String(key);
      if (!isPersonal(key)) return raw.getItem(key);
      const name = keyFor(key);
      return name ? raw.getItem(name) : null;
    },
    setItem(key, value) {
      key = String(key);
      if (!isPersonal(key)) { raw.setItem(key, String(value)); return; }
      const name = keyFor(key);
      if (!name) failClosed();
      raw.setItem(name, String(value));
    },
    removeItem(key) {
      key = String(key);
      if (!isPersonal(key)) { raw.removeItem(key); return; }
      const name = keyFor(key);
      if (!name) failClosed();
      raw.removeItem(name);
    },
    clear() {
      // Never erase another student's tests or unrelated PocketBase credentials.
      const id = userId();
      if (!id) failClosed();
      for (const key of rawKeys()) {
        if (key.startsWith(PREFIX + id + '_bmt_')) raw.removeItem(key);
      }
    },
    key(index) { return visibleKeys()[Number(index)] ?? null; },
    get length() { return visibleKeys().length; },
  };
  function rawKeys() {
    const result = [];
    for (let i = 0; i < raw.length; i++) result.push(raw.key(i));
    return result;
  }
  function visibleKeys() {
    const id = userId();
    const result = [];
    for (const rawKey of rawKeys()) {
      if (rawKey.startsWith(PREFIX + id + '_bmt_') && id) {
        result.push(rawKey.slice((PREFIX + id + '_').length));
      } else if (!isPersonal(rawKey) && !isForeignNamespace(rawKey)) {
        result.push(rawKey);
      }
    }
    return result;
  }
  const scopedIDB = {
    open(name, version) {
      const id = userId();
      if (!id) failClosed();
      if (!rawIDB?.open) throw Error('IndexedDB unavailable');
      return rawIDB.open('RRBSM_' + id + '_' + String(name), version);
    },
  };
  // On another tab signing into a different remembered account, refresh views
  // rather than leaving old rendered history on screen. Exam pages remain gated.
  const initiallySignedIn = userId();
  window.addEventListener('storage', event => {
    if (event.key === REMEMBER && userId() !== initiallySignedIn) {
      window.location.reload();
    }
  });
  window.RRBAccountIsolation = {
    store, indexedDB: scopedIDB, userId,
    legacyUnassignedCount() {
      const owners = ownerMap();
      const records = parsed(raw.getItem('bmt_attempts'), []);
      return Array.isArray(records) ? records.filter(r => r?.attemptId && !owners[r.attemptId]).length : 0;
    },
    // The source is intentionally preserved. No automatic assignment to a new user.
    legacyBackupAvailable() { return raw.getItem('bmt_attempts') !== null; },
  };
})();
// Global lexical shadowing applies only to the site's classic scripts.
// Do not use window.localStorage directly for personal attempt data.
const localStorage = window.RRBAccountIsolation.store;
const indexedDB = window.RRBAccountIsolation.indexedDB;
