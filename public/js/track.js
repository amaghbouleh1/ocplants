// Page events for Google Analytics / Google Ads / Meta Pixel, plus first-touch lead source.
// Safe to load with no tracking configured: every call checks what exists first.
(function () {
  var O = window.OCP || {}, P = window.OCP_PAGE || {};
  var ads = !O.gpc;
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
        if (q.get('fbclid')) cur.click = 'meta-ads';
        localStorage.setItem(KEY, JSON.stringify(cur));
      }
    }
    if (cur) {
      var parts = [];
      if (cur.utm_source) parts.push(cur.utm_source + (cur.utm_medium ? ' / ' + cur.utm_medium : '') + (cur.utm_campaign ? ' / ' + cur.utm_campaign : ''));
      else if (cur.click) parts.push(cur.click);
      else if (cur.ref) parts.push(cur.ref);
      else parts.push('direct');
      if (cur.click && cur.utm_source) parts.push(cur.click);
      parts.push('landed on ' + cur.landing);
      parts.push('first visit ' + new Date(cur.t).toISOString().slice(0, 10));
      document.querySelectorAll('input[name="src"]').forEach(function (i) { i.value = parts.join('; ').slice(0, 300); });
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
      g('event', 'generate_lead', { lead_source: 'contact_form' });
      if (ads && O.aw && O.awLead) g('event', 'conversion', { send_to: O.aw + '/' + O.awLead, value: 1.0, currency: 'USD', transaction_id: 'lead-' + P.lead });
      f('track', 'Lead', {}, { eventID: 'lead-' + P.lead });
    }
  }

  // Taps on text, call and email links.
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="sms:"],a[href^="tel:"],a[href^="mailto:"]');
    if (!a) return;
    var method = a.href.slice(0, 4) === 'sms:' ? 'text' : a.href.slice(0, 4) === 'tel:' ? 'call' : 'email';
    g('event', 'contact', { method: method, page: location.pathname });
    if (ads && O.aw && O.awContact) g('event', 'conversion', { send_to: O.aw + '/' + O.awContact });
    f('track', 'Contact', { content_category: method });
  });
})();
