// Phone alerts through ntfy. NTFY_TOPIC (a Cloudflare secret) is the topic name; a pasted ntfy.sh link works too.
// Alerts never carry a customer's name, phone number, email or message.
const base = (env) => (env.SITE_URL || 'https://ocplants.com').replace(/\/$/, '');
export const pushText = (x, n = 80) => String(x || '').replace(/[^\x20-\x7E]/g, '').replace(/[<>"]/g, '').trim().slice(0, n);

// The secret is NTFY_TOPIC; the common misspelling NFTY_TOPIC is accepted too.
export const hasPush = (env) => !!(env.NTFY_TOPIC || env.NFTY_TOPIC);
export async function pushAlert(env, title, body, opts = {}) {
  const topic = String(env.NTFY_TOPIC || env.NFTY_TOPIC || '').trim().replace(/^https?:\/\//i, '').replace(/^ntfy\.sh\//i, '').replace(/\/+$/, '');
  if (!topic) return 'push:not set up';
  if (!/^[-_A-Za-z0-9]{1,64}$/.test(topic)) return 'push:the topic name has characters ntfy does not allow';
  try {
    const res = await fetch(`https://ntfy.sh/${topic}`, { method: 'POST', body: pushText(body, 300),
      headers: { Title: pushText(title), Tags: opts.tags || 'potted_plant', Priority: opts.priority || 'high', Click: base(env) + (opts.path || '/admin/inquiries') } });
    return res.ok ? 'push:ok' : 'push:failed ' + res.status;
  } catch (e) { return 'push:' + e.message; }
}

// Rough place from Cloudflare's edge ("Irvine, CA"). Used in the alert text only; never stored.
export function placeOf(c) {
  const cf = (c.req.raw && c.req.raw.cf) || {};
  return pushText([cf.city, cf.regionCode].filter(Boolean).join(', '), 60);
}
