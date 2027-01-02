// Plant quiz: shows one question at a time. Without this file the quiz is one long form that still works.
(function () {
  var f = document.querySelector('form[data-quiz]'); if (!f) return;
  var steps = [].slice.call(f.querySelectorAll('[data-step]')), at = 0, last = steps.length - 1;
  var count = f.querySelector('[data-quiz-count]'), bar = f.querySelector('[data-quiz-bar]'), back = f.querySelector('[data-quiz-back]');
  var track = function (name, p) { if (window.gtag && window.OCP && OCP.ga) window.gtag('event', name, p || {}); };
  var show = function (i, focus) {
    at = i;
    steps.forEach(function (s, n) { s.hidden = n !== i; });
    count.textContent = i === last ? 'Last step' : 'Question ' + (i + 1) + ' of ' + last;
    bar.firstElementChild.style.width = (i / last) * 100 + '%';
    back.hidden = i === 0;
    if (focus) { var t = steps[i].querySelector('input:checked') || steps[i].querySelector(i === last ? 'h2' : 'input'); if (t) t.focus({ preventScroll: true }); }
    if (focus && f.getBoundingClientRect().top < 0) f.scrollIntoView({ block: 'start' });
  };
  count.hidden = bar.hidden = false;
  f.classList.add('stepped');
  var go = function () { if (at < last) { if (at === 0) track('quiz_start'); show(at + 1, true); if (at === last) track('quiz_complete'); } };
  // A tap or click on an answer moves on. Arrow keys only change the answer; Enter moves on.
  f.addEventListener('click', function (e) {
    if (e.target.name && e.target.type === 'radio' && e.detail > 0) setTimeout(go, 180);
  });
  f.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.type === 'radio') { e.preventDefault(); if (steps[at].querySelector('input:checked')) go(); else e.target.click(); }
  });
  back.querySelector('button').addEventListener('click', function () { if (at > 0) show(at - 1, true); });
  show(0, false);
})();
