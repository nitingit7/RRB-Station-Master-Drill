/** v7 homepage student account dropdown. No changes to exam/storage/sync controllers. */
(function () {
  'use strict';
  const api = window.RRBPocketBaseSync;
  const root = document.getElementById('rrb-account-control');
  const trigger = document.getElementById('rrb-account-trigger');
  const panel = document.getElementById('rrb-account-panel');
  const label = document.getElementById('rrb-account-label');
  const address = document.getElementById('rrb-account-address');
  const avatar = document.getElementById('rrb-account-avatar');
  const signOut = document.getElementById('rrb-header-sign-out');
  if (!api || !root || !trigger || !panel || !label || !address || !avatar || !signOut) return;

  function closeMenu(returnFocus) {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (returnFocus) trigger.focus();
  }
  function updateAccount() {
    const user = api.currentUser();
    if (!user) {
      closeMenu(false);
      root.hidden = true;
      // A signed-out tab must never keep displaying stale personal history.
      if (document.documentElement.classList.contains('rrb-auth-ready')) {
        location.replace('cloud-account.html');
      }
      return;
    }
    const display = String(user.email || user.name || 'Student').trim() || 'Student';
    label.textContent = display;
    address.textContent = display;
    avatar.textContent = display.charAt(0).toUpperCase();
    trigger.title = display;
    trigger.setAttribute('aria-label', 'Student account: ' + display + '. Open account menu');
    root.hidden = false;
  }

  trigger.addEventListener('click', () => {
    const shouldOpen = panel.hidden;
    closeMenu(false);
    if (shouldOpen) {
      panel.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!root.contains(event.target)) closeMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) closeMenu(true);
  });
  signOut.addEventListener('click', () => {
    const unsynced = api.pendingCount();
    if (unsynced && !confirm(`There are ${unsynced} pending cloud upload(s). Sign out anyway? Your local attempts will remain saved for this account and can sync when you sign back in.`)) return;
    // PocketBase auth credentials are removed; account-scoped exam history is NOT erased.
    // The login page is shown instead of leaving an authenticated page behind.
    api.logout();
    closeMenu(false);
    root.hidden = true;
    location.replace('cloud-account.html');
  });
  window.addEventListener('rrbsm:cloud-sync', updateAccount);
  window.addEventListener('focus', updateAccount);
  window.addEventListener('pageshow', updateAccount);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') updateAccount();
  });
  updateAccount();
})();
