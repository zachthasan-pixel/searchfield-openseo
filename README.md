# SearchfieldSEO

SearchfieldSEO is an independent OpenSEO workbench for editors and publishers. Use a Google Search Console Queries export to find promising search terms, compare two periods, audit page HTML, and turn selected queries into a downloadable writing assignment. The included publishing dataset works offline and doubles as a guided example.

[Open the studio](https://searchfieldseo.com) · Questions and audit requests: [hello@searchfieldseo.com](mailto:hello@searchfieldseo.com)

## Run the studio

From the project root, start a local server with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8000/. Imported project data and saved briefs stay in the browser that imported them. In a fresh source checkout, run `python3 scripts/prepare.py` to enable the downloadable packages on the Self-hosting page.

## Pages

| Page | What you can do |
| --- | --- |
| Home | Explore the four tools and open the narrated walkthrough. |
| Workspace overview | Review impressions, clicks, CTR, position distribution and priority queries. |
| Keyword explorer | Search, sort, filter by opportunity, inspect a query, and save it to a brief. |
| Rank tracking | Compare two exports and filter by position movement. |
| Page audit | Check eight on-page signals from a saved HTML file or pasted source. |
| Saved brief | Set an editorial goal and export a Markdown brief or selected queries as CSV. |
| Weekly editorial shortlist | Review up to three cross-property editorial or monitoring assignments, inspect page-specific queries, and export a brief. |
| Revision tracker | Record a published edit, preview its search baseline and compare two 28-day windows. |
| Search Console | Connect a verified Google property, compare page clicks, and write revision briefs. |
| Getting started | Watch the captioned 26-second guide and download a practice dataset. |
| Agent setup | Generate instructions for connecting an agent to an OpenSEO server. |
| Self-hosting | Download the Docker edition and complete project source. |
| Sample audit report | See the format of the paid written audit, using an invented example site. |

## Hosted Google Search Console

The Search Console page uses Google Identity Services with the read-only `webmasters.readonly` scope. Enable the Google Search Console API in the Google Cloud project, configure its OAuth audience and testing users when required, and create a Web application OAuth client with the studio origin in Authorized JavaScript origins. This installation accepts the custom origin `https://searchfieldseo.com` and the original studio origin `https://searchfield-seo-studio.breezy-gnat-9251.chatgpt.site`. Each origin has its own browser storage, so past briefs and revision history remain at the address where they were saved. The hosted installation supplies its own public client ID. On a fresh local or self-hosted copy, enter your own public Google client ID in connection settings. To configure it for every browser on your deployment, set both `GOOGLE_CLIENT_ORIGINS` and `DEFAULT_GOOGLE_CLIENT_ID` in `dist/assets/search-console.mjs`. Access tokens live in memory and requests go directly to Google.

Choose a property and compare two consecutive 7-, 28- or 90-day periods of finalized web-search data. Results are ranked by lost clicks. An exact-page check handles URLs missing from the later top rows. Select **Create revision brief** to edit the assignment, save it in the current browser, or download Markdown.

## Suggest a revision

In the hosted studio, open a live Search Console or Weekly shortlist brief and choose **Suggest a revision**. SearchfieldSEO reads the public page and its page-specific Google queries, then asks OpenAI for one passage edit. You can edit the replacement, add it to the assignment, and save or export the brief. The publisher’s page is never modified. When the public page cannot be read automatically, paste a paragraph from it. If the recent period has no query rows, the editor checks the preceding comparison period and labels the evidence dates. Sample briefs do not call the API.

The protected, same-origin worker uses the server-side `OPENAI_API_KEY`. Only a requested suggestion calls OpenAI. Suggestions are capped each UTC day at 100 for the whole site and 10 per signed-in person; set `REVISION_DAILY_LIMIT` and `REVISION_USER_DAILY_LIMIT` on the Worker to change either. Each suggestion writes a small marker to the `RELEASES` bucket under `limits/<day>/`, with the person stored as a hash, and goes ahead only if the day’s markers are within both limits, so requests arriving together cannot pass the cap; a burst that would cross a limit is refused and can be retried. A suggestion is also refused when it cannot be counted. Old markers can be deleted from the bucket at any time. The Google access token stays in the browser. The static local and Docker editions provide the rest of the editorial workbench. On Cloudflare, `wrangler.jsonc` sets `SUGGESTIONS` to `public`: there is no sign-in, each request must pass a Turnstile check (`TURNSTILE_SITE_KEY` variable, `TURNSTILE_SECRET` secret), the per-person limit applies to the visitor’s address, and the upload endpoint is off, so each ZIP is uploaded to the bucket under its SHA-256 with `wrangler r2 object put`. To build the hosted Worker from source, build the two downloads, run `npm ci`, then `npm run build:worker`. The Sites deployment uses a private audience and an R2 binding named `RELEASES` for the downloadable ZIPs. After deployment upload each compiled ZIP by PUT to `/api/release-download/<filename>` through the authenticated Sites gateway. The worker verifies the exact expected size and SHA-256 before storing it.

## Weekly shortlist

Open `weekly-shortlist.html` and choose the verified properties for the edition. The comparison uses two consecutive 28-day periods ending on the most recent finalized Sunday shared by the available properties. Confirmed click losses, low click-through on pages with visibility, and queries worth a closer look take priority over monitoring small samples. The page shows any unavailable properties. Each card can load query evidence from Google and open an editable brief. An explicitly labeled sample works without Google access.

## Revision tracker

On a live page brief, choose **I updated this page**. Preview the exact URL’s pre-edit data, enter the Pacific publication date and describe the edit. The tracker stores records on this browser. It excludes publication day and refreshes from Google when opened and connected. It marks partial baselines and waits for the full post-edit window before comparing the two periods. Both windows show page totals and leading queries.

## Build and test

The pages, artwork, fonts, and walkthrough are already built. To regenerate page HTML after editing the templates or to test the data model, parser, and MCP client contract, run these commands. The test requires Node.js 20 or later.

```sh
python3 scripts/build-pages.py
node scripts/check-studio.mjs
node scripts/check-search-console.mjs
node scripts/check-weekly.mjs
node scripts/check-revisions.mjs
```

Build the downloads for a hosted copy with Git, Python 3, and an internet connection.

```sh
python3 scripts/prepare.py
```

This creates the source ZIP, README download and Docker kit in `dist/downloads/`. The Docker kit includes the original OpenSEO v0.1.33 source snapshot. Live keyword and backlink research, Google OAuth, and live Search Console import require a configured server and the corresponding provider credentials.

[Self-hosting instructions](self-host/README.md) · [Pinned OpenSEO source](https://github.com/every-app/open-seo/tree/956421868597ed5abc68407232e735da55744545)

## Project layout

The website is in `dist/`. Page templates, tests, packaging scripts, and the editable walkthrough are in `scripts/`. Docker configuration and upstream license are in `self-host/`. Design tokens and typography are documented in `DESIGN.md`. Font, parser, and dependency licenses accompany their assets.

REA 7.0 analyzed upstream landing, feature, onboarding, and navigation code at revision `956421868597ed5abc68407232e735da55744545` to inform the information architecture. SearchfieldSEO adds its own local workbench, visual design, copy, and original walkthrough.

## License

SearchfieldSEO is released under the [MIT License](LICENSE). The bundled OpenSEO snapshot keeps its own MIT license in `self-host/OPEN-SEO-LICENSE.txt`; font and parser licenses accompany their assets in `dist/assets/`.
