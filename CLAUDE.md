# SearchfieldSEO

Source of https://searchfieldseo.com. Static pages plus a small Cloudflare Worker. `README.md` explains the features and hosting in full.

## Key facts

- `dist/` is the website itself, not throwaway build output. Do not delete or ignore it. Only `dist/server/` is ignored by git.
- The `.html` files in `dist/` are generated. Edit `scripts/build-pages.py`, then rebuild.
- Files in `dist/assets/` (`.mjs`, styles, fonts, pictures) are edited directly.
- Colours and type are set out in `DESIGN.md`.

## Commands

    python3 -m http.server 8000 --bind 127.0.0.1 --directory dist   # preview
    python3 scripts/build-pages.py                                  # rebuild pages

Run all four checks after any change (Node 20 or later):

    node scripts/check-studio.mjs
    node scripts/check-search-console.mjs
    node scripts/check-weekly.mjs
    node scripts/check-revisions.mjs

## Deploy order

1. `python3 scripts/prepare.py` builds the downloads (needs internet)
2. `npm ci`, then `npm run build:worker`
3. Upload each ZIP in `dist/downloads/` to the `searchfieldseo-releases` bucket, named by its SHA-256
4. `npx wrangler deploy`

Skipping step 3 breaks the downloads. Deploy only when Zach asks.

## Do not

- Put `OPENAI_API_KEY` or `TURNSTILE_SECRET` in a file. They are Worker secrets.
- Remove the daily limits on suggestions (`REVISION_DAILY_LIMIT`, `REVISION_USER_DAILY_LIMIT`). They cap OpenAI spending.
- Store or log Google access tokens. They stay in the visitor's browser.
- Change the pinned OpenSEO version without updating it everywhere it appears.
