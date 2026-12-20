# Hockey Lineup: deploying

The app is plain files (`index.html`, `drills.js`, `drills.css`, `sw.js`, icons) served by a
Cloudflare Worker (`worker.js`), which also runs the sync endpoints. There's no build step.

| Where | Address | Data |
|---|---|---|
| Live | `https://hockeylineup.com` | The coaches' real team and drill sync |
| Staging | `https://lineup-staging.sht5svr45m.workers.dev` | Its own empty KV storage, for testing only |

## Test a change on staging first

From this folder:

```bash
cd ~/Library/Mobile\ Documents/com~apple~CloudDocs/Documents/Claude/hockey-lineup
```

```bash
npx wrangler deploy --env staging
```

Open the staging address on the iPhone, then use Share → **Add to Home Screen** to test it as an app.
The staging home-screen app keeps its own data, separate from the live one.

## Release to the live site

Bump `APPVER` in `index.html` and `CACHE` in `sw.js` to the same new number, commit, then:

```bash
npm run deploy
```

Phones pick up the new version the next time the app is opened.

## Sync endpoints

| Endpoint | KV key | What |
|---|---|---|
| `/api/sync/<code>` | `team:<code>` | Roster, lines, games (shared with coaching staff) |
| `/api/drills/<code>` | `drills:<code>` | Drill library and practice plans (v18+, beta). Separate code, merged per item |

## Drills and Practice tabs (beta)

Hidden by default. Turn it on per device under **Roster → Drills & practice (beta)**.
