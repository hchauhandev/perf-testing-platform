#Requires -Version 7
<#
Runs several perf sessions in a row, unattended, for example overnight. Keeps Windows awake while it runs,
writes one log for the night, and carries on with the next session if one fails.

  scripts/overnight.ps1 -Project my-app -Env test -Label baseline-test -Commit <commit> -Branch <branch> `
      -Note "before optimisation" -StartAt 23:00 -Sessions 3 -GapMinutes 60

Use the same -StartAt, -Sessions and -GapMinutes for the "before" and "after" nights so both meet the same conditions.
#>
param(
    [Parameter(Mandatory)][string]$Project,
    [Parameter(Mandatory)][string]$Env,
    [Parameter(Mandatory)][string]$Label,
    [string]$Note,
    [string]$Commit,
    [string]$Branch,
    [int]$Sessions = 3,
    [int]$GapMinutes = 60,
    [string]$StartAt,
    [int]$Runs
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir ('overnight-{0}-{1}.log' -f $Label, (Get-Date -Format 'yyyyMMdd-HHmm'))

function Write-Log([string]$Message) {
    '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message | Tee-Object -FilePath $log -Append
}

# Asks Windows not to sleep while this script runs; released when it ends. Closing the lid can still sleep the laptop.
Add-Type -Namespace PerfPlatform -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
$ES_CONTINUOUS = [uint32]'0x80000000'
$ES_SYSTEM_REQUIRED = [uint32]'0x00000001'
[PerfPlatform.Power]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED) | Out-Null

$perfArgs = @('core/runner.ts', $Project, '--env', $Env, '--label', $Label)
if ($Note) { $perfArgs += @('--note', $Note) }
if ($Commit) { $perfArgs += @('--commit', $Commit) }
if ($Branch) { $perfArgs += @('--branch', $Branch) }
if ($Runs) { $perfArgs += @('--runs', "$Runs") }
# node.exe directly, not npm.cmd: batch files mangle quoted arguments such as a note with spaces.
$tsx = Join-Path $root 'node_modules/tsx/dist/cli.mjs'

Push-Location $root
try {
    Write-Log "log: $log"
    if ($StartAt) {
        $first = [datetime]::ParseExact($StartAt, 'HH:mm', $null)
        if ($first -lt (Get-Date)) { $first = $first.AddDays(1) }
        Write-Log "waiting until $($first.ToString('ddd dd MMM HH:mm')) for the first session"
        Start-Sleep -Seconds ([int][math]::Ceiling(($first - (Get-Date)).TotalSeconds))
    }
    for ($i = 1; $i -le $Sessions; $i++) {
        Write-Log "session $i of $Sessions starting: $Project $Env, label $Label"
        & node $tsx @perfArgs 2>&1 | Tee-Object -FilePath $log -Append
        Write-Log "session $i of $Sessions finished, exit code $LASTEXITCODE"
        if ($i -lt $Sessions) {
            Write-Log "next session in $GapMinutes minutes"
            Start-Sleep -Seconds ($GapMinutes * 60)
        }
    }
} finally {
    Pop-Location
    [PerfPlatform.Power]::SetThreadExecutionState($ES_CONTINUOUS) | Out-Null
    Write-Log 'done'
}
