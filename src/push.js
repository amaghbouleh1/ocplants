// Phone alerts through ntfy. NTFY_TOPIC (a Cloudflare secret) is the topic name; a pasted ntfy.sh link works too.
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
export async function pushAlert(env, title, body, opts = {}) {
  const topic = topicOf(env);
  if (!topic) return 'push:not set up';
  if (!/^[-_A-Za-z0-9]{1,64}$/.test(topic)) return 'push:the saved topic name ' + topicProblem(topic);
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
