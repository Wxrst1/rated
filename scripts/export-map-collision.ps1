param(
  [Parameter(Mandatory)][string]$Source2Viewer,
  [Parameter(Mandatory)][string]$MapsDirectory,
  [string]$OutputDirectory = 'temp-demos/map-collision'
)
$ErrorActionPreference = 'Stop'
$Source2Viewer = (Resolve-Path -LiteralPath $Source2Viewer).Path
$maps = Get-ChildItem -LiteralPath $MapsDirectory -Filter '*.vpk' -File |
  Where-Object BaseName -Match '^(de|cs|ar)_' |
  Where-Object BaseName -NotMatch '_(preview|vanity)$'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$work = Join-Path $OutputDirectory 'export'
$failures = @()
foreach ($map in $maps) {
  $name = $map.BaseName
  $target = Join-Path $OutputDirectory "$name.glb"
  if (Test-Path -LiteralPath $target) { Write-Output "EXISTS $name"; continue }
  $resource = "maps/$name/world_physics.vmdl_c"
  $asset = Join-Path $work "maps/$name/world_physics_physics.glb"
  & $Source2Viewer -i $map.FullName -f $resource -o $work --gltf_export_format glb | Out-Null
  if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $asset)) {
    $failures += $name
    Write-Warning "No physics export for $name"
    continue
  }
  Move-Item -LiteralPath $asset -Destination $target
  Write-Output "EXPORTED $name"
}
if ($failures.Count) { throw ("Missing physics exports: " + ($failures -join ', ')) }
