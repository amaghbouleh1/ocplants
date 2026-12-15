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
  var track = d.querySelector('.mq-track');
  if (track) track.style.setProperty('--mq-dur', Math.max(40, track.children.length * 4.5) + 's');

  // Tap a photo on the plant page to view it full screen (desktop).
  d.addEventListener('click', function (e) {
    var t = e.target;
    if (t.matches && t.matches('.gallery img') && window.matchMedia('(min-width:900px)').matches) {
      var box = d.createElement('div');
      box.className = 'lightbox';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-label', 'Photo');
      var im = d.createElement('img');
      im.src = t.currentSrc || t.src; im.alt = t.alt;
      box.appendChild(im);
      var close = function () { box.remove(); d.removeEventListener('keydown', esc); };
      var esc = function (ev) { if (ev.key === 'Escape') close(); };
      box.addEventListener('click', close);
      d.addEventListener('keydown', esc);
      d.body.appendChild(box);
    }
  });

  // Close the mobile menu when a link in it is tapped.
  var menu = d.querySelector('.nav-mobile');
  if (menu) menu.addEventListener('click', function (e) { if (e.target.tagName === 'A') menu.removeAttribute('open'); });
})();
