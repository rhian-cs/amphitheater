#Requires -Version 5.1
<#
.SYNOPSIS
Pack the Windows daemon as an MSIX and sign it with a test certificate.

.DESCRIPTION
Stages the release exe next to the committed manifest and icons, stamps
the package version, packs with the Windows SDK's MakeAppx, signs with
signtool under a self-signed certificate whose subject is the manifest's
Publisher, and writes

  <OutDir>\AmphitheaterLayer-<Version>.msix   the package
  <OutDir>\AmphitheaterLayer-<Version>.cer    the certificate's public half

The signature only lets the package install where that certificate is
trusted: this machine (-Install), a VM, a CI runner. The Store replaces
it at publish, so there is nothing to protect - no password, no .pfx.
The private key stays in the packing user's CurrentUser\My store.

Runs under Windows PowerShell 5.1 and pwsh 7. Needs the Windows SDK for
MakeAppx.exe and signtool.exe (from microsoft.com's winsdksetup.exe, or
winget install Microsoft.WindowsSDK.10.0.26100 in an admin PowerShell).
No Microsoft account; -Install needs an elevated PowerShell.

.PARAMETER Exe
The daemon executable. Default: the cross-build output under target\.
A GitHub release download works as is; a sibling .sha256 file is
verified when present.

.PARAMETER Version
The package version: four numbers, each at most 65535. A release tag
works (v0.6.2 becomes 0.6.2.0). Default: the exe's own product version.
Every Store submission must be higher than the last published one.

.PARAMETER OutDir
Where the package goes. Default: store\out (gitignored).

.PARAMETER Install
Trust the certificate for this machine (LocalMachine\TrustedPeople),
replace any installed copy of this package (stopping the packaged daemon
if it is running - a portable .exe is never touched), and install the
new one. Needs an elevated PowerShell.

.EXAMPLE
.\pack.ps1 -Version v0.6.2 -Install

.EXAMPLE
.\pack.ps1 -Exe $env:USERPROFILE\Downloads\amphitheater-layer-0.6.2-x86_64-windows.exe -Version v0.6.2 -Install
#>
[CmdletBinding()]
param(
    [string] $Exe,
    [string] $Version,
    [string] $OutDir,
    [switch] $Install
)

# In the param block $PSScriptRoot is still empty under Windows PowerShell
# 5.1, so the default lives here.
if (-not $OutDir) {
    $OutDir = Join-Path $PSScriptRoot 'out'
}

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$store = $PSScriptRoot
$layer = Split-Path $store -Parent
$utf8 = New-Object System.Text.UTF8Encoding $false
$manifest = [System.IO.File]::ReadAllText((Join-Path $store 'AppxManifest.xml'))

function Get-ManifestAttr([string] $element, [string] $name) {
    # The first attribute $name on the first <$element ...> tag. The
    # manifest is ours and small: a scan beats an XML dependency.
    $pattern = '<' + [regex]::Escape($element) + '\b[^>]*?\b' + [regex]::Escape($name) + '="([^"]*)"'
    $match = [regex]::Match($manifest, $pattern)
    if (-not $match.Success) {
        throw "AppxManifest.xml: <$element> has no $name attribute"
    }
    $match.Groups[1].Value
}

function Find-SdkTool([string] $tool) {
    # Newest installed Windows SDK first; PATH as the fallback.
    $roots = @("${env:ProgramFiles(x86)}\Windows Kits\10\bin", "$env:ProgramFiles\Windows Kits\10\bin")
    $candidates = @(
        foreach ($root in $roots) {
            if ($root -and (Test-Path $root)) {
                Get-ChildItem $root -Directory |
                    Where-Object { $_.Name -match '^\d+\.\d+\.\d+\.\d+$' } |
                    ForEach-Object {
                        Join-Path $_.FullName "x64\$tool"
                        Join-Path $_.FullName "x86\$tool"
                    }
            }
        }
    )
    # Newest SDK wins; within one SDK, the x64 build.
    $newest = $candidates |
        Where-Object { Test-Path $_ } |
        Sort-Object -Descending -Property @{ Expression = { [version]($_ -replace '^.*\\(\d+(\.\d+){3})\\.*$', '$1') } }, @{ Expression = { $_ -match '\\x64\\' } } |
        Select-Object -First 1
    if ($newest) {
        return $newest
    }
    $onPath = Get-Command $tool -ErrorAction SilentlyContinue
    if ($onPath) {
        return $onPath.Source
    }
    throw "$tool not found. Install the Windows SDK (an admin PowerShell: winget install Microsoft.WindowsSDK.10.0.26100) or put it on PATH."
}

# --- what the package says about itself ---
$identityName = Get-ManifestAttr 'Identity' 'Name'
$publisher = Get-ManifestAttr 'Identity' 'Publisher'
$appId = Get-ManifestAttr 'Application' 'Id'
$executable = Get-ManifestAttr 'Application' 'Executable'

# --- inputs ---
if (-not $Exe) {
    $Exe = Join-Path $layer 'target\x86_64-pc-windows-msvc\release\amphitheater-layer-app.exe'
}
if (-not (Test-Path $Exe -PathType Leaf)) {
    throw "not found: $Exe (build it first, or pass -Exe with a release download)"
}
$Exe = (Resolve-Path $Exe).Path

$checksum = "$Exe.sha256"
if (Test-Path $checksum) {
    $expected = ((Get-Content $checksum -Raw).Trim() -split '\s+')[0]
    $actual = (Get-FileHash $Exe -Algorithm SHA256).Hash
    if ($actual -ne $expected) {
        throw "checksum mismatch for ${Exe}: $checksum says $expected, the file hashes to $actual"
    }
    Write-Host "checksum ok: $([System.IO.Path]::GetFileName($Exe))"
}

if (-not $Version) {
    $Version = (Get-Item $Exe).VersionInfo.ProductVersion
}
if (-not $Version) {
    throw "the exe carries no product version; pass -Version (v0.6.2)"
}

# --- the version: four numbers, each at most 65535 ---
$numbers = $Version.Trim() -replace '^[vV]', ''
if ($numbers -notmatch '^\d+(\.\d+){0,3}$') {
    throw "-Version must be numbers only (v0.6.2 or 0.6.2.0); got '$Version'"
}
$parts = @($numbers.Split('.'))
while ($parts.Count -lt 4) {
    $parts += '0'
}
foreach ($part in $parts) {
    if ([int]$part -gt 65535) {
        throw "-Version part $part exceeds 65535: '$Version'"
    }
}
$Version = $parts -join '.'

# --- the stage: the exe, the icons, the version-stamped manifest ---
$OutDir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutDir)
$stage = Join-Path $OutDir 'stage'
if (Test-Path $stage) {
    Remove-Item $stage -Recurse -Force
}
New-Item $stage -ItemType Directory -Force | Out-Null
Copy-Item $Exe (Join-Path $stage $executable)
Copy-Item (Join-Path $store 'assets') (Join-Path $stage 'assets') -Recurse

$stamped = [regex]::Replace($manifest, '(<Identity\b[^>]*?\bVersion=")[^"]*(")', ('${1}' + $Version + '${2}'))
[System.IO.File]::WriteAllText((Join-Path $stage 'AppxManifest.xml'), $stamped, $utf8)

# --- pack ---
$makeAppx = Find-SdkTool 'MakeAppx.exe'
$signtool = Find-SdkTool 'signtool.exe'
Write-Host "SDK: $makeAppx"

$msix = Join-Path $OutDir "AmphitheaterLayer-$Version.msix"
& $makeAppx pack /o /d $stage /p $msix
if ($LASTEXITCODE -ne 0) {
    throw "MakeAppx pack failed ($LASTEXITCODE)"
}

# --- the test certificate: one per user, reused while it is valid ---
$cert = Get-ChildItem 'Cert:\CurrentUser\My' |
    Where-Object { $_.Subject -eq $publisher -and $_.NotAfter -gt (Get-Date).AddDays(14) } |
    Sort-Object NotAfter -Descending |
    Select-Object -First 1
if (-not $cert) {
    $cert = New-SelfSignedCertificate -Type Custom -Subject $publisher -KeyUsage DigitalSignature -FriendlyName 'Amphitheater Audio Layer (test signing)' -CertStoreLocation 'Cert:\CurrentUser\My' -HashAlgorithm SHA256 -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}') -NotAfter (Get-Date).AddMonths(6)
    Write-Host "certificate created: $($cert.Thumbprint) in CurrentUser\My, no password - delete it any time with certmgr.msc"
} else {
    Write-Host "certificate reused: $($cert.Thumbprint)"
}

$cer = Join-Path $OutDir "AmphitheaterLayer-$Version.cer"
if (Test-Path $cer) {
    Remove-Item $cer
}
Export-Certificate -Cert $cert -FilePath $cer | Out-Null

& $signtool sign /fd SHA256 /sha1 $cert.Thumbprint $msix
if ($LASTEXITCODE -ne 0) {
    throw "signtool sign failed ($LASTEXITCODE)"
}

$signature = Get-AuthenticodeSignature $msix
if ($signature.Status -eq 'NotSigned') {
    throw "the package carries no signature: $($signature.StatusMessage)"
}
# Anything but Valid here (NotTrusted, or UnknownError about a chain
# that ends in an untrusted root) is expected: the certificate is trusted
# for sideloading through TrustedPeople, which the default verification
# policy does not consult. Add-AppxPackage is the real test.
Write-Host "signature: $($signature.Status) ($($signature.SignatureType)) - $($signature.StatusMessage)"

# --- install, on request ---
if ($Install) {
    # The deployment stack trusts a sideloaded package's certificate through
    # the machine's TrustedPeople store; the per-user one is not consulted
    # (0x800B0109 on Windows 10 22H2). Hence the elevation.
    $principal = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw '-Install needs an elevated PowerShell: the certificate goes into LocalMachine\TrustedPeople'
    }
    Import-Certificate -FilePath $cer -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople' | Out-Null

    # The previous test build, if any. Only the packaged daemon is
    # stopped - by its WindowsApps path - never a portable copy.
    $processName = [System.IO.Path]::GetFileNameWithoutExtension($executable)
    Get-CimInstance Win32_Process -Filter "Name='$processName'" |
        Where-Object { $_.ExecutablePath -like "$env:ProgramFiles\WindowsApps\*" } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    Get-AppxPackage -Name $identityName | Remove-AppxPackage -ErrorAction SilentlyContinue

    Add-AppxPackage -Path $msix
    $package = Get-AppxPackage -Name $identityName
    if (-not $package) {
        throw "installed, but $identityName is not registered for this user"
    }
    Write-Host ''
    Write-Host "installed: $($package.PackageFullName)"
    Write-Host "launch:    explorer.exe shell:AppsFolder\$($package.PackageFamilyName)!$appId"
    Write-Host "test:      start amphitheater://audio-layer"
    Write-Host "remove:    Get-AppxPackage -Name $identityName | Remove-AppxPackage"
}

Write-Host ''
Write-Host "package: $msix"
Write-Host "cert:    $cer"
if (-not $Install) {
    Write-Host 'install: import the .cer into LocalMachine\TrustedPeople (an elevated PowerShell), then Add-AppxPackage -Path the .msix - or rerun with -Install'
}
