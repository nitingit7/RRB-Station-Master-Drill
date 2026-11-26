/** Sign-in gate for the original RRB pages. Does not change exam controllers.
 * IMPORTANT: A static website gate protects the interface, not the publicly
 * downloadable question files. Server-side asset protection requires a backend.
 */
(function () {
  'use strict';
  const BASE = 'https://api.rrbsm.practiceking.in';
  const SESSION = 'rrbsm_pb_account_session_v1';
  const REMEMBER = 'rrbsm_pb_account_remember_v1';
  const root = document.documentElement;
  root.classList.add('rrb-auth-pending');
  function read(store, key) {
    try { return JSON.parse(store.getItem(key) || 'null'); } catch (_) { return null; }
  }
  function candidate() {
    const temporary = read(sessionStorage, SESSION);
    if (temporary?.token && /^[a-z0-9]{15}$/.test(temporary?.user?.id || '')) return { data: temporary, store: sessionStorage, key: SESSION };
    const saved = read(localStorage, REMEMBER);
    if (saved?.token && /^[a-z0-9]{15}$/.test(saved?.user?.id || '')) return { data: saved, store: localStorage, key: REMEMBER };
    return null;
  }
  function destination() {
    const file = location.pathname.split('/').pop() || 'index.html';
    const next = file + location.search + location.hash;
    return 'cloud-account.html?next=' + encodeURIComponent(next);
  }
  function reject() {
    location.replace(destination());
  }
  const session = candidate();
  if (!session) { reject(); return; }
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 15000);
  fetch(BASE + '/api/collections/users/auth-refresh', {
    method: 'POST',
    headers: { Authorization: session.data.token, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: '{}', cache: 'no-store', signal: abort.signal,
  }).then(async response => {
    if (!response.ok) { const err = Error('Session not authorized'); err.unauthorized = response.status === 401 || response.status === 403; throw err; }
    const data = await response.json();
    if (!data.token || data.record?.id !== session.data.user.id) throw Error('Account changed');
    session.store.setItem(session.key, JSON.stringify({
      token: data.token,
      user: { id: data.record.id, email: data.record.email || session.data.user.email },
    }));
    root.classList.remove('rrb-auth-pending');
    root.classList.add('rrb-auth-ready');
  }).catch(err => {
    // Invalid tokens must lead to a real sign-in screen; never erase attempts.
    if (err?.unauthorized) {
      try { sessionStorage.removeItem(SESSION); localStorage.removeItem(REMEMBER); } catch (_) { /* no-op */ }
    }
    // Fail closed when verification or the network is unavailable.
    reject();
  }).finally(() => clearTimeout(timeout));
  window.addEventListener('storage', event => {
    if ((event.key === REMEMBER || event.key === SESSION) && !candidate()) reject();
  });
})();
