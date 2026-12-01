# Demo review signals, version 1

This is an experimental review queue, not an anti-cheat verdict, calibrated trust score or probability of cheating. No automatic ban or reputation penalty is attached to a flag.

## Evidence pipeline

Tick analysis version 5 stores per-player `reviewEvidence` version 1. The SQL function `save_match_review_evidence` atomically merges `reviewEvidenceByPlayer` into the existing match round history and is callable only by the backend service role. It preserves the kill log and other history fields. The profile endpoint reads only that player's versioned evidence and returns the review report in `user.forensic.reviewSignals`.

The extractor requires an observed transition into modelled exposure, surviving snapshots, opposing teams, no overlapping attacker flash and a recorded first firearm shot associated with damage. An engagement's exposure must be observed within the previous second. A shot is excluded if the attacker fired another firearm within the preceding 250 ms. Multiple hurt events and victims hit by the same shot do not inflate its sample count.

Pre-aim now uses the damaged opponent's estimated head point about 80 ms before the independent first shot, rather than every spray bullet and the nearest visible enemy. The lookback is converted to ticks using the demo rate; it is not always five ticks. Missing, flashed or obstructed pre-shot snapshots produce a missing angle, not zero. The stored per-match pre-aim aggregate is the median of those eligible angles.

Legacy averages, absent map collision geometry, malformed events, duplicate match IDs and duplicate shot ticks do not qualify for review flags. A match needs five eligible duels. Profile checks require at least ten eligible matches and 100 distinct shots in those duels. Existing demos need reanalysis to acquire this evidence; their old averages must not be turned into flags retroactively.

## Transparent initial heuristics

1. **Repeated short onset-to-shot intervals:** at least 30 duels with a modelled interval below 100 ms; at least five matches have three such duels each; the lower end of the approximate binomial Wilson 95% interval of that frequency exceeds 20%.
2. **Supporting precise pre-shot alignment:** emitted only alongside rule 1; at least 50 duels have valid pre-aim observations, at least 20 combine the short interval with an angle at or below 1°, at least three matches contain two such combinations, and the approximate lower frequency bound exceeds 10%.

These are configurable code policies, not empirically established clean-player limits. The second signal is correlated with the first and is not independent corroboration. Neither a 2.7° angle nor high accuracy/headshots/rating alone can create a flag. Each emitted flag includes counts, match IDs, shot ticks, weapon, measured interval and up to five review examples.

The UI distinguishes insufficient evidence, no experimental rule triggered and review suggested. Absence of a flag does not classify a player as clean.

## Limits and calibration work

- The visibility estimate is not the client's actual rendered view. Geometry, body/head approximations, smokes and discrete ticks all introduce errors.
- Audio cues, anticipation and peeker advantage can explain short intervals. Damage-producing encounters are a selected sample.
- Duels within a match are correlated; the displayed binomial interval does not model clustering. It is not a confidence interval for whether someone cheats.
- Thresholds are not rank-, map-, weapon- or distance-normalized. Do not present them as calibrated percentiles.
- A production detector needs independent labelled/verified cohorts, held-out validation, false-positive estimates, contextual baselines, drift checks, and human review/appeal procedures before trust penalties or enforcement are considered.

## Validation and reprocessing

`tests/reviewSignals.test.ts` checks sample gates, repeated patterns, missing geometry, deduplication, invalid events and the absence of angle-only flags. `tests/duelVisibility.test.ts` checks spray exclusion and per-shot sampling alongside smoke/flash/occlusion tests.

`scripts/reprocess_all_matches.ts` verifies the demo map, score, unique player roster and team orientation before updating telemetry. Local files also require exact saved K/D agreement. Fresh Valve downloads can instead bind identity to the exact reservation/outcome ID in the replay filename, read as text to preserve all 64-bit digits. With that identity confirmed, historical K/D discrepancies are reported but never overwritten by this telemetry-only operation. It preserves local demos supplied with `--demo`. Writes use the same persistence path as new imports. Use `--match=<UUID> --demo=<path> --apply` for a known local replay, or the bounded match-list option. `--local-index` reuses verified local files, and `--skip-current` resumes according to persisted evidence rather than trusting a progress log. A partial write is reported as partial, not a completed analysis.
