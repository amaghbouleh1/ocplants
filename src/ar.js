// "View in your room": /ar/<slug>, a 3D view of a scanned plant with an AR button.
// These pages are noindex. A plant's own listing links here through LISTINGS below. Models live in R2 under models/ and are served at /img/models/<file>:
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
  'money-tree-test': { name: 'Money tree', file: 'money-tree-test-v1', size: 'About 15½ inches tall in its pot', alt: 'Money tree with glossy green leaves in a round ribbed pot', test: true },
  // Scans of Dec 29. `scan` is the note shown on /ar/new-scans; remove it once a model is good enough for its listing.
  'philodendron-selloum': { name: 'Philodendron Selloum', file: 'philodendron-selloum-v1', size: 'About 30 inches tall in its pot', alt: 'Philodendron selloum with deeply cut green leaves in a ridged terracotta-colored pot', scan: 'Looks good. Some leaf undersides are gray, and a few leaves float free of their stems.' },
  'ponytail-palm-textured-bowl': { name: 'Ponytail Palm in Textured White Bowl', file: 'ponytail-palm-textured-bowl-v1', size: 'About 36 inches tall in its pot (the real one is 40)', alt: 'Ponytail palm with a swollen base and arching leaves in a textured off-white bowl', scan: 'Looks good. The long leaf tips are cut short, and one side of the bowl is dark.' },
  'china-doll-curved-trunk': { name: 'China Doll Tree with Curved Trunk', file: 'china-doll-curved-trunk-v1', size: 'About 73½ inches tall in its pot', alt: 'China doll tree with a curved trunk in a smooth pale gray pot', scan: 'Rough. The leaves run together into sheets, and the pot has a dent.' },
  'bottle-tree-exposed-roots': { name: 'Floor-Standing Bottle Tree with Exposed Roots', file: 'bottle-tree-exposed-roots-v1', size: 'About 61 inches tall in its pot', alt: 'Queensland bottle tree with exposed orange roots in a rounded tan pot', scan: 'Rough. The pot, roots and trunk are good, but the leaves came out as one lumpy shape.' },
  'china-doll-forked-trunk': { name: 'China Doll Tree with Forked Trunk', file: 'china-doll-forked-trunk-v1', size: 'About 66 inches tall in its pot', alt: 'China doll tree with a forked trunk in a speckled cream urn', scan: 'Not usable yet. One side of the leaves is cut off flat.' },
  'bottle-tree-glazed-bowl': { name: 'Queensland Bottle Tree in Glazed Bowl', file: 'bottle-tree-glazed-bowl-v1', size: 'About 25 inches tall in its pot (the real one is 39)', alt: 'Bare trunk of a Queensland bottle tree in a glossy reddish-brown bowl', scan: 'Not usable yet. The branches and leaves are missing.' },
};

// Listing slug -> model above. A listing with an entry here shows "View in your room" until it sells (src/pages.js).
const LISTINGS = {
};
export const arFor = (plantSlug) => { const k = LISTINGS[plantSlug]; return k ? { href: '/ar/' + k, file: MODELS[k].file } : null; };
export const CUBE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/></svg>';

// /ar/new-scans: every new scan on one unlisted page, for the studio to try on a phone before any of them goes on a listing.
const scansPage = (c) => {
  c.header('X-Robots-Tag', 'noindex, nofollow');
  return c.html(html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow">
<title>New plant scans · OC Plants</title>
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="stylesheet" href="/css/site.css?v=36">
<style>
.sc{max-width:1080px;margin:0 auto;padding:max(24px,env(safe-area-inset-top)) var(--pad) 48px}
.sc h1{font:400 clamp(1.9rem,7vw,2.6rem)/1.1 var(--serif);margin:0}
.sc-lede{margin:10px 0 0;color:var(--ink-2);max-width:60ch}
.sc-grid{list-style:none;margin:28px 0 0;padding:0;display:grid;gap:36px 28px;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))}
.sc-grid li{display:flex;flex-direction:column}
.sc-grid img{width:100%;height:auto;aspect-ratio:4/5;object-fit:cover;display:block;border-radius:10px}
.sc-grid h2{font:400 1.45rem/1.2 var(--serif);margin:14px 0 0}
.sc-grid p{margin:6px 0 0;color:var(--ink-2);font-size:.95rem}
.sc-grid .btns{margin-top:auto;padding-top:14px;display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center}
.sc-go{display:inline-flex;align-items:center;gap:9px;min-height:48px;padding:0 20px 0 16px;border-radius:999px;background:var(--ink);color:var(--bg);font:600 .95rem/1 var(--sans);text-decoration:none}
.sc-3d{display:inline-flex;align-items:center;min-height:48px;color:var(--accent);font-size:.95rem}
</style></head>
<body class="light" data-ar-quiet><main class="sc">
<h1>New plant scans</h1>
<p class="sc-lede">Unlisted preview. Tap “View in your room” on your phone, then compare the size and look with the real plant.</p>
<ul class="sc-grid">${Object.entries(MODELS).filter(([, m]) => m.scan).map(([k, m], i) => html`<li>
<img src="/img/models/${m.file}.jpg" alt="${m.alt}" width="720" height="900" ${i > 1 ? raw('loading="lazy"') : ''}>
<h2>${m.name}</h2><p>${m.size}</p><p>${m.scan}</p>
<div class="btns"><a class="sc-go" href="/ar/${k}" data-ar="${m.file}">${raw(CUBE)}View in your room</a><a class="sc-3d" href="/ar/${k}">Open in 3D</a></div></li>`)}</ul>
</main><script src="/js/ar.js?v=3" defer></script></body></html>`);
};

export function arPage(c) {
  if (c.req.param('slug') === 'new-scans') return scansPage(c);
  const m = MODELS[c.req.param('slug')];
  if (!m) return c.notFound();
  const src = '/img/models/' + m.file, url = contact(c.env).url + '/ar/' + c.req.param('slug');
  const embed = c.req.query('embed') === '1'; // shown inside the dialog on a listing page (public/js/ar.js)
  c.header('X-Robots-Tag', 'noindex, nofollow');
  return c.html(html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow">
<title>${m.name} in your room · OC Plants</title>
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="stylesheet" href="/css/site.css?v=36">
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
${embed ? '' : html`<small>${m.test || m.scan ? 'Test page. The scan is a draft, so leaves' : 'Made from a 3D scan of this plant. Leaves'} and colors are rougher than the real plant.</small>`}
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
  // Phone alert for the studio, once per page (not while a scan is on the preview page). Inside a listing's dialog the listing already sent it (public/js/ar.js).
  let told = ${embed || m.scan ? 'true' : 'false'};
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
const PREVIEW_CSS = `<style>
.ar-note{background:var(--ivory);color:var(--night);font:400 .9rem/1.45 var(--sans);padding:12px var(--pad);text-align:center}.ar-note strong{font-weight:600}
.ar-off{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:60;width:max-content;max-width:calc(100vw - 32px);background:var(--ivory);color:var(--night);font:500 .92rem/1.35 var(--sans);padding:12px 18px;border-radius:12px;box-shadow:0 4px 18px rgba(0,0,0,.35)}
</style>`;
const PREVIEW_JS = `<div class="ar-off" id="ar-off" role="status" hidden></div><script>(()=>{const o=document.getElementById('ar-off');let t;document.addEventListener('click',(e)=>{const a=e.target.closest('a[data-off]');if(!a)return;e.preventDefault();o.textContent='This button is off in the preview.';o.hidden=false;clearTimeout(t);t=setTimeout(()=>{o.hidden=true},2600)});document.addEventListener('submit',(e)=>e.preventDefault(),true)})()</script><script src="/js/ar.js?v=3" defer></script>`;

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
