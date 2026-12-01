# Landing data — 23/11/2026

- Platform database totals use a 15-second server cache. Queue activity is read live on every request, independently of Redis connectivity, and includes crawler, metadata, download and parse stages. This number counts jobs, not unique users or matches.
- Home refreshes statistics, recent matches and Premier leaderboard every 15 seconds, also refreshing on window focus. Requests time out after 10 seconds. Failures are explicit; previous totals are replaced by dashes and stale leaderboard data is not displayed as current.
- Zero queued/active jobs is labelled Queue idle without the animated live dot. It does not claim that the Steam bot is connected or offline.
- The match feed already projects metricQuality from round_history; Home passes that evidence to the quality chip. Raw round telemetry is not returned to the landing page.
- Anonymous feed scores do not imply visitor victory or defeat. Win/loss is shown only when returned for an authenticated participant.
- Browser verification observed 11 registered player records, 82 match records, Queue idle 0, a real update time and recorded ADR/KAST statuses. These totals do not count every participant row as a registered player.
- Validation: 101 tests passed, TypeScript passed and production build passed (existing bundle size warning remains).

## Coverage counters — 23/11/2026

The hero now shows Players indexed (637 at verification), Matches indexed (82) and Maps covered (7), rather than registered accounts or queue jobs. PostgreSQL platform_coverage() calculates distinct human Steam IDs from player_match_stats and normalized known map names. The backend-only function was applied and permissions verified; it returns aggregates only. Migration 20261123_platform_coverage.sql is included in the ordered migration manifest. Statistics cache namespace was changed to platform:coverage:v1 to avoid old account counts. Browser verification confirmed all three totals.
