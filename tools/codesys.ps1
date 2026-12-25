# Builds the CODESYS project from plc/src or records the test scenario in the CODESYS simulation.
#   pwsh tools/codesys.ps1 build
#   pwsh tools/codesys.ps1 scenario
#   pwsh tools/codesys.ps1 link
param(
    [Parameter(Mandatory)][ValidateSet('build', 'scenario', 'link')][string]$Mode,
    [string]$Codesys = 'C:\Program Files (x86)\3S CODESYS\CODESYS\Common\CODESYS.exe',
    [string]$Profile_ = 'CODESYS V3.5 SP11 Patch 4'
)
$work = Join-Path ([IO.Path]::GetTempPath()) "palletizer-$PID"
New-Item -ItemType Directory $work | Out-Null
$env:PALLETIZER_ROOT = Split-Path $PSScriptRoot
$env:PALLETIZER_MODE = $Mode
$env:PALLETIZER_WORK = $work
$p = Start-Process $Codesys -PassThru -WindowStyle Minimized -ArgumentList "--profile=`"$Profile_`"", "--runscript=`"$PSScriptRoot\codesys_build.py`"", '--noUI'
if (-not $p.WaitForExit(400000)) { $p.Kill(); Write-Error 'CODESYS did not finish'; exit 1 }
$report = Get-Content (Join-Path $work 'report.txt')
$report
Remove-Item $work -Recurse -Force
# User options contain the Windows user and computer name
Get-ChildItem (Join-Path $env:PALLETIZER_ROOT 'plc') -Filter 'Palletizer*.opt' | Remove-Item
if ($report[-1] -ne 'DONE' -or $report -match '^MSG Error|^finished=False|^xOk=FALSE') { exit 1 }
