# cockpit-www

The landing page for [Cockpit](https://github.com/CaronSch/cockpit), with a live demo of the
workbench in it: <https://caronsch.github.io/cockpit-www/>

## How it is made

- **The page** is plain files: `index.html`, `styles/`, `src/site.js`, `assets/`. No framework,
  and nothing is compiled: the build only puts it beside the demo, whose copy of Cockpit's
  design tokens gives it the workbench's colours and fonts. It makes no third-party requests
  (its fonts are in `assets/`) and sets no cookies. Below 1024 px it only loads screenshots
  from the demo: take them again after recording a new one.
- **The demo** uses Cockpit's workbench and phone pages from the commit `cockpit.ref` names.
  Both connect through `demo/client.js` to the same `demo/daemon.js` in memory: one recorded
  stream, clock and set of answers from `demo/recording.json`. The replay opens windows as
  the agent works, until the visitor takes over. Drag, split, stack and switch workspaces as in
  Cockpit; anything that needs a real daemon answers "not in this demo".
- **Hosting** is GitHub Pages, free for a public repository. `.github/workflows/site.yml`
  checks and builds every pull request, and deploys every push to `main`. It builds the
  [original homepage and demo](https://caronsch.github.io/cockpit-www/v1/) from a pinned
  commit. The old `/cockpit-www/v2/` preview link redirects to the homepage.

## Working on it

```bash
bun install
bun run dev         # builds dist/ and serves it at http://localhost:4780/cockpit-www/
bun run typecheck   # tsc over JSDoc types
bun run test        # the playback arithmetic, and the recording's privacy check
```

`bun run dev` serves under `/cockpit-www/`, as GitHub Pages does, so a link that only works from
the root of an address fails here too. Only the Pages workflow adds the `/v1/` archive.

## Recording the demo

The recording is public the moment it is merged, so it is made in a clean room and checked
three times. `bun run record` gives the daemon a home, state and session folders of its own
(`/Users/Shared/home/you` on a Mac, kept until the next recording), none of this machine's
environment, and omp none of its instructions, skills, rules, extensions or MCP servers.
`bun run cut` lets through only the requests it lists, renames the room `/Users/you`, and stops
if the result still names the machine or a path outside the room. `bun run test` then looks
for the shapes of any machine's details (paths, addresses, time zones, tokens).

No check knows what an agent may read and repeat: keep the scene to the room's own project, show
no image from disk in it (the demo has no daemon to serve one), and read the recording through
before it is merged.

1. `bun run record`, and open the address it prints. The workbench must be empty: windows of
   yours mean the daemon is not in the clean room, so stop.
2. Start one agent in `~/code/search`. Leave it without a prompt. Add Scheduled runs on
   the right, showing all conversations.
3. Reload. This page load is the one visitors watch. Send: *How much faster is the new search
   index? Show me the load test and let me know when the canary finishes.*
4. Once Scheduled runs shows the upcoming check, put
   `{"requests":10000,"p95_ms":72,"errors":0}` in the room's `code/search/canary.json`.
   The search project and results are fixtures; the agent and its scheduled check are real.
5. Wait for the result in both windows. Reload once more. Open Stats and each of `load.csv`,
   `canary.json` and `README.md` in a File window. The conversation's scheduled-runs chip is
   gone once its run is seen, so ask the recorder for what it would open:
   `/api/schedule/runs?sessionFile=…`, the journal's path encoded as `URLSearchParams` does
   (`%2F`), with the `ac_token` cookie and the recorder's `Origin`. This records the answers
   without changing the scene.
6. Ctrl+C the recorder, then `bun run cut` (it takes the page load before the last as the
   scene) and `bun run dev`. Check the reading pauses in `demo/daemon.js` against the new
   reply. Capture the demo's end at 2×: `demo/` at 1318 by 751 for `assets/poster.webp` and
   `assets/poster.png` (link previews), `demo/phone.html` at 484 by 860 for `assets/phone.webp`.

## Moving to a newer Cockpit

Put the commit in `cockpit.ref` and record the demo again: the build refuses a recording made
from another commit, as the daemon's events and the page's requests change between them. It also
stops if Cockpit changes the hooks the demo uses for the phone, layout edits or chart framing.
