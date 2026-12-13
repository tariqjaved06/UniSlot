[CmdletBinding()]
param(
    [ValidateRange(1, 65535)]
    [int]$Port = 8014
)

$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot -Parent
$backendDir = Join-Path $project 'backend'
$parent = Split-Path $project -Parent
$cluster = $(if ($env:UNISLOT_PG_HOME) { $env:UNISLOT_PG_HOME } else { Join-Path $env:LOCALAPPDATA 'UniSlot/postgresql' })
$python = @(
    (Join-Path $project '.venv/Scripts/python.exe')
    (Join-Path $parent '.venv/Scripts/python.exe')
) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if (!$python) { throw 'Create the Python environment and install backend/requirements.txt as shown in README.md.' }
if (!(Test-Path -LiteralPath (Join-Path $project 'frontend/dist/index.html') -PathType Leaf)) {
    throw 'Build the frontend first with npm.cmd --prefix frontend run build.'
}

$url = "http://127.0.0.1:$Port"
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
$listener.ExclusiveAddressUse = $true
try {
    $listener.Start()
} catch [Net.Sockets.SocketException] {
    throw "Port $Port is already in use. Open $url for an existing instance or choose another -Port."
} finally {
    $listener.Stop()
}

$pgPassFile = Join-Path $cluster 'pgpass.conf'
$postgres = Join-Path $cluster 'pgsql/bin/postgres.exe'
$psql = Join-Path $cluster 'pgsql/bin/psql.exe'
if (!(Test-Path -LiteralPath $pgPassFile -PathType Leaf)) {
    throw 'The local PostgreSQL passfile is missing. See README.md for database setup.'
}

& (Join-Path $PSScriptRoot 'restart-postgres.ps1') -ClusterDirectory $cluster -StartOnly
$pgPort = & $postgres -D (Join-Path $cluster 'data') -C port
if ($LASTEXITCODE -ne 0 -or "$pgPort" -notmatch '^\d+$') { throw 'Could not read the PostgreSQL port.' }

$env:PGPASSFILE = $pgPassFile
$env:TIMETABLE_DATABASE_URL = "postgresql+psycopg://postgres@127.0.0.1:$pgPort/unislot"
& $psql -X -w -h 127.0.0.1 -p $pgPort -U postgres -d unislot -Atqc 'SELECT 1' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not open the unislot database. Restore the snapshot as shown in README.md.' }

$stdout = Join-Path $cluster "unislot-backend-$Port.out.log"
$stderr = Join-Path $cluster "unislot-backend-$Port.err.log"
$state = Join-Path $cluster "unislot-backend-$Port.pid"
if (Test-Path -LiteralPath $state) {
    throw "A previous backend marker exists. Run .\stop-unislot.ps1 -Port $Port before starting again."
}
$backend = Start-Process -FilePath $python `
    -ArgumentList @('-m', 'app.cli.run_local', "$Port", ('"{0}"' -f $state)) `
    -WorkingDirectory $backendDir -WindowStyle Hidden -RedirectStandardOutput $stdout `
    -RedirectStandardError $stderr -PassThru
$timer = [Diagnostics.Stopwatch]::StartNew()
do {
    if ($backend.HasExited) { throw "UniSlot backend exited during startup. See $stderr" }
    try {
        $health = Invoke-RestMethod "$url/api/health" -TimeoutSec 2
        if ($health.status -eq 'ready') {
            Write-Output "UniSlot is ready at $url"
            return
        }
    } catch {
        # The backend may still be starting or establishing its database connection.
    }
    Start-Sleep -Milliseconds 250
} while ($timer.Elapsed.TotalSeconds -lt 30)

throw "UniSlot did not become ready within 30 seconds. See $stderr"
