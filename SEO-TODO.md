# SEO to-do for OC Plants

Notes for whoever works on this repo next (you or your Claude). Written 2026-12-15 after two rounds of SEO fixes.

## First: always pull before you deploy

Run `git pull` before `npx wrangler deploy`. The live site now runs code from `main` that may not be in your local copy.
If you deploy an old copy, you undo the fixes below.

## What changed on 2026-12-15 (already live)

- **www and https:** `www.ocplants.com` and `http://` both redirect to `https://ocplants.com` (set up in Cloudflare: a DNS record, a redirect rule and "Always Use HTTPS").
- **Titles and descriptions:** every page title is now 60 characters or less and every description 160 or less, which is what Google shows.
  The brand " | OC Plants" is only added when it fits (`src/layout.js`).
- **Journal SEO titles:** posts have a new optional **SEO title** field (admin > post > SEO). Use it when the headline is longer than 60 characters.
  The headline stays on the page; Google gets the SEO title. All 18 existing long posts already have one (migration `0004_post_seo_title.sql`, applied to the live database).
- **City pages:** each `/areas/<city>` page has its own "Light and climate" section and three plant picks (`CITY_EXTRA` in `src/guides.js`).
  Before this, the city pages were about 55-60% identical, which Google can treat as thin content. **If you add a city, add a `CITY_EXTRA` entry for it too.**
- **Public email:** the site now shows `hello@ocplants.com` (setting `PUBLIC_EMAIL` in `wrangler.jsonc`).
  Since December 2026 Google Workspace receives it, in the ocplants.com inbox. It is no longer forwarded by Cloudflare Email Routing.
  Inquiry alerts still go to `CONTACT_EMAIL`, unchanged.
- **/favicon.ico** added (some browsers and Google still ask for it).
- **Search Console:** asked Google to recrawl the home, shop, plant guide, areas, installations and staging pages.
  The home page was "Discovered - currently not indexed", so it should appear within a few days to a few weeks.

## Still to do (needs you)

1. **Google Business Profile** (biggest win for local searches like "statement plants Tustin").
   Create it at business.google.com as a *service-area business* and hide the home address.
   Use exactly the same name, phone and website as the site. Verification has to be done by you.
2. **Google reviews:** once the profile exists, text past buyers (Facebook Marketplace) the "Get more reviews" link from the profile.
   Keep `reviewSummary` in `src/config.js` accurate. Only list reviews that exist.
3. **Social and directory listings:** Instagram, Facebook, Yelp, Nextdoor, Houzz. Same name, phone and website everywhere.
   Put the Instagram and Facebook URLs in `src/config.js` (`instagram`, `facebook`): they feed the `sameAs` links Google reads.
4. **Bing Webmaster Tools:** sign in at bing.com/webmasters and choose "Import from Google Search Console". Takes two minutes.
5. **Check the claims on the site are still true:** the service area (LA, Inland Empire, North San Diego County), delivery pricing,
   maintenance plan details, and the review count (`reviewSummary` in `src/config.js`).
6. **Read the new city sections** (`CITY_EXTRA` in `src/guides.js`) and change anything that doesn't match what you know about those areas.
7. **Speed (optional):** Google PageSpeed scores the home page 77 on mobile, and 100 for accessibility, best practices and SEO.
   Most of the slowdown (730 ms of blocking time) is the Google tag and Meta Pixel loading right away.
   Loading them a few seconds after the page finishes would raise the score, but can miss visitors who leave in the first seconds.
   Since you run ads, this is your call.

## Habits that keep SEO healthy

- New journal post: if the headline is over 60 characters, fill in the SEO title.
- New page: give it its own title (60 characters or less) and description (about 155).
- Check Search Console > Pages once a month. A "not indexed" list that is mostly redirects and duplicates is normal.
