// Phone alerts through Pushover when both its keys are saved (Cloudflare secrets PUSHOVER_TOKEN, the application's API token, and
// PUSHOVER_USER, the user key), otherwise through ntfy. Pushover's limit is per account, so other sites can't use it up.
// ntfy: NTFY_TOPIC (a Cloudflare secret) is the topic name; a pasted ntfy.sh link works too.
// NTFY_TOKEN (optional Cloudflare secret) is an ntfy access token. Free ntfy use is limited by internet address, which this site shares with
// others, so alerts can be refused (429). Only a paid ntfy plan is limited by account, and the token is what ties alerts to it.
// opts.priority: 'high' only for a new inquiry and the taps in URGENT (src/insights.js); regular when left out; 'low' (silent) for likely bots.
// Alerts never carry a customer's name, phone number, email or message.
const base = (env) => (env.SITE_URL || 'https://ocplants.com').replace(/\/$/, '');
export const pushText = (x, n = 80) => String(x || '').replace(/[^\x20-\x7E]/g, '').replace(/[<>"]/g, '').trim().slice(0, n);

// The secret is NTFY_TOPIC; the common misspelling NFTY_TOPIC is accepted too.
export const hasPush = (env) => !!(env.NTFY_TOPIC || env.NFTY_TOPIC || pushover(env).ok);
// Both Pushover keys are 30 letters and numbers. problem: what to fix, never the key itself.
function pushover(env) {
  const clean = (v) => String(v || '').trim().replace(/^["'`]+|["'`]+$/g, '').trim(), token = clean(env.PUSHOVER_TOKEN), user = clean(env.PUSHOVER_USER);
  if (!token && !user) return { ok: false };
  const bad = [['PUSHOVER_TOKEN', token], ['PUSHOVER_USER', user]].filter(([, v]) => !/^[A-Za-z0-9]{30}$/.test(v)).map(([k, v]) => k + (v ? ' should be 30 letters and numbers' : ' is missing'));
  return bad.length ? { ok: false, problem: bad.join(' and ') } : { ok: true, token, user };
}
// Tidy what was pasted: quotes, a link prefix (https://ntfy.sh/ or ntfy://ntfy.sh/), a ?query and trailing slashes.
const topicOf = (env) => String(env.NTFY_TOPIC || env.NFTY_TOPIC || '').trim().replace(/^["'`]+|["'`]+$/g, '').trim()
  .replace(/^[a-z]+:\/\//i, '').replace(/^(www\.)?ntfy\.sh\//i, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
// Says what is wrong with a topic name without revealing it (it works like a password).
function topicProblem(t) {
  const why = [];
  if (/\s/.test(t)) why.push('has a space or line break in it');
  if (/\./.test(t)) why.push('has a period in it');
  if (/\//.test(t)) why.push('has a slash in it');
  if (/[^-_A-Za-z0-9\s./]/.test(t)) why.push('has a symbol other than - or _ in it');
  if (t.length > 64) why.push('is longer than 64 characters');
  return (why.join(' and ') || 'is not valid') + '. Use only letters, numbers, - and _';
}
// Sends the phone alert. If the alert service refuses it or does not answer, the same alert goes out as an email instead.
// Visitor alerts, likely bots and alerts that already have their own email pass email: false.
// Returns 'push:ok', 'email:ok (push:...)' when the email stood in, or 'push:...' with the reason. opts.test: say so when a saved Pushover key is unusable.
export async function pushAlert(env, title, body, opts = {}) {
  const r = await pushOnly(env, title, body, opts);
  if (r === 'push:ok' || r === 'push:not set up' || opts.email === false || !env.MAILER || !env.CONTACT_EMAIL) return r;
  try {
    await env.MAILER.send({ from: { email: env.MAIL_FROM || 'website@ocplants.com', name: 'OC Plants Website' }, to: env.CONTACT_EMAIL, subject: pushText(title),
      text: `${pushText(body, 300)}\n\n${base(env)}${opts.path || '/admin/inquiries'}\n\nSent by email because the phone alert did not go through (${r.replace(/^push:/, '')}).` });
    return `email:ok (${r})`;
  } catch (e) { console.error('alert email failed', e); return r; }
}
async function pushOnly(env, title, body, opts) {
  const po = pushover(env);
  if (po.ok) return viaPushover(env, po, title, body, opts);
  if (po.problem) { console.error('Pushover:', po.problem); if (opts.test) return 'push:' + po.problem; }
  return viaNtfy(env, title, body, opts);
}

// Pushover may block an address that keeps sending refused requests, so after a 4xx (wrong key, or over the monthly limit) wait 10 minutes.
let pausedUntil = 0, pausedWhy = '';
async function viaPushover(env, po, title, body, opts) {
  if (Date.now() < pausedUntil && !opts.test) return pausedWhy;
  const form = new URLSearchParams({ token: po.token, user: po.user, title: pushText(title), message: pushText(body, 300), url: base(env) + (opts.path || '/admin/inquiries'), url_title: 'Open',
    priority: { low: '-1', high: '1' }[opts.priority] || '0' });
  const send = () => fetch('https://api.pushover.net/1/messages.json', { method: 'POST', body: form, signal: AbortSignal.timeout(8000) });
  try {
    let res = await send();
    if (res.status >= 500) { await new Promise((r) => setTimeout(r, 5000)); res = await send(); } // their rule: wait at least 5 seconds
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.status === 1) { pausedUntil = 0; return 'push:ok'; }
    const why = `push:failed ${res.status}${Array.isArray(j.errors) && j.errors.length ? ' ' + pushText(j.errors.join(', '), 120) : ''}`;
    if (res.status >= 400 && res.status < 500) { pausedUntil = Date.now() + 6e5; pausedWhy = why; }
    return why;
  } catch (e) { return 'push:' + e.message; }
}
async function viaNtfy(env, title, body, opts) {
  const topic = topicOf(env);
  if (!topic) return 'push:not set up';
  if (!/^[-_A-Za-z0-9]{1,64}$/.test(topic)) return 'push:the saved topic name ' + topicProblem(topic);
  try {
    const token = String(env.NTFY_TOKEN || '').trim().replace(/^Bearer\s+/i, '');
    const send = (auth) => fetch(`https://ntfy.sh/${topic}`, { method: 'POST', body: pushText(body, 300),
      headers: { Title: pushText(title), Tags: opts.tags || 'potted_plant', Priority: opts.priority || 'default', Click: base(env) + (opts.path || '/admin/inquiries'), ...auth }, signal: AbortSignal.timeout(8000) });
    if (!token) { const res = await send(); return res.ok ? 'push:ok' : 'push:failed ' + res.status; }
    if (!/^tk_[A-Za-z0-9]+$/.test(token)) console.error('NTFY_TOKEN does not look like an ntfy token (tk_...)');
    else {
      const res = await send({ Authorization: 'Bearer ' + token });
      if (res.status !== 401 && res.status !== 403) return res.ok ? 'push:ok' : 'push:failed ' + res.status;
      console.error('ntfy refused NTFY_TOKEN', res.status);
    }
    // A wrong or expired token must not stop alerts: send without it.
    const res = await send(); return res.ok ? 'push:ok' : 'push:failed ' + res.status;
  } catch (e) { return 'push:' + e.message; }
}

// Rough place from Cloudflare's edge ("Irvine, CA"). Used in the alert text only; never stored.
export function placeOf(c) {
  const cf = (c.req.raw && c.req.raw.cf) || {};
  return pushText([cf.city, cf.regionCode].filter(Boolean).join(', '), 60);
}

// Networks that belong to hosting and cloud companies, and Meta's own (its automated ad checks open the site like a browser). Real customers arrive from home internet and mobile carriers,
// so a visit from one of these is probably automated. Cloudflare, Akamai and Fastly are left out on purpose: iPhone
// users with iCloud Private Relay come through them. Used only to label and quieten the phone alert.
const HOSTING = /facebook|meta platforms|amazon|aws|google llc|google cloud|microsoft|azure|digitalocean|ovh|hetzner|linode|vultr|choopa|constant company|contabo|leaseweb|m247|datacamp|cdn77|oracle|alibaba|tencent|huawei cloud|bytedance|scaleway|hostinger|hostwinds|colocrossing|psychz|quadranet|servermania|ionos|godaddy|namecheap|zenlayer|equinix|ipxo|datapacket|worldstream|gcore|upcloud|kamatera|interserver|liquid ?web|rackspace|performive|sharktech|frantech|netcup|strato|selectel|timeweb|latitude\.sh|packethub|clouvider|hosting|datacenter|data center|colocation|dedicated server/i;
export function netOf(c) {
  const cf = (c.req.raw && c.req.raw.cf) || {};
  const org = pushText(cf.asOrganization, 40);
  return { org, bot: !!org && HOSTING.test(org) };
}
