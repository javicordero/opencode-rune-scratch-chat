#Requires -Version 5.1
<#
.SYNOPSIS
    Builds the redistributable archive for Scratch Chat.

.DESCRIPTION
    Writes dist\scratch-chat-<version>.zip with everything needed to install and use the plugin:
    plugin.toml, init.js, app.js, src\, locales\, icons\ when present, LICENSE, README.md,
    README.es.md, scripts\install.ps1 and scripts\install.sh. test\, docs\, types\, the other
    scripts (pack, validate, uninstall), dist\, node_modules and screenshots are never included.

    Entries are written in a fixed order with a fixed timestamp, so the same tree produces
    the same archive.

    By default the archive is verified: the listing is printed, plugin.toml inside must
    declare the contract and version found at the source, and scripts\validate.ps1 runs
    against a copy extracted to a temporary folder outside the repository (then removed).
    Pass -SkipVerify to build only.

.PARAMETER Source
    Repository root. Defaults to the parent folder of this script.

.PARAMETER Output
    Archive path. Defaults to <Source>\dist\scratch-chat-<version>.zip.

.PARAMETER SkipVerify
    Only build: do not list, extract or validate.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pack.ps1

.EXAMPLE
    powershell -NoProfile -File scripts\pack.ps1 -SkipVerify -Output "$env:TEMP\scratch.zip"
#>
[CmdletBinding()]
param(
    [string]$Source = "",
    [string]$Output = "",
    [switch]$SkipVerify
)

$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

# Relative paths resolve against the caller's location, not against the process working directory.
function Resolve-TargetPath([string]$Path) {
    if ([System.IO.Path]::IsPathRooted($Path)) {
        return [System.IO.Path]::GetFullPath($Path)
    }
    return [System.IO.Path]::GetFullPath((Join-Path $PWD.Path $Path))
}

if ([string]::IsNullOrWhiteSpace($Source)) {
    $here = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
    $Source = Split-Path -Parent $here
}
$sourceRoot = Resolve-TargetPath $Source
if (-not $sourceRoot.EndsWith("\")) { $sourceRoot += "\" }

$manifestPath = Join-Path $sourceRoot "plugin.toml"
if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
    Write-Host ("error: no plugin.toml in " + $sourceRoot)
    Write-Host "       pass -Source <repository root>."
    exit 1
}

$manifest = Get-Content -LiteralPath $manifestPath -Raw
$versionMatch = [regex]::Match($manifest, '(?m)^\s*version\s*=\s*"([^"]+)"')
$contractMatch = [regex]::Match($manifest, '(?m)^\s*contract\s*=\s*"([^"]+)"')
if ((-not $versionMatch.Success) -or (-not $contractMatch.Success)) {
    Write-Host "error: plugin.toml has no quoted version or contract."
    exit 1
}
$version = $versionMatch.Groups[1].Value
$contract = $contractMatch.Groups[1].Value

if ([string]::IsNullOrWhiteSpace($Output)) {
    $Output = Join-Path $sourceRoot ("dist\scratch-chat-" + $version + ".zip")
}
$outputPath = Resolve-TargetPath $Output
$distDir = Split-Path -Parent $outputPath

# ---------------------------------------------------------------- file list
$files = New-Object System.Collections.Generic.List[string]
$files.Add("plugin.toml")
$files.Add("init.js")
$files.Add("app.js")
foreach ($dir in @("src", "locales")) {
    $full = Join-Path $sourceRoot $dir
    if (-not (Test-Path -LiteralPath $full -PathType Container)) {
        Write-Host ("error: missing folder " + $full)
        exit 1
    }
    Get-ChildItem -LiteralPath $full -Recurse -File | ForEach-Object {
        $relative = $_.FullName.Substring($sourceRoot.Length)
        $files.Add(($relative -replace '\\', '/'))
    }
}

# icons\ is optional: install.ps1 copies it when present and the loader reads its SVGs.
$iconsDir = Join-Path $sourceRoot "icons"
if (Test-Path -LiteralPath $iconsDir -PathType Container) {
    Get-ChildItem -LiteralPath $iconsDir -Recurse -File | ForEach-Object {
        $relative = $_.FullName.Substring($sourceRoot.Length)
        $files.Add(($relative -replace '\\', '/'))
    }
}

$files.Add("LICENSE")
$files.Add("README.md")
$files.Add("README.es.md")
$files.Add("scripts/install.ps1")
$files.Add("scripts/install.sh")

foreach ($relative in $files) {
    $full = Join-Path $sourceRoot ($relative -replace '/', '\')
    if (-not (Test-Path -LiteralPath $full -PathType Leaf)) {
        Write-Host ("error: missing file " + $full)
        Write-Host "       nothing was packed."
        exit 1
    }
}

$order = New-Object System.Collections.Generic.List[string]
foreach ($relative in $files) { $order.Add($relative) }
$order.Sort([StringComparer]::Ordinal)

Write-Host "Scratch Chat - pack"
Write-Host ("  source  " + $sourceRoot)
Write-Host ("  output  " + $outputPath)
Write-Host ("  version " + $version + "  contract " + $contract)
Write-Host ("  files   " + $order.Count)
Write-Host ""

# ---------------------------------------------------------------- write zip
New-Item -ItemType Directory -Force -Path $distDir | Out-Null
if (Test-Path -LiteralPath $outputPath) {
    Remove-Item -LiteralPath $outputPath -Force
}

# Fixed timestamp: the same tree must produce the same archive.
$fixedTime = New-Object DateTimeOffset(1980, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
$stream = [System.IO.File]::Open($outputPath, [System.IO.FileMode]::CreateNew)
try {
    $archive = New-Object System.IO.Compression.ZipArchive($stream, [System.IO.Compression.ZipArchiveMode]::Create, $false)
    try {
        foreach ($relative in $order) {
            $entry = $archive.CreateEntry($relative, [System.IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = $fixedTime
            $target = $entry.Open()
            try {
                $input = [System.IO.File]::OpenRead((Join-Path $sourceRoot ($relative -replace '/', '\')))
                try { $input.CopyTo($target) } finally { $input.Dispose() }
            } finally { $target.Dispose() }
        }
    } finally { $archive.Dispose() }
} finally { $stream.Dispose() }

$info = Get-Item -LiteralPath $outputPath
Write-Host ("  written " + $info.Length + " bytes")

if ($SkipVerify) {
    Write-Host ""
    Write-Host "  -SkipVerify: no listing, no extraction, no harness."
    exit 0
}

# ---------------------------------------------------------------- verify
Write-Host ""
Write-Host "Verify - listing"
$zip = [System.IO.Compression.ZipFile]::OpenRead($outputPath)
$names = New-Object System.Collections.Generic.List[string]
try {
    foreach ($entry in $zip.Entries) {
        $names.Add($entry.FullName)
        Write-Host ("  " + $entry.FullName + "  (" + $entry.Length + " bytes)")
    }

    $manifestEntry = $zip.GetEntry("plugin.toml")
    if ($null -eq $manifestEntry) {
        Write-Host "error: the archive has no plugin.toml at its root."
        exit 1
    }
    $reader = New-Object System.IO.StreamReader($manifestEntry.Open())
    try { $packedManifest = $reader.ReadToEnd() } finally { $reader.Dispose() }
} finally { $zip.Dispose() }

$packedContract = [regex]::Match($packedManifest, '(?m)^\s*contract\s*=\s*"([^"]+)"')
$packedVersion = [regex]::Match($packedManifest, '(?m)^\s*version\s*=\s*"([^"]+)"')
$manifestOk = $packedContract.Success -and $packedVersion.Success -and
              ($packedContract.Groups[1].Value -eq $contract) -and
              ($packedVersion.Groups[1].Value -eq $version)
Write-Host ("  plugin.toml declares contract=""" + $packedContract.Groups[1].Value + """ version=""" + $packedVersion.Groups[1].Value + """")
if (-not $manifestOk) {
    Write-Host "error: the packed plugin.toml does not match the source contract/version."
    exit 1
}

$expected = New-Object System.Collections.Generic.List[string]
foreach ($relative in $order) { $expected.Add($relative) }
$expected.Sort([StringComparer]::Ordinal)
$actual = New-Object System.Collections.Generic.List[string]
foreach ($name in $names) { $actual.Add($name) }
$actual.Sort([StringComparer]::Ordinal)

$sameSet = $expected.Count -eq $actual.Count
if ($sameSet) {
    for ($i = 0; $i -lt $expected.Count; $i++) {
        if ($expected[$i] -cne $actual[$i]) { $sameSet = $false; break }
    }
}
if (-not $sameSet) {
    Write-Host "error: the archive contents differ from the install set."
    exit 1
}
$forbidden = @($names | Where-Object {
    ($_ -like "docs/*") -or ($_ -like "test/*") -or ($_ -like "types/*") -or
    (($_ -like "scripts/*") -and ($_ -cne "scripts/install.ps1") -and ($_ -cne "scripts/install.sh")) -or
    ($_ -like "node_modules/*") -or ($_ -like "*/node_modules/*") -or
    ($_ -like "dist/*") -or ($_ -like ".git/*") -or ($_ -like "*.log")
})
if ($forbidden.Count -gt 0) {
    Write-Host ("error: forbidden entries: " + ($forbidden -join ", "))
    exit 1
}
Write-Host ("  " + $names.Count + " entries, install set only")

Write-Host ""
Write-Host "Verify - harness against the extracted copy"
$tempRoot = Join-Path (Join-Path $env:TEMP "opencode") ("scratch-pack-" + [guid]::NewGuid().ToString("N"))
$validateScript = Join-Path $sourceRoot "scripts\validate.ps1"
if (-not (Test-Path -LiteralPath $validateScript -PathType Leaf)) {
    Write-Host ("error: no " + $validateScript)
    exit 1
}

New-Item -ItemType Directory -Force -Path $tempRoot | Out-Null
$logOut = Join-Path $tempRoot "validate.out.txt"
$logErr = Join-Path $tempRoot "validate.err.txt"
$extracted = Join-Path $tempRoot "plugin"
$validateCode = 1
try {
    Expand-Archive -LiteralPath $outputPath -DestinationPath $extracted -Force
    Write-Host ("  extracted to " + $extracted)

    $validateArgs = @(
        "-NoProfile", "-ExecutionPolicy", "Bypass",
        "-File", ('"' + $validateScript + '"'),
        "-Plugin", ('"' + $extracted + '"')
    )
    $startParams = @{
        FilePath = "powershell.exe"
        ArgumentList = $validateArgs
        PassThru = $true
        Wait = $true
        NoNewWindow = $true
        RedirectStandardOutput = $logOut
        RedirectStandardError = $logErr
    }
    $process = Start-Process @startParams
    $validateCode = $process.ExitCode
    if ($null -eq $validateCode) { $validateCode = -1 }

    $harness = ""
    foreach ($log in @($logOut, $logErr)) {
        if (Test-Path -LiteralPath $log) { $harness += (Get-Content -LiteralPath $log -Raw) }
    }
    foreach ($line in ($harness -split '\r?\n')) {
        if ($line -match '^\s*(PASS: \d+|FAIL: \d+|VEREDICTO: \w+)') {
            Write-Host ("  " + $line.Trim())
        }
    }
    if ($validateCode -ne 0) {
        Write-Host ("error: validate.ps1 exited " + $validateCode)
        if (Test-Path -LiteralPath $logErr) {
            $tail = @(Get-Content -LiteralPath $logErr | Select-Object -Last 20)
            foreach ($line in $tail) { Write-Host ("  " + $line) }
        }
    }
} finally {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $tempRoot) {
        Write-Host ("warning: could not remove " + $tempRoot)
    } else {
        Write-Host ("  temp removed " + $tempRoot)
    }
}

if ($validateCode -ne 0) { exit 1 }

Write-Host ""
Write-Host ("  done: " + $outputPath)
exit 0
