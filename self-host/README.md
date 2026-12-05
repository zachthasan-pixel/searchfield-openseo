# SearchfieldSEO

SearchfieldSEO adds an editorial workbench to OpenSEO v0.1.33. The full application and the studio share an origin. OpenSEO handles accounts, projects, provider connections and live research. SearchfieldSEO runs in your browser and keeps its imported queries and saved brief in local browser storage.

## Start on your computer

Install Docker Engine or Docker Desktop with Compose and allow at least 4 GiB of memory. Extract this ZIP, open a terminal in the SearchfieldSEO directory, and run the following commands.

```sh
sh configure.sh
docker compose up -d
docker compose logs -f init
```

After the log says “OpenSEO initialized and ready,” open **http://localhost:3001/** and create the first administrator account. Open **http://localhost:3001/studio/** for the workbench. The default port listens on the local machine. Your accounts and platform data use Docker volumes. Stop the services with `docker compose stop`.

## Use the workbench

1. Open the sample project or import the Queries CSV from a Search Console Performance report. Preview the rows, label the project, and select **Use this export**. A new current import replaces the existing imported project and its brief in that browser.
2. Use **Keyword explorer** to filter or sort queries. Select a query to see its evidence or bookmark it for your brief. The opportunity ranking uses impressions, click-through rate and position.
3. In **Rank tracking**, import an earlier export for the same property, search type and comparable period. Positive movement means an improvement. Queries absent from either file have no measured change.
4. **Page audit** accepts page-source HTML or a local HTML file. It checks eight signals in the supplied markup. For multi-page crawls use Site Audit in the live platform.
5. **Saved brief** exports an editable Markdown brief and CSV. Download a copy before clearing browser storage or starting another imported project.

## Connect live data

Edit the local `.env` and apply changes with `docker compose up -d --force-recreate init web crawl-gateway`.

| Feature | Connection |
| --- | --- |
| Live keyword research, rankings, domain and backlink reports | Set DATAFORSEO_API_KEY to your encoded DataForSEO credentials, or TREG_API_TOKEN. Provider charges depend on the calls you run. |
| Search Console and Analytics | Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, register the callbacks described in the upstream self-hosting guides, then connect the property in OpenSEO. |
| SearchfieldSEO live import | On localhost, choose **Sync Search Console** in the self-hosted workbench. On an HTTPS custom domain, use the live platform’s GSC Insights or import a CSV into SearchfieldSEO. Enter an OpenSEO API key from the same installation, choose a project and review the most recent 28-day export. The connector requests up to 500 rows. The key stays in memory during the dialog. |
| AI analysis | Set the provider credentials required by your chosen OpenSEO workflow. The optional SAM assistant uses OPENROUTER_API_KEY or a configured compatible model. |
| MCP | Use your installation’s public HTTPS origin followed by /mcp. SearchfieldSEO generates setup instructions for Codex, Claude Code and ChatGPT. Remote clients need an externally reachable HTTPS address. |

## Run on a server

The Docker configuration is also suitable for a Compose-based host such as Coolify. Keep the extracted studio directory, studio-nginx.conf, Compose files and .env next to one another. Set BETTER_AUTH_URL to the HTTPS address, point the reverse proxy at the web service on port 80 and forward WebSocket upgrades. Claim the first administrator account before opening access. Use the upstream Docker guide for backup and restoration.

## Source and attribution

The kit contains the SearchfieldSEO frontend in studio/, its editable parser wrapper and terrain generator in studio-source/, and the complete upstream source in OpenSEO-source.tar.gz. The shipped backend image is pinned to its published v0.1.33 digest. To compile the included source instead, run:

```sh
mkdir -p open-seo-source
tar -xzf OpenSEO-source.tar.gz -C open-seo-source
docker compose -f compose.yaml -f compose.build.yaml up -d --build
```

The upstream release is every-app/open-seo, commit 956421868597ed5abc68407232e735da55744545. OpenSEO is distributed under the included MIT license. SearchfieldSEO is independent of Every App. Font and parser notices are in studio/assets/. The landing page uses an original image of a glass lens on an open book. The guide includes a locally packaged walkthrough and timed English captions.

[OpenSEO source](https://github.com/every-app/open-seo/tree/956421868597ed5abc68407232e735da55744545) · [Upstream Docker guide](https://github.com/every-app/open-seo/blob/956421868597ed5abc68407232e735da55744545/docs/SELF_HOSTING_DOCKER.md)
