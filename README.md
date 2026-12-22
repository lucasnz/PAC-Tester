# PAC Tester – Cloudflare Pages

Static site with two Cloudflare Pages Functions (`/ip`, `/resolve`), deployed automatically by Cloudflare's Git integration on every push.

## Repository layout

```
.
├── functions/                # Pages Functions (run on Cloudflare's edge) - must stay in the repo root
│   ├── ip.js                 # GET /ip       -> caller's public IP (CF-Connecting-IP)
│   └── resolve.js            # GET /resolve  -> A records via DNS-over-HTTPS
├── public/                   # Everything served to browsers (build output directory)
│   ├── index.html            # PAC tester
│   ├── pacfunctions.html     # PAC function reference
│   ├── favicon.ico
│   ├── sitemap.txt
│   ├── _headers              # Cache-Control for static files
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── ascii_pac_utils.js   # Mozilla PAC helper functions (upstream copy)
│       ├── evalPac.js           # Runs the PAC script and logs calls
│       └── pacfunctions.js      # "See this example in PAC Tester" links
├── check-deps.sh             # Reports outdated/vulnerable CDN libraries and SRI problems
├── update-cdn-deps.sh        # Updates CDN libraries (same major) and their SRI hashes
└── README.md
```

No Cloudflare config file is required. All build settings are set once in the dashboard (below).

## Cloudflare setup (one-time)

### 1. Create the Pages project

> **Watch out:** Cloudflare's dashboard now defaults to creating a **Worker**, not a Pages project. If you see a "Workers Builds" screen or are asked for a deploy command, you are on the wrong path. This site needs a **Pages** project.

1. Sign in to the Cloudflare dashboard and open **Workers & Pages**.
2. Select **Create application**.
3. At the **bottom** of the page, select the link to continue to Pages (**Get started** or **Continue to Pages**).
4. Select **Import an existing Git repository**, then **GitHub**.
5. If prompted, install the Cloudflare GitHub app. Choose **Only select repositories** and pick this repository.
6. Select this repository and choose **Begin setup**.

### 2. Configure the build (Set up builds and deployments)

| Setting | Value |
|---|---|
| Project name | `pactester` (becomes `pactester.pages.dev`) |
| Production branch | `main` |
| Framework preset | `None` |
| Build command | *(leave empty)* |
| Build output directory | `public` |
| Root directory (advanced) | *(leave empty – repo root, so `functions/` is found)* |
| Environment variables | none required |

Select **Save and Deploy**. The build log should show the Functions being compiled from `/functions` and the assets uploaded from `public`.

### 3. Verify on the `pages.dev` URL

```bash
curl -I  https://pactester.pages.dev/                                   # 200
curl -I  https://pactester.pages.dev/pacfunctions                       # 200
curl -i  https://pactester.pages.dev/ip                                 # your IP, Cache-Control: no-store
curl -s "https://pactester.pages.dev/resolve?name=example.com"          # {"Question":[...],"Answer":[...]}
curl -sI https://pactester.pages.dev/css/style.css | grep -i cache-control   # public, max-age=14400
```

In a browser, check that the Source IP box fills in, **Test Proxy PAC** works, and an example link on the PAC Functions page opens the tester with that example loaded.

### 4. Add the custom domain

1. In the project, open the **Custom domains** tab → **Set up a custom domain**.
2. Enter `pactester.brdbnt.com` and continue.
3. If `brdbnt.com` is on Cloudflare DNS, the CNAME is created for you. Otherwise, add a `CNAME` for `pactester` pointing to `pactester.pages.dev` at your DNS provider.
4. Wait for the domain status to show **Active** (TLS certificate issued).

> **Cutting over from Azure:** the existing `pactester` DNS record must be replaced. Lower its TTL in advance and test fully on `pages.dev` first.

### 5. Branch deployments (optional)

Under **Settings** → **Build** → **Branch control**, choose whether non-`main` branches get preview deployments (`<branch>.pactester.pages.dev`). The connected repository and build settings are also managed under **Settings** → **Build**.

## Day-to-day

- Push to `main` → production deploy.
- Push to any other branch → preview deploy (if enabled).
- Deployment history, build logs and rollback: project → **Deployments**.

## Dependencies

The site loads CodeMirror 5 and JSHint from cdnjs with SRI hashes.

```bash
./check-deps.sh            # versions, npm audit, SRI hashes, ascii_pac_utils.js vs upstream
./update-cdn-deps.sh       # move to latest same-major release on cdnjs, recompute SRI, stage changes
git diff --cached && git commit -m "Update CDN libraries"
```

Stay on CodeMirror 5 – version 6 has a different API. `npm audit` reports lodash/minimatch advisories via JSHint; these affect JSHint's Node/CLI use, not the in-browser linting this site does.

## Local development

```bash
npx wrangler pages dev public
```

Serves `public/` and runs `functions/` locally at `http://localhost:8788`.

## Optional: `wrangler.toml`

Not needed for deployment. If you add one to the repo root, Cloudflare treats it as the source of truth for the project and reads the output directory from it instead of the dashboard:

```toml
name = "pactester"                 # must match the Pages project name
pages_build_output_dir = "./public"
compatibility_date = "2026-12-01"
```

With this file, `npx wrangler pages dev` works without the `public` argument. Before adding it to an existing project, compare it with `npx wrangler pages download config`.

## Notes

- `/ip` reads `CF-Connecting-IP`; no `X-Forwarded-For` parsing is needed. The page only accepts an IPv4 address, so IPv6 visitors need to enter their IP manually.
- `/resolve` queries public DNS (Cloudflare DoH), not a server-local resolver, so internal/split-horizon names will not resolve. Use **Override dnsResolve** for those.
- `_headers` applies to static files only; Function responses set their own headers.
- Pages serves clean URLs: `/index.html` → `/`, `/pacfunctions.html` → `/pacfunctions` (old links redirect).
- Examples are passed from the PAC Functions page to the tester in the URL fragment (`/#pac=…`), which is never sent to the server.
