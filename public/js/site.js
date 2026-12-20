// Small progressive enhancements. The site works fully without this file.
(function () {
  var d = document, root = d.documentElement;

  // Compact header after the first scroll.
  var onScroll = function () { root.classList.toggle('scrolled', window.scrollY > 24); };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Reveal blocks as they enter the viewport.
  var items = d.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window && items.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    items.forEach(function (el, i) {
      // Stagger siblings that enter together (cards in a grid row).
      var sibs = el.parentNode ? Array.prototype.indexOf.call(el.parentNode.children, el) : 0;
      el.style.transitionDelay = Math.min(sibs % 4, 3) * 90 + 'ms';
      io.observe(el);
    });
  } else {
    items.forEach(function (el) { el.classList.add('in'); });
  }

  // Gallery speed: keep a steady pace whatever the number of photos.

  // Tap a photo on the plant page to view it full screen (desktop). Esc, the close button or a click closes it.
  d.addEventListener('click', function (e) {
    var t = e.target;
    if (t.matches && t.matches('.gallery img') && window.matchMedia('(min-width:900px)').matches) {
      var opener = d.activeElement;
      var box = d.createElement('div');
      box.className = 'lightbox';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', t.alt || 'Photo');
      var btn = d.createElement('button');
      btn.type = 'button'; btn.className = 'lb-close'; btn.textContent = 'Close';
      var im = d.createElement('img');
      im.src = t.currentSrc || t.src; im.alt = t.alt;
      box.appendChild(btn); box.appendChild(im);
      var close = function () { box.remove(); d.removeEventListener('keydown', key); if (opener && opener.focus) opener.focus(); };
      var key = function (ev) { if (ev.key === 'Escape') close(); if (ev.key === 'Tab') { ev.preventDefault(); btn.focus(); } };
      box.addEventListener('click', close);
      d.addEventListener('keydown', key);
      d.body.appendChild(box);
      btn.focus();
    }
  });

  // Collection strip: previous / next buttons scroll one screen of cards; buttons dim at the ends.
  var mv = d.querySelector('.mq-view');
  if (mv) {
    var btns = d.querySelectorAll('.mq-btn');
    var upd = function () {
      var max = mv.scrollWidth - mv.clientWidth - 2;
      btns.forEach(function (b) { b.disabled = b.dataset.dir === '-1' ? mv.scrollLeft <= 2 : mv.scrollLeft >= max; });
    };
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        mv.scrollBy({ left: +b.dataset.dir * mv.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' });
      });
    });
    mv.addEventListener('scroll', upd, { passive: true });
    window.addEventListener('resize', upd);
    upd();
  }

  // Contact form: ask for a phone number or an email before sending, with a message screen readers announce.
  d.querySelectorAll('form[data-inquiry]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      var err = f.querySelector('.form-err');
      if (!f.phone.value.trim() && !f.email.value.trim()) {
        e.preventDefault();
        err.textContent = 'Please add a phone number or an email so we can reply.';
        err.hidden = false;
        f.phone.setAttribute('aria-invalid', 'true'); f.email.setAttribute('aria-invalid', 'true');
        f.phone.focus();
      } else if (err) { err.hidden = true; f.phone.removeAttribute('aria-invalid'); f.email.removeAttribute('aria-invalid'); }
    });
  });

  // Close the mobile menu when a link in it is tapped.
  var menu = d.querySelector('.nav-mobile');
  if (menu) menu.addEventListener('click', function (e) { if (e.target.tagName === 'A') menu.removeAttribute('open'); });
})();
