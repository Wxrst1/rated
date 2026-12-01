<div align="center">
  <img src="README_assets/banner.png" alt="Rated.GG Banner" width="1200" style="border-radius: 12px; margin-bottom: 24px; box-shadow: 0 20px 50px rgba(0,0,0,0.5);" />

  # 🚀 Rated.GG
  ### *The Ultimate Forensic Dossier for CS2 Players*

  [![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
  [![Stack: Next.js + Vite](https://img.shields.io/badge/Stack-Next.js%20%2B%20Vite-black?logo=nextdotjs)](https://nextjs.org/)
  [![Intelligence: Automated Forensic Sync](https://img.shields.io/badge/Intelligence-Automated%20Forensic%20Sync-teal)](https://github.com/Wxrst1/Rated.GG)

  <p align="center">
    <b>Track, Analyze, and Validate.</b><br>
    The world's most advanced Counter-Strike forensic intelligence engine, designed for high-precision profiling and competitive validation.
  </p>
</div>

<hr />

## 🔍 Overview

**Rated.GG** is more than just a stats tracker. It is a forensic intelligence platform that bridges the gap between raw match data and actionable player profiling. By integrating with Steam, Faceit, and Leetify, Rated.GG provides a **deep-dive forensic dossier** for any player, exposing metrics that standard trackers ignore.

## ✨ Key Features

- **🛡️ Forensic Dossier Extraction (DEX)**: Automated profiling of any player using Steam IDs or vanity URLs.
- **⚡ Automated Match Sync**: Real-time synchronization of match history across multiple platforms.
- **📊 Advanced Biometry & Metrics**: 
  - **Reaction Time (RT)** & **Time-to-Damage (TTD)**.
  - **Preaim Accuracy** & **Crosshair Placement (CHP)**.
  - **Wallbang & Smoke Efficiency** tracking.
- **🌟 Community Reputation Engine**: A decentralized validation system where the community can vouch for or flag players based on their in-game integrity.
- **🎯 Live Match Intelligence**: Real-time dashboard to monitor ongoing matches and opponent histories.
- **📦 Global Tracking Synergy**: Integrated links to Leetify, CSStats, Faceit, and Steam profiles.

## 🛠️ Tech Stack

Built with a performance-first architecture to handle high-frequency data ingestion and heavy forensic processing.

- **Frontend**: [React 19](https://react.dev/), [Vite](https://vitejs.dev/), [Framer Motion](https://www.framer.com/motion/), [Tailwind CSS](https://tailwindcss.com/)
- **Backend Orchestration**: [Node.js (Express)](https://expressjs.com/), [tsx](https://github.com/esbuild-kit/tsx)
- **Data Persistence**: [Supabase (PostgreSQL)](https://supabase.com/), [SQLite](https://sqlite.org/) (Local caching)
- **Task Queueing**: [Redis](https://redis.io/) + [BullMQ](https://bullmq.io/) (Forensic Demo Processing)
- **Intelligence Layer**: [Google Gemini AI](https://ai.google.dev/) (Pattern Recognition & Analysis)
- **Authentication**: [Passport.js (Steam Strategy)](https://www.passportjs.org/packages/passport-steam/)

## 🚀 Getting Started

### Prerequisites

- **Node.js**: v18.x or higher
- **Redis**: Running instance for match processing queues
- **Supabase**: Active project with the provided schema

### Local Installation

1. **Clone the repository**:
   ```bash
   git clone https://github.com/Wxrst1/Rated.GG.git
   cd Rated.GG
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment**:
   Create a `.env` file from the provided ` .env.example` and fill in your API keys.
   ```env
   STEAM_API_KEY=your_key
   SUPABASE_URL=your_url
   SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
   ```

4. **Initialize Database**:
   Run the SQL scripts in `supabase_setup.sql` on your Supabase dashboard or via CLI.

5. **Start the Engine**:
   ```bash
   npm run dev
   ```

## 🤝 Contributing

We welcome forensic experts and developers to contribute to the Rated.GG engine. Please feel free to open issues or submit pull requests.

---

<p align="center">
  Developed with ❤️ by <b>Wxrst1</b>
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
