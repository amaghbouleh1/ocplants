# OCplants.com

Free-tier Cloudflare site: Worker (pages + admin), D1 (listings, journal, inbox), R2 (photos), Workers AI (descriptions).

## One-time setup
Already done through the Cloudflare connector: D1 database `ocplants` created, tables built, 2 listings loaded. The 10 journal posts load automatically on the first visit.

**In the Cloudflare dashboard (phone is fine):**
1. R2 → enable R2 (needed for photos). Then create a bucket named `ocplants-photos` (or ask Claude to create it).
2. Add `ocplants.com` as a site (Free plan). In Squarespace: Domains → ocplants.com → turn **DNSSEC off** → Nameservers → **Use custom nameservers** → paste Cloudflare's two.

**On a computer (≈10 min), in this folder:**
```
npm install
npx wrangler login
npx wrangler deploy
npx wrangler secret put ADMIN_PASSWORD     # choose your admin password
npx wrangler secret put SESSION_SECRET     # paste any long random text
```
3. Once ocplants.com shows Active in Cloudflare: Workers & Pages → ocplants → Settings → Domains & Routes → Add → Custom domain → `ocplants.com` (and `www.ocplants.com`).
4. Google: add the site in Search Console, submit `https://ocplants.com/sitemap.xml`, and create a Google Business Profile (service-area business, address hidden).

## Daily use (phone)
- Go to `ocplants.com/admin`, sign in, tap **+ New listing**. Add to Home Screen for an app-like icon.
- Fill the template → **Write description with AI** → review → **Publish listing**.
- **Mark sold** moves a plant to the Collected archive (its page stays live for SEO).
- **Inbox** shows website messages. Journal posts go live on their publish date.

## Optional alerts
- Phone push, **Pushover** (used when both keys are saved): create an application at pushover.net/apps/build, then add its API token as a **Secret** named `PUSHOVER_TOKEN` and your user key as `PUSHOVER_USER` in Cloudflare. Its limit (10,000 a month) is per account.
- Phone push, **ntfy** (used otherwise): install the free app, subscribe to a hard-to-guess topic, then add `NTFY_TOPIC` as a **Secret** in Cloudflare (not in `wrangler.jsonc`: this repo is public). With a paid ntfy plan, also add its access token as a Secret named `NTFY_TOKEN` (free accounts gain nothing from it: their limit is per internet address). The alert carries no customer details; tapping it opens the admin Inbox. Taps on Text, Call and Email, delivery estimates (a ZIP was entered) and View in your room taps also send one, and are listed in the admin Inbox with their time, source and alert result; an alert the service refuses is emailed instead, except visitor alerts and likely bots (new inquiries always send their own email), and if the email fails too it is resent every 10 minutes, up to 4 tries.
- Email (to amaghbouleh1@gmail.com): already on. The Worker sends alerts through Cloudflare (`send_email` in `wrangler.jsonc`), and the address must stay a verified destination under Cloudflare → ocplants.com → Email. To check it, press **Send a test email alert** in the admin Inbox.
- **Don't replace the Google MX record.** Incoming mail for ocplants.com goes to Google Workspace (`smtp.google.com`). If Cloudflare offers to "enable", "fix" or "add missing records" for Email Routing, decline: accepting can replace that record and stop all incoming mail. Keep both the Google and Cloudflare entries in the SPF record.

## Local preview
`npx wrangler d1 migrations apply ocplants --local && npx wrangler dev`
(AI button needs the deployed site.)

## Journal
Posts live in `seed/posts/*.md`. Edit there, run `python3 seed/build_posts.py`, then re-run the posts.sql command — or edit directly in the admin.
Links to posts that aren't published yet show as plain text until their date.

## Instagram + Facebook autopilot
`/admin/social` shows the post queue (table `social_posts`). The cron publishes due posts every 10 minutes to Instagram (Content Publishing API; Reels get Instagram audio through the Audio API) and to the Facebook Page. Media lives in `public/ig/`.
- One-time: add a Secret named `META_TOKEN` (Cloudflare → Workers → ocplants → Settings → Variables and secrets) holding a long-lived token for the OC Plants Page with instagram_basic, instagram_content_publish, pages_show_list, pages_read_engagement and pages_manage_posts.
- Optional: set `META_LOCATION_NORTH_TUSTIN` / `META_LOCATION_ORANGE_COUNTY` in `wrangler.jsonc` to Facebook place Page IDs to location-tag posts.
- A post more than 6 hours past its time is paused rather than published late; resume it from `/admin/social`.

## Photos and videos
New photos and videos go to Cloudflare R2, never into the code: upload them at **Admin → Media** (`/admin/media`).
- Instagram queue files: folder `ig` → `/img/ig/<name>`; use that path in `social_posts.media` / `poster`.
- Interior and homepage photos: folder `interiors` → `/img/interiors/<name>.jpg` (+ `-sm.jpg`); add the entry to `INTERIORS` or `SITE.heroImages` in `src/config.js` with `r2: true`.
- Plant photos already upload to R2 from the plant editor.

Images already in `public/` (`photos/`, `ig/`, `ads-media/`) stay as they are, so posts scheduled with `/ig/...` paths keep publishing. A pull-request check (`.github/workflows/no-new-images.yml`) blocks new image or video files in the repo.

## Ad landing pages
`/consultation` (free plant consultation) and `/plant-quiz` (six questions, then up to three matching plants) are in `src/funnels.js`. Leads land in the admin Inbox as "consultation" and "quiz", with the same alerts, ad matching and Lead events as the contact form. Point each ad at its page with its own `utm_content` tag.
