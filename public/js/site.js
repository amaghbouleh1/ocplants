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


  // "Your privacy choices" on the privacy page: opting out turns off the Google Ads
  // tag and Meta Pixel on this browser (same as a Global Privacy Control signal) and tells them now.
  var setC = function (n, v, age) { d.cookie = n + '=' + v + '; Path=/; Max-Age=' + age + '; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); };
  var optedOut = function () { return /(?:^|;\s*)ocp_ads=0/.test(d.cookie); };
  var showStatus = function () {
    var st = d.querySelector('[data-pc-status]'); if (!st) return;
    var out = optedOut();
    st.textContent = out ? 'You have opted out of ad cookies and sharing in this browser.' : (navigator.globalPrivacyControl === true ? 'Your browser sends Global Privacy Control, so ad cookies are already off.' : 'Ad cookies are on in this browser.');
    d.querySelectorAll('[data-cc="optout"]').forEach(function (b) { if (b.closest('[data-privacy-choices]')) b.hidden = out; });
    d.querySelectorAll('[data-cc="optin"]').forEach(function (b) { b.hidden = !out; });
  };
  d.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-cc]'); if (!b) return;
    var act = b.getAttribute('data-cc'), year = 31536000;
    if (act === 'optout') {
      setC('ocp_ads', '0', year); setC('ocp_cc', '1', year);
      try { if (window.gtag) window.gtag('consent', 'update', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }); } catch (x) {}
      try { if (window.fbq) window.fbq('consent', 'revoke'); } catch (x) {}
      ['_fbp', '_fbc', '_gcl_au', '_gcl_aw'].forEach(function (n) { setC(n, '', 0); d.cookie = n + '=; Path=/; Max-Age=0; Domain=.' + location.hostname.replace(/^www\./, ''); });
    } else if (act === 'optin') {
      setC('ocp_ads', '', 0); setC('ocp_cc', '1', year);
    } else {
      setC('ocp_cc', '1', year);
    }
    var bn = d.querySelector('[data-cc-banner]'); if (bn) bn.remove();
    showStatus();
    if (act === 'optin') location.reload();
  });
  showStatus();

  // Gallery speed: keep a steady pace whatever the number of photos.

  // Tap a photo on the plant page to view it full screen (desktop). Esc, the close button or a click closes it.
  d.addEventListener('click', function (e) {
    var t = e.target;
    if (t.matches && t.matches('.gallery > img') && window.matchMedia('(min-width:900px)').matches) {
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
      if (e.submitter && e.submitter.name === 'skip') return; // the quiz can be finished without contact details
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

  // Plant pages: hide the reserve bar while the main reserve button is on screen.
  var bar = d.querySelector('.pdp-bar'), anchor = d.querySelector('[data-bar-anchor]');
  if (bar && anchor && 'IntersectionObserver' in window) new IntersectionObserver(function (es) {
    bar.classList.toggle('away', es[es.length - 1].isIntersecting);
  }).observe(anchor);

  // Silent clips ([data-video]: homepage hero, the wide film, plant pages). The photo is what loads with the page; a clip is
  // requested only after the page has finished loading and it is near the screen, and never on Save-Data, 2G or reduced-motion.
  // If the browser will not autoplay it (Low Power Mode), the photo simply stays.
  var conn = navigator.connection || {};
  var skip = conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '') || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var startClip = function (box) {
    var v = d.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto'; v.tabIndex = -1;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); v.setAttribute('disablepictureinpicture', '');
    v.addEventListener('playing', function () { box.classList.add('playing'); }, { once: true });
    v.src = box.getAttribute('data-video');
    (box.querySelector('a') || box).appendChild(v);
    var p = v.play(); if (p && p.catch) p.catch(function (e) { if (e && e.name === 'NotAllowedError') v.remove(); });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) {
      if (es[es.length - 1].isIntersecting) { var q = v.play(); if (q && q.catch) q.catch(function () {}); } else v.pause();
    }).observe(box);
  };
  var clips = [].slice.call(d.querySelectorAll('[data-video]'));
  if (clips.length && !skip && 'play' in d.createElement('video') && 'IntersectionObserver' in window) {
    var watchClips = function () {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); startClip(e.target); } });
      }, { rootMargin: '200px' });
      clips.forEach(function (b) { io.observe(b); });
    };
    if (d.readyState === 'complete') setTimeout(watchClips, 400);
    else window.addEventListener('load', function () { setTimeout(watchClips, 400); });
  }

  // Delivery estimate by ZIP code (plant pages and the delivery page). Remembers the ZIP for the next plant.
  [].forEach.call(d.querySelectorAll('form[data-zip-est]'), function (f) {
    var inp = f.querySelector('input[name="zip"]'), out = f.querySelector('[data-zip-out]');
    var told = ''; // one phone alert per ZIP on each page, and none for the remembered ZIP that fills itself in
    var run = function (quiet) {
      var z = (inp.value || '').trim();
      if (!/^\d{5}$/.test(z)) { if (!quiet) out.textContent = 'Enter a 5-digit ZIP code.'; return; }
      if (!quiet && z !== told && window.OCPTap) { told = z; window.OCPTap('delivery', z); }
      fetch('/delivery/estimate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ zip: z }) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          out.textContent = j.text;
          try { localStorage.setItem('ocp_zip', z); } catch (e) {}
          if (!quiet && window.gtag) window.gtag('event', 'delivery_estimate', { in_area: !!j.ok, fee: j.fee || 0 });
        })
        .catch(function () { if (!quiet) f.submit(); });
    };
    f.addEventListener('submit', function (e) { e.preventDefault(); run(false); });
    try { var saved = localStorage.getItem('ocp_zip'); if (saved && !inp.value) { inp.value = saved; run(true); } } catch (e) {}
  });
})();
