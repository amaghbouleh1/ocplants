// "View in your room": /ar/<slug>, a 3D view of a scanned plant with an AR button.
// Unlisted test pages for now (noindex, no links from the site). Models live in R2 under models/ and are served at /img/models/<file>:
//   <file>.glb  3D view + Android AR      <file>.usdz  iPhone AR (Quick Look)      <file>.jpg  poster shown while loading
// Models are true to size (1 unit = 1 meter), so ar-scale stays "fixed". New version of a model = new file name (cached for a year).
import { html } from 'hono/html';

const MODELS = {
  'money-tree-test': { name: 'Money tree', file: 'money-tree-test-v1', size: 'About 15½ inches tall in its pot', alt: 'Money tree with glossy green leaves in a round ribbed pot' },
};

export function arPage(c) {
  const m = MODELS[c.req.param('slug')];
  if (!m) return c.notFound();
  const src = '/img/models/' + m.file;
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
.ar small{color:var(--muted);font-size:.875rem}
</style>
<script type="module" src="/vendor/model-viewer-4.4.0.min.js"></script></head>
<body class="light"><main class="ar">
<h1>${m.name}</h1><p>${m.size}</p>
<model-viewer id="mv" src="${src}.glb" ios-src="${src}.usdz" poster="${src}.jpg" alt="${m.alt}" ar ar-modes="scene-viewer quick-look" ar-scale="fixed" ar-placement="floor"
  camera-controls touch-action="pan-y" camera-orbit="0deg 78deg 105%" shadow-intensity="1" shadow-softness=".9">
  <button slot="ar-button" class="ar-go">View in your room</button>
</model-viewer>
<p id="tip" role="status">Drag to turn the plant.</p>
<small>Test page. The scan is a draft, so leaves and colors are rougher than the real plant.</small>
</main>
<script type="module">
const mv = document.getElementById('mv'), tip = document.getElementById('tip');
await customElements.whenDefined('model-viewer');
const say = () => { tip.textContent = mv.canActivateAR
  ? 'Drag to turn it, or tap the button and point your camera at a table or the floor.'
  : 'Drag to turn it. To see it in your room, open this page in Safari on an iPhone or iPad, or Chrome on an Android phone.'; };
mv.addEventListener('load', say); if (mv.loaded) say();
mv.addEventListener('error', (e) => { if (e.detail.type === 'loadfailure') tip.textContent = 'The 3D plant did not load. Check your connection and reload the page.'; });
mv.addEventListener('ar-status', (e) => { if (e.detail.status === 'failed') tip.textContent = 'AR could not start on this phone. You can still turn the plant here.'; });
</script></body></html>`);
}
