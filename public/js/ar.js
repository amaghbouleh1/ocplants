// "View in your room" on a listing page. Loads nothing until tapped.
// Phones that support it go straight to the camera; everyone else gets the 3D view in a dialog with the next step for their browser (src/ar.js).
(() => {
  const btns = document.querySelectorAll('[data-ar]'); if (!btns.length) return;
  const ua = navigator.userAgent, ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const inApp = /Barcelona|Instagram|FBAN|FBAV|FB_IAB|FBIOS|FB4A|IABMV/.test(ua), a = document.createElement('a');
  const quickLook = ios && !inApp && (/CriOS|EdgiOS|FxiOS|DuckDuckGo/.test(ua) || (a.relList && a.relList.supports && a.relList.supports('ar')));
  const sceneViewer = /Android/i.test(ua) && !/Firefox/i.test(ua) && !inApp;
  let dlg, told = document.body.hasAttribute('data-ar-quiet'); // the scans preview page sends no alerts
  // Phone alert for the studio, once per page (track.js where it is loaded, a plain beacon on the review copy).
  const tell = () => { if (told) return; told = true; try { if (window.OCPTap) window.OCPTap('room'); else navigator.webdriver || navigator.sendBeacon('/t/c', new Blob([JSON.stringify({ p: location.pathname, m: 'room' })], { type: 'text/plain' })); } catch {} };
  const open3d = (b) => {
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.className = 'ar-dlg light'; dlg.setAttribute('aria-label', 'View this plant in your room');
      dlg.innerHTML = '<button type="button" class="ar-x" aria-label="Close">Close</button><iframe title="3D view of the plant" allow="xr-spatial-tracking; clipboard-write"></iframe>';
      dlg.querySelector('.ar-x').addEventListener('click', () => dlg.close());
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      document.body.append(dlg);
    }
    const f = dlg.querySelector('iframe'), src = b.getAttribute('href') + '?embed=1';
    if (f.getAttribute('src') !== src) f.src = src; // a page can hold several plants
    dlg.showModal();
  };
  btns.forEach((b) => b.addEventListener('click', (e) => {
    const model = new URL('/img/models/' + b.dataset.ar, location.href).href;
    e.preventDefault(); tell();
    if (quickLook) { a.rel = 'ar'; a.href = model + '.usdz#allowsContentScaling=0'; if (!a.firstChild) a.append(new Image()); a.click(); return; }
    if (sceneViewer) { location.href = 'intent://arvr.google.com/scene-viewer/1.2?mode=ar_preferred&resizable=false&file=' + encodeURIComponent(model + '.glb') + '#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=' + encodeURIComponent(b.href) + ';end;'; return; }
    open3d(b);
  }));
})();
