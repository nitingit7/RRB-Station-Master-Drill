/** Allows the unmodified result.js to render a specific completed history record.
 * The original result renderer assumes the most recently active submitted exam.
 * A history item need not be the active exam (especially after cloud restore).
 * Read-only overrides apply only on result.html?attempt=..., never to exam.js.
 */
(function () {
  'use strict';
  const id = new URLSearchParams(location.search).get('attempt');
  if (!id || typeof Storage === 'undefined') return;
  const storedActive = Storage.loadActiveAttempt();
  const record = Storage.getAttemptById(id);
  if (!record?.state?.submitted || record.state.attemptId !== id) return;
  const data = record.testData || record.state.testData;
  if (!data?.sections?.length) return;
  Storage.loadActiveAttempt = function () { return record.state; };
  Storage.loadTestData = function () { return data; };
  Storage.loadOriginalTestData = function () { return data; };
  // The original Load Another Test button clears the active attempt before
  // returning Home. For a HISTORICAL result that would erase an unrelated
  // unfinished drill. Keep that drill and return home instead.
  if (storedActive && !storedActive.submitted && storedActive.attemptId !== id) {
    const btn = document.getElementById('btn-new-test');
    if (btn) btn.addEventListener('click', function (event) {
      event.stopImmediatePropagation();
      location.href = 'index.html';
    }, true);
  }
})();
