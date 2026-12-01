# Server layout

`server.ts` remains the executable entry point used by the existing npm commands.
It creates the same Supabase client, checks connectivity, assembles the HTTP app
and starts the server. Route modules receive only their required dependencies.
Importing a route module does not start Steam, queue workers or scheduled jobs.

| Location | Responsibility |
|---|---|
| `server/middleware.ts` | Production requirements, headers, request logging and API fallbacks |
| `server/session.ts` | Existing session storage, Redis fallback and Steam Passport setup |
| `server/startup.ts` | Vite/static serving, listening, bot startup and queue recovery |
| `server/routes/` | Full-path HTTP registrations grouped by feature |
| `server/services/` | External player lookup and batch profile enrichment |
| `server/profile/` | History loading/merging, summary calculations, encounters and rank helpers |
| `server/types.ts` | Dependency types; no runtime initialization |

Registration functions remain separate where the original routes were interleaved.
This preserves the ordering of public platform routes, sessions, body parsing,
authenticated routes, API fallbacks and SPA serving. In particular, platform
stats/feed/health remain before session middleware. Changing that is a separate
behaviour change, not part of this extraction.

Function names such as `getSteamPlayer`, `resolveVanityName`, `fetchSteamMatches`,
`fetchFaceitStats`, `resolveSteamProfiles`, `calculateMapSkillRating`,
`decodeDetailData`, `checkDatabase` and `startServer` are retained. Existing
Steam/FACEIT helpers in `lib/` were not consolidated into the extracted ones.

The extraction does not change queries, response fields, cache keys, limits,
timeouts, authentication checks, queue operations, rank formulas or data-quality
decisions. `PlayerProfile.tsx` and `MatchDetail.tsx` are outside this refactor.

## Verification

- Existing tests run after each extraction, alongside TypeScript validation.
- `serverAssembly.test.ts` compares route/middleware registration order against
  the fixture captured before extraction.
- `profileResponse.test.ts` compares a complete fixed-input public profile and
  database query order against the pre-split fixture, including opposing score
  orientation, queued matches and teammate/opponent encounters.
- `serverResponses.test.ts` checks representative public responses and redirects.
- `reportAuthorization.test.ts` exercises actual report registration functions
  with injected dependencies, including successful owner requests.
- `serverSession.test.ts` covers session fallback across Redis outages.
- `serverStartup.test.ts` covers production fallback ordering and `SKIP_BOT`.

These checks do not certify live Steam login, external-service availability,
all database contents or the accuracy of match metrics.

The Floorplan groups the extracted modules. The extraction itself did not add a
publication gate. Subsequent work added automatic ADR/KAST evidence checks and
guarded historical publication; see `round-metrics.md` and the project handoff.
This does not certify the complete scoreboard or all advanced metrics.
