// "View in your room": /ar/<slug>, a 3D view of a scanned plant with an AR button.
// Unlisted test pages for now (noindex, no links from the site). Models live in R2 under models/ and are served at /img/models/<file>:
//   <file>.glb  3D view + Android AR      <file>.usdz  iPhone AR (Quick Look)      <file>.jpg  poster shown while loading
// Models are true to size (1 unit = 1 meter), so ar-scale stays "fixed". New version of a model = new file name (cached for a year).
// Every browser gets the 3D view. What sits under it depends on what the phone can do (checked Dec 2026):
//   iPhone Safari, Chrome, Edge, Firefox, DuckDuckGo and most Android browsers: AR button.
//   Instagram, Facebook and Threads on iPhone: Apple's AR does not open there and no link can leave the app reliably, so we show the menu step.
//   Computers: a QR code that opens this page on a phone.
import { html, raw } from 'hono/html';
import qrcode from 'qrcode-generator';
import { contact } from './layout.js';

function qrSvg(url) {
  const q = qrcode(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return raw(`<svg viewBox="-4 -4 ${n + 8} ${n + 8}" width="132" height="132" role="img" aria-label="QR code for this page" shape-rendering="crispEdges"><path fill="#fff" d="M-4-4h${n + 8}v${n + 8}h-${n + 8}z"/><path fill="#0E2419" d="${d}"/></svg>`);
}

const MODELS = {
  'money-tree-test': { name: 'Money tree', file: 'money-tree-test-v1', size: 'About 15½ inches tall in its pot', alt: 'Money tree with glossy green leaves in a round ribbed pot' },
};

export function arPage(c) {
  const m = MODELS[c.req.param('slug')];
  if (!m) return c.notFound();
  const src = '/img/models/' + m.file, url = contact(c.env).url + '/ar/' + c.req.param('slug');
  const embed = c.req.query('embed') === '1'; // shown inside the dialog on a listing page (public/js/ar.js)
  c.header('X-Robots-Tag', 'noindex, nofollow');
  return c.html(html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow">
<title>${m.name} in your room · OC Plants</title>
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="stylesheet" href="/css/site.css?v=34">
<style>
.ar{min-height:100svh;display:flex;flex-direction:column;max-width:720px;margin:0 auto;padding:max(16px,env(safe-area-inset-top)) var(--pad) max(20px,env(safe-area-inset-bottom))}
.ar h1{font:400 clamp(1.9rem,7vw,2.6rem)/1.1 var(--serif);margin:0}
.ar p{margin:6px 0 0;color:var(--ink-2)}
.ar model-viewer{flex:1;width:100%;min-height:340px;margin:12px 0;background:transparent;--poster-color:transparent;--progress-bar-color:var(--accent)}
.ar-go{position:absolute;left:0;right:0;bottom:0;width:100%;min-height:54px;border:0;border-radius:999px;background:var(--ink);color:var(--bg);font:600 1rem/1.2 var(--sans);cursor:pointer}
.ar-poster{width:100%;height:100%;object-fit:contain}
.ar [hidden]{display:none!important}
.ar-help{border-top:1px solid var(--line);margin-top:14px;padding-top:14px}
.ar-help strong{font-weight:600;color:var(--ink)}
.ar-help .ar-qr{display:flex;gap:18px;align-items:center}.ar-qr svg{flex:none;border-radius:8px}.ar-qr p{margin:0}
.ar-acts{display:flex;flex-wrap:wrap;gap:10px;margin:12px 0 0}
.ar-acts a,.ar-acts button{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 20px;border:1px solid var(--ink);border-radius:999px;background:none;color:var(--ink);font:600 .95rem/1.2 var(--sans);text-decoration:none;cursor:pointer}
.ar-acts input{flex:1 1 100%;min-height:44px;padding:0 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font:400 16px var(--sans)}
.ar small{display:block;margin-top:14px;color:var(--muted);font-size:.875rem}
</style>
<script type="module" src="/vendor/model-viewer-4.4.0.min.js"></script></head>
<body class="light"><main class="ar">
${embed ? '' : html`<h1>${m.name}</h1><p>${m.size}</p>`}
<model-viewer id="mv" src="${src}.glb" ios-src="${src}.usdz" alt="${m.alt}" ar ar-modes="scene-viewer quick-look" ar-scale="fixed" ar-placement="floor"
  camera-controls touch-action="pan-y" camera-orbit="0deg 78deg 105%" shadow-intensity="1" shadow-softness=".9">
  <img slot="poster" class="ar-poster" src="${src}.jpg" alt="${m.alt}">
  <button slot="ar-button" class="ar-go">View in your room</button>
</model-viewer>
<p id="tip" role="status">Drag to turn the plant.</p>
<div class="ar-help" id="help" hidden>
  <div class="ar-qr" id="qr" hidden>${qrSvg(url)}<p><strong>See it in your room.</strong> Point your phone's camera at this code to open the page there.</p></div>
  <p id="how" hidden></p>
  <div class="ar-acts" id="acts" hidden><a id="chrome" href="#" hidden>Open in Chrome</a><button type="button" id="copy">Copy link</button><input id="link" value="${url}" readonly aria-label="Link to this page" hidden></div>
</div>
${embed ? '' : html`<small>Test page. The scan is a draft, so leaves and colors are rougher than the real plant.</small>`}
<noscript><p>The 3D view needs JavaScript. You can still see a picture of the plant above.</p></noscript>
</main>
<script>
(() => {
  const $ = (id) => document.getElementById(id), mv = $('mv'), tip = $('tip'), url = $('link').value, ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), android = /Android/i.test(ua);
  const inApp = /Barcelona/.test(ua) ? 'Threads' : /Instagram/.test(ua) ? 'Instagram' : /FBAN|FBAV|FB_IAB|FBIOS|FB4A|IABMV/.test(ua) ? 'Facebook' : '';
  const help = (text, o = {}) => {
    $('help').hidden = false; $('how').hidden = !text; $('how').textContent = text || '';
    $('qr').hidden = !o.qr; $('acts').hidden = !!o.qr; $('chrome').hidden = !o.chrome;
  };
  $('chrome').href = 'intent://' + url.split('://')[1] + '#Intent;scheme=https;package=com.android.chrome;end';
  // Runs once the 3D viewer knows whether this browser can open AR.
  const say = () => {
    const can = mv.canActivateAR && !(ios && inApp);
    if (ios && inApp) mv.removeAttribute('ar'); // the button would do nothing inside these apps
    tip.textContent = can ? 'Drag to turn it, or tap the button and point your camera at a table or the floor.' : 'Drag to turn the plant.';
    if (!ios && !android) return help('', { qr: true });
    if (ios && inApp) return help('To see it in your room, leave ' + inApp + '’s built-in browser: tap the ••• menu at the top, then choose “Open in browser” (it may say “external browser”).');
    if (ios && can && !/CriOS|EdgiOS|FxiOS|GSA|DuckDuckGo/.test(ua)) return; // Safari itself: nothing to add
    if (ios) return help(can ? 'Button not working? Open this page in Safari.' : 'This browser can’t show it in your room. Copy the link and open it in Safari.');
    help(can ? 'Button not working? ' + (inApp ? inApp + '’s built-in browser may block it. ' : '') + 'Open this page in Chrome.' : 'This browser can’t show it in your room. Chrome can, on most newer Android phones.', { chrome: true });
  };
  // Phone alert for the studio, once per page. Inside a listing's dialog the listing already sent it (public/js/ar.js).
  let told = ${embed ? 'true' : 'false'};
  document.querySelector('.ar-go').addEventListener('click', () => { if (told) return; told = true; try { navigator.webdriver || navigator.sendBeacon('/t/c', new Blob([JSON.stringify({ p: location.pathname, m: 'room' })], { type: 'text/plain' })); } catch {} });
  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(url); $('copy').textContent = 'Link copied'; }
    catch { $('link').hidden = false; $('link').focus(); $('link').select(); $('copy').textContent = 'Copy the link below'; }
  });
  // canActivateAR settles just after the viewer starts, so check then and again once the plant has loaded.
  customElements.whenDefined('model-viewer').then(async () => { await mv.updateComplete; setTimeout(say, 300); });
  mv.addEventListener('load', say);
  mv.addEventListener('error', (e) => { if (e.detail && e.detail.type === 'loadfailure') tip.textContent = 'The 3D plant did not load. Check your connection and reload the page.'; });
  mv.addEventListener('ar-status', (e) => { if (e.detail.status === 'failed') tip.textContent = 'AR could not start on this phone. You can still turn the plant here.'; });
  setTimeout(() => { if (!customElements.get('model-viewer')) tip.textContent = 'This browser can’t show the 3D view, so here is a picture.'; }, 15000);
})();
</script></body></html>`);
}

// /ar/<slug>/listing: a real listing page as it would look with the AR button, for review only. Shop pages are not changed.
// It is the live listing's own HTML with the button added and everything that reaches the business or the stats taken out:
// no analytics, ad tags, view counts or product data; forms can't be used; text, call and email links do nothing.
const LISTING_PREVIEWS = { 'money-tree-test': 'money-tree-multi-trunk-lava-glaze-pot' };
const CUBE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/></svg>';
const PREVIEW_CSS = `<style>
.pdp-gallery{position:relative}
.ar-btn{position:absolute;right:14px;top:14px;z-index:2;display:inline-flex;align-items:center;gap:9px;min-height:48px;padding:0 18px 0 15px;border-radius:999px;background:var(--ivory);color:var(--night);font:600 .92rem/1 var(--sans);text-decoration:none;box-shadow:0 4px 18px rgba(0,0,0,.28)}
.ar-line{font-size:.95rem;color:var(--ink-2);margin:18px 0 0}.ar-line a{color:var(--accent)}
.ar-dlg{width:min(720px,100vw);height:min(820px,100dvh);max-width:none;max-height:none;margin:auto;padding:0;border:0;border-radius:14px;overflow:hidden}
.ar-dlg::backdrop{background:rgba(8,21,15,.72)}
.ar-dlg iframe{width:100%;height:100%;border:0;display:block}
.ar-x{position:absolute;right:12px;top:12px;z-index:1;min-height:44px;padding:0 18px;border:0;border-radius:999px;background:var(--ink);color:var(--bg);font:600 .9rem/1 var(--sans);cursor:pointer}
@media(max-width:600px){.ar-dlg{width:100vw;height:100dvh;border-radius:0}}
.ar-note{background:var(--ivory);color:var(--night);font:400 .9rem/1.45 var(--sans);padding:12px var(--pad);text-align:center}.ar-note strong{font-weight:600}
.ar-off{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:60;width:max-content;max-width:calc(100vw - 32px);background:var(--ivory);color:var(--night);font:500 .92rem/1.35 var(--sans);padding:12px 18px;border-radius:12px;box-shadow:0 4px 18px rgba(0,0,0,.35)}
</style>`;
const PREVIEW_JS = `<div class="ar-off" id="ar-off" role="status" hidden></div><script>(()=>{const o=document.getElementById('ar-off');let t;document.addEventListener('click',(e)=>{const a=e.target.closest('a[data-off]');if(!a)return;e.preventDefault();o.textContent='This button is off in the preview.';o.hidden=false;clearTimeout(t);t=setTimeout(()=>{o.hidden=true},2600)});document.addEventListener('submit',(e)=>e.preventDefault(),true)})()</script><script src="/js/ar.js?v=2" defer></script>`;

export async function arListing(c, getPage) {
  const slug = c.req.param('slug'), m = MODELS[slug], plant = LISTING_PREVIEWS[slug];
  if (!m || !plant) return c.notFound();
  const page = await getPage('/plants/' + plant);
  if (!page.ok) return c.notFound();
  const link = (cls, text) => `<a ${cls} href="/ar/${slug}" data-ar="${m.file}">${text}</a>`, asHtml = { html: true };
  const drop = { element(e) { e.remove(); } };
  const out = new HTMLRewriter()
    .on('head script', drop).on('script[src^="/js/track.js"]', drop)
    .on('link[rel="canonical"]', drop).on('meta[name="robots"]', drop).on('meta[property="og:url"]', drop)
    .on('head', { element(e) { e.append(`<meta name="robots" content="noindex,nofollow"><script>document.documentElement.classList.add('js')</script>` + PREVIEW_CSS, asHtml); } })
    .on('main', { element(e) { e.prepend('<p class="ar-note"><strong>Preview, not a real listing.</strong> Reserve and message buttons are off. The 3D plant is a test scan, not the plant shown here.</p>', asHtml); } })
    .on('form', { element(e) { e.setAttribute('inert', ''); e.setAttribute('action', '#'); e.setAttribute('method', 'get'); } })
    .on('a', { element(e) { if (/^(sms|tel|mailto):|\/cdn-cgi\/l\/email-protection/.test(e.getAttribute('href') || '')) { e.setAttribute('href', '#'); e.setAttribute('data-off', ''); } } })
    .on('.pdp-gallery', { element(e) { e.append(link('class="ar-btn"', CUBE + 'View in your room'), asHtml); } })
    .on('[data-bar-anchor]', { element(e) { e.after('<p class="ar-line">Not sure it fits? ' + link('', 'See it in your room at real size') + '</p>', asHtml); } })
    .on('body', { element(e) { e.append(PREVIEW_JS, asHtml); } })
    .transform(page);
  return new Response(out.body, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'private, no-store' } });
}
