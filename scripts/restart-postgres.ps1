[CmdletBinding()]
param(
    # Project-local PostgreSQL lives outside OneDrive-synced folders; override with UNISLOT_PG_HOME.
    [string]$ClusterDirectory = $(if ($env:UNISLOT_PG_HOME) { $env:UNISLOT_PG_HOME } else { Join-Path $env:LOCALAPPDATA 'UniSlot/postgresql' }),
    [ValidateRange(1, 300)]
    [int]$TimeoutSeconds = 30,
    [switch]$StartOnly
)

$ErrorActionPreference = 'Stop'

# Direct startup inherits this shell's account. Use the project owner's non-elevated shell.
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run this script from a non-elevated PowerShell window.'
}

$cluster = (Resolve-Path -LiteralPath $ClusterDirectory).Path
$data = Join-Path $cluster 'data'
$bin = Join-Path $cluster 'pgsql/bin'
$postgres = Join-Path $bin 'postgres.exe'
$pgCtl = Join-Path $bin 'pg_ctl.exe'
$pgIsReady = Join-Path $bin 'pg_isready.exe'
foreach ($file in @($postgres, $pgCtl, $pgIsReady, (Join-Path $data 'PG_VERSION'))) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) {
        throw "Missing project PostgreSQL file: $file"
    }
}

# Check the cluster configuration before stopping the server.
$port = & $postgres -D $data -C port
if ($LASTEXITCODE -ne 0 -or "$port" -notmatch '^\d+$') {
    throw 'Could not read the configured PostgreSQL port.'
}

$server = $null
$alreadyRunning = $false
& $pgCtl status -D $data
switch ($LASTEXITCODE) {
    0 {
        if ($StartOnly) {
            $alreadyRunning = $true
        } else {
            & $pgCtl stop -D $data -m fast -w -t $TimeoutSeconds
            if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL did not stop cleanly.' }
        }
    }
    3 { Write-Output 'PostgreSQL is already stopped.' }
    default { throw 'Could not determine project PostgreSQL status.' }
}

# pg_ctl can stop this cluster, but its Windows restricted-token startup fails
# in this environment. Start the server with the existing non-elevated account.
$stdout = Join-Path $cluster 'windows-postgres.out.log'
$stderr = Join-Path $cluster 'windows-postgres.err.log'
$pidFile = Join-Path $data 'postmaster.pid'
if ($alreadyRunning) {
    $expectedPid = Get-Content -LiteralPath $pidFile -TotalCount 1
} else {
    $server = Start-Process -FilePath $postgres -ArgumentList @('-D', ('"{0}"' -f $data)) `
        -WorkingDirectory $cluster -WindowStyle Hidden -RedirectStandardOutput $stdout `
        -RedirectStandardError $stderr -PassThru
    $expectedPid = $server.Id
}
$timer = [Diagnostics.Stopwatch]::StartNew()
do {
    if ($server -and $server.HasExited) { throw "PostgreSQL exited during startup. See $stderr" }
    if (Test-Path -LiteralPath $pidFile -PathType Leaf) {
        $clusterPid = Get-Content -LiteralPath $pidFile -TotalCount 1
        if ($clusterPid -eq "$expectedPid") {
            & $pgIsReady -h 127.0.0.1 -p $port -t 1 -q
            if ($LASTEXITCODE -eq 0) {
                Write-Output "PostgreSQL is accepting connections on port $port (PID $expectedPid)."
                return
            }
        }
    }
    Start-Sleep -Milliseconds 250
} while ($timer.Elapsed.TotalSeconds -lt $TimeoutSeconds)

throw "PostgreSQL did not become ready within $TimeoutSeconds seconds. See $stderr"
