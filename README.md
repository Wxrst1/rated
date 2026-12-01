<div align="center">
  <img src="brand/v2/directions/B-slant/logo-dark.svg" alt="Rated" width="220" />

  <h3>Demo-Verified CS2 Analytics &amp; Match Intelligence</h3>

  [![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
  [![Stack: React 19 + Vite + Express](https://img.shields.io/badge/Stack-React%2019%20%2B%20Vite%20%2B%20Express-black)](https://vitejs.dev/)
  [![Deploy: Docker / Render](https://img.shields.io/badge/Deploy-Docker%20%2F%20Render-84cc16)](./render.yaml)

  <p align="center">
    <b>Observational CS2 Telemetry. Zero Speculation.</b><br>
    Demo-verified Premier &amp; Competitive stats, Rated Trust, 2D tactical replays, AI Demo Coach, Map Veto Advisor, and Discord Bot.
  </p>
</div>

<hr />

## Overview

**Rated** is a demo-verified Counter-Strike 2 analytics platform built around real match telemetry. By parsing official CS2 demos and integrating with Steam and FACEIT, Rated builds structured player dossiers, match momentum timelines, 2D tactical replays, and actionable coaching reports.

## Key Features

- **Demo-Verified Player Profiles**: Premier progression, competitive map ranks, career combat &amp; role-aware impact, squad synergy, and teammate-verified reviews.
- **Rated Trust**: Observational account &amp; match integrity signals with transparent sample gating (never cheat/clean verdicts).
- **2D Tactical Replay &amp; Momentum Timeline**: Round-by-round 2D playback, deep-linked rounds (`?round=N`), PNG round cards, and WebM clip recording.
- **AI Demo Coach &amp; Weekly Drills**: Telemetry-grounded match &amp; profile reviews with weekly practice drills (Gemini / OpenAI-compatible / deterministic fallback).
- **Premier Map Pool &amp; Veto Advisor**: Personal map pool recommendations, head-to-head veto strategy, and 5v5 Lobby &amp; FACEIT Room scanner.
- **Discord Bot &amp; Dynamic OG Cards**: `/rated lookup` and `/rated veto` slash commands plus server-rendered 1200×630 PNG preview cards.

## Tech Stack

- **Frontend**: React 19, Vite 6, Tailwind CSS 4, `@astryxdesign/core`
- **Backend**: Node.js, Express, TypeScript (`tsx`)
- **Demo Parsing &amp; Rendering**: `@laihoe/demoparser2`, `cs2parser`, `@resvg/resvg-js`
- **Database**: Supabase (PostgreSQL)
- **AI Layer**: Google Gemini (`gemini-2.5-flash`) / OpenAI-compatible API / deterministic engine
- **Authentication**: Passport.js (Steam OpenID)

## Getting Started

### Prerequisites

- **Node.js**: v22.x recommended
- **Supabase**: Active project with the schema in `master_schema.sql` and `migrations/`

### Local Installation

1. **Clone the repository**:
   ```bash
   git clone https://github.com/Wxrst1/rated.git
   cd rated
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment**:
   Copy `.env.example` to `.env` and fill in your keys (`STEAM_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, etc.).

4. **Start local development**:
   ```bash
   npm run dev
   ```
   *(Use `npm run dev:nobot` to run without the Steam Bot while production handles it.)*

5. **Verify**:
   ```bash
   npm run lint
   npm test
   npm run build
   ```

---

<p align="center">
  Developed by <b>Wxrst1</b>
</p>

### Security setup

Run the Express entry point (`npm start`) as the only public backend. Set
`NODE_ENV=production`, an HTTPS `APP_URL`, a random `SESSION_SECRET` of at
least 32 characters, `REDIS_URL`, and the server-only `SUPABASE_SERVICE_ROLE_KEY`.
For a same-machine TLS reverse proxy set `TRUST_PROXY=loopback` and
`BIND_HOST=127.0.0.1`. Never include the service key in the client bundle.

Back up existing Supabase data and apply
`migrations/001_backend_only_access.sql` before reopening public traffic.
It removes direct access for anonymous and authenticated Supabase roles;
the Express backend continues using the server role. Verify both paths
with the keys for your deployment.

The Steam bot stores its data outside the repository by default, in
`~/.ratedgg/steam-bot`. Move any local token there privately or authenticate
again with a temporary `STEAM_GUARD_CODE` supplied to the process. Remove
the code after login. Rotate old FACEIT and session secrets before deploying.
Validate Steam login, replay download, and logout in staging.

### Demo visibility audit

Run `npm exec -- tsx scripts/audit-demo-visibility.ts path/to/match.dem` to inspect timing and aim estimates without changing stored matches. The output includes the calculation version, whether collision data was loaded, and the number of smoke windows reconstructed from demo events.

To enable the wall check, set `RATED_MAP_COLLISION_DIR` to a directory with geometry extracted for the same map build as the demo. A file such as `de_cache.json` contains an array of world-space solid bounds, for example `[{"min":{"x":20,"y":30,"z":0},"max":{"x":30,"y":50,"z":128}}]`. That example is a test shape. Real map geometry must be supplied separately. Coarse boxes can hide valid sight lines, so compare detections with the replay before treating the estimates as validated.

For the actual Cache geometry from a local CS2 installation, export the world physics model with Source 2 Viewer CLI:

```powershell
Source2Viewer-CLI.exe -i "<CS2>/game/csgo/maps/de_cache.vpk" -f "maps/de_cache/world_physics.vmdl_c" -o temp-demos/cache-geometry --gltf_export_format glb
New-Item -ItemType Directory -Force temp-demos/map-collision
Copy-Item -LiteralPath temp-demos/cache-geometry/maps/de_cache/world_physics_physics.glb -Destination temp-demos/map-collision/de_cache.glb
```

The default geometry directory is `temp-demos/map-collision`. Match the geometry to the map build in the replay. A GLB from this export is preferred to the optional collision-box JSON. The loader uses opaque world triangles and skips player clips, grenade clips, glass and chain-link surfaces.

To export every installed Competitive, Hostage and Arms Race map in one pass, run `./scripts/export-map-collision.ps1 -Source2Viewer "<path to Source2Viewer-CLI.exe>" -MapsDirectory "<CS2>/game/csgo/maps"`. Existing exports are reused. Move the old export out of the output directory before regenerating geometry for a different map build.

Pass a second path to the visibility audit to save the duel-by-duel JSON. Each record includes the attacker, target, weapon, exposure/fire/damage ticks and the reason it was accepted or excluded. The audit checks event ordering. Use the demo's player POV and its damage tick to verify the observed exposure independently.

Time to Damage and Reaction Time use the first inferred exposure in an engagement. Exposure uses view angle, map collision and reconstructed smoke windows. The parser excludes engagements overlapping a recorded flash on the attacker and uses the replay's concrete weapon-fire event when a damage event reports a shared weapon name. Crosshair Placement measures the angle at firing and Preaim uses the snapshot five ticks before firing. The profile shows the number of matches with a usable value for each metric.

Rated Rating uses kills, deaths, assists and damage per round. It is a local calculation with no calibrated equivalence to other services. Aim and utility are shown as individual measured statistics. A composite positioning score needs labelled replay situations and a separate set of matches for validation.

Use `scripts/score-pov-review.ps1 -ReviewCsv <observations.csv> -AnswerKey <parser-estimates.json> -Output <results.json>` after reviewing a sample in CS2. Record the reviewer and independently observed demo ticks in the CSV. Keep the answer key separate during the review. Leave a tick blank if it could not be observed, and record conditions such as flash or smoke in the conditions column. The report shows comparable observations, missing parser estimates and mean absolute error in ticks for visibility, firing and damage. The damage anchor is a seek reference and should not be copied into the observed tick.

### Recalculate stored telemetry

`npm run reprocess` checks stored replay URLs and writes a per-match report under `temp-demos/reprocess-reports`. Use `-- --apply` to save the four telemetry metrics after the replay passes the map, score, roster and collision checks. For a single match, pass `--match=<UUID>`. Add `--demo=<local.dem>` to validate a local replay for that match. Use `--matches=<UUID>,<UUID>` to retry up to 50 specific matches. Missing URLs are reported separately. The command returns a nonzero exit code when a match fails validation or a write is incomplete.
