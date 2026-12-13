[CmdletBinding()]
param(
    [ValidateRange(1, 65535)]
    [int]$Port = 8014,
    [ValidateRange(1, 300)]
    [int]$TimeoutSeconds = 120
)

$ErrorActionPreference = 'Stop'
$cluster = $(if ($env:UNISLOT_PG_HOME) { $env:UNISLOT_PG_HOME } else { Join-Path $env:LOCALAPPDATA 'UniSlot/postgresql' })
$data = Join-Path $cluster 'data'
$pgCtl = Join-Path $cluster 'pgsql/bin/pg_ctl.exe'
if (!(Test-Path -LiteralPath $pgCtl -PathType Leaf)) { throw 'Project-local PostgreSQL was not found.' }

$state = Join-Path $cluster "unislot-backend-$Port.pid"
$sharedBackend = $false
foreach ($other in (Get-ChildItem -LiteralPath $cluster -Filter 'unislot-backend-*.pid' -File)) {
    if ($other.FullName -eq $state) { continue }
    $otherPid = Get-Content -LiteralPath $other.FullName -TotalCount 1
    if ($otherPid -match '^\d+$' -and (Get-Process -Id ([int]$otherPid) -ErrorAction SilentlyContinue)) {
        $sharedBackend = $true
        break
    }
}
if (Test-Path -LiteralPath $state -PathType Leaf) {
    $backendPid = [int](Get-Content -LiteralPath $state -TotalCount 1)
    if ($backendPid -le 0) { throw "Invalid backend PID in $state." }
    $backend = Get-Process -Id $backendPid -ErrorAction SilentlyContinue
    if ($backend) {
        $stop = [IO.Path]::ChangeExtension($state, "$backendPid.stop")
        New-Item -ItemType File -Path $stop -Force | Out-Null
        if (!$backend.WaitForExit($TimeoutSeconds * 1000)) {
            throw 'The backend is still finishing requests. PostgreSQL remains running.'
        }
    }
}

$client = [Net.Sockets.TcpClient]::new()
try {
    $client.Connect([Net.IPAddress]::Loopback, $Port)
    throw "A backend is still listening on port $Port. Stop it from its original terminal before stopping PostgreSQL."
} catch [Net.Sockets.SocketException] {
    if ($_.Exception.SocketErrorCode -ne [Net.Sockets.SocketError]::ConnectionRefused) { throw }
} finally {
    $client.Dispose()
}

# A stopped backend may leave its marker behind after an interrupted run.
if (Test-Path -LiteralPath $state -PathType Leaf) { Remove-Item -LiteralPath $state }
Write-Output 'UniSlot backend is stopped.'
if ($sharedBackend) {
    Write-Output 'PostgreSQL remains running for another UniSlot backend.'
    return
}

& $pgCtl status -D $data
switch ($LASTEXITCODE) {
    0 {
        & $pgCtl stop -D $data -m fast -w -t $TimeoutSeconds
        if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL did not stop cleanly.' }
    }
    3 { Write-Output 'PostgreSQL is already stopped.' }
    default { throw 'Could not determine project PostgreSQL status.' }
}
