// Client estimate page: numbers show a plant card, pictures open full screen inside the page (never in a new tab).
(() => {
  const items = JSON.parse(document.getElementById('e-items').textContent), $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const button = (cls, label, text, fn) => { const b = make('button', cls, text); b.type = 'button'; b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; };
  let card, from;
  function hide() { if (!card) return; card.remove(); card = null; $$('.e-pt.on').forEach((p) => p.classList.remove('on')); }
  function show(no, host, el) {
    const i = items[no]; if (!i) return; hide(); from = el;
    card = make('div', 'e-peek'); card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', i.name);
    if (i.photo) { const im = make('img'); im.src = i.photo; im.alt = ''; card.append(im); } else card.append(make('span', 'e-pin', no));
    const t = make('div'); t.append(make('strong', '', i.name)); if (i.detail) t.append(make('p', '', i.detail)); if (i.placement) t.append(make('p', '', `${i.room}: ${i.placement}`)); t.append(make('b', '', i.price));
    const go = make('a', '', 'See it in the list'); go.href = '#i-' + no; go.addEventListener('click', (e) => { e.preventDefault(); hide(); shut(() => jump(no)); }); t.append(go);
    card.append(t, button('e-close', 'Close', '×', () => { hide(); from?.focus({ preventScroll: true }); })); host.append(card);
    $$(`.e-pt[data-no="${CSS.escape(no)}"]`).forEach((p) => p.classList.add('on'));
  }
  function jump(no) { const li = document.getElementById('i-' + no); if (!li) return; li.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); li.classList.add('e-hit'); setTimeout(() => li.classList.remove('e-hit'), 2200); }

  // ---------- full-screen picture ----------
  const frames = $$('.e-frame'), dlg = make('dialog', 'e-view'), stage = make('div', 'e-stage'), pic = make('div', 'e-frame'), im = make('img'), cap = make('p'), count = make('span');
  let at = 0, z = 1, after = null;
  const bar = make('div', 'e-vbar'), top = make('div', 'e-vtop');
  top.append(cap, button('e-close', 'Close picture', '×', () => shut()));
  bar.append(button('', 'Previous picture', '‹', () => open(at - 1)), button('', 'Zoom out', '−', () => zoom(z / 1.6)), count, button('', 'Zoom in', '+', () => zoom(z * 1.6)), button('', 'Next picture', '›', () => open(at + 1)));
  pic.append(im); stage.append(pic); dlg.append(top, stage, bar); document.body.append(dlg);
  const fit = () => { const r = +pic.style.getPropertyValue('--r') || 1.33; return Math.min(stage.clientWidth, stage.clientHeight * r); };
  function zoom(n, cx = stage.clientWidth / 2, cy = stage.clientHeight / 2) {
    n = Math.min(6, Math.max(1, n)); const b = pic.getBoundingClientRect(), s = stage.getBoundingClientRect(), fx = (cx + s.left - b.left) / b.width, fy = (cy + s.top - b.top) / b.height;
    z = n; pic.style.width = fit() * z + 'px'; const a = pic.getBoundingClientRect(); stage.scrollLeft += a.left + fx * a.width - (cx + s.left); stage.scrollTop += a.top + fy * a.height - (cy + s.top);
  }
  function open(n) {
    hide(); at = (n + frames.length) % frames.length; const f = frames[at];
    pic.style.setProperty('--r', f.style.getPropertyValue('--r')); im.src = f.dataset.src; im.alt = f.dataset.cap; cap.textContent = f.dataset.cap; count.textContent = `${at + 1} / ${frames.length}`;
    $$('.e-pt', pic).forEach((p) => p.remove()); $$('.e-pt', f).forEach((p) => pic.append(p.cloneNode(true)));
    if (!dlg.open) { dlg.showModal(); document.documentElement.classList.add('e-lock'); history.pushState({ pic: 1 }, ''); }
    z = 1; pic.style.width = fit() + 'px'; stage.scrollTo(0, 0);
  }
  // The phone's Back button closes the picture instead of leaving the estimate.
  function shut(then) { if (!dlg.open) return then && then(); after = then; history.back(); }
  function closed() { hide(); dlg.close(); document.documentElement.classList.remove('e-lock'); const f = after; after = null; if (f) f(); }
  addEventListener('popstate', () => { if (dlg.open) closed(); });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); card ? hide() : shut(); });
  addEventListener('resize', () => { if (dlg.open) pic.style.width = fit() * z + 'px'; });
  let pinch = null, last = 0;
  const gap = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  stage.addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = { d: gap(e.touches), z }; }, { passive: true });
  stage.addEventListener('touchmove', (e) => { if (!pinch || e.touches.length !== 2) return; e.preventDefault(); const s = stage.getBoundingClientRect(); zoom((pinch.z * gap(e.touches)) / pinch.d, (e.touches[0].clientX + e.touches[1].clientX) / 2 - s.left, (e.touches[0].clientY + e.touches[1].clientY) / 2 - s.top); }, { passive: false });
  stage.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = null; });
  stage.addEventListener('click', (e) => { if (e.target.closest('.e-pt')) return; if (card) { hide(); last = 0; return; } const now = Date.now(); if (now - last < 320) { const s = stage.getBoundingClientRect(); zoom(z > 1.1 ? 1 : 2.6, e.clientX - s.left, e.clientY - s.top); last = 0; } else last = now; });
  let drag = null; // mouse: drag to move around a zoomed picture
  stage.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && z > 1 && !e.target.closest('.e-pt')) { drag = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop }; stage.setPointerCapture(e.pointerId); } });
  stage.addEventListener('pointermove', (e) => { if (drag) { stage.scrollLeft = drag.l - e.clientX + drag.x; stage.scrollTop = drag.t - e.clientY + drag.y; } });
  stage.addEventListener('pointerup', () => { drag = null; }); im.draggable = false;

  document.addEventListener('click', (e) => {
    const pin = e.target.closest('.e-pt'); if (pin) { e.preventDefault(); return pin.classList.contains('on') && card ? hide() : show(pin.dataset.no, pin.closest('dialog') || document.body, pin); }
    const row = e.target.closest('.e-legend a'); if (row) { e.preventDefault(); return show(row.dataset.no, document.body, row); }
    const pict = e.target.closest('.e-zoom'); if (pict) { e.preventDefault(); return open(frames.indexOf(pict.parentElement)); }
    if (card && !dlg.open && !e.target.closest('.e-peek')) hide();
  });
  document.addEventListener('keydown', (e) => { if (dlg.open) { if (e.key === 'ArrowRight') open(at + 1); if (e.key === 'ArrowLeft') open(at - 1); } else if (e.key === 'Escape') hide(); });
  const foot = $('.e-bar'), end = $('#approve'); // the bottom bar steps aside once the approval form is on screen
  if (foot && end && 'IntersectionObserver' in window) new IntersectionObserver(([x]) => foot.classList.toggle('off', x.isIntersecting || x.boundingClientRect.top < 0)).observe(end);
})();
