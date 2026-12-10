#Requires -Version 5.1
<#
.SYNOPSIS
    Installs the Scratch Chat plugin for the current user.

.DESCRIPTION
    Reads the plugin id from plugin.toml and copies what OpenCode Rune loads at runtime into
    <Data>\plugins\<id>: plugin.toml, the root .js files (init.js, app.js and any local module),
    src\, locales\, icons\ when present, and the READMEs.

    It never copies types\, docs\, scripts\, test\ or dist\, and it never writes or removes anything
    outside <Data>\plugins\<id>. The app's database and Rune's per-plugin folder
    <Data>\plugin-data\<id> are outside the plugin folder, and an update keeps them.

.PARAMETER Source
    Repository root. Defaults to the parent folder of this script.

.PARAMETER Data
    OpenCode Rune's data folder. Defaults to %APPDATA%\rune-opencode.

.PARAMETER Force
    Update an existing install in place: copy the new files over it and remove files that are no
    longer part of the plugin. Only <Data>\plugins\<id> is refreshed.

.PARAMETER WhatIf
    Print what would be copied or removed, and change nothing.

.EXAMPLE
    powershell -NoProfile -File scripts\install.ps1

.EXAMPLE
    powershell -NoProfile -File scripts\install.ps1 -Force -WhatIf
#>
[CmdletBinding()]
param(
    [string]$Source = "",
    [string]$Data = "",
    [switch]$Force,
    [switch]$WhatIf
)

$ErrorActionPreference = "Stop"

# Relative paths resolve against the caller's location, not against the process working directory.
function Resolve-TargetPath([string]$Path) {
    if ([System.IO.Path]::IsPathRooted($Path)) {
        return [System.IO.Path]::GetFullPath($Path)
    }
    return [System.IO.Path]::GetFullPath((Join-Path $PWD.Path $Path))
}

function Stop-WithError([string]$Message) {
    Write-Host ("error: " + $Message)
    exit 1
}

function Get-NormalizedPath([string]$Path) {
    return [System.IO.Path]::GetFullPath($Path).TrimEnd([char[]]@('\', '/'))
}

# True only for a path strictly inside Parent (not Parent itself).
function Test-StrictlyUnder([string]$Parent, [string]$Child) {
    $p = Get-NormalizedPath $Parent
    $c = Get-NormalizedPath $Child
    if ($c.Equals($p, [System.StringComparison]::OrdinalIgnoreCase)) { return $false }
    return $c.StartsWith($p + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)
}

# A relative path plugin.toml may name: inside the plugin folder, no drive, no "..".
function Test-PluginRelativePath([string]$Path) {
    if ([string]::IsNullOrWhiteSpace($Path)) { return $false }
    if ([System.IO.Path]::IsPathRooted($Path)) { return $false }
    if ($Path -match '[:*?"<>|]') { return $false }
    foreach ($segment in ($Path -split '[\\/]')) {
        if (($segment -eq "") -or ($segment -eq ".") -or ($segment -eq "..")) { return $false }
    }
    return $true
}

function Convert-ToRelativePath([string]$Path) {
    return $Path.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
}

function Read-ManifestValue([string]$Text, [string]$Key) {
    if ($null -eq $Text) { return $null }
    $match = [regex]::Match($Text, '(?m)^\s*' + [regex]::Escape($Key) + '\s*=\s*"([^"]+)"')
    if ($match.Success) { return $match.Groups[1].Value }
    return $null
}

# Files under Dir, recursively. A link is skipped, never followed or copied.
function Get-TreeFiles([string]$Dir) {
    foreach ($item in (Get-ChildItem -LiteralPath $Dir -Force)) {
        if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
            Write-Host ("  warning: skipping link " + $item.FullName)
            continue
        }
        if ($item.PSIsContainer) {
            Get-TreeFiles $item.FullName
        } else {
            $item.FullName
        }
    }
}

# Removes one entry: a file, an empty folder, or a link itself (never its target).
function Remove-One([System.IO.FileSystemInfo]$Item) {
    $full = $Item.FullName
    if ($WhatIf) {
        Write-Host ("  whatif: remove " + $full)
        return
    }
    if ($Item.PSIsContainer) {
        [System.IO.Directory]::Delete($full, $false)
    } else {
        Remove-Item -LiteralPath $full -Force
    }
    Write-Host ("  removed " + $full)
}

# Removes, under Dir only, every file the new payload no longer has, then the folders it leaves empty.
function Remove-StaleItems([string]$Dir) {
    foreach ($item in (Get-ChildItem -LiteralPath $Dir -Force)) {
        $full = [System.IO.Path]::GetFullPath($item.FullName)
        if (-not (Test-StrictlyUnder $destination $full)) {
            Write-Host ("  warning: leaving " + $full + " (outside " + $destination + ")")
            continue
        }
        $relative = $full.Substring($destinationPrefix.Length)
        $isLink = (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)

        if ($isLink) {
            if (-not $expectedFiles.ContainsKey($relative)) { Remove-One $item }
            continue
        }
        if ($item.PSIsContainer) {
            Remove-StaleItems $full
            if (-not (Test-Path -LiteralPath $full -PathType Container)) { continue }
            if ($expectedDirs.ContainsKey($relative)) { continue }
            $empty = $WhatIf -or (@(Get-ChildItem -LiteralPath $full -Force).Count -eq 0)
            if ($empty) { Remove-One $item }
        } elseif (-not $expectedFiles.ContainsKey($relative)) {
            Remove-One $item
        }
    }
}

if ([string]::IsNullOrWhiteSpace($Source)) {
    $here = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
    $Source = Split-Path -Parent $here
}
if ([string]::IsNullOrWhiteSpace($Data)) {
    if ([string]::IsNullOrWhiteSpace($env:APPDATA)) {
        Stop-WithError "APPDATA is not set; pass -Data <path>."
    }
    $Data = Join-Path $env:APPDATA "rune-opencode"
}

$sourceRoot = Resolve-TargetPath $Source
$dataRoot = Resolve-TargetPath $Data

# ---------------------------------------------------------------- the manifest
$manifestPath = Join-Path $sourceRoot "plugin.toml"
if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
    Stop-WithError ("no plugin.toml in " + $sourceRoot + "; pass -Source <repository root>.")
}
$manifestText = Get-Content -LiteralPath $manifestPath -Raw

$pluginId = Read-ManifestValue $manifestText "id"
if ([string]::IsNullOrWhiteSpace($pluginId)) {
    Stop-WithError "plugin.toml has no quoted id."
}
# The host accepts lowercase letters, digits and hyphens, starting with a letter, 64 at most.
if ($pluginId -cnotmatch '^[a-z][a-z0-9-]{0,63}$') {
    Stop-WithError ("plugin.toml id '" + $pluginId + "' is not a simple plugin id (lowercase letters, digits and hyphens, starting with a letter, 64 characters at most).")
}

$entry = Read-ManifestValue $manifestText "entry"
if ([string]::IsNullOrWhiteSpace($entry)) { $entry = "init.js" }
$entry = Convert-ToRelativePath $entry
if (-not (Test-PluginRelativePath $entry)) {
    Stop-WithError ("plugin.toml entry '" + $entry + "' must be a path inside the plugin folder.")
}
$appEntry = Read-ManifestValue $manifestText "app"
if ($null -ne $appEntry) {
    $appEntry = Convert-ToRelativePath $appEntry
    if (-not (Test-PluginRelativePath $appEntry)) {
        Stop-WithError ("plugin.toml app '" + $appEntry + "' must be a path inside the plugin folder.")
    }
}

# ---------------------------------------------------------------- the payload
$sourcePrefix = $sourceRoot.TrimEnd([char[]]@('\', '/')) + [System.IO.Path]::DirectorySeparatorChar
$payload = New-Object System.Collections.Generic.List[string]
[void]$payload.Add("plugin.toml")
[void]$payload.Add($entry)
if ($null -ne $appEntry) { [void]$payload.Add($appEntry) }

# Root modules: init.js, app.js and any file either half requires.
foreach ($file in (Get-ChildItem -LiteralPath $sourceRoot -File -Filter *.js -Force)) {
    if (($file.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { continue }
    [void]$payload.Add($file.Name)
}

foreach ($tree in @("src", "locales", "icons")) {
    $treePath = Join-Path $sourceRoot $tree
    if (-not (Test-Path -LiteralPath $treePath -PathType Container)) {
        if ($tree -eq "src") {
            Write-Host ("  warning: no " + $tree + "\ folder; the plugin may not load.")
        } elseif ($tree -eq "locales") {
            Write-Host ("  warning: no " + $tree + "\ folder; labels fall back to their key.")
        }
        continue
    }
    foreach ($file in (Get-TreeFiles $treePath)) {
        [void]$payload.Add($file.Substring($sourcePrefix.Length))
    }
}

foreach ($readme in @("README.md", "README.es.md")) {
    if (Test-Path -LiteralPath (Join-Path $sourceRoot $readme) -PathType Leaf) {
        [void]$payload.Add($readme)
    }
}

$seen = @{}
$unique = New-Object System.Collections.Generic.List[string]
foreach ($relative in $payload) {
    if (-not $seen.ContainsKey($relative)) {
        $seen[$relative] = $true
        [void]$unique.Add($relative)
    }
}
$payload = $unique

foreach ($relative in $payload) {
    $full = Join-Path $sourceRoot $relative
    if (-not (Test-Path -LiteralPath $full -PathType Leaf)) {
        Stop-WithError ("missing file " + $full + "; nothing was copied.")
    }
}

# ---------------------------------------------------------------- the destination
if ((Test-Path -LiteralPath $dataRoot) -and -not (Test-Path -LiteralPath $dataRoot -PathType Container)) {
    Stop-WithError ($dataRoot + " is a file, not a folder.")
}
$pluginsDir = Get-NormalizedPath (Join-Path $dataRoot "plugins")
$destination = Get-NormalizedPath (Join-Path $pluginsDir $pluginId)
if (-not (Test-StrictlyUnder $pluginsDir $destination)) {
    Stop-WithError ("refusing a destination outside " + $pluginsDir + ": " + $destination)
}

$destinationExisted = Test-Path -LiteralPath $destination
if ($destinationExisted -and -not (Test-Path -LiteralPath $destination -PathType Container)) {
    Stop-WithError ($destination + " is a file, not a folder.")
}
if ($destinationExisted -and (-not $Force)) {
    Write-Host ("error: " + $destination + " already exists.")
    Write-Host "       pass -Force to update it in place (plugin-data and the app database are kept)."
    exit 1
}
if ($destinationExisted) {
    $oldManifest = Join-Path $destination "plugin.toml"
    if (Test-Path -LiteralPath $oldManifest -PathType Leaf) {
        $oldId = Read-ManifestValue (Get-Content -LiteralPath $oldManifest -Raw) "id"
        if ($oldId -and ($oldId -cne $pluginId)) {
            Stop-WithError ("destination holds plugin '" + $oldId + "', not '" + $pluginId + "': " + $destination)
        }
    } else {
        Write-Host ("  warning: " + $destination + " has no plugin.toml; -Force refreshes the folder.")
    }
}

Write-Host "Scratch Chat - install"
Write-Host ("  source      " + $sourceRoot)
Write-Host ("  plugin      " + $pluginId)
Write-Host ("  destination " + $destination)
Write-Host ("  files       " + $payload.Count)
Write-Host ""
if ($WhatIf) {
    Write-Host "  -WhatIf: nothing is copied or removed."
    Write-Host ""
}

try {
    if (-not $destinationExisted) {
        if ($WhatIf) {
            Write-Host ("  whatif: create " + $destination)
        } else {
            New-Item -ItemType Directory -Force -Path $destination | Out-Null
        }
    } else {
        Write-Host ("  updating " + $destination + " in place")
    }

    $announcedDirs = @{}
    foreach ($relative in $payload) {
        $from = Join-Path $sourceRoot $relative
        $to = Join-Path $destination $relative
        if (-not (Test-StrictlyUnder $destination $to)) {
            Stop-WithError ("refusing to write outside " + $destination + ": " + $to)
        }
        $parent = Split-Path -Parent $to
        if (-not (Test-Path -LiteralPath $parent -PathType Container)) {
            if ($WhatIf) {
                if (-not $announcedDirs.ContainsKey($parent)) {
                    Write-Host ("  whatif: create " + $parent)
                    $announcedDirs[$parent] = $true
                }
            } else {
                New-Item -ItemType Directory -Force -Path $parent | Out-Null
            }
        }
        if ($WhatIf) {
            Write-Host ("  whatif: copy " + $relative)
        } else {
            Copy-Item -LiteralPath $from -Destination $to -Force
        }
    }

    if ($destinationExisted) {
        $expectedFiles = @{}
        foreach ($relative in $payload) { $expectedFiles[$relative] = $true }
        $expectedDirs = @{}
        foreach ($relative in $payload) {
            $parent = Split-Path -Parent $relative
            while (-not [string]::IsNullOrEmpty($parent)) {
                $expectedDirs[$parent] = $true
                $parent = Split-Path -Parent $parent
            }
        }
        $destinationPrefix = $destination.TrimEnd([char[]]@('\', '/')) + [System.IO.Path]::DirectorySeparatorChar
        Remove-StaleItems $destination
    }

    if (-not $WhatIf) {
        foreach ($required in @("plugin.toml", $entry)) {
            if (-not (Test-Path -LiteralPath (Join-Path $destination $required) -PathType Leaf)) {
                Stop-WithError ("the copy did not produce " + (Join-Path $destination $required))
            }
        }
        if ($null -ne $appEntry) {
            if (-not (Test-Path -LiteralPath (Join-Path $destination $appEntry) -PathType Leaf)) {
                Stop-WithError ("the copy did not produce " + (Join-Path $destination $appEntry))
            }
        }
    }
} catch {
    Write-Host ("error: " + $_.Exception.Message)
    Write-Host "       close OpenCode Rune and try again; nothing outside the plugin folder was changed."
    exit 1
}

Write-Host ""
if ($WhatIf) {
    Write-Host "  -WhatIf: nothing was written."
    exit 0
}
Write-Host "  done."
Write-Host ""
Write-Host "Next: OpenCode Rune asks once before it loads an installed plugin."
Write-Host '  - The card reads: Enable plugin "Scratch Chat"?'
Write-Host "  - It warns that a plugin can read and change your files, run programs and reach the network."
Write-Host "  - Choose Enable. 'Not now' skips it for this launch; it asks again next launch, and you can"
Write-Host "    enable it later in Settings > Extensions > Plugins."
Write-Host "  - Consent is keyed to the SHA-256 of the plugin's files: a different version, or any edit,"
Write-Host "    asks again."
Write-Host "  - Restart OpenCode Rune if it is already running."

exit 0
