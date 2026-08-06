$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node.exe).Source
$supervisor = Join-Path $root 'scripts/production-supervisor.cjs'

while ($true) {
  $process = Start-Process -FilePath $node `
    -ArgumentList @($supervisor, 'run') `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -PassThru
  $process.WaitForExit()
  Start-Sleep -Seconds 2
}
