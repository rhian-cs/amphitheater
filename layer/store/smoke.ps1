#Requires -Version 5.1
<#
.SYNOPSIS
Exercise an installed Amphitheater MSIX: start it twice, read its log, remove it.

.DESCRIPTION
For the package that pack.ps1 -Install (or Add-AppxPackage) registered
for the current user. What it proves, in order:

  1. the packaged daemon starts from its AUMID (the Start menu route)
     and is still up three seconds later;
  2. its log says "packaged app (MSIX)" - the copy registered nothing
     (the packaged rule in scheme.rs) - and the classic HKCU key is as
     it was: absent before, still absent; a portable .exe's, unchanged;
  3. started through the launch URL - what a browser hands Windows -
     the daemon logs "launch: started from the browser";
  4. Remove-AppxPackage takes the registration away.

The log is read from the byte offset it had before each start, so a
machine where a portable copy ran before (the real %APPDATA% log) and
a clean one (the package's private copy under LocalCache) both work.

Needs an interactive session: both starts go through the shell. Over
SSH (session 0) run it through a scheduled task created with /IT.
Nothing here needs an administrator.

.PARAMETER Name
The package identity name - the manifest's Identity Name.

.PARAMETER Url
The launch URL as Windows hands it over: the scheme the package
declares, canonical, with one trailing slash.

.PARAMETER Keep
Leave the package installed after the checks.

.EXAMPLE
.\smoke.ps1 -Name RhianMoraes.Amphitheater
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string] $Name,

    [string] $Url = 'amphitheater://audio-layer/',

    [switch] $Keep
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Find-PackagedProcess([string] $exeName) {
    # By its WindowsApps path, never by name alone: a portable copy
    # may be running under the same name.
    Get-CimInstance Win32_Process -Filter "Name='$exeName'" |
        Where-Object { $_.ExecutablePath -like "$env:ProgramFiles\WindowsApps\*" }
}

function Wait-ForDaemon([string] $exeName, [int] $seconds, [string] $route) {
    $deadline = (Get-Date).AddSeconds($seconds)
    do {
        $process = Find-PackagedProcess $exeName | Select-Object -First 1
        if ($process) {
            Write-Host "started by $route (pid $($process.ProcessId))"
            return $process
        }
        Start-Sleep -Milliseconds 500
    } while ((Get-Date) -lt $deadline)
    throw "the packaged daemon did not start within $seconds seconds (started by $route)"
}

function Wait-ForDaemonExit([string] $exeName) {
    $deadline = (Get-Date).AddSeconds(10)
    while ((Find-PackagedProcess $exeName) -and ((Get-Date) -lt $deadline)) {
        Start-Sleep -Milliseconds 250
    }
}

function Find-DaemonLog([string] $familyName) {
    # The package's private copy of Roaming AppData on a clean machine,
    # or the real one where a portable copy created the file first.
    $candidates = @(
        (Join-Path $env:LOCALAPPDATA "Packages\$familyName\LocalCache\Roaming\amphitheater-audio-layer\layer.log"),
        (Join-Path $env:APPDATA 'amphitheater-audio-layer\layer.log')
    )
    foreach ($candidate in $candidates) {
        if (Test-Path -PathType Leaf $candidate) {
            return $candidate
        }
    }
    return $null
}

function Get-LogFrom([string] $path, [long] $offset) {
    # What was written after $offset. The daemon holds the file open,
    # so share it, and read the length at open time: a rotation between
    # the caller's check and this read must not seek past the end.
    $stream = [System.IO.File]::Open($path, 'Open', 'Read', 'ReadWrite')
    try {
        $available = [Math]::Max(0, $stream.Length - $offset)
        [void] $stream.Seek($offset, [System.IO.SeekOrigin]::Begin)
        $buffer = New-Object byte[] $available
        $read = $stream.Read($buffer, 0, $buffer.Length)
    }
    finally {
        $stream.Dispose()
    }
    [System.Text.Encoding]::UTF8.GetString($buffer, 0, $read)
}

function Wait-LogGrowth([string] $path, [long] $offset) {
    $deadline = (Get-Date).AddSeconds(10)
    do {
        if ((Get-Item $path).Length -gt $offset) {
            return (Get-LogFrom $path $offset)
        }
        Start-Sleep -Milliseconds 250
    } while ((Get-Date) -lt $deadline)
    throw "nothing was written to $path after byte $offset"
}

function Assert-Contains([string] $text, [string] $needle, [string] $what) {
    if ($text.IndexOf($needle, [System.StringComparison]::Ordinal) -lt 0) {
        $message = 'the log after the start does not say ''{0}'' ({1}). New log text:' -f $needle, $what
        throw ($message + [Environment]::NewLine + $text)
    }
    Write-Host "log:     $what"
}

function Get-ClassicCommand([string] $scheme) {
    # The portable .exe's own registration, when one exists.
    $key = "HKCU:\Software\Classes\$scheme\shell\open\command"
    if (Test-Path $key) {
        return (Get-Item $key).GetValue('')
    }
    return $null
}

# --- the installed package, as the OS sees it ---
$package = Get-AppxPackage -Name $Name
if (-not $package) {
    throw "$Name is not installed for this user (pack.ps1 -Install, or Add-AppxPackage)"
}
if ($package.Status -ne 'Ok') {
    throw "the package's status is $($package.Status)"
}
$manifest = [xml](Get-Content (Join-Path $package.InstallLocation 'AppxManifest.xml') -Raw)
$app = @($manifest.Package.Applications.Application)[0]
$exeName = $app.Executable
$processName = [System.IO.Path]::GetFileNameWithoutExtension($exeName)
$familyName = $package.PackageFamilyName
$aumid = "$familyName!$($app.Id)"
# The protocol extension lives under <Application><Extensions>; an
# XPath on local names finds it wherever it sits, namespaces or not.
$protocolNode = $manifest.SelectSingleNode("//*[local-name()='Extension' and @Category='windows.protocol']/*[local-name()='Protocol']")
if (-not $protocolNode) {
    throw "the installed package declares no windows.protocol extension"
}
$protocol = $protocolNode.GetAttribute('Name')
if ($Url -notmatch ('^' + [regex]::Escape($protocol) + '://')) {
    throw "the installed package declares ${protocol}:// but -Url is $Url"
}

# A packaged daemon left over from a run that died halfway would make
# the next start the quiet "port in use" exit (a second instance
# never registers, by design), so the test starts from a clean slate.
$leftover = Find-PackagedProcess $exeName
if ($leftover) {
    $leftover | ForEach-Object {
        Write-Host "stopping a leftover packaged daemon (pid $($_.ProcessId))"
        Stop-Process -Id $_.ProcessId -Force
    }
    Wait-ForDaemonExit $exeName
}

$classicBefore = Get-ClassicCommand $protocol
$log = Find-DaemonLog $familyName
$offset = 0
if ($log) {
    $offset = (Get-Item $log).Length
}

Write-Host "package: $($package.PackageFullName)"
Write-Host "aumid:   $aumid"
Write-Host "log:     $log (reading from byte $offset)"
Write-Host ''

# --- 1. the Start menu route ---
Start-Process explorer.exe -ArgumentList "shell:AppsFolder\$aumid"
$process = Wait-ForDaemon $exeName 30 'its AUMID'
Start-Sleep -Seconds 3
if (-not (Find-PackagedProcess $exeName)) {
    throw 'the daemon started but exited within three seconds'
}
if (-not $log) {
    # A clean machine: the first start creates the private copy.
    $deadline = (Get-Date).AddSeconds(10)
    while (-not $log -and ((Get-Date) -lt $deadline)) {
        $log = Find-DaemonLog $familyName
        Start-Sleep -Milliseconds 250
    }
    if (-not $log) {
        throw "no layer.log under the package's LocalCache or $env:APPDATA after the start"
    }
    Write-Host "log:     $log (created by this start)"
}
$text = Wait-LogGrowth $log $offset
Write-Host ''
($text.TrimEnd() -split '\r?\n') | ForEach-Object { Write-Host "  | $_" }
Write-Host ''
Assert-Contains $text 'starting' 'the daemon is up'
Assert-Contains $text 'packaged app (MSIX)' 'registered nothing (the packaged rule)'
$classicAfter = Get-ClassicCommand $protocol
if ($classicBefore -ne $classicAfter) {
    throw "the packaged copy changed the classic key HKCU\Software\Classes\$protocol - before '$classicBefore', after '$classicAfter'"
}
Write-Host "key:     HKCU\Software\Classes\$protocol as before ($classicBefore)"
Stop-Process -Id $process.ProcessId -Force
Wait-ForDaemonExit $exeName

# --- 2. the browser route: the URL, as Windows hands it over ---
$offset = (Get-Item $log).Length
Start-Process $Url
$process = Wait-ForDaemon $exeName 30 "'$Url'"
Start-Sleep -Seconds 2
if (-not (Find-PackagedProcess $exeName)) {
    throw "the daemon started through '$Url' but exited within two seconds"
}
$text = Wait-LogGrowth $log $offset
Assert-Contains $text 'launch: started from the browser' 'the launch URL went through the manifest'
Stop-Process -Id $process.ProcessId -Force
Wait-ForDaemonExit $exeName

# --- 3. removal ---
if ($Keep) {
    Write-Host ''
    Write-Host "kept:    $Name is still installed - remove: Get-AppxPackage -Name $Name | Remove-AppxPackage"
}
else {
    $package | Remove-AppxPackage
    if (Get-AppxPackage -Name $Name) {
        throw "Remove-AppxPackage left $Name registered"
    }
    Write-Host "removed: $Name"
}

Write-Host ''
Write-Host 'smoke test passed'
