/* Mobile only. The original question, option markup, answers and timers are untouched. */
(function () {
  'use strict';
  const bar = document.getElementById('rrb-question-size-controls');
  if (!bar || !document.body.classList.contains('exam-page')) return;

  const minus = document.getElementById('rrb-question-size-decrease');
  const plus = document.getElementById('rrb-question-size-increase');
  const display = document.getElementById('rrb-question-size-value');
  const storageKey = 'rrb-mobile-question-size-v1';
  const min = 80, max = 160, step = 10;
  const mobile = () => window.matchMedia('(max-width:879px)').matches;
  let scale = 100;
  let imageCache = new WeakMap();
  let scheduled = false;
  try {
    const saved = Number(window.localStorage.getItem(storageKey));
    if (Number.isFinite(saved) && saved >= min && saved <= max && saved % step === 0) scale = saved;
  } catch (_) { /* Private browsing: keep in-memory state. */ }

  function restoreImage(image, record) {
    for (const prop of ['width', 'max-width', 'height']) {
      const saved = record.style[prop];
      if (saved.value) image.style.setProperty(prop, saved.value, saved.priority);
      else image.style.removeProperty(prop);
    }
    image.classList.remove('rrb-question-size-scaled');
  }

  function scaleImages() {
    if (!mobile()) return;
    const content = document.getElementById('quesAnsContent');
    if (!content) return;
    content.querySelectorAll('img').forEach(image => {
      if (!image.complete || (!image.naturalWidth && !image.naturalHeight)) {
        if (image.dataset.rrbSizeWait !== '1') {
          image.dataset.rrbSizeWait = '1';
          image.addEventListener('load', function () {
            delete image.dataset.rrbSizeWait;
            scheduleImages();
          }, { once: true });
        }
        return;
      }
      let record = imageCache.get(image);
      if (!record) {
        const baseWidth = image.getBoundingClientRect().width;
        if (baseWidth < 1) return;
        record = { baseWidth, style: {} };
        for (const prop of ['width', 'max-width', 'height']) {
          record.style[prop] = {
            value: image.style.getPropertyValue(prop),
            priority: image.style.getPropertyPriority(prop)
          };
        }
        imageCache.set(image, record);
      }
      if (scale === 100) restoreImage(image, record);
      else {
        image.classList.add('rrb-question-size-scaled');
        image.style.setProperty('width', (record.baseWidth * scale / 100).toFixed(1) + 'px', 'important');
        image.style.setProperty('max-width', 'none', 'important');
        image.style.setProperty('height', 'auto', 'important');
      }
    });
  }

  function scheduleImages() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () { scheduled = false; scaleImages(); });
  }

  function sync() {
    document.body.style.setProperty('--rrb-mobile-question-scale', (scale / 100).toFixed(1));
    display.value = scale + '%';
    display.textContent = scale + '%';
    minus.disabled = scale <= min;
    plus.disabled = scale >= max;
    scheduleImages();
  }
  function setScale(value) {
    scale = Math.min(max, Math.max(min, value));
    try { window.localStorage.setItem(storageKey, String(scale)); } catch (_) {}
    sync();
  }
  minus.addEventListener('click', () => setScale(scale - step));
  plus.addEventListener('click', () => setScale(scale + step));

  // The existing exam renderer replaces question content when moving between items.
  // Re-apply only to new image elements, without altering answers or state.
  const question = document.getElementById('currentQues');
  if (question && window.MutationObserver) {
    new MutationObserver(mutations => {
      if (mutations.some(m => m.type === 'childList' && (
        m.target.classList && m.target.classList.contains('leftDiv') ||
        Array.from(m.addedNodes).some(node => node.nodeType === 1 &&
          (node.id === 'quesAnsContent' || node.classList && node.classList.contains('leftDiv')))
      ))) scheduleImages();
    }).observe(question, { childList: true, subtree: true });
  }
  window.addEventListener('resize', () => {
    const content = document.getElementById('quesAnsContent');
    if (content) content.querySelectorAll('img').forEach(img => {
      const prior = imageCache.get(img);
      if (prior) restoreImage(img, prior);
    });
    imageCache = new WeakMap();
    scheduleImages();
  });
  sync();
})();
