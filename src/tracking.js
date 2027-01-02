// Analytics and ad tracking: Google Analytics 4, Google Ads, Meta Pixel and Meta Conversions API.
// Everything is off until the matching ID is set in wrangler.jsonc (or, for the token, a Cloudflare secret).
// Visitors who send a Global Privacy Control signal get analytics only, with ad features off.
import { raw } from 'hono/html';

const ok = (v, re) => (typeof v === 'string' && re.test(v.trim()) ? v.trim() : '');

export function trackingIds(env) {
  return {
    ga: ok(env.GA4_ID, /^G-[A-Z0-9]{4,20}$/),
    aw: ok(env.GOOGLE_ADS_ID, /^AW-\d{6,15}$/),
    awLead: ok(env.GOOGLE_ADS_LEAD_LABEL, /^[\w-]{4,40}$/),
    awContact: ok(env.GOOGLE_ADS_CONTACT_LABEL, /^[\w-]{4,40}$/),
    px: ok(env.META_PIXEL_ID, /^\d{8,20}$/),
  };
}

// Links in outreach emails carry a code (?r=) that says which email they came from (src/outreach-track.js). It is taken out of the
// address before Google or Meta load, so it never reaches them and is not passed on when someone shares the page.
const EMAIL_CODE = `<script>(function(){try{var u=new URL(location.href),q=u.searchParams,r=q.get('r');if(!/^[a-z0-9]{16}$/.test(r||''))return;window.OCP_R=r;q.delete('r');if(!q.get('utm_source')){q.set('utm_source','outreach');q.set('utm_medium','email')}history.replaceState(null,'',u)}catch(e){}})();</script>`;

// Tags for <head>. `page` holds this page's event, e.g. { view_item: {...} } or { lead: 12 }.
// bot: the request came from a hosting network or from Meta itself (netOf in src/push.js), so no inquiry is reported to Meta.
export function trackingHead(env, page, own = false, bot = false) {
  const id = trackingIds(env);
  // Your own visits (admin signed in, or ?notrack=1): no Google/Meta tags and no view count.
  if (own) return raw(EMAIL_CODE + `<script>window.OCP={own:1};</script>`);
  const any = id.ga || id.aw || id.px;
  const pageJson = page ? `window.OCP_PAGE=${JSON.stringify(page).replace(/</g, '\\u003c')};` : '';
  if (!any) return raw(EMAIL_CODE + (pageJson ? `<script>${pageJson}</script>` : ''));
  const cfg = JSON.stringify(bot ? { ...id, bot: 1 } : id);
  const loader = id.ga || id.aw;
  return raw(EMAIL_CODE + `<script>${pageJson}
window.OCP=${cfg};OCP.optout=/(?:^|;\\s*)ocp_ads=0/.test(document.cookie);OCP.gpc=navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1'||OCP.optout;
window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}
if(OCP.ga||(OCP.aw&&!OCP.gpc)){var s=document.createElement('script');s.async=1;s.src='https://www.googletagmanager.com/gtag/js?id=${loader}';document.head.appendChild(s);
gtag('js',new Date());
if(OCP.ga)gtag('config',OCP.ga,OCP.gpc?{allow_google_signals:false,allow_ad_personalization_signals:false}:{});
if(OCP.aw&&!OCP.gpc)gtag('config',OCP.aw,{allow_enhanced_conversions:true});}
if(OCP.px&&!OCP.gpc){!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init',OCP.px);fbq('track','PageView');}
</script>`);
}

const sha256 = async (s) => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const cookie = (header, name) => {
  const m = (header || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : undefined;
};

// Server-side copy of the Lead event, sent to Meta's Conversions API only if META_CAPI_TOKEN is saved. It is not needed: Meta's own
// "Conversions API with Meta" (on since Dec 15, 2026) already copies every Pixel event. Shares its event_id with the
// browser Pixel event so Meta counts it once. Returns a short status for the admin Inbox.
export async function sendMetaLead(env, req, row, id) {
  const px = trackingIds(env).px;
  if (!px || !env.META_CAPI_TOKEN) return '';
  if (req.header('Sec-GPC') === '1' || req.header('DNT') === '1') return 'meta:skipped (privacy signal)';
  if (/(?:^|;\s*)ocp_ads=0/.test(req.header('Cookie') || '')) return 'meta:skipped (opted out)';
  const ud = {
    client_ip_address: req.header('CF-Connecting-IP') || undefined,
    client_user_agent: req.header('User-Agent') || undefined,
    fbp: cookie(req.header('Cookie'), '_fbp'),
    fbc: cookie(req.header('Cookie'), '_fbc'),
    st: [await sha256('ca')],
    country: [await sha256('us')],
    external_id: [await sha256('ocp-inquiry-' + id)],
  };
  const email = (row.email || '').trim().toLowerCase();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) ud.em = [await sha256(email)];
  let digits = (row.phone || '').replace(/\D/g, '');
  if (digits.length === 10) digits = '1' + digits;
  if (digits.length >= 11) ud.ph = [await sha256(digits)];
  const [first, ...rest] = (row.name || '').trim().toLowerCase().split(/\s+/);
  if (first) ud.fn = [await sha256(first)];
  if (rest.length) ud.ln = [await sha256(rest[rest.length - 1])];
  const city = (row.city || '').toLowerCase().replace(/[^a-z]/g, '');
  if (city) ud.ct = [await sha256(city)];
  const site = (env.SITE_URL || 'https://ocplants.com').replace(/\/$/, '');
  const body = {
    data: [{
      event_name: 'Lead',
      event_time: Math.floor(Date.now() / 1000),
      event_id: 'lead-' + id,
      action_source: 'website',
      event_source_url: req.header('Referer') || site + '/contact',
      user_data: ud,
      custom_data: { lead_type: row.kind || 'inquiry' },
    }],
    ...(env.META_TEST_EVENT_CODE ? { test_event_code: env.META_TEST_EVENT_CODE } : {}),
  };
  try {
    const v = env.META_API_VERSION || 'v26.0';
    const res = await fetch(`https://graph.facebook.com/${v}/${px}/events?access_token=${encodeURIComponent(env.META_CAPI_TOKEN)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    return res.ok ? `meta:ok (${j.events_received ?? '?'})` : `meta:error ${res.status} ${(j.error && j.error.message) || ''}`.slice(0, 200);
  } catch (e) {
    return 'meta:error ' + (e.message || e);
  }
}
