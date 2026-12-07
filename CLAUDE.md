# CLAUDE.md — context for Claude Code

## Project
Snowlog (working name): a web app for skiers and snowboarders. Owner: Lucia (speaks Spanish — reply to her in Spanish).
Goal: grow users first; monetisation (affiliate links, discount codes, premium) is secondary but planned.

Features: accounts; public/private profile with per-section privacy (stats, days calendar, visited resorts);
ski-day diary with a July→June season heatmap; world resorts map + list; resort pages with a link to the official
site and standardised 1–5 ratings (closed list in `js/ratings.js`); snow map of visited resorts (days per resort,
wishlist, compare with friends); "My closet": private clothes & gear by category (closed list in `js/gear.js`) with photos
and an SVG mannequin (`js/views/mannequin.js`). `data/brands.json` feeds brand autocomplete (keeps discount/affiliate fields).

## Tech rules
- Plain HTML/CSS/JS with ES modules, no build step, no npm dependencies in the browser. Serve with
  `python3 -m http.server` (modules don't load from file://).
- Libraries only from CDN: Leaflet (map, optional — the app must work if it fails), supabase-js via esm.sh.
- Data access ONLY through `js/store/*`. `local.js` (demo, localStorage) and `supabase.js` (production) must keep
  the same function names and return shapes. Any new feature = add the function to BOTH.
- Privacy is enforced in the database (RLS in `supabase/schema.sql`). Never rely on hiding things in the UI only.
  New tables need RLS policies. Never put the service_role key in the frontend.
- All visible text goes through `t()` in `js/i18n.js`, with both `en` and `es`.
- Escape user content with `esc()` before inserting HTML.
- Resort ids are permanent (reviews and days reference them). Never rename ids in `data/resorts.json`;
  fix data in `data/resort-overrides.json`.
- Rating categories: keep the list short and closed. Adding one = `js/ratings.js` + column in `reviews` +
  `resort_rating_summary` view.
- Resort data is OpenStreetMap/OpenSkiMap (ODbL): keep the attribution.
- Never invent reviews, ratings, discount codes or affiliate links. Use clearly marked TODO placeholders.
- Affiliate links must set `affiliate: true` so the disclosure shows.
- Gear categories: closed list. Adding one = `js/gear.js` + check in `gear_items.category` + i18n `gear.cat.*`
  (and `gear.searchSuffix.*`); give it a mannequin slot/shape in `js/views/mannequin.js` if it is worn.
- Closet photos go to the private Storage bucket `gear`, in a folder named after the user id (RLS on storage.objects).
- Paid third-party APIs (image search) only through Supabase Edge Functions (`supabase/functions/*`) with the key in
  `supabase secrets`, logged-in users only and a per-user daily limit in the database. Never call them from the browser.

## Pages (hash router in js/app.js)
`#/` home · `#/resorts` · `#/resort/:id` · `#/closet` · `#/me` · `#/u/:username` · `#/login`

## Roadmap
1. Web (now) → 2. PWA + community (friends, badges, season summary, discount codes) → 3. Store apps with Capacitor,
GPS tracking, premium.
