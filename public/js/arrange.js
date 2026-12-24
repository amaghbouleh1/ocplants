(() => {
  const list = document.getElementById('order'), save = document.getElementById('order-save'), live = document.getElementById('order-live');
  if (!list) return;
  const home = +list.dataset.home, rows = () => [...list.children], ids = () => rows().map((r) => +r.dataset.id);
  let saved = ids().join();
  const dirty = () => ids().join() !== saved;

  function refresh() {
    const r = rows();
    r.forEach((li, i) => {
      li.querySelector('.o-num').textContent = i + 1;
      li.classList.toggle('o-last-home', home > 0 && i === home - 1 && r.length > home);
      li.querySelector('[data-move=top]').disabled = li.querySelector('[data-move=up]').disabled = i === 0;
      li.querySelector('[data-move=down]').disabled = i === r.length - 1;
    });
    save.disabled = !dirty(); save.textContent = dirty() ? 'Save order' : 'No changes yet';
  }

  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-move]'); if (!b) return;
    const li = b.closest('li'), m = b.dataset.move;
    if (m === 'top') list.prepend(li);
    if (m === 'up' && li.previousElementSibling) li.previousElementSibling.before(li);
    if (m === 'down' && li.nextElementSibling) li.nextElementSibling.after(li);
    refresh();
    (b.disabled ? li.querySelector('button:not(:disabled)') : b)?.focus({ preventScroll: true });
    li.scrollIntoView({ block: 'nearest' });
    live.textContent = `${li.querySelector('strong').textContent}: position ${rows().indexOf(li) + 1} of ${rows().length}`;
  });

  // Drag by the handle (mouse, touch or pen). The row follows the pointer; the page scrolls near the edges.
  let drag = null;
  function place() {
    const { li, y, grab } = drag;
    li.style.transform = '';
    for (let n = 0; n < 200; n++) {
      const top = y - grab, box = li.getBoundingClientRect(), prev = li.previousElementSibling, next = li.nextElementSibling;
      const pb = prev && prev.getBoundingClientRect(), nb = next && next.getBoundingClientRect();
      if (pb && top < pb.top + pb.height / 2) prev.before(li);
      else if (nb && top + box.height > nb.top + nb.height / 2) next.after(li);
      else break;
    }
    li.style.transform = `translateY(${y - grab - li.getBoundingClientRect().top}px)`;
  }
  function tick() {
    if (!drag) return;
    const edge = 90, bottom = innerHeight - 90, before = scrollY;
    const v = drag.y < edge ? drag.y - edge : drag.y > bottom ? drag.y - bottom : 0;
    if (v) scrollBy({ top: v / 5, behavior: 'instant' });
    if (scrollY !== before || drag.moved) { place(); drag.moved = false; }
    requestAnimationFrame(tick);
  }
  list.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.o-grip'); if (!g || e.button || drag) return;
    e.preventDefault();
    const li = g.closest('li');
    drag = { li, id: e.pointerId, y: e.clientY, grab: e.clientY - li.getBoundingClientRect().top, moved: false };
    li.classList.add('o-drag');
    requestAnimationFrame(tick);
  });
  addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.id) { drag.y = e.clientY; drag.moved = true; } });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) place();
    drag.li.classList.remove('o-drag'); drag.li.style.transform = ''; drag = null; refresh();
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);

  save.addEventListener('click', async () => {
    const now = ids(); save.disabled = true; save.textContent = 'Saving…';
    try {
      const r = await fetch('/admin/arrange', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: list.dataset.status, ids: now }) });
      if (!r.ok || r.redirected || !(await r.json()).ok) throw new Error();
      saved = now.join(); refresh();
      if (!dirty()) save.textContent = 'Saved. The site updates within a minute.';
    } catch { save.disabled = false; save.textContent = 'Could not save. Tap to try again'; }
  });
  addEventListener('beforeunload', (e) => { if (dirty()) e.preventDefault(); });
  refresh();
})();
