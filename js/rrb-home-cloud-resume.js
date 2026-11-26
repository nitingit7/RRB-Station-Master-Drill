/** Make original Resume button reflect unfinished attempts restored after page load. */
(function () {
  'use strict';
  const button = document.getElementById('resume-drill');
  if (!button || typeof Storage === 'undefined') return;
  const atStart = Storage.loadActiveAttempt();
  let wired = !!(atStart && !atStart.submitted); // original rrb-home.js already wired it
  function update() {
    const active = Storage.loadActiveAttempt();
    const available = !!(active && !active.submitted);
    button.hidden = !available;
    if (available && !wired) {
      button.addEventListener('click', () => { location.href = 'exam.html'; });
      wired = true;
    }
  }
  window.addEventListener('rrbsm:unfinished-updated', update);
  update();
})();
