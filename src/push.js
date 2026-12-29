// Phone alerts through ntfy. NTFY_TOPIC (a Cloudflare secret) is the topic name; a pasted ntfy.sh link works too.
// NTFY_TOKEN (optional Cloudflare secret) is an ntfy access token. Free ntfy use is limited by internet address, which this site shares with
// others, so alerts can be refused (429). Only a paid ntfy plan is limited by account, and the token is what ties alerts to it.
// Alerts never carry a customer's name, phone number, email or message.
const base = (env) => (env.SITE_URL || 'https://ocplants.com').replace(/\/$/, '');
export const pushText = (x, n = 80) => String(x || '').replace(/[^\x20-\x7E]/g, '').replace(/[<>"]/g, '').trim().slice(0, n);

// The secret is NTFY_TOPIC; the common misspelling NFTY_TOPIC is accepted too.
export const hasPush = (env) => !!(env.NTFY_TOPIC || env.NFTY_TOPIC);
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
// Sends the phone alert. If ntfy refuses it or does not answer, the same alert goes out as an email instead, so none is lost.
// Returns 'push:ok', 'email:ok (push:...)' when the email stood in, or 'push:...' with the reason. opts.email === false: no email.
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
  const topic = topicOf(env);
  if (!topic) return 'push:not set up';
  if (!/^[-_A-Za-z0-9]{1,64}$/.test(topic)) return 'push:the saved topic name ' + topicProblem(topic);
  try {
    const token = String(env.NTFY_TOKEN || '').trim().replace(/^Bearer\s+/i, '');
    const send = (auth) => fetch(`https://ntfy.sh/${topic}`, { method: 'POST', body: pushText(body, 300),
      headers: { Title: pushText(title), Tags: opts.tags || 'potted_plant', Priority: opts.priority || 'high', Click: base(env) + (opts.path || '/admin/inquiries'), ...auth }, signal: AbortSignal.timeout(8000) });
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

// Networks that belong to hosting and cloud companies. Real customers arrive from home internet and mobile carriers,
// so a visit from one of these is probably automated. Cloudflare, Akamai and Fastly are left out on purpose: iPhone
// users with iCloud Private Relay come through them. Used only to label and quieten the phone alert.
const HOSTING = /amazon|aws|google llc|google cloud|microsoft|azure|digitalocean|ovh|hetzner|linode|vultr|choopa|constant company|contabo|leaseweb|m247|datacamp|cdn77|oracle|alibaba|tencent|huawei cloud|bytedance|scaleway|hostinger|hostwinds|colocrossing|psychz|quadranet|servermania|ionos|godaddy|namecheap|zenlayer|equinix|ipxo|datapacket|worldstream|gcore|upcloud|kamatera|interserver|liquid ?web|rackspace|performive|sharktech|frantech|netcup|strato|selectel|timeweb|latitude\.sh|packethub|clouvider|hosting|datacenter|data center|colocation|dedicated server/i;
export function netOf(c) {
  const cf = (c.req.raw && c.req.raw.cf) || {};
  const org = pushText(cf.asOrganization, 40);
  return { org, bot: !!org && HOSTING.test(org) };
}
