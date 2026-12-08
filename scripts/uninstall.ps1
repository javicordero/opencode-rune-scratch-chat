<#
.SYNOPSIS
    Uninstalls the Scratch Chat plugin for the current user.

.DESCRIPTION
    Removes <Data>\plugins\scratch-chat and, unless -KeepData is passed, the plugin's data folder
    <Data>\plugin-data\scratch-chat. The workspace root with your conversations
    (%LOCALAPPDATA%\Scratch Chat) is never touched unless -RemoveWorkspaces is passed, and then only
    after a confirmation prompt.

.PARAMETER Data
    OpenCode Rune's data folder. Defaults to %APPDATA%\rune-opencode.

.PARAMETER KeepData
    Keep the plugin's data folder (settings and bookkeeping).

.PARAMETER RemoveWorkspaces
    Also delete the workspace root and every conversation folder in it. Asks for confirmation.

.EXAMPLE
    powershell -NoProfile -File scripts\uninstall.ps1
#>
[CmdletBinding()]
param(
    [string]$Data = "",
    [switch]$KeepData,
    [switch]$RemoveWorkspaces
)

$ErrorActionPreference = "Stop"

# A relative -Data resolves against the caller's location, not the process working directory.
function Resolve-TargetPath([string]$Path) {
    if ([System.IO.Path]::IsPathRooted($Path)) {
        return [System.IO.Path]::GetFullPath($Path)
    }
    return [System.IO.Path]::GetFullPath((Join-Path $PWD.Path $Path))
}

if ([string]::IsNullOrWhiteSpace($Data)) {
    if ([string]::IsNullOrWhiteSpace($env:APPDATA)) {
        Write-Host "error: APPDATA is not set; pass -Data <path>."
        exit 1
    }
    $Data = Join-Path $env:APPDATA "rune-opencode"
}

$dataRoot = Resolve-TargetPath $Data
$pluginsDir = Join-Path $dataRoot "plugins"
$pluginDir = Join-Path $pluginsDir "scratch-chat"
$dataDir = Join-Path (Join-Path $dataRoot "plugin-data") "scratch-chat"

$workspaceRoot = ""
if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
    $workspaceRoot = Join-Path $env:LOCALAPPDATA "Scratch Chat"
}

$removed = New-Object System.Collections.ArrayList
$left = New-Object System.Collections.ArrayList

Write-Host "Scratch Chat - uninstall"
Write-Host ("  data        " + $dataRoot)
Write-Host ""

if (Test-Path -LiteralPath $pluginDir) {
    try {
        Remove-Item -LiteralPath $pluginDir -Recurse -Force
        [void]$removed.Add($pluginDir)
    } catch {
        Write-Host ("error: could not remove " + $pluginDir)
        Write-Host "       close OpenCode Rune and try again; nothing else was changed."
        exit 1
    }
} else {
    Write-Host ("  not installed at " + $pluginDir)
}

if ($KeepData) {
    if (Test-Path -LiteralPath $dataDir) {
        [void]$left.Add($dataDir)
    }
} elseif (Test-Path -LiteralPath $dataDir) {
    try {
        Remove-Item -LiteralPath $dataDir -Recurse -Force
        [void]$removed.Add($dataDir)
    } catch {
        Write-Host ("error: could not remove " + $dataDir)
        exit 1
    }
}

if (Test-Path -LiteralPath $pluginsDir) {
    $entries = @(Get-ChildItem -LiteralPath $pluginsDir -Force)
    if ($entries.Count -eq 0) {
        try {
            Remove-Item -LiteralPath $pluginsDir -Force
        } catch {
            # An empty folder that cannot be removed is harmless.
        }
    }
}

if ([string]::IsNullOrWhiteSpace($workspaceRoot)) {
    Write-Host "  workspace root: LOCALAPPDATA is not set; nothing to check."
} elseif (-not $RemoveWorkspaces) {
    Write-Host ("  left: " + $workspaceRoot + " (your conversations; not touched)")
    if (Test-Path -LiteralPath $workspaceRoot) {
        [void]$left.Add($workspaceRoot)
    }
} elseif (Test-Path -LiteralPath $workspaceRoot) {
    Write-Host ("  -RemoveWorkspaces was passed: this deletes every folder under " + $workspaceRoot)
    $answer = Read-Host ("  Type DELETE to remove " + $workspaceRoot)
    if ($answer -eq "DELETE") {
        try {
            Remove-Item -LiteralPath $workspaceRoot -Recurse -Force
            [void]$removed.Add($workspaceRoot)
        } catch {
            Write-Host ("error: could not remove " + $workspaceRoot)
            exit 1
        }
    } else {
        Write-Host "  cancelled: the workspace root was left in place."
        [void]$left.Add($workspaceRoot)
    }
}

Write-Host ""
Write-Host "Removed:"
if ($removed.Count -eq 0) {
    Write-Host "  nothing"
} else {
    foreach ($item in $removed) {
        Write-Host ("  " + $item)
    }
}
Write-Host "Left:"
if ($left.Count -eq 0) {
    Write-Host "  nothing"
} else {
    foreach ($item in $left) {
        Write-Host ("  " + $item)
    }
}

exit 0