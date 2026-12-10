#!/usr/bin/env bash
#
# install.sh - installs the Scratch Chat plugin for the current user on Linux and macOS.
#
# Reads the plugin id from plugin.toml and copies what OpenCode Rune loads at runtime into
# <Data>/plugins/<id>: plugin.toml, the root .js files (init.js, app.js and any local module),
# src/, locales/, icons/ when present, and the READMEs.
#
# It never copies types/, docs/, scripts/, test/ or dist/, and it never writes or removes
# anything outside <Data>/plugins/<id>. The app's database and Rune's per-plugin folder
# <Data>/plugin-data/<id> are outside the plugin folder, and an update keeps them.
#
# <Data> is ${XDG_DATA_HOME:-$HOME/.local/share}/rune-opencode on Linux (and any other POSIX
# system) and $HOME/Library/Application Support/rune-opencode on macOS. It needs no sudo:
# everything stays in the current user's folders.
#
# Usage: scripts/install.sh [--source DIR] [--data DIR] [--force] [--dry-run]
#
#   --source DIR  Repository root. Defaults to the parent folder of this script.
#   --data DIR    OpenCode Rune's data folder. Defaults to the platform folder above.
#   --force       Update an existing install in place: copy the new files over it and remove
#                 files that are no longer part of the plugin. Only <Data>/plugins/<id> is
#                 refreshed.
#   --dry-run     Print what would be copied or removed, and change nothing.
#
# Examples:
#   scripts/install.sh
#   scripts/install.sh --force --dry-run

set -euo pipefail

say() { printf '%s\n' "$*"; }
warn() { printf '  warning: %s\n' "$*" >&2; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

usage() {
    cat <<'EOF'
usage: install.sh [--source DIR] [--data DIR] [--force] [--dry-run]

  --source DIR  Repository root. Defaults to the parent folder of this script.
  --data DIR    OpenCode Rune's data folder. Defaults to the platform folder.
  --force       Update an existing install in place (plugin-data and the app database are kept).
  --dry-run     Print what would be copied or removed, and change nothing.
EOF
}

on_error() {
    local status=$?
    printf 'error: install failed (exit %s).\n' "$status" >&2
    printf '       close OpenCode Rune and try again; nothing outside the plugin folder was changed.\n' >&2
    exit "$status"
}
trap on_error ERR

# ---------------------------------------------------------------- paths

# Absolute lexical path: collapse //, /./ and /../ without touching the filesystem.
normalize_path() {
    local path=$1 part out=""
    local -a parts
    IFS=/ read -r -a parts <<< "$path"
    for part in "${parts[@]}"; do
        case $part in
            ''|.) ;;
            ..) out=${out%/*} ;;
            *) out=$out/$part ;;
        esac
    done
    printf '%s\n' "${out:-/}"
}

absolute_path() {
    case $1 in
        /*) normalize_path "$1" ;;
        *) normalize_path "$PWD/$1" ;;
    esac
}

# True only for a path strictly inside parent (not parent itself).
strictly_under() {
    local parent=$1 child=$2
    [ "$child" != "$parent" ] || return 1
    case $child in
        "$parent"/*) return 0 ;;
        *) return 1 ;;
    esac
}

# The first quoted value of `key = "value"` in a TOML text, or nothing.
manifest_value() {
    local text=$1 key=$2 line rest
    while IFS= read -r line; do
        line=${line#"${line%%[![:space:]]*}"}
        case $line in
            "$key"[[:space:]]*=*) ;;
            *) continue ;;
        esac
        rest=${line#*=}
        rest=${rest#"${rest%%[![:space:]]*}"}
        case $rest in
            \"*) ;;
            *) continue ;;
        esac
        rest=${rest#\"}
        printf '%s\n' "${rest%%\"*}"
        return 0
    done <<< "$text"
    return 0
}

# A relative path plugin.toml may name: inside the plugin folder, no drive, no "..".
is_plugin_relative() {
    local path=$1 part
    local -a parts
    [ -n "$path" ] || return 1
    case $path in
        *[!A-Za-z0-9_./-]*) return 1 ;;
    esac
    IFS=/ read -r -a parts <<< "$path"
    for part in "${parts[@]}"; do
        case $part in
            ''|.|..) return 1 ;;
        esac
    done
    return 0
}

# ---------------------------------------------------------------- arguments

source_arg=""
data_arg=""
force=0
dry_run=0

while [ $# -gt 0 ]; do
    case $1 in
        --source)
            [ $# -ge 2 ] || { usage >&2; die "--source needs a folder."; }
            source_arg=$2
            shift 2
            ;;
        --source=*)
            source_arg=${1#*=}
            shift
            ;;
        --data)
            [ $# -ge 2 ] || { usage >&2; die "--data needs a folder."; }
            data_arg=$2
            shift 2
            ;;
        --data=*)
            data_arg=${1#*=}
            shift
            ;;
        --force|-f)
            force=1
            shift
            ;;
        --dry-run|--what-if|--whatif|-n)
            dry_run=1
            shift
            ;;
        --help|-h)
            usage
            exit 0
            ;;
        *)
            usage >&2
            die "unknown argument: $1"
            ;;
    esac
done

# ---------------------------------------------------------------- source

script_dir=$(CDPATH= cd -P "$(dirname "$0")" && pwd -P)
if [ -z "$source_arg" ]; then
    source_root=$(normalize_path "$script_dir/..")
else
    source_root=$(absolute_path "$source_arg")
fi
[ -d "$source_root" ] || die "no folder $source_root; pass --source <repository root>."

manifest_path=$source_root/plugin.toml
[ -f "$manifest_path" ] || die "no plugin.toml in $source_root; pass --source <repository root>."
manifest_text=$(<"$manifest_path")

plugin_id=$(manifest_value "$manifest_text" id)
[ -n "$plugin_id" ] || die "plugin.toml has no quoted id."
# The host accepts lowercase letters, digits and hyphens, starting with a letter, 64 at most.
if ! [[ $plugin_id =~ ^[a-z][a-z0-9-]{0,63}$ ]]; then
    die "plugin.toml id '$plugin_id' is not a simple plugin id (lowercase letters, digits and hyphens, starting with a letter, 64 characters at most)."
fi

entry=$(manifest_value "$manifest_text" entry)
[ -n "$entry" ] || entry=init.js
is_plugin_relative "$entry" || die "plugin.toml entry '$entry' must be a path inside the plugin folder."
app_entry=$(manifest_value "$manifest_text" app)
if [ -n "$app_entry" ]; then
    is_plugin_relative "$app_entry" || die "plugin.toml app '$app_entry' must be a path inside the plugin folder."
fi

# ---------------------------------------------------------------- payload

payload=("plugin.toml")

has_payload() {
    local needle=$1 item
    for item in "${payload[@]}"; do
        if [ "$item" = "$needle" ]; then return 0; fi
    done
    return 1
}

add_payload() {
    if has_payload "$1"; then return 0; fi
    payload+=("$1")
}

add_payload "$entry"
if [ -n "$app_entry" ]; then add_payload "$app_entry"; fi

# Root modules: init.js, app.js and any file either half requires.
for file in "$source_root"/*.js "$source_root"/.[!.]*.js; do
    if [ -f "$file" ]; then add_payload "$(basename "$file")"; fi
done

source_prefix=$source_root/
for tree in src locales icons; do
    tree_path=$source_root/$tree
    if [ ! -d "$tree_path" ]; then
        case $tree in
            src) warn "no src/ folder; the plugin may not load." ;;
            locales) warn "no locales/ folder; labels fall back to their key." ;;
        esac
        continue
    fi
    # Links are skipped, never followed or copied.
    while IFS= read -r -d '' file; do
        add_payload "${file#"$source_prefix"}"
    done < <(find "$tree_path" -type f -print0)
    while IFS= read -r -d '' link; do
        warn "skipping link $link"
    done < <(find "$tree_path" -type l -print0)
done

for readme in README.md README.es.md; do
    if [ -f "$source_root/$readme" ]; then add_payload "$readme"; fi
done

for relative in "${payload[@]}"; do
    [ -f "$source_root/$relative" ] || die "missing file $source_root/$relative; nothing was copied."
done

# ---------------------------------------------------------------- destination

if [ -z "$data_arg" ]; then
    [ -n "${HOME:-}" ] || die "HOME is not set; pass --data <path>."
    case $(uname -s) in
        Darwin) data_arg=$HOME/Library/Application\ Support/rune-opencode ;;
        *) data_arg=${XDG_DATA_HOME:-$HOME/.local/share}/rune-opencode ;;
    esac
fi
data_root=$(absolute_path "$data_arg")

if [ -e "$data_root" ] && [ ! -d "$data_root" ]; then
    die "$data_root is a file, not a folder."
fi
plugins_dir=$data_root/plugins
if [ -e "$plugins_dir" ] && [ ! -d "$plugins_dir" ]; then
    die "$plugins_dir is a file, not a folder."
fi
# Follow the plugins folder once so the destination is checked against its real location.
if [ -d "$plugins_dir" ]; then
    plugins_dir=$(CDPATH= cd -P "$plugins_dir" && pwd -P)
fi
destination=$plugins_dir/$plugin_id
strictly_under "$plugins_dir" "$destination" || die "refusing a destination outside $plugins_dir: $destination"
if [ -L "$destination" ]; then
    die "refusing to install into a link: $destination"
fi

destination_existed=0
if [ -d "$destination" ]; then
    destination_existed=1
elif [ -e "$destination" ]; then
    die "$destination is a file, not a folder."
fi

if [ "$destination_existed" -eq 1 ] && [ "$force" -eq 0 ]; then
    say "error: $destination already exists."
    say "       pass --force to update it in place (plugin-data and the app database are kept)."
    exit 1
fi
if [ "$destination_existed" -eq 1 ]; then
    old_manifest=$destination/plugin.toml
    if [ -f "$old_manifest" ]; then
        old_text=$(<"$old_manifest")
        old_id=$(manifest_value "$old_text" id)
        if [ -n "$old_id" ] && [ "$old_id" != "$plugin_id" ]; then
            die "destination holds plugin '$old_id', not '$plugin_id': $destination"
        fi
    else
        warn "$destination has no plugin.toml; --force refreshes the folder."
    fi
fi

say "Scratch Chat - install"
say "  source      $source_root"
say "  plugin      $plugin_id"
say "  destination $destination"
say "  files       ${#payload[@]}"
say ""
if [ "$dry_run" -eq 1 ]; then
    say "  --dry-run: nothing is copied or removed."
    say ""
fi

# ---------------------------------------------------------------- copy

# Creates every missing folder of an absolute path under the destination, replacing a
# link on the way with a real folder (a link is removed, never followed).
ensure_dir() {
    local dir=$1 rest cur=$destination segment
    rest=${dir#"$destination"}
    rest=${rest#/}
    [ -n "$rest" ] || return 0
    local -a segments
    IFS=/ read -r -a segments <<< "$rest"
    for segment in "${segments[@]}"; do
        [ -n "$segment" ] || continue
        cur=$cur/$segment
        if [ -L "$cur" ]; then
            warn "replacing link $cur with a folder"
            rm -f "$cur"
        fi
        if [ ! -d "$cur" ]; then
            mkdir "$cur"
        fi
    done
}

if [ "$destination_existed" -eq 0 ]; then
    if [ "$dry_run" -eq 1 ]; then
        say "  whatif: create $destination"
    else
        mkdir -p "$destination"
    fi
else
    say "  updating $destination in place"
fi

for relative in "${payload[@]}"; do
    from=$source_root/$relative
    to=$destination/$relative
    strictly_under "$destination" "$to" || die "refusing to write outside $destination: $to"
    if [ "$dry_run" -eq 1 ]; then
        say "  whatif: copy $relative"
        continue
    fi
    ensure_dir "$(dirname "$to")"
    if [ -L "$to" ]; then rm -f "$to"; fi
    cp -f "$from" "$to"
done

# ---------------------------------------------------------------- stale files

expected_dirs=()
for relative in "${payload[@]}"; do
    parent=$(dirname "$relative")
    while [ "$parent" != "." ] && [ -n "$parent" ]; do
        expected_dirs+=("$parent")
        parent=$(dirname "$parent")
    done
done

is_expected_file() {
    local needle=$1 item
    for item in "${payload[@]}"; do
        if [ "$item" = "$needle" ]; then return 0; fi
    done
    return 1
}

is_expected_dir() {
    local needle=$1 item
    if [ ${#expected_dirs[@]} -eq 0 ]; then return 1; fi
    for item in "${expected_dirs[@]}"; do
        if [ "$item" = "$needle" ]; then return 0; fi
    done
    return 1
}

is_empty_dir() {
    [ -z "$(ls -A "$1")" ]
}

# Removes one entry: a file, an empty folder, or a link itself (never its target).
remove_one() {
    local item=$1
    if [ "$dry_run" -eq 1 ]; then
        say "  whatif: remove $item"
        return 0
    fi
    if [ -d "$item" ] && [ ! -L "$item" ]; then
        rmdir "$item"
    else
        rm -f "$item"
    fi
    say "  removed $item"
}

# Removes, under the destination only, every file the new payload no longer has, then the
# folders it leaves empty.
remove_stale() {
    local dir=$1 entry relative
    for entry in "$dir"/* "$dir"/.[!.]* "$dir"/..?*; do
        if [ ! -e "$entry" ] && [ ! -L "$entry" ]; then continue; fi
        if ! strictly_under "$destination" "$entry"; then
            warn "leaving $entry (outside $destination)"
            continue
        fi
        relative=${entry#"$destination"}
        relative=${relative#/}
        if [ -L "$entry" ]; then
            if ! is_expected_file "$relative"; then remove_one "$entry"; fi
            continue
        fi
        if [ -d "$entry" ]; then
            remove_stale "$entry"
            if [ ! -d "$entry" ]; then continue; fi
            if is_expected_dir "$relative"; then continue; fi
            if [ "$dry_run" -eq 1 ] || is_empty_dir "$entry"; then remove_one "$entry"; fi
        else
            if ! is_expected_file "$relative"; then remove_one "$entry"; fi
        fi
    done
}

if [ "$destination_existed" -eq 1 ]; then
    remove_stale "$destination"
fi

if [ "$dry_run" -eq 0 ]; then
    for required in plugin.toml "$entry"; do
        [ -f "$destination/$required" ] || die "the copy did not produce $destination/$required"
    done
    if [ -n "$app_entry" ]; then
        [ -f "$destination/$app_entry" ] || die "the copy did not produce $destination/$app_entry"
    fi
fi

# ---------------------------------------------------------------- done

say ""
if [ "$dry_run" -eq 1 ]; then
    say "  --dry-run: nothing was written."
    exit 0
fi
say "  done."
say ""
cat <<'EOF'
Next: OpenCode Rune asks once before it loads an installed plugin.
  - The card reads: Enable plugin "Scratch Chat"?
  - It warns that a plugin can read and change your files, run programs and reach the network.
  - Choose Enable. 'Not now' skips it for this launch; it asks again next launch, and you can
    enable it later in Settings > Extensions > Plugins.
  - Consent is keyed to the SHA-256 of the plugin's files: a different version, or any edit,
    asks again.
  - Restart OpenCode Rune if it is already running.
EOF

exit 0