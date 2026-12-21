# PAC Tester – Cloudflare Pages

Static site with two Cloudflare Pages Functions (`/ip`, `/resolve`), deployed automatically by Cloudflare's Git integration on every push.

## Repository layout

```
.
├── functions/          # Pages Functions (run on Cloudflare's edge)
│   ├── ip.js           # GET /ip       -> caller's public IP (CF-Connecting-IP)
│   └── resolve.js      # GET /resolve  -> A records via DNS-over-HTTPS
└── public/             # Static assets (build output directory)
    ├── index.html
    ├── pacfunctions.html
    ├── favicon.ico
    ├── sitemap.txt
    └── _headers        # Cache-Control for static files
```

`functions/` must stay in the repo root (not inside `public/`).

## Cloudflare setup (one-time)

### 1. Create the Pages project

1. Sign in to the Cloudflare dashboard and open **Workers & Pages**.
2. Select **Create** → **Pages** → **Connect to Git**.
3. Authorise the **Cloudflare Pages** GitHub app if prompted, and grant it access to this repository only.
4. Select this repository and choose **Begin setup**.

### 2. Configure the build

| Setting | Value |
|---|---|
| Project name | `pactester` (becomes `pactester.pages.dev`) |
| Production branch | `main` |
| Framework preset | `None` |
| Build command | *(leave empty)* |
| Build output directory | `public` |
| Root directory | *(leave empty – repo root)* |
| Environment variables | none required |

Select **Save and Deploy**. The first deployment should complete in under a minute.

### 3. Verify on the `pages.dev` URL

```bash
curl -i https://pactester.pages.dev/
curl -i https://pactester.pages.dev/ip                       # your IP, Cache-Control: no-store
curl -s "https://pactester.pages.dev/resolve?name=example.com" # {"Question":[...],"Answer":[...]}
curl -sI https://pactester.pages.dev/favicon.ico | grep -i cache-control  # public, max-age=14400
```

### 4. Add the custom domain

1. In the project, open **Custom domains** → **Set up a custom domain**.
2. Enter `pactester.brdbnt.com` and continue.
3. If `brdbnt.com` is on Cloudflare DNS, the CNAME is created for you. Otherwise, add a `CNAME` for `pactester` pointing to `pactester.pages.dev` at your DNS provider.
4. Wait for the domain status to show **Active** (TLS certificate issued).

> Cutting over from Azure: the existing DNS record for `pactester` must be replaced. Lower its TTL in advance and test fully on `pages.dev` first.

### 5. Branch deployments (optional)

Under **Settings** → **Builds & deployments** → **Branch control**, choose whether non-`main` branches get preview deployments (`<branch>.pactester.pages.dev`). Previews are on by default.

## Day-to-day

- Push to `main` → production deploy.
- Push to any other branch → preview deploy (if enabled).
- Deployment history, logs and one-click rollback: project → **Deployments**.

## Local development

```bash
npx wrangler pages dev public
```

Serves `public/` and runs `functions/` locally at `http://localhost:8788`.

## Notes

- `/ip` reads `CF-Connecting-IP`; no `X-Forwarded-For` parsing is needed.
- `/resolve` queries public DNS (Cloudflare DoH), not a server-local resolver, so internal/split-horizon names will not resolve.
- `_headers` applies to static files only; Function responses set their own headers.
- Pages serves clean URLs: `/index.html` → `/`, `/pacfunctions.html` → `/pacfunctions`.
