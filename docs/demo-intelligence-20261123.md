# Demo intelligence — 23/11/2026

## Delivered and verified

- Gemini connectivity and the complete coaching function were exercised with synthetic data. Both returned Gemini / gemini-2.5-flash. No player data was used for these probes.
- Demo reference built from 77 eligible matches, 584 players and 11,006 eligible duels (10,605 with preaim). Quantiles are observations of this parser's indexed cohort, not professional benchmarks or labels of fair play.
- Model card: data/models/demo-reference.json. No Steam IDs or per-player raw data are serialized in the model. Minimum coverage: 50 matches, 30 players, 2,000 duels. These are product sampling gates, not a claim of statistical sufficiency for cheat detection.
- saveTickStats schedules a coalesced refresh after evidence is saved. It reads the latest 500 match records, writes a separate file and replaces the previous model atomically; failures preserve the previous model. Verified this path against Supabase. Manual rebuild: npm run learn:demos (DATABASE_URL required; this command reads the archive).
- Match and player coaching prompts include the unlabelled reference context. Cache keys include reference generatedAt, so a rebuilt reference expires the previous coaching context. This is context augmentation plus empirical statistics, NOT fine-tuning Gemini or a supervised cheat classifier.
- Profile Demo intelligence shows per-player readiness, model coverage, provider configuration and report generation for the signed-in owner. Guest users get sign-in; other signed-in users get their own profile. Existing requireOwner server guards remain.
- Existing flag rules retain their sample gates and uncertainty: repeated rapid first shots and rapid/precise preaim. Flags are review suggestions with example demo ticks, never cheating probabilities or clean-player verdicts. Wxrst browser verification showed 64 eligible matches / 1,051 duels and no configured pattern triggered.
- New public GET /api/analysis/status exposes configuration booleans and the aggregate model card only. It does not probe the paid provider on every request or disclose API keys. Configuration is not provider health.

## Leaderboard

Migration 20261123_latest_leaderboard.sql was applied. It selects each player's latest match within the requested mode before sorting ranks, includes existing ghost profile names/avatars and does not substitute an older peak rank. The latest record with no rank does not inherit an obsolete one. Function is callable only by service_role, not anon/authenticated. API validates modes, returns no-store and the page refreshes every 30 seconds. All 100 returned Premier entries independently reconciled with the latest recorded rank, with zero mismatches. This is an indexed-match leaderboard, not a live worldwide Valve ranking.

## Steam shortcut

/tools contains a copyable bookmarklet that checks the exact Steam hostname and extracts the profile ID/vanity from the path. It opens this installation with noopener/noreferrer. It reads no cookies. Unit tests execute the generated code and confirm valid profiles and rejection of lookalike hosts/unsupported paths. It is not a browser extension: the user must add the copied code to a bookmark URL.

## Map artwork

20 static assets (10 thumbnails and 10 icons) downloaded, decoded and stored locally as WebP. Source URLs and hashes: docs/map-assets-manifest.json. Attribution remains Valve and respective map authors. Source catalog: https://github.com/MurkyYT/cs2-map-icons . Includes Cache. getMapThumbnail is used for cards/profile banners; getMapImage remains the existing radar lookup for Map2D, so these visual changes do not change heatmap coordinates or silently substitute thumbnails for radars. All ten recent match images were confirmed loaded in the browser.

## Remaining work

1. A supervised suspicious-play model needs independently reviewed duel labels, an adjudication process, rank/map/weapon controls, held-out players and matches, and measured false positives. The unlabelled distribution is not that model.
2. Validate geometry, exposure and advanced metrics against manually inspected examples before using percentile extremes to set public flags. Do not tune a threshold to make a particular player appear suspicious.
3. Continue data-quality audits and provider-output checks; AI prose can still be wrong and must remain estimated. Missing telemetry is not zero or evidence of fair play.
4. Deployment needs a persistent shared model store or a dedicated reference job; the current JSON model is local to the working directory. Multiple machines do not automatically share it. The 30-second refresh timer is best effort; manual rebuild remains available.
5. Global live rankings, automatic browser-extension injection, push notifications and a reviewed-training dashboard are not implemented by this batch.

## Validation

104 tests passed; TypeScript and production build passed. Added model eligibility/deduplication/missing-data tests and an executed bookmarklet guard test. Browser verified profile readiness, Tools, 100-row leaderboard and loaded map thumbnails. Floorplan updated to 240 code files, 32 routes, complete descriptions, zero unassigned files; the intentional public-discovery notice remains.
