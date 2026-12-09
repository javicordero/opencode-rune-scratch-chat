#Requires -Version 5.1
<#
.SYNOPSIS
    Real validation harness for the scratch-chat OpenCode Rune plugin.

.DESCRIPTION
    Phase A (mandatory, headless): boots the desktop app with --plugin-index --snap under
    RUNE_DIRS_ROOT (no window, no sidecar, no onboarding) and asserts that the plugin index
    lists scratch-chat, its four commands and its three slots.

    Phase B (optional, -WithServer): starts a PRIVATE opencode server whose every global
    directory, database and password live under $Root, then exercises over HTTP exactly what
    the plugin does: a folder per chat inside a git-rooted group, POST /api/session at each
    folder, one shared projectID, PATCH of the project name to "Scratch Chats", a session
    move, and cleanup. The user's own server on 127.0.0.1:4096 is never contacted.

.PARAMETER Plugin
    Plugin folder (contains plugin.toml and init.js). Defaults to the parent of this script.

.PARAMETER Root
    Scratch directory. Must live under $env:TEMP: the harness deletes it, so it refuses any
    path outside the temp folder.

.PARAMETER WithServer
    Also run Phase B. Skipped with an explicit message when an isolated server cannot be made.

.PARAMETER Keep
    Keep files and processes for inspection.

.PARAMETER Port
    0 picks a free port. 4096 (the user's server) is refused.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\validate.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\validate.ps1 -WithServer -Keep
#>
# Sin [CmdletBinding()]: en PowerShell 5.1 un param block avanzado evalua sus valores por
# defecto antes de que $PSScriptRoot exista, y el Split-Path de abajo falla con cadena vacia.
param(
    [string]$Plugin = (Split-Path $PSScriptRoot -Parent),
    [string]$Root   = "$env:TEMP\opencode\scratch-validate",
    [switch]$Keep,
    [switch]$WithServer,
    [int]$Port = 0
)

$ErrorActionPreference = "Stop"

# Red de seguridad por si el valor por defecto se evaluo con $PSScriptRoot vacio.
if (-not $Plugin -or -not (Test-Path -LiteralPath $Plugin)) {
    $here = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
    $Plugin = Split-Path $here -Parent
}

# ---------------------------------------------------------------- results
$script:Failures = New-Object System.Collections.ArrayList
$script:Passes   = 0
$script:Pids     = New-Object System.Collections.ArrayList

function Write-Head($text) {
    Write-Host ""
    Write-Host ("=" * 78) -ForegroundColor DarkGray
    Write-Host $text -ForegroundColor Cyan
    Write-Host ("=" * 78) -ForegroundColor DarkGray
}

function Check($Name, $Ok, $Detail) {
    if ($Ok) {
        $script:Passes++
        Write-Host ("  [PASS] " + $Name) -ForegroundColor Green
    } else {
        [void]$script:Failures.Add($Name)
        Write-Host ("  [FAIL] " + $Name) -ForegroundColor Red
    }
    if ($Detail) { Write-Host ("         " + $Detail) -ForegroundColor DarkGray }
}

function Skip($Name, $Why) {
    Write-Host ("  [SKIP] " + $Name) -ForegroundColor Yellow
    if ($Why) { Write-Host ("         " + $Why) -ForegroundColor DarkGray }
}

function Info($text) { Write-Host ("  " + $text) -ForegroundColor DarkGray }

function Invoke-Api {
    param([string]$Method, [string]$Path, $Body)
    $params = @{
        Uri = $script:Base + $Path
        Method = $Method
        Headers = @{ Authorization = $script:Auth }
        UseBasicParsing = $true
        TimeoutSec = 30
    }
    if ($null -ne $Body) {
        $params.Body = ($Body | ConvertTo-Json -Depth 8 -Compress)
        $params.ContentType = "application/json"
    }
    try {
        $r = Invoke-WebRequest @params
        return [pscustomobject]@{ Code = [int]$r.StatusCode; Text = [string]$r.Content }
    } catch {
        $resp = $_.Exception.Response
        if ($null -ne $resp) {
            $stream = $resp.GetResponseStream()
            if ($null -ne $stream) {
                $reader = New-Object IO.StreamReader($stream)
                try { $text = $reader.ReadToEnd() } finally { $reader.Dispose() }
                return [pscustomobject]@{ Code = [int]$resp.StatusCode; Text = [string]$text }
            }
            return [pscustomobject]@{ Code = [int]$resp.StatusCode; Text = "" }
        }
        return [pscustomobject]@{ Code = -1; Text = [string]$_.Exception.Message }
    }
}

# ---------------------------------------------------------------- preflight
Write-Head "scratch-chat validation harness"

$Plugin = [IO.Path]::GetFullPath($Plugin)
$Root   = [IO.Path]::GetFullPath($Root)

$tempFull = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\')
if (-not $Root.StartsWith($tempFull, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Root '$Root' is outside $env:TEMP. Refusing to run: this harness deletes its root."
}
if ($Root.TrimEnd('\') -eq $tempFull) {
    throw "Root must be a subdirectory of $env:TEMP, not $env:TEMP itself."
}

$appDir = Join-Path $env:LOCALAPPDATA "Programs\OpenCode Rune"
$desktop = Join-Path $appDir "opencode-desktop.exe"
$cli     = Join-Path $appDir "opencode-cli.exe"

Info "plugin : $Plugin"
Info "root   : $Root"
Info "app    : $appDir"

Write-Head "Ficheros del plugin"
Check "plugin.toml existe" (Test-Path (Join-Path $Plugin "plugin.toml")) (Join-Path $Plugin "plugin.toml")
Check "init.js existe"     (Test-Path (Join-Path $Plugin "init.js"))     (Join-Path $Plugin "init.js")
Check "opencode-desktop.exe existe" (Test-Path $desktop) $desktop

if ($script:Failures.Count -gt 0) {
    Write-Host ""
    Write-Host "No se puede continuar sin plugin.toml, init.js y la app." -ForegroundColor Red
    exit 1
}

if (Test-Path $Root) { Remove-Item $Root -Recurse -Force -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Path $Root -Force | Out-Null

$exitCode = 0
$server = $null
$serverEnv = @{}
$savedEnv = @{}

try {
    # ============================================================ PHASE A
    Write-Head "Fase A - headless: el plugin aparece en el indice"

    $dirs   = Join-Path $Root "dirs"
    $snap   = Join-Path $Root "snap.png"
    $errTxt = Join-Path $Root "index.txt"
    $outTxt = Join-Path $Root "index.out.txt"

    $savedEnv["RUNE_DIRS_ROOT"] = $env:RUNE_DIRS_ROOT
    $env:RUNE_DIRS_ROOT = $dirs

    try {
        # -Wait, no WaitForExit(): en PS 5.1 la propiedad ExitCode solo se rellena con -Wait.
        $app = Start-Process -FilePath $desktop `
            -ArgumentList @("--plugin-dir", $Plugin, "--plugin-index", "--snap", $snap) `
            -PassThru -NoNewWindow -Wait `
            -RedirectStandardError $errTxt -RedirectStandardOutput $outTxt
        [void]$script:Pids.Add($app.Id)
        $appCode = $app.ExitCode
        if ($null -eq $appCode) { $appCode = -1 }
    } finally {
        if ($null -eq $savedEnv["RUNE_DIRS_ROOT"]) {
            Remove-Item Env:\RUNE_DIRS_ROOT -ErrorAction SilentlyContinue
        } else {
            $env:RUNE_DIRS_ROOT = $savedEnv["RUNE_DIRS_ROOT"]
        }
    }

    $index = if (Test-Path $errTxt) { Get-Content $errTxt -Raw } else { "" }
    if ($null -eq $index) { $index = "" }

    Info ("exit=" + $appCode + "  stderr bytes=" + $index.Length)
    if (Test-Path $snap) { Info ("snap=" + $snap) } else { Info "snap=no generado" }

    Check "el run headless sale con exit 0" ($appCode -eq 0) ("exit=" + $appCode)
    Check "plugin scratch-chat listado" ([regex]::IsMatch($index, '(?m)^plugin index: plugin: scratch-chat\b')) "linea 'plugin index: plugin: scratch-chat ...'"

    $stateMatch = [regex]::Match($index, '(?m)^plugin index: plugin: scratch-chat[^\r\n]*')
    if ($stateMatch.Success) {
        $stateText = $stateMatch.Value
        Info ("estado: " + $stateText)
        Check "plugin scratch-chat en estado OK (no Failed)" ($stateText -notmatch 'Failed') $stateText
    } else {
        Check "plugin scratch-chat en estado OK (no Failed)" $false "sin linea de estado"
    }

    foreach ($cmd in @("scratch-chat.new", "scratch-chat.project", "scratch-chat.convert", "scratch-chat.adopt", "scratch-chat.delete", "scratch-chat.settings")) {
        $hitExpr = '(?m)^plugin index: command: ' + [regex]::Escape($cmd) + '\b'
        Check ("comando " + $cmd) ([regex]::IsMatch($index, $hitExpr)) ""
    }

    # The compact header row is gone; only the section row and the home card remain.
    $sectionExpr = '(?m)^plugin index: slot: scratch-chat\.\S+ +sidebar\.section\b'
    $headerExpr = '(?m)^plugin index: slot: scratch-chat\.\S+ +sidebar\.header\b'
    $sectionOk = [regex]::IsMatch($index, $sectionExpr) -and -not [regex]::IsMatch($index, $headerExpr)
    Check "slot sidebar.section presente y ninguno en sidebar.header" $sectionOk ""

    foreach ($slot in @("home.main")) {
        $slotExpr = '(?m)^plugin index: slot: scratch-chat\.\S+ +' + [regex]::Escape($slot) + '\b'
        Check ("slot " + $slot) ([regex]::IsMatch($index, $slotExpr)) ""
    }

    $pluginErrors = [regex]::Matches($index, '(?m)^plugin scratch-chat: Error:.*')
    if ($pluginErrors.Count -gt 0) {
        Info "errores del plugin durante la carga:"
        foreach ($e in $pluginErrors) { Info ("  " + $e.Value) }
    }

    Check "RUNE_DIRS_ROOT se creo (run aislado)" (Test-Path $dirs) $dirs
    if (Test-Path $dirs) {
        $top = @(Get-ChildItem $dirs -Force | Select-Object -ExpandProperty Name)
        if ($top.Count -gt 0) { Info ("dirs: " + ($top -join ", ")) }
    }

    # ============================================================ PHASE B
    Write-Head "Fase B - servidor privado y contrato HTTP del plugin"

    if (-not $WithServer) {
        Skip "Fase B" "no pedida: anade -WithServer"
    }
    elseif (-not (Test-Path $cli)) {
        Skip "Fase B" "no se encontro $cli"
    }
    else {
        # Isolation, confirmed by source: packages/util/src/global-roots.ts (XDG_*),
        # packages/cli/src/database-path.ts (OPENCODE_DB), packages/cli/src/env.ts
        # (OPENCODE_PASSWORD). 'serve' has no --data flag; env is the supported seam.
        if ($Port -eq 4096) {
            throw "Port 4096 is the user's running server. Refusing to touch it."
        }

        if ($Port -eq 0) {
            $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
            $listener.Start()
            $Port = ([Net.IPEndPoint]$listener.LocalEndpoint).Port
            $listener.Stop()
        }
        if ($Port -eq 4096) { $Port = 4097 }
        Info ("puerto privado: " + $Port)

        $srvRoot = Join-Path $Root "server"
        $srvDb   = Join-Path $srvRoot "opencode.db"
        New-Item -ItemType Directory -Path $srvRoot -Force | Out-Null

        $serverEnv = @{
            USERPROFILE                   = $srvRoot
            HOME                          = $srvRoot
            XDG_DATA_HOME                 = (Join-Path $srvRoot "xdg-data")
            XDG_CONFIG_HOME               = (Join-Path $srvRoot "xdg-config")
            XDG_STATE_HOME                = (Join-Path $srvRoot "xdg-state")
            XDG_CACHE_HOME                = (Join-Path $srvRoot "xdg-cache")
            OPENCODE_TEST_HOME            = $srvRoot
            OPENCODE_DB                   = $srvDb
            OPENCODE_CONFIG_CONTENT       = "{}"
            OPENCODE_PASSWORD             = ("validate-" + [guid]::NewGuid().ToString("N"))
            OPENCODE_DISABLE_MODELS_FETCH = "true"
        }

        foreach ($k in $serverEnv.Keys) {
            $savedEnv[$k] = [Environment]::GetEnvironmentVariable($k, "Process")
            [Environment]::SetEnvironmentVariable($k, [string]$serverEnv[$k], "Process")
        }

        $srvOut = Join-Path $srvRoot "stdout.log"
        $srvErr = Join-Path $srvRoot "stderr.log"
        $srvStart = Get-Date
        try {
            $server = Start-Process -FilePath $cli `
                -ArgumentList @("serve", "--port", "$Port", "--hostname", "127.0.0.1") `
                -PassThru -NoNewWindow `
                -RedirectStandardOutput $srvOut -RedirectStandardError $srvErr
            [void]$script:Pids.Add($server.Id)

            $script:Base = "http://127.0.0.1:$Port"
            $credential = "opencode:" + $serverEnv["OPENCODE_PASSWORD"]
            $script:Auth = "Basic " + [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($credential))

            $healthy = $false
            $probe = $null
            $deadline = (Get-Date).AddSeconds(90)
            while ((Get-Date) -lt $deadline) {
                Start-Sleep -Milliseconds 400
                if ($server.HasExited) { break }
                $probe = Invoke-Api "GET" "/api/info" $null
                if ($probe.Code -eq 200) { $healthy = $true; break }
            }

            if ($healthy) {
                Info ("health: 200 tras " + [int]((Get-Date) - $srvStart).TotalSeconds + "s")
            } else {
                Info "health: sin respuesta 200"
                if (Test-Path $srvErr) {
                    $raw = (Get-Content $srvErr -Raw) -replace "\s+", " "
                    if ($raw) { Info ("stderr: " + $raw.Substring(0, [Math]::Min(300, $raw.Length))) }
                }
            }
            Check "servidor privado responde /api/info (200 con Basic auth)" $healthy $script:Base
            Check "base de datos del servidor dentro de Root" (Test-Path $srvDb) $srvDb

            if ($healthy) {
                try {
                    $info = $probe.Text | ConvertFrom-Json
                    Check "el 200 viene del proceso que arrancamos (pid)" ($info.pid -eq $server.Id) ("pid=" + $info.pid + " version=" + $info.version)
                } catch { Check "el 200 viene del proceso que arrancamos (pid)" $false "respuesta no parseable" }

                $rootDir = Join-Path $Root "root"
                $chat1   = Join-Path $rootDir "chat one"
                $chat2   = Join-Path $rootDir "chat two"
                $chat3   = Join-Path $rootDir "chat three"

                New-Item -ItemType Directory -Path $chat1 -Force | Out-Null
                New-Item -ItemType Directory -Path $chat2 -Force | Out-Null

                $git = Get-Command git -ErrorAction SilentlyContinue
                Check "git disponible para el root del grupo" ($null -ne $git) $(if ($git) { $git.Source } else { "git no esta en PATH" })
                $gitOk = $false
                if ($git) {
                    & git -C $rootDir init -q 2>&1 | Out-Null
                    $gitOk = Test-Path (Join-Path $rootDir ".git")
                }
                Check "el root del grupo es un repositorio git" $gitOk $rootDir

                $s1 = Invoke-Api "POST" "/api/session" @{ location = @{ directory = $chat1 } }
                $s2 = Invoke-Api "POST" "/api/session" @{ location = @{ directory = $chat2 } }
                Check "POST /api/session en la carpeta 1" ($s1.Code -eq 200) ("HTTP " + $s1.Code + " " + $s1.Text)
                Check "POST /api/session en la carpeta 2" ($s2.Code -eq 200) ("HTTP " + $s2.Code)

                $id1 = $null; $proj1 = $null; $id2 = $null; $proj2 = $null
                try { $d1 = ($s1.Text | ConvertFrom-Json).data; $id1 = $d1.id; $proj1 = $d1.projectID } catch { }
                try { $d2 = ($s2.Text | ConvertFrom-Json).data; $id2 = $d2.id; $proj2 = $d2.projectID } catch { }

                Check "las dos carpetas comparten projectID" (($null -ne $proj1) -and ($proj1 -eq $proj2)) ("carpeta1=" + $proj1 + " carpeta2=" + $proj2)

                $list = Invoke-Api "GET" "/api/project" $null
                Check "GET /api/project" ($list.Code -eq 200) ("HTTP " + $list.Code)
                $row = $null
                if ($list.Code -eq 200) {
                    try {
                        $all = @($list.Text | ConvertFrom-Json)
                        $row = $all | Where-Object { $_.id -eq $proj1 } | Select-Object -First 1
                    } catch { }
                }
                $canonicalOk = ($null -ne $row) -and ([string]$row.canonical -eq [IO.Path]::GetFullPath($rootDir).TrimEnd('\'))
                Check "el proyecto canonicaliza al root del grupo" $canonicalOk $(if ($row) { [string]$row.canonical } else { "fila no encontrada" })

                if ($null -ne $row) {
                    $patch = Invoke-Api "PATCH" ("/api/project/" + [uri]::EscapeDataString([string]$row.id)) @{ name = "Scratch Chats" }
                    $named = $false
                    if ($patch.Code -eq 200) {
                        try { $named = (($patch.Text | ConvertFrom-Json).name -eq "Scratch Chats") } catch { }
                    }
                    Check 'PATCH /api/project/{id} renombra a "Scratch Chats"' $named ("HTTP " + $patch.Code)
                }

                if ($id1) {
                    New-Item -ItemType Directory -Path $chat3 -Force | Out-Null
                    $mv = Invoke-Api "POST" ("/api/session/" + [uri]::EscapeDataString($id1) + "/move") @{ directory = $chat3 }
                    Check "POST /api/session/{id}/move a una carpeta nueva" ($mv.Code -eq 204) ("HTTP " + $mv.Code + " " + $mv.Text)

                    $got = Invoke-Api "GET" ("/api/session/" + [uri]::EscapeDataString($id1)) $null
                    $moved = $false
                    if ($got.Code -eq 200) {
                        try { $moved = (($got.Text | ConvertFrom-Json).data.location.directory -eq [IO.Path]::GetFullPath($chat3)) } catch { }
                    }
                    Check "la sesion reporta la carpeta nueva" $moved ("HTTP " + $got.Code)
                }

                # ---- cleanup: only rows created in this private database
                foreach ($sid in @($id1, $id2)) {
                    if ($sid) {
                        $del = Invoke-Api "DELETE" ("/api/session/" + [uri]::EscapeDataString($sid)) $null
                        Check ("DELETE /api/session/" + $sid.Substring(0, [Math]::Min(12, $sid.Length)) + "...") ($del.Code -eq 204) ("HTTP " + $del.Code)
                    }
                }
                foreach ($dir in @($chat1, $chat2, $chat3)) {
                    $ev = Invoke-Api "DELETE" ("/api/debug/location?directory=" + [uri]::EscapeDataString($dir)) $null
                    Check ("DELETE /api/debug/location " + (Split-Path $dir -Leaf)) ($ev.Code -eq 204) ("HTTP " + $ev.Code)
                }

                $remaining = Invoke-Api "GET" "/api/project" $null
                if ($remaining.Code -eq 200) {
                    Info ("filas /api/project tras limpiar: " + $remaining.Text)
                    Info "nota: la fila del proyecto es permanente; vive solo en la base privada de este run."
                }
            }
        } finally {
            if (($null -ne $server) -and (-not $server.HasExited)) {
                Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue
                $server.WaitForExit(5000) | Out-Null
            }
            foreach ($k in $serverEnv.Keys) {
                [Environment]::SetEnvironmentVariable($k, $savedEnv[$k], "Process")
            }
        }
    }
}
finally {
    # ---------------------------------------------------------- leftovers
    Write-Head "Procesos lanzados"
    $alive = @()
    foreach ($procId in $script:Pids) {
        $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
        if ($p) {
            $alive += $p
            Write-Host ("  vivo: " + $p.ProcessName + " pid=" + $p.Id) -ForegroundColor Yellow
        } else {
            Write-Host ("  terminado: pid=" + $procId) -ForegroundColor DarkGray
        }
    }
    if ($alive.Count -eq 0) { Write-Host "  ninguno" -ForegroundColor DarkGray }

    if ($Keep) {
        Write-Host ""
        Write-Host ("-Keep: se conservan los ficheros en " + $Root) -ForegroundColor Yellow
    } else {
        foreach ($p in $alive) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
        if (Test-Path $Root) { Remove-Item $Root -Recurse -Force -ErrorAction SilentlyContinue }
        $left = if (Test-Path $Root) { "no se pudo borrar " + $Root } else { "Root borrado" }
        Write-Host ("  limpieza: " + $left) -ForegroundColor DarkGray
    }
}

# ---------------------------------------------------------------- summary
Write-Head "Resumen"
Write-Host ("  PASS: " + $script:Passes) -ForegroundColor Green
Write-Host ("  FAIL: " + $script:Failures.Count) -ForegroundColor $(if ($script:Failures.Count -gt 0) { "Red" } else { "Green" })
foreach ($f in $script:Failures) { Write-Host ("   - " + $f) -ForegroundColor Red }

if ($script:Failures.Count -gt 0) { $exitCode = 1 }
Write-Host ""
Write-Host ("VEREDICTO: " + $(if ($exitCode -eq 0) { "PASS" } else { "FAIL" })) -ForegroundColor $(if ($exitCode -eq 0) { "Green" } else { "Red" })
exit $exitCode
