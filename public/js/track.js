// Page events for Google Analytics / Google Ads / Meta Pixel, plus first-touch lead source.
// Safe to load with no tracking configured: every call checks what exists first.
(function () {
  var O = window.OCP || {}, P = window.OCP_PAGE || {}, firstTouch = '';
  var ads = !O.gpc;

  // Count this page view (real browsers only; skipped for your own visits and automated browsers).
  try {
    if (!O.own && !navigator.webdriver) {
      // First visit ever, or back after 30+ minutes away (used for the owner's phone alert; nothing identifies the visitor).
      var seen = 0, visit = '', ago = '', srcq = '';
      try {
        seen = +localStorage.getItem('ocp_seen') || 0;
        var nowT = Date.now(), gap = nowT - seen;
        if (!seen) visit = 'new';
        else if (gap > 18e5) { visit = 'back'; var mins = Math.round(gap / 6e4); ago = mins < 90 ? mins + ' minutes' : mins < 2880 ? Math.round(mins / 60) + ' hours' : Math.round(mins / 1440) + ' days'; }
        localStorage.setItem('ocp_seen', String(nowT));
        var qs = new URLSearchParams(location.search), rh = document.referrer ? new URL(document.referrer).host : '';
        // Where they came from, in plain words for the phone alert. An ad is known by its own tags (utm_medium=paid);
        // Facebook and Instagram add fbclid to every link, ad or not, so fbclid alone means "a link, not an ad".
        var us = (qs.get('utm_source') || '').toLowerCase(), um = (qs.get('utm_medium') || '').toLowerCase(), uc = qs.get('utm_content') || '', via = (qs.get('via') || '').toLowerCase();
        var ua = navigator.userAgent || '', app = /Instagram/.test(ua) ? 'Instagram' : /FBAN|FBAV|FB_IAB|FB4A|FBIOS/.test(ua) ? 'Facebook' : '';
        var meta = /(^|\.)(facebook|instagram|messenger)\.com$|(^|\.)fb\.me$/.test(rh) ? (/messenger/.test(rh) ? 'Messenger' : /instagram/.test(rh) ? 'Instagram' : 'Facebook') : '';
        var art = function (w) { return (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w; };
        if (via) srcq = via === 'msg' ? 'a link you sent' : 'a link tagged ' + via;
        else if (us && /paid|cpc|ppc|^ads?$/.test(um)) srcq = art(/google/.test(us) ? 'Google' : app || 'Meta') + ' ad' + (uc ? ' (' + uc + ')' : '');
        else if (us) srcq = us + (um ? ' ' + um : '');
        else if (qs.get('gclid') || qs.get('gbraid') || qs.get('wbraid')) srcq = 'a Google ad';
        else if (qs.get('fbclid') || meta || app) srcq = art(meta === 'Messenger' ? 'Messenger' : app || meta || 'Facebook or Instagram') + ' link, not an ad';
        else srcq = rh && rh !== location.host ? rh : '';
        srcq = srcq.slice(0, 60);
        // Remembered for this tab, so a tap on Text three pages later still knows where the visit came from.
        // Moving between our own pages never changes it, and neither does the in-app browser alone (it looks like
        // "Instagram" on every page, which would turn an ad visit into "not an ad").
        var tagged = via || us || meta || qs.get('fbclid') || qs.get('gclid') || qs.get('gbraid') || qs.get('wbraid') || !app;
        if (srcq && rh !== location.host && (tagged || !sessionStorage.getItem('ocp_vsrc'))) sessionStorage.setItem('ocp_vsrc', srcq);
      } catch (e) {}
      var body = JSON.stringify({ p: location.pathname, v: visit, a: ago, s: srcq });
      if (navigator.sendBeacon) navigator.sendBeacon('/t/v', new Blob([body], { type: 'text/plain' }));
      else fetch('/t/v', { method: 'POST', body: body, keepalive: true });
    }
  } catch (e) {}
  // Opened from an outreach email's own link: say so, and say again once the visitor really uses the page (scanners rarely do).
  try {
    if (window.OCP_R && !O.own && !navigator.webdriver) {
      var tell = function (k) {
        var m = JSON.stringify({ r: window.OCP_R, k: k });
        if (!(navigator.sendBeacon && navigator.sendBeacon('/t/o', new Blob([m], { type: 'text/plain' })))) fetch('/t/o', { method: 'POST', body: m, keepalive: true });
      };
      tell('click');
      var acts = ['pointerdown', 'touchmove', 'wheel', 'keydown'], used = function (e) {
        if (!e.isTrusted) return;
        acts.forEach(function (t) { document.removeEventListener(t, used, true); });
        tell('engaged');
      };
      acts.forEach(function (t) { document.addEventListener(t, used, { capture: true, passive: true }); });
    }
  } catch (e) {}
  var g = function () { if (window.gtag && (O.ga || (O.aw && ads))) window.gtag.apply(null, arguments); };
  var f = function () { if (window.fbq && O.px && ads) window.fbq.apply(null, arguments); };

  // First-touch source: where this visitor first came from (kept 90 days), sent with the contact form.
  try {
    var KEY = 'ocp_src', now = Date.now(), cur = JSON.parse(localStorage.getItem(KEY) || 'null');
    var q = new URLSearchParams(location.search), ref = document.referrer && new URL(document.referrer).host;
    var fresh = q.get('utm_source') || q.get('gclid') || q.get('fbclid') || q.get('gbraid') || q.get('wbraid');
    if (!cur || fresh || now - cur.t > 7776e6) {
      if (!cur || fresh || (ref && ref !== location.host)) {
        cur = { t: now, landing: location.pathname, ref: ref && ref !== location.host ? ref : '' };
        ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (k) { if (q.get(k)) cur[k] = q.get(k).slice(0, 80); });
        if (q.get('gclid') || q.get('gbraid') || q.get('wbraid')) cur.click = 'google-ads';
        if (q.get('fbclid')) cur.click = /paid|cpc|ppc/.test((q.get('utm_medium') || '').toLowerCase()) ? 'meta-ads' : 'facebook-or-instagram-link';
        localStorage.setItem(KEY, JSON.stringify(cur));
      }
    }
    if (cur) {
      var parts = [];
      if (cur.utm_source) parts.push(cur.utm_source + (cur.utm_medium ? ' / ' + cur.utm_medium : '') + (cur.utm_campaign ? ' / ' + cur.utm_campaign + (cur.utm_content ? ' / ' + cur.utm_content : '') : ''));
      else if (cur.click) parts.push(cur.click);
      else if (cur.ref) parts.push(cur.ref);
      else parts.push('direct');
      if (cur.click && cur.utm_source) parts.push(cur.click);
      parts.push('landed on ' + cur.landing);
      parts.push('first visit ' + new Date(cur.t).toISOString().slice(0, 10));
      firstTouch = parts.join('; ').slice(0, 300);
      document.querySelectorAll('input[name="src"]').forEach(function (i) { i.value = firstTouch; });
    }
  } catch (e) {}

  // Enhanced conversions: when someone fills in the contact form, keep a SHA-256 hash of their email
  // and phone for this tab only, so the Lead on the thank-you page can be matched to the ad click.
  // Never sent when the visitor has a privacy signal. Raw values are never stored.
  var hash = function (v) {
    if (!window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.resolve('');
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  };
  if (ads && (O.aw || O.px)) {
    document.addEventListener('change', function (e) {
      var el = e.target; if (!el || !el.form || !el.name) return;
      var v = (el.value || '').trim().toLowerCase(), k;
      if (el.name === 'email' && /@/.test(v)) { k = 'em'; }
      else if (el.name === 'phone') { v = v.replace(/\D/g, ''); if (v.length === 10) v = '1' + v; if (v.length !== 11) return; k = 'ph'; }
      else return;
      var save = function (key, val) { hash(val).then(function (h) { if (!h) return; try { var u = JSON.parse(sessionStorage.getItem('ocp_ud') || '{}'); u[key] = h; sessionStorage.setItem('ocp_ud', JSON.stringify(u)); } catch (x) {} }); };
      save(k, v);
      if (k === 'ph') save('gph', '+' + v); // Google wants E.164 (+1...), Meta wants digits only
    });
  }

  // One real inquiry = one Contact event for Meta: the first tap on Text, Call or Email, or a sent form, per person per 24 hours.
  // Meta's campaigns optimise for Contact, so repeat taps and automated clicks must not reach it. A form also sends Lead.
  // Meta makes its own server copy of every event ("Conversions API with Meta" in Events Manager) and pairs the two by eventID.
  var inquiry = function (how) {
    if (!ads || !O.px || O.bot || navigator.webdriver) return;
    try {
      var last = +localStorage.getItem('ocp_inq') || 0;
      if (Date.now() - last < 864e5) return;
      localStorage.setItem('ocp_inq', String(Date.now()));
    } catch (e) {}
    f('track', 'Contact', { content_category: how }, { eventID: 'contact-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10) });
  };

  // Clicked through: the visitor opened a second page of the site. Once per visit (browser tab).
  try {
    var inner = document.referrer && new URL(document.referrer).host === location.host && new URL(document.referrer).pathname !== location.pathname;
    if (inner && !O.bot && !navigator.webdriver && !sessionStorage.getItem('ocp_ct')) {
      sessionStorage.setItem('ocp_ct', '1');
      f('trackCustom', 'ClickedThrough', {}, { eventID: 'through-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10) });
    }
  } catch (e) {}

  // Plant page view.
  if (P.view_item) {
    var it = P.view_item;
    g('event', 'view_item', { currency: 'USD', value: it.price || 0, items: [{ item_id: it.id, item_name: it.name, item_category: 'Plants', price: it.price || 0 }] });
    f('track', 'ViewContent', { content_ids: [it.id], content_type: 'product', content_name: it.name, value: it.price || 0, currency: 'USD' });
  }

  // Contact form sent (fires once per inquiry, even if the page is reloaded).
  if (P.lead) {
    var lk = 'ocp_lead_' + P.lead;
    try { if (sessionStorage.getItem(lk)) P.lead = 0; else sessionStorage.setItem(lk, '1'); } catch (e) {}
    if (P.lead) {
      var ud = {}; try { ud = JSON.parse(sessionStorage.getItem('ocp_ud') || '{}'); sessionStorage.removeItem('ocp_ud'); } catch (e) {}
      if (ads && (ud.em || ud.ph)) {
        var gu = {}; if (ud.em) gu.sha256_email_address = ud.em; if (ud.gph) gu.sha256_phone_number = ud.gph;
        if (window.gtag && O.aw) window.gtag('set', 'user_data', gu);
        var fu = {}; if (ud.em) fu.em = ud.em; if (ud.ph) fu.ph = ud.ph;
        if (window.fbq && O.px) window.fbq('init', O.px, fu);
      }
      g('event', 'generate_lead', { lead_source: P.form || 'contact_form' });
      if (ads && O.aw && O.awLead) g('event', 'conversion', { send_to: O.aw + '/' + O.awLead, value: 1.0, currency: 'USD', transaction_id: 'lead-' + P.lead });
      f('track', 'Lead', {}, { eventID: 'lead-' + P.lead });
      inquiry('form');
    }
  }

  // Tells the site about a tap (counted, and sent as a phone alert). Also used by site.js (delivery estimate) and ar.js (room preview).
  var sendTap = window.OCPTap = function (method, zip, auto) {
    try {
      if (O.own || navigator.webdriver) return;
      var vs = ''; try { vs = sessionStorage.getItem('ocp_vsrc') || ''; } catch (y) {}
      var tb = JSON.stringify({ p: location.pathname, m: method, s: vs, f: firstTouch, z: zip, x: auto ? 1 : 0 });
      // sendBeacon returns false when the browser would not queue it; then send it the ordinary way.
      if (!(navigator.sendBeacon && navigator.sendBeacon('/t/c', new Blob([tb], { type: 'text/plain' })))) fetch('/t/c', { method: 'POST', body: tb, keepalive: true });
    } catch (x) {}
  };

  // Taps on text, call and email links.
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="sms:"],a[href^="tel:"],a[href^="mailto:"]');
    if (!a) return;
    var method = a.href.slice(0, 4) === 'sms:' ? 'text' : a.href.slice(0, 4) === 'tel:' ? 'call' : 'email';
    // A click made by a script (isTrusted false) is not a person: it is logged as a likely bot and never reaches Meta.
    sendTap(method, undefined, !e.isTrusted);
    g('event', 'contact', { method: method, page: location.pathname });
    if (ads && O.aw && O.awContact) g('event', 'conversion', { send_to: O.aw + '/' + O.awContact });
    if (e.isTrusted) inquiry(method);
  });
})();
