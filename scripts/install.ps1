<#
.SYNOPSIS
    Installs the Scratch Chat plugin for the current user.

.DESCRIPTION
    Copies plugin.toml, init.js, src\ and locales\ from the repository into
    <Data>\plugins\scratch-chat. It never copies types\, docs\, scripts\ or test\, and it never
    touches your conversations.

.PARAMETER Source
    Repository root. Defaults to the parent folder of this script.

.PARAMETER Data
    OpenCode Rune's data folder. Defaults to %APPDATA%\rune-opencode.

.PARAMETER Force
    Replace an existing install. The destination folder is removed and copied again.

.EXAMPLE
    powershell -NoProfile -File scripts\install.ps1
#>
[CmdletBinding()]
param(
    [string]$Source = "",
    [string]$Data = "",
    [switch]$Force
)

$ErrorActionPreference = "Stop"

# Relative paths resolve against the caller's location, not against the process working directory.
function Resolve-TargetPath([string]$Path) {
    if ([System.IO.Path]::IsPathRooted($Path)) {
        return [System.IO.Path]::GetFullPath($Path)
    }
    return [System.IO.Path]::GetFullPath((Join-Path $PWD.Path $Path))
}

if ([string]::IsNullOrWhiteSpace($Source)) {
    $Source = Split-Path -Parent $PSScriptRoot
}
if ([string]::IsNullOrWhiteSpace($Data)) {
    if ([string]::IsNullOrWhiteSpace($env:APPDATA)) {
        Write-Host "error: APPDATA is not set; pass -Data <path>."
        exit 1
    }
    $Data = Join-Path $env:APPDATA "rune-opencode"
}

$sourceRoot = Resolve-TargetPath $Source
$dataRoot = Resolve-TargetPath $Data

$manifestPath = Join-Path $sourceRoot "plugin.toml"
$entryPath = Join-Path $sourceRoot "init.js"
$srcPath = Join-Path $sourceRoot "src"
$localesPath = Join-Path $sourceRoot "locales"

if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
    Write-Host ("error: no plugin.toml in " + $sourceRoot)
    Write-Host "       pass -Source <repository root>; nothing was copied."
    exit 1
}
if (-not (Test-Path -LiteralPath $entryPath -PathType Leaf)) {
    Write-Host ("error: no init.js in " + $sourceRoot)
    Write-Host "       the plugin entry point is missing; nothing was copied."
    exit 1
}

$pluginsDir = Join-Path $dataRoot "plugins"
$destination = Join-Path $pluginsDir "scratch-chat"

if ((Test-Path -LiteralPath $destination) -and (-not $Force)) {
    Write-Host ("error: " + $destination + " already exists.")
    Write-Host "       pass -Force to replace it."
    exit 1
}

Write-Host "Scratch Chat - install"
Write-Host ("  source      " + $sourceRoot)
Write-Host ("  destination " + $destination)
Write-Host "  files       plugin.toml, init.js, src\, locales\"
Write-Host ""

if (Test-Path -LiteralPath $destination) {
    Write-Host "  -Force: removing the previous copy"
    try {
        Remove-Item -LiteralPath $destination -Recurse -Force
    } catch {
        Write-Host ("error: could not remove " + $destination)
        Write-Host "       close OpenCode Rune and try again."
        exit 1
    }
}

if (-not (Test-Path -LiteralPath $pluginsDir)) {
    New-Item -ItemType Directory -Force -Path $pluginsDir | Out-Null
}
New-Item -ItemType Directory -Force -Path $destination | Out-Null

Copy-Item -LiteralPath $manifestPath -Destination $destination -Force
Copy-Item -LiteralPath $entryPath -Destination $destination -Force

if (Test-Path -LiteralPath $srcPath -PathType Container) {
    Copy-Item -LiteralPath $srcPath -Destination $destination -Recurse -Force
} else {
    Write-Host "  warning: no src\ folder; the plugin will not load."
}
if (Test-Path -LiteralPath $localesPath -PathType Container) {
    Copy-Item -LiteralPath $localesPath -Destination $destination -Recurse -Force
} else {
    Write-Host "  warning: no locales\ folder; every label will show its key."
}

if (-not (Test-Path -LiteralPath (Join-Path $destination "plugin.toml") -PathType Leaf)) {
    Write-Host ("error: the copy did not produce " + (Join-Path $destination "plugin.toml"))
    exit 1
}

Write-Host "  done."
Write-Host ""
Write-Host "Next: OpenCode Rune asks once before it loads an installed plugin."
Write-Host '  - The card reads: Enable plugin "Scratch Chat"?'
Write-Host "  - It warns that a plugin can read and change your files, run programs and reach the network."
Write-Host "  - Choose Enable. 'Not now' leaves the plugin installed but off; enable it later in"
Write-Host "    Settings > Extensions > Plugins."
Write-Host "  - Consent is keyed to the SHA-256 of these files: editing any of them asks again."
Write-Host "  - Restart OpenCode Rune if it was already running."

exit 0