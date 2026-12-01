param(
  [Parameter(Mandatory)][string]$ReviewCsv,
  [Parameter(Mandatory)][string]$AnswerKey,
  [Parameter(Mandatory)][string]$Output
)
$ErrorActionPreference = 'Stop'
$cases = @(Get-Content -LiteralPath $AnswerKey -Raw | ConvertFrom-Json)
$reviews = @(Import-Csv -LiteralPath $ReviewCsv)
$key = @{}
foreach ($case in $cases) {
  if (-not $case.caseId -or $key.ContainsKey($case.caseId)) { throw "Missing or duplicate case in answer key" }
  $key[$case.caseId] = $case
}
$seen = @{}
$metrics = [ordered]@{ Visibility = @(); Shot = @(); Damage = @() }
$qualitative = @()
foreach ($review in $reviews) {
  $id = $review.case_id
  if (-not $id -or -not $key.ContainsKey($id) -or $seen.ContainsKey($id)) { throw "Unknown or repeated case: $id" }
  $seen[$id] = $true
  $case = $key[$id]
  if ($review.map -ne $case.map -or $review.demo -ne $case.demo -or
      $review.attacker_steam_id -ne $case.attacker -or $review.target_steam_id -ne $case.victim -or
      $review.damage_anchor_tick -ne [string]$case.damageTick) { throw "Case identity differs from the key: $id" }
  $ticks = [ordered]@{
    Visibility = $review.observed_visible_tick
    Shot = $review.observed_shot_tick
    Damage = $review.observed_damage_tick
  }
  if (-not $review.reviewer -and ($review.conditions -or (($ticks.Values | Where-Object { $_ }) | Select-Object -First 1))) {
    throw "Reviewer missing: $id"
  }
  if ($review.conditions) { $qualitative += [pscustomobject]@{ Case = $id; Map = $case.map; Conditions = $review.conditions } }
  $expected = @{ Visibility = $case.exposureTick; Shot = $case.shotTick; Damage = $case.damageTick }
  $observed = @{}
  foreach ($event in $ticks.Keys) {
    if ([string]::IsNullOrWhiteSpace($ticks[$event])) { continue }
    $tick = 0
    if (-not [int]::TryParse($ticks[$event], [ref]$tick) -or $tick -lt 0) { throw "Invalid $event tick: $id" }
    $observed[$event] = $tick
    $estimated = $expected[$event]
    $metrics[$event] += [pscustomobject]@{
      Case = $id; Map = $case.map; ObservedTick = $tick; ParserTick = $estimated
      ErrorTicks = if ($null -ne $estimated) { $estimated - $tick } else { $null }
    }
  }
  if ($observed.ContainsKey('Damage') -and
      (($observed.ContainsKey('Visibility') -and $observed.Visibility -gt $observed.Damage) -or
       ($observed.ContainsKey('Shot') -and $observed.Shot -gt $observed.Damage))) {
    throw "Visibility or shot recorded after damage: $id"
  }
}
if ($seen.Count -ne $key.Count) { throw 'The review sheet is missing cases' }
$summary = foreach ($event in $metrics.Keys) {
  $rows = @($metrics[$event])
  $errors = @($rows | Where-Object { $null -ne $_.ErrorTicks } | ForEach-Object { [math]::Abs($_.ErrorTicks) })
  [pscustomobject]@{
    Event = $event
    Observations = $rows.Count
    Comparable = $errors.Count
    MissingParserTick = $rows.Count - $errors.Count
    MeanAbsoluteErrorTicks = if ($errors.Count) { [math]::Round(($errors | Measure-Object -Average).Average, 2) } else { $null }
  }
}
[pscustomobject]@{ Cases = $key.Count; Qualitative = $qualitative; Events = @($summary); Comparisons = $metrics } |
  ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $Output -Encoding utf8
$summary | Format-Table
