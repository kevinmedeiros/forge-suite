# Instala as 3 skills do forge-suite (music-forge, asset-forge-3d, asset-forge-2d)
# no Claude Code (~\.claude\skills) e no Codex (~\.agents\skills e ~\.codex\skills).
# Uso (PowerShell):  powershell -ExecutionPolicy Bypass -File .\scripts\install-skills.ps1
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Source = Join-Path $Root '.claude\skills'
$Skills = @('music-forge', 'asset-forge-3d', 'asset-forge-2d')
$Targets = @(
  (Join-Path $HOME '.claude\skills'),
  (Join-Path $HOME '.agents\skills'),
  (Join-Path $HOME '.codex\skills')
)
foreach ($t in $Targets) {
  New-Item -ItemType Directory -Force -Path $t | Out-Null
  foreach ($s in $Skills) {
    $src = Join-Path $Source $s
    $dst = Join-Path $t $s
    if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
    Copy-Item -Recurse -Force $src $dst
    Write-Host "OK  $dst"
  }
}
Write-Host ""
Write-Host "Skills instaladas. Reinicie/abra o Claude Code ou o Codex para carregar."
Write-Host "Os frameworks ficam em: $Root"
