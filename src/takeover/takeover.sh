#!/bin/sh
# Puts Hearth in LG Home's place (experimental). Written to the TV by the launcher; nothing to copy by hand.
#
# What it does: a small black "shim" app is bind-mounted over LG Home's own folder
# (/usr/palm/applications/com.webos.app.home), so the TV's app manager (sam) reads it as the app with LG Home's id.
# Everything that opens LG Home (Home button, Back out of the last app, waking from standby) then opens the shim.
# LG Home itself is never started, so it can never be seen. The shim is only a black page: a web app with LG Home's id
# gets no answer to any Luna call (seen on a webOS 7 TV: every call from the page timed out), so it cannot open Hearth
# itself. A small watcher, started here as root, does that: it is told by the TV that "LG Home" (the shim) is in front,
# and asks for Hearth at once. See cmd_watch.
#
# The watcher is started as early as it can be, before the mount exists: until Hearth holds LG Home's place (a restart
# of sam, about 15 s, after the start-up hook has run) it behaves as the helper of the release build does (LG Home can
# flash for a moment), and from then on it is what opens Hearth from the stand-in.
# The mount lives only in memory: a reboot puts LG Home back, and the start-at-boot link (47-launcher-takeover)
# does it all again about 25 s into the start. Nothing on the TV's flash is changed.
#
# Where the TV has no gentle way to make sam read the manifest (webOS 7 has neither configd's blocked-app list nor
# sam's blockSystemApp), the only way left is to restart sam. That is done only if the user has allowed it (the file
# allow-restart), the way Glasshouse does on firmware like that: reset systemd's failure counters, stop the AirPlay helper
# that hangs a polite restart, kill sam so systemd starts it again, start whatever it takes down with it, and open
# the app that was in front again. A start-up that does not finish is not repeated: see boot-attempt.
#
# The method (mount, make sam read the manifest again, then stop LG's own process) and the two ways of making sam read
# again are taken from the Glasshouse project (https://github.com/rorygallagher2024/glasshouse, MIT,
# Copyright (c) 2026 Rory Gallagher): server/lib/home-takeover.js, server/lib/samrescan.js, server/50-tvweb.sh.
#
# Usage: sh takeover.sh on | off | apply | stock | status | diagnose | boot
#   on        switch it on (and keep it on at boot). Prints applied, launcher-missing, files-missing, sam-refused, busy or failed.
#   off       switch it off: LG Home gets its place back. Prints removed.
#   apply     if it is switched on, make sure it is in place (cheap when it is). Same words as "on"; "off" if not switched on.
#   stock     LG's own Home is wanted now: put it back, and take the place again once LG Home has been left.
#             (Prints unsupported where LG Home can only be put back by restarting sam.)
#   boot      (also: no argument, as run from the startup folder) apply, in the background, after a restart.
#   status    one word per line: enabled, mounted, web (sam reports the shim), linked, watching, restart-allowed, restart-used.
#   watch     (internal) the watcher that opens Hearth whenever the shim comes to the front.
#   verify    (internal) after Hearth was asked for: still the shim in front a moment later? ask again; after three, switch off.
#   diagnose  everything needed to see what is going on.

DIR="${DIR:-/media/developer/launcher-takeover}"
APP_DIR="${APP_DIR:-/usr/palm/applications/com.webos.app.home}"
STAGE="${STAGE:-$DIR/stage}"
LAUNCHER_ID="${LAUNCHER_ID:-com.hearthng.launcher}"
LAUNCHER="${LAUNCHER:-/media/developer/apps/usr/palm/applications/$LAUNCHER_ID}"
LINK="${LINK:-/var/lib/webosbrew/init.d/47-launcher-takeover}"
FLAG="${FLAG:-$DIR/enabled}"
LOG="${LOG:-/tmp/launcher-takeover.log}"
LOCK="${LOCK:-/tmp/launcher-takeover.lock}"
LOCK_DIR="${LOCK}.d"
GUARD_PID="${GUARD_PID:-/tmp/launcher-takeover-guard.pid}"
PROC="${PROC:-/proc}"
MOUNTS="${MOUNTS:-/proc/mounts}"
LUNA="${LUNA_SEND:-luna-send}"
MOUNT="${MOUNT_CMD:-mount}"
UMOUNT="${UMOUNT_CMD:-umount}"
KILL="${KILL_CMD:-kill}"
NAP="${NAP:-sleep}"                      # tests set it to "true" so nothing waits
WAIT_SAM="${WAIT_SAM:-16}"               # seconds to wait for sam to report a change, per method
SYSTEMCTL="${SYSTEMCTL:-systemctl}"
KILLALL="${KILLALL:-killall}"
BLOCK_SCHEMA="${BLOCK_SCHEMA:-/etc/palm/schemas/sam/applicationManager.blockSystemApp.schema}"
ALLOW_RESTART="${ALLOW_RESTART:-$DIR/allow-restart}"   # the user's permission to restart sam
METHOD="${METHOD:-$DIR/method}"                        # cached SAM rescan method: nudge, block, scan or restart
BOOT_ATTEMPT="${BOOT_ATTEMPT:-$DIR/boot-attempt}"      # present while a start-up takeover has not been seen to finish
UPTIME_FILE="${UPTIME_FILE:-/proc/uptime}"
WATCH_PID="${WATCH_PID:-/tmp/launcher-takeover-watch.pid}"
WATCH_VER="${WATCH_VER:-/tmp/launcher-takeover-watch.ver}"
EMPTY_PID="${EMPTY_PID:-/tmp/launcher-takeover-empty.pid}"
EMPTY_SEQ="${EMPTY_SEQ:-/tmp/launcher-takeover-empty.seq}"
VERIFY_PID="${VERIFY_PID:-/tmp/launcher-takeover-verify.pid}"
KEEP_FLAG="${KEEP_FLAG:-/media/developer/launcher-keepready/on}"
DEBOUNCE_S="${DEBOUNCE_S:-1}"
FRONT_URI=luna://com.webos.applicationManager/getForegroundAppInfo
RUNNING_URI=luna://com.webos.applicationManager/running
POWER_URI=luna://com.webos.service.tvpower/power/getPowerState
ALIVE="${ALIVE_FILE:-/tmp/launcher-alive}"             # Hearth touches this whenever it is on screen (as under the release helper)
MARK="${MARK_FILE:-/tmp/launcher-takeover-mark}"       # touched when Hearth is asked for: it must touch ALIVE after that
OPENING_FLAG="${OPENING_FLAG:-/tmp/launcher-opening}"  # touched by the launcher while opening an app
OPENING_WINDOW="${OPENING_WINDOW:-45}"
EMPTY_DELAY_S="${EMPTY_DELAY_S:-2}"
RETRY_HOME_S="${RETRY_HOME_S:-5}"
CHECK_EVERY="${CHECK_EVERY:-15}"
KEEP_LOG="${KEEP_LOG:-/media/developer/launcher-takeover-last.log}"   # a copy of the log that survives a restart
LG_HOME=com.webos.app.home
NUDGE_ID=com.hearthng.launcher.rescan    # not an app: blocking it blocks nothing
LIST_BACKUP="${LIST_BACKUP:-$DIR/blocklist-original}"   # the list as it was before the first nudge (p52b-1)

log () { echo "$(date '+%H:%M:%S') takeover: $*" >> "$LOG"; }
# >>> fdclean (the same lines in every helper; checked by scripts/test-fdclean.sh) >>>
# #54: a helper started through the Homebrew service inherits its sockets (fds 3 and up) and a stuck registration can follow.
# fdclean closes every fd above 2 in the process that runs it (use it in the background part, before `exec`); a shell that
# cannot name a two-digit fd (dash) closes only fds 3 to 9. fdnote prints the count for the log.
fdclean () {
    _w=0; ( eval "exec 10>&-" ) 2>/dev/null && _w=1
    for _f in /proc/self/fd/*; do
        _n=${_f##*/}
        case "$_n" in ''|*[!0-9]*|0|1|2) continue ;; esac
        [ "${#_n}" -gt 1 ] && [ "$_w" = 0 ] && continue
        eval "exec $_n>&-" 2>/dev/null
    done
}
fdnote () { set -- /proc/self/fd/*; echo "fds=$#"; }
# <<< fdclean <<<
# /tmp is gone after a restart; a copy is kept at the moments that matter, so a bad start can be read afterwards
keep_log () { cp "$LOG" "$KEEP_LOG" 2>/dev/null; }
lsend () { "$LUNA" -n 1 "$@" 2>/dev/null; }
flat () { tr -d '\n' | tr -s ' ' | cut -c1-240; }

# BusyBox-safe iterative descendant listing and termination.
list_children () {
    _lc_p="$1"
    if [ -r /proc/self/stat ]; then
        for _lc_s in /proc/[0-9]*/stat; do
            _lc_line=
            { read -r _lc_line < "$_lc_s"; } 2>/dev/null || continue
            _lc_rest=${_lc_line##*) }
            set -- $_lc_rest
            if [ "${2:-}" = "$_lc_p" ]; then
                _lc_id=${_lc_s%/stat}
                echo "${_lc_id##*/}"
            fi
        done
    else
        ps -o pid=,ppid= 2>/dev/null | awk -v p="$_lc_p" '$2 == p { print $1 }'
    fi
}
kill_tree () {   # kill_tree PID [SIGNAL] [PATTERN]
    _kt_root="$1"; _kt_sig="${2:-TERM}"; _kt_pat="${3:-}"
    case "$_kt_root" in ''|*[!0-9]*) return 0 ;; esac
    _kt_queue="$_kt_root"
    _kt_all=""
    while [ -n "$_kt_queue" ]; do
        _kt_cur=${_kt_queue%% *}
        if [ "$_kt_cur" = "$_kt_queue" ]; then _kt_queue=""; else _kt_queue=${_kt_queue#* }; fi
        for _kt_c in $(list_children "$_kt_cur"); do
            case " $_kt_root $_kt_all $_kt_queue " in *" $_kt_c "*) continue ;; esac
            _kt_all="$_kt_c${_kt_all:+ $_kt_all}"
            _kt_queue="${_kt_queue:+$_kt_queue }$_kt_c"
        done
    done
    for _kt_c in $_kt_all; do
        if [ -n "$_kt_pat" ]; then
            _kt_cmd=$(tr '\0' ' ' < "/proc/$_kt_c/cmdline" 2>/dev/null)
            [ -n "$_kt_cmd" ] || _kt_cmd=$(ps -o args= -p "$_kt_c" 2>/dev/null)
            case "$_kt_cmd" in *"$_kt_pat"*) kill -"$_kt_sig" "$_kt_c" 2>/dev/null ;; esac
        else
            kill -"$_kt_sig" "$_kt_c" 2>/dev/null
        fi
    done
}

is_mounted () { grep -q " $APP_DIR " "$MOUNTS" 2>/dev/null; }

# web: sam has the shim as LG Home. native: sam has LG's own. unknown: sam did not answer.
sam_type () {
    out=$(lsend luna://com.webos.applicationManager/getAppInfo "{\"id\":\"$LG_HOME\"}" | tr -d '\n')
    case "$out" in
        *'"type": "web"'*|*'"type":"web"'*) echo web ;;
        *'"type"'*) echo native ;;
        *) echo unknown ;;
    esac
}

wait_for () {   # wait_for web|native [seconds]
    want="$1"; n="${2:-$WAIT_SAM}"
    while :; do
        [ "$(sam_type)" = "$want" ] && return 0
        n=$((n - 1)); [ "$n" -le 0 ] && return 1
        $NAP 1
    done
}

# The list as it was before the first nudge, kept once: $1 = configd, $2 = the list.
backup_list () {
    [ -f "$LIST_BACKUP" ] && return 0
    printf 'source=%s\nlist=%s\nsaved=%s\n' "$1" "$2" "$(date '+%Y-%m-%d %H:%M:%S')" > "$LIST_BACKUP" 2>/dev/null &&
        log "kept the original blocked-app list ($1) in $LIST_BACKUP"
    return 0
}

# Taking the takeover off: if our nudge left its fake id in configd's list, write the original back.
list_restore () {
    [ -f "$LIST_BACKUP" ] || return 0
    src=$(sed -n 's/^source=//p' "$LIST_BACKUP" | head -1)
    orig=$(sed -n 's/^list=//p' "$LIST_BACKUP" | head -1)
    [ -n "$orig" ] || return 0
    raw=$(lsend luna://com.webos.service.config/getConfigs '{"configNames":["profile.blockedAppList"]}' | tr -d '\n')
    cur=$(echo "$raw" | sed -n 's/.*"profile\.blockedAppList": *\(\[[^]]*\]\).*/\1/p')
    if echo "$cur" | grep -q "\"$NUDGE_ID\""; then
        lsend luna://com.webos.service.config/setConfigs "{\"configs\":{\"profile.blockedAppList\":$orig}}" |
            grep -q '"returnValue": *true' && log "restore: the original blocked-app list ($src) was written back" ||
            log "restore: writing the original blocked-app list back failed"
    else
        log "restore: configd's blocked-app list has no HearthNG entry: left as it is ($src)"
    fi
    return 0
}

# sam reads an appinfo.json only when it scans. Where configd has LG's blocked-app list, adding an id no app has and
# putting the list back as it was makes sam scan again, without restarting it (Glasshouse: samrescan.js, 50-tvweb.sh).
sam_nudge () {
    raw=$(lsend luna://com.webos.service.config/getConfigs '{"configNames":["profile.blockedAppList"]}' | tr -d '\n')
    list=$(echo "$raw" | sed -n 's/.*"profile\.blockedAppList": *\(\[[^]]*\]\).*/\1/p')
    [ -n "$list" ] || { log "configd said: $(echo "$raw" | tr -s ' ' | cut -c1-240)"; return 1; }
    backup_list configd "$list"
    lg=$(echo "$list" | sed "s/\"$NUDGE_ID\"//g; s/, *,/,/g; s/\[ *,/[/; s/, *\]/]/")
    inner=$(echo "$lg" | sed 's/^\[ *//; s/ *\]$//')
    if [ -z "$inner" ]; then nudged="[\"$NUDGE_ID\"]"; else nudged="[$inner,\"$NUDGE_ID\"]"; fi
    lsend luna://com.webos.service.config/setConfigs "{\"configs\":{\"profile.blockedAppList\":$nudged}}" >/dev/null || return 1
    $NAP 2
    for _ in 1 2 3; do
        lsend luna://com.webos.service.config/setConfigs "{\"configs\":{\"profile.blockedAppList\":$lg}}" |
            grep -q '"returnValue": *true' && return 0
        $NAP 1
    done
    return 1
}

# Newer firmware ignores that list; there sam rereads one app on a block followed by a release. The release is always
# sent, so an app is never left blocked (a blocked app cannot launch).
sam_reread_app () {
    force=
    grep -q '"forceBlockSystemApp"' "$BLOCK_SCHEMA" 2>/dev/null && force=',"forceBlockSystemApp":false'
    reply=$(lsend luna://com.webos.applicationManager/blockSystemApp "{\"id\":\"$1\"$force}" | flat)
    log "blockSystemApp said: ${reply:-nothing}"
    if ! echo "$reply" | grep -q '"returnValue": *true'; then
        return 1       # no such method (or refused): nothing was blocked, so there is nothing to wait for
    fi
    # the release is always sent, and tried again if it fails: an app left blocked cannot launch
    for _ in 1 2 3; do
        reply=$(lsend luna://com.webos.applicationManager/releaseBlockSystemApp "{\"id\":\"$1\"}" | flat)
        if echo "$reply" | grep -q '"returnValue": *true'; then
            log "releaseBlockSystemApp said: $reply"
            return 0
        fi
        $NAP 1
    done
    log "releaseBlockSystemApp said: ${reply:-nothing}"
    return 1
}

# Is there a gentle way on this TV: configd's blocked-app list, or sam's own blockSystemApp?
gentle_possible () {
    [ -f "$BLOCK_SCHEMA" ] && return 0
    lsend luna://com.webos.service.config/getConfigs '{"configNames":["profile.blockedAppList"]}' |
        tr -d '\n' | grep -q '"profile\.blockedAppList": *\['
}

# May sam be restarted? By the user's say-so, or because the takeover has already needed it (taking it off needs it too).
restart_allowed () { [ -f "$ALLOW_RESTART" ] || [ "$(cat "$METHOD" 2>/dev/null)" = restart ]; }

fg_app () {
    lsend luna://com.webos.applicationManager/getForegroundAppInfo '{}' | tr -d '\n' | sed -n 's/.*"appId": *"\([^"]*\)".*/\1/p'
}

# sam and every unit that requires it, as systemctl lists them on the TV.
sam_units () {
    echo sam.service
    "$SYSTEMCTL" list-dependencies --reverse --plain --no-legend sam.service 2>/dev/null |
        sed -n 's/^[^A-Za-z0-9]*\([A-Za-z0-9@._-]*\.service\)$/\1/p'
}

# sam answers while it is still loading the home screen's tiles, so it counts as back once the launch points read
# the same size three times running.
wait_sam_back () {
    n=0; same=0; last=
    while [ "$n" -lt 30 ]; do
        sig=$(lsend luna://com.webos.applicationManager/listLaunchPoints '{}' | wc -c | tr -d ' ')
        if [ "${sig:-0}" -gt 100 ] && [ "$sig" = "$last" ]; then same=$((same + 1)); else same=0; fi
        last="$sig"
        [ "$same" -ge 2 ] && return 0
        n=$((n + 1))
        $NAP 1
    done
    return 1
}

# A unit that requires sam and was refused a restart (its own limit hit) is started again, so the TV is never left without inputs.
start_failed_dependents () {
    command -v "$SYSTEMCTL" >/dev/null 2>&1 || { command -v initctl >/dev/null 2>&1 && initctl restart eim >/dev/null 2>&1; return 0; }
    for u in $(sam_units); do
        if "$SYSTEMCTL" is-failed --quiet "$u" 2>/dev/null; then
            log "starting $u again"
            "$SYSTEMCTL" reset-failed "$u" >/dev/null 2>&1
            "$SYSTEMCTL" start --no-block "$u" >/dev/null 2>&1
        fi
    done
}

restore_app () {
    case "$1" in ""|"$LG_HOME"|com.webos.app.screensaver) return 0 ;; esac
    n=0
    while [ "$n" -lt 10 ]; do
        if lsend luna://com.webos.applicationManager/getForegroundAppInfo '{}' | grep -q '"returnValue": *true'; then
            lsend luna://com.webos.applicationManager/launch "{\"id\":\"$1\"}" >/dev/null
            log "opened $1 again"
            return 0
        fi
        n=$((n + 1))
        $NAP 1
    done
    log "could not open $1 again"
}

# Restarts sam (Glasshouse's way, apps.js restartSamNow): systemd limits restarts to 5 in 10 s, so the counters are cleared
# first; the AirPlay helper ignores a polite stop and would hold the restart up for 90 s, so it is killed; sam is killed
# outright and systemd starts it again within a second.
sam_restart () {
    saved=$(fg_app)
    log "restarting sam (the app in front was: ${saved:-unknown})"
    # the watcher's subscription dies with sam; a fresh one is started once sam is back and Hearth is in place (take_inner)
    stop_watcher
    if command -v "$SYSTEMCTL" >/dev/null 2>&1; then
        "$SYSTEMCTL" reset-failed $(sam_units | tr '\n' ' ') >/dev/null 2>&1
        "$KILLALL" -9 LunaExecutable >/dev/null 2>&1
        "$SYSTEMCTL" kill -s 9 sam.service >/dev/null 2>&1 || "$SYSTEMCTL" restart --no-block sam >/dev/null 2>&1
    elif command -v initctl >/dev/null 2>&1; then
        initctl restart sam >/dev/null 2>&1 || pkill -9 -x sam >/dev/null 2>&1
    else
        pkill -9 -x sam >/dev/null 2>&1
    fi
    $NAP 1
    wait_sam_back || log "sam did not settle in time"
    start_failed_dependents
    restore_app "$saved"
    keep_log
}

# Makes sam report web or native for LG Home: tries the cached method first, then gently where the TV allows,
# and by restarting sam only where the user allowed it.
sam_scan () {
    reply=$(lsend luna://com.webos.applicationManager/scan '{}' | flat)
    log "scan said: ${reply:-nothing}"
    if echo "$reply" | grep -q '"returnValue": *true'; then
        wait_for "$1" 8 && return 0
        log "scan did not make sam report $1"
    fi
    return 1
}
try_method () {   # try_method nudge|block|scan|restart web|native
    _tm_m="$1"; _tm_want="$2"
    case "$_tm_m" in
        nudge)
            if sam_nudge; then
                wait_for "$_tm_want" && return 0
                log "the blocked-app list nudge did not make sam report $_tm_want"
            else
                log "no usable blocked-app list on this TV"
            fi
            return 1 ;;
        block)
            if sam_reread_app "$LG_HOME"; then
                wait_for "$_tm_want" && return 0
                log "the block and release did not make sam report $_tm_want"
            fi
            return 1 ;;
        scan)
            sam_scan "$_tm_want"; return $? ;;
        restart)
            sam_restart
            if wait_for "$_tm_want" 20; then return 0; fi
            log "sam did not report $_tm_want after being restarted"
            return 1 ;;
    esac
    return 1
}
record_method () {   # record_method METHOD web|native
    if [ "$2" = web ]; then echo "$1" > "$METHOD"; else rm -f "$METHOD"; fi
}
reread () {   # reread web|native
    want="$1"
    [ "$(sam_type)" = "$want" ] && return 0
    cached=$(cat "$METHOD" 2>/dev/null)
    case "$cached" in block|nudge|scan|restart) ;; *) cached= ;; esac
    if [ -n "$cached" ]; then
        if [ "$cached" != restart ] || restart_allowed; then
            if try_method "$cached" "$want"; then
                record_method "$cached" "$want"
                return 0
            fi
            log "cached method ($cached) did not make sam report $want; trying fallbacks"
        fi
    fi
    if gentle_possible; then
        for _rm in nudge block scan; do
            [ "$_rm" = "$cached" ] && continue
            if try_method "$_rm" "$want"; then
                record_method "$_rm" "$want"
                return 0
            fi
        done
    else
        log "this TV has no gentle way to make sam read LG Home again (no blocked-app list, no blockSystemApp)"
    fi
    if [ "$cached" != restart ] && restart_allowed; then
        if try_method restart "$want"; then
            record_method restart "$want"
            return 0
        fi
    fi
    return 1
}

# What this TV's sam and configd look like, written to the log so a refusal can be understood.
probe () {
    log "probe ($1): getAppInfo said: $(lsend luna://com.webos.applicationManager/getAppInfo "{\"id\":\"$LG_HOME\"}" | flat)"
    log "probe ($1): this folder's appinfo type: $(grep -o '"type"[^,]*' "$APP_DIR/appinfo.json" 2>/dev/null | head -1)"
    log "probe ($1): sam schemas: $(ls /etc/palm/schemas/sam 2>&1 | tr '\n' ' ' | cut -c1-300)"
    log "probe ($1): systemctl: $(command -v systemctl || echo none), initctl: $(command -v initctl || echo none)"
    log "probe ($1): processes: $(ps 2>/dev/null | grep -i '[s]am\|[W]ebAppMgr' | head -4 | tr -s ' ' | tr '\n' '|' | cut -c1-300)"
}

# LG Home's own process(es), found before the shim exists so the shim's page can never be mistaken for it.
lg_home_pids () {
    for d in "$PROC"/[0-9]*; do
        pid="${d##*/}"
        [ "$pid" = "$$" ] && continue
        cmd=$(tr '\0' ' ' < "$d/cmdline" 2>/dev/null) || continue
        case "$cmd" in
            *WebAppMgr*|*luna-send*|*takeover.sh*|*grep*|*pgrep*|*pkill*) continue ;;
            *"$LG_HOME "*|*"$LG_HOME/"*) echo "$pid" ;;
        esac
    done
}

# The shim: opens Hearth whenever the TV opens "LG Home".
stage () {
    mkdir -p "$STAGE" || return 1
    cp "$DIR/shim.html" "$STAGE/index.html" || return 1
    cp "$LAUNCHER/icon.png" "$STAGE/icon.png" 2>/dev/null
    cp "$LAUNCHER/largeIcon.png" "$STAGE/largeIcon.png" 2>/dev/null
    cat > "$STAGE/appinfo.json" <<'APPINFO'
{
  "id": "com.webos.app.home",
  "version": "1.0.0",
  "vendor": "hearth",
  "type": "web",
  "main": "index.html",
  "title": "Home",
  "icon": "icon.png",
  "largeIcon": "largeIcon.png",
  "iconColor": "#000000",
  "bgColor": "#000000",
  "resolution": "1920x1080",
  "visible": false,
  "disableBackHistoryAPI": true,
  "transparent": false,
  "appCategory": ["home"]
}
APPINFO
}

do_umount () {
    n=0
    while is_mounted && [ "$n" -lt 4 ]; do
        "$UMOUNT" "$APP_DIR" 2>>"$LOG" || "$UMOUNT" -l "$APP_DIR" 2>>"$LOG"
        n=$((n + 1))
    done
    if is_mounted; then return 1; fi
    return 0
}

lock () {
    # Legacy plain-file $LOCK compatibility: treat a live PID there as busy.
    if [ -f "$LOCK" ]; then
        _lother=$(cat "$LOCK" 2>/dev/null)
        case "$_lother" in ''|*[!0-9]*) _lother= ;; esac
        if [ -n "$_lother" ] && [ "$_lother" != "$$" ] && kill -0 "$_lother" 2>/dev/null; then return 1; fi
        rm -f "$LOCK" 2>/dev/null
    fi
    if mkdir "$LOCK_DIR" 2>/dev/null; then
        echo "$$" > "$LOCK_DIR/pid"
        return 0
    fi
    _lother=$(cat "$LOCK_DIR/pid" 2>/dev/null)
    case "$_lother" in ''|*[!0-9]*) _lother= ;; esac
    if [ -z "$_lother" ]; then
        # Another process may have just run mkdir before writing $LOCK_DIR/pid; re-check briefly before assuming stale.
        $NAP 1
        _lother=$(cat "$LOCK_DIR/pid" 2>/dev/null)
        case "$_lother" in ''|*[!0-9]*) _lother= ;; esac
        if [ -z "$_lother" ] && [ -d "$LOCK_DIR" ]; then
            rm -rf "$LOCK_DIR" 2>/dev/null
        fi
    fi
    if [ -n "$_lother" ] && [ "$_lother" != "$$" ] && kill -0 "$_lother" 2>/dev/null; then return 1; fi
    if [ -n "$_lother" ]; then rm -rf "$LOCK_DIR" 2>/dev/null; fi
    if mkdir "$LOCK_DIR" 2>/dev/null; then
        echo "$$" > "$LOCK_DIR/pid"
        return 0
    fi
    return 1
}
unlock () {
    _lowner=$(cat "$LOCK_DIR/pid" 2>/dev/null)
    if [ "$_lowner" = "$$" ]; then rm -rf "$LOCK_DIR" 2>/dev/null; fi
    rm -f "$LOCK" 2>/dev/null
}

# LG Home back in its own place: unmount, make sam read LG's manifest, and only then close the shim's page.
# (Changing the app's type under a running instance leaves the TV with a black screen, so the page goes last.)
put_back () {
    stop_watcher
    do_umount || { log "the mount is held: LG Home could not be put back"; return 1; }
    if reread native; then
        lsend luna://com.palm.webappmanager/killApp "{\"appId\":\"$LG_HOME\"}" >/dev/null
        log "LG Home is back in its place"
        return 0
    fi
    log "sam still reports the shim after unmounting: restart the TV to finish"
    return 1
}

# Hearth in LG Home's place. Prints one result word.
take_inner () {
    [ -f "$LAUNCHER/appinfo.json" ] || { log "Hearth is not installed: leaving LG Home alone"; echo launcher-missing; return 2; }
    [ -f "$DIR/shim.html" ] || { log "shim.html is missing"; echo files-missing; return 4; }
    if is_mounted && [ "$(sam_type)" = web ] && [ -f "$STAGE/appinfo.json" ] && cmp -s "$DIR/shim.html" "$STAGE/index.html" 2>/dev/null; then
        start_watcher; echo applied; return 0
    fi
    stage || { log "could not write the shim"; echo failed; return 1; }
    if is_mounted && [ "$(sam_type)" = web ]; then start_watcher; echo applied; return 0; fi
    if ! gentle_possible && ! restart_allowed; then
        log "this TV can only do it by restarting sam, which has not been allowed: nothing was changed"
        echo needs-restart
        return 6
    fi
    pids=$(lg_home_pids)
    probe before
    if ! is_mounted; then
        "$MOUNT" --bind "$STAGE" "$APP_DIR" 2>>"$LOG"
        is_mounted || { log "the mount did not take"; echo failed; return 1; }
    fi
    if reread web; then
        # sam has the shim; now LG's own process can go (where it was in front, the TV opens Home again as the shim)
        [ -n "$pids" ] && $KILL $pids 2>/dev/null
        log "Hearth is in LG Home's place (stopped LG Home: ${pids:-it was not running})"
        start_watcher
        recover_front
        echo applied
        return 0
    fi
    log "sam did not take the shim as LG Home: undoing"
    probe refused
    put_back
    rm -f "$METHOD"
    probe after-undo
    echo sam-refused
    return 3
}

take () {
    lock || { echo busy; return 5; }
    trap 'unlock' EXIT
    trap 'unlock; exit 143' TERM INT
    take_inner
    rc=$?
    unlock
    trap - EXIT TERM INT
    return $rc
}

last_word () { tail -n 1; }

alive () { [ -f "$1" ] && other=$(cat "$1" 2>/dev/null) && [ -n "$other" ] && kill -0 "$other" 2>/dev/null; }

is_positive_delay () {
    case "$1" in
        ""|0|0.0|0.00|*[!0-9.]*) return 1 ;;
        *.*) return 0 ;;
        *) [ "$1" -gt 0 ] 2>/dev/null ;;
    esac
}

cancel_empty () {
    _ep=$(cat "$EMPTY_PID" 2>/dev/null)
    if [ -n "$_ep" ]; then
        kill_tree "$_ep" 9
        kill -9 "$_ep" 2>/dev/null
    fi
    rm -f "$EMPTY_PID"
    _es=$(cat "$EMPTY_SEQ" 2>/dev/null)
    case "$_es" in ''|*[!0-9]*) _es=0 ;; esac
    echo $((_es + 1)) > "$EMPTY_SEQ"
}

start_watcher () {
    if alive "$WATCH_PID"; then
        _cv=$(cat "$DIR/version" 2>/dev/null)
        _rv=$(cat "$WATCH_VER" 2>/dev/null)
        if [ -n "$_cv" ] && [ "$_cv" != "$_rv" ]; then
            log "watcher version changed (${_rv:-unknown} -> $_cv): restarting"
            stop_watcher
        else
            return 0
        fi
    fi
    log "starting the watcher"
    [ -n "$DRY_RUN" ] && return 0
    ( { fdclean; exec nohup sh "$0" watch; } >/dev/null 2>&1 </dev/null & )
}

# (a stop request is only noticed when the command it is waiting for ends, so the watcher and its children are killed outright)
stop_watcher () {
    cancel_empty
    pid=$(cat "$WATCH_PID" 2>/dev/null)
    if [ -n "$pid" ]; then
        kill_tree "$pid" 9
        kill -9 "$pid" 2>/dev/null
    fi
    rm -f "$WATCH_PID" "$WATCH_VER" "$EMPTY_PID" "$EMPTY_SEQ"
}

open_hearth () {
    _ka=
    if [ -s "$KEEP_FLAG" ]; then
        case "$(lsend "$RUNNING_URI" '{}')" in
            *"\"id\":\"$LAUNCHER_ID\""*|*"\"id\": \"$LAUNCHER_ID\""*) ;;
            *) _ka=',"keepAlive":true' ;;
        esac
    fi
    "$LUNA" -n 1 luna://com.webos.applicationManager/launch "{\"id\":\"$LAUNCHER_ID\",\"params\":{}$_ka}" 2>/dev/null
}

is_launcher_report () {
    case "$1" in
        *"\"appId\":\"$LAUNCHER_ID\""*|*"\"appId\": \"$LAUNCHER_ID\""*) return 0 ;;
    esac
    return 1
}

is_home_report () {
    case "$1" in
        *'"appId":"com.webos.app.home"'*|*'"appId": "com.webos.app.home"'*) return 0 ;;
    esac
    return 1
}

is_empty_report () {
    case "$1" in
        *'"appId":""'*|*'"appId": ""'*) return 0 ;;
    esac
    return 1
}

# Screen Saver is an active on-state (not standby); no state answer counts as active.
tv_active () {
    _ps=$(lsend "$POWER_URI" '{}')
    case "$_ps" in
        *'"processing"'*) return 1 ;;
        *'"state":"Active"'*|*'"state": "Active"'*|*'"state":"Screen Saver"'*|*'"state": "Screen Saver"'*) return 0 ;;
        *'"state"'*) return 1 ;;
    esac
    return 0
}

app_opening () {
    [ -f "$OPENING_FLAG" ] || return 1
    _ao_now=$(cut -d. -f1 "$UPTIME_FILE" 2>/dev/null)
    case "$_ao_now" in ''|*[!0-9]*) _ao_now=0 ;; esac
    read -r _ao_t 2>/dev/null < "$OPENING_FLAG" || return 1
    _ao_ts=${_ao_t%%:*}
    case "$_ao_ts" in ''|*[!0-9]*) rm -f "$OPENING_FLAG" 2>/dev/null; return 1 ;; esac
    _ao_age=$(( _ao_now - _ao_ts ))
    if [ "$_ao_age" -ge 0 ] && [ "$_ao_age" -le "$OPENING_WINDOW" ]; then
        _ao_app=${_ao_t#*:}
        if [ "$_ao_age" -gt 4 ] && [ -n "$_ao_app" ] && [ "$_ao_app" != "$_ao_t" ]; then
            _rn=$(lsend "$RUNNING_URI" '{}' | tr -d '\n')
            case "$_rn" in
                *'"running"'*)
                    case "$_rn" in
                        *"\"id\":\"$_ao_app\""*|*"\"id\": \"$_ao_app\""*) ;;
                        *) rm -f "$OPENING_FLAG" 2>/dev/null; return 1 ;;
                    esac
                    ;;
            esac
        fi
        return 0
    fi
    rm -f "$OPENING_FLAG" 2>/dev/null
    return 1
}

# If the black shim or an empty screen was left in front (e.g. boot/last_input_handler before or during reread), wake HearthNG.
recover_front () {
    _cur=$(lsend "$FRONT_URI" '{}' | tr -d '\n')
    case "$_cur" in
        *'"appId"'*) ;;
        *) return 0 ;;
    esac
    if is_home_report "$_cur"; then
        _why=stand-in
    elif is_empty_report "$_cur"; then
        app_opening && return 0
        tv_active || return 0
        _why=empty
    else
        return 0
    fi
    [ -f "$LAUNCHER/appinfo.json" ] || return 0
    touch "$MARK"
    open_hearth >/dev/null
    log "recovered foreground ($_why): asked for Hearth"
    if [ -z "$DRY_RUN" ]; then ( { fdclean; exec nohup sh "$0" verify; } >/dev/null 2>&1 </dev/null & ); fi
}

empty_delayed () {
    _ed_seq="$1"
    $NAP "$EMPTY_DELAY_S"
    [ "$(cat "$EMPTY_SEQ" 2>/dev/null)" = "$_ed_seq" ] || exit 0
    recheck=$(lsend "$FRONT_URI" '{}' | tr -d '\n')
    case "$recheck" in
        *'"appId"'*) is_home_report "$recheck" || is_empty_report "$recheck" || { [ "$(cat "$EMPTY_SEQ" 2>/dev/null)" = "$_ed_seq" ] && rm -f "$EMPTY_PID"; exit 0; } ;;
    esac
    app_opening && { [ "$(cat "$EMPTY_SEQ" 2>/dev/null)" = "$_ed_seq" ] && rm -f "$EMPTY_PID"; exit 0; }
    tv_active || { [ "$(cat "$EMPTY_SEQ" 2>/dev/null)" = "$_ed_seq" ] && rm -f "$EMPTY_PID"; exit 0; }
    [ "$(cat "$EMPTY_SEQ" 2>/dev/null)" = "$_ed_seq" ] || exit 0
    rm -f "$EMPTY_PID"
    [ -f "$LAUNCHER/appinfo.json" ] || { log "watch: Hearth is not installed: switching the takeover off"; ( sh "$0" off >/dev/null 2>&1 & ); exit 0; }
    touch "$MARK"
    open_hearth >/dev/null
    log "watch: foreground is empty: asked for Hearth"
    if is_mounted && [ -z "$DRY_RUN" ]; then ( { fdclean; exec nohup sh "$0" verify; } >/dev/null 2>&1 </dev/null & ); fi
}

# One report from the TV about the app in front. The launch comes first, so the hand-over is as quick as it can be.
home_seen=0
last_open=0
watch_report () {
    case "$1" in
        *'"appId"'*) ;;
        *) return ;;                                   # not a report about the app in front
    esac
    if is_home_report "$1"; then
        cancel_empty
        kind=home
    elif is_empty_report "$1"; then
        app_opening && { cancel_empty; home_seen=0; return; }
        kind=empty
    else
        cancel_empty
        home_seen=0
        return
    fi
    now="${FAKE_NOW:-$(date +%s)}"
    case "$now" in ''|*[!0-9]*) now=0 ;; esac
    # a repeat report while it is still in front: not again at once, but retry if stuck past RETRY_HOME_S
    if [ "$home_seen" = 1 ] && [ $((now - last_open)) -lt "$RETRY_HOME_S" ]; then return; fi
    if [ "$kind" = empty ]; then
        if is_positive_delay "${EMPTY_DELAY_S:-0}"; then
            _ep_cur=$(cat "$EMPTY_PID" 2>/dev/null)
            case "$_ep_cur" in ''|*[!0-9]*) _ep_cur= ;; esac
            if [ -n "$_ep_cur" ] && kill -0 "$_ep_cur" 2>/dev/null; then
                return
            fi
            cancel_empty
            _es_cur=$(cat "$EMPTY_SEQ" 2>/dev/null)
            ( fdclean; empty_delayed "$_es_cur" ) </dev/null >/dev/null 2>&1 &
            _ep_new=$!
            [ "$(cat "$EMPTY_SEQ" 2>/dev/null)" = "$_es_cur" ] && echo "$_ep_new" > "$EMPTY_PID"
            return
        fi
        cancel_empty
        recheck=$(lsend "$FRONT_URI" '{}' | tr -d '\n')
        case "$recheck" in
            *'"appId"'*) is_home_report "$recheck" || is_empty_report "$recheck" || { home_seen=0; return; } ;;
        esac
        app_opening && { home_seen=0; return; }
        tv_active || { home_seen=0; return; }
    fi
    home_seen=1
    [ -f "$LAUNCHER/appinfo.json" ] || { log "watch: Hearth is not installed: switching the takeover off"; ( sh "$0" off >/dev/null 2>&1 & ); return; }
    touch "$MARK"
    open_hearth >/dev/null
    last_open="$now"
    if [ "$kind" = empty ]; then
        log "watch: foreground is empty: asked for Hearth"
        if is_mounted && [ -z "$DRY_RUN" ]; then ( { fdclean; exec nohup sh "$0" verify; } >/dev/null 2>&1 </dev/null & ); fi
    elif is_mounted; then
        log "watch: the stand-in is in front: asked for Hearth"
        # (only where the stand-in is in place: before that this is the helper's job, and LG Home in front is no failure)
        if [ -z "$DRY_RUN" ]; then ( { fdclean; exec nohup sh "$0" verify; } >/dev/null 2>&1 </dev/null & ); fi
    else
        log "watch: LG Home is in front (the stand-in is not in place yet): asked for Hearth"
    fi
}

# Periodic check for a silent subscription or missed boot transition leaving shim/empty stuck on screen.
check_loop () {
    _wp="$1"; _misses=0
    while kill -0 "$_wp" 2>/dev/null && [ -f "$FLAG" ]; do
        $NAP "$CHECK_EVERY"
        [ -f "$FLAG" ] || break
        _fg=$(lsend "$FRONT_URI" '{}' | tr -d '\n')
        case "$_fg" in
            *'"appId"'*)
                if is_home_report "$_fg" || { is_empty_report "$_fg" && ! app_opening && tv_active; }; then
                    _misses=$((_misses + 1))
                    if [ "$_misses" -ge 2 ]; then
                        if is_home_report "$_fg"; then _what=stand-in; else _what=empty; fi
                        log "watch: stuck on $_what: asking for Hearth"
                        [ -f "$LAUNCHER/appinfo.json" ] && {
                            touch "$MARK"
                            open_hearth >/dev/null
                            is_mounted && ( { fdclean; exec nohup sh "$0" verify; } >/dev/null 2>&1 </dev/null & )
                        }
                        kill_tree "$_wp" 9 getForegroundAppInfo
                        _misses=0
                    fi
                else
                    _misses=0
                fi
                ;;
            *) _misses=0 ;;
        esac
    done
}

cmd_watch () {
    if alive "$WATCH_PID" && [ "$other" != "$$" ]; then exit 0; fi
    echo "$$" > "$WATCH_PID"
    cat "$DIR/version" 2>/dev/null > "$WATCH_VER"
    CHECK_PID=""
    trap 'cancel_empty; [ -n "$CHECK_PID" ] && { kill_tree "$CHECK_PID" 9; kill "$CHECK_PID" 2>/dev/null; }; kill_tree "$$" 9; rm -f "$WATCH_PID" "$WATCH_VER" "$EMPTY_PID" "$EMPTY_SEQ"; exit 0' TERM INT
    log "watcher started (pid $$, $(fdnote))"
    if [ -z "$DRY_RUN" ]; then
        check_loop "$$" </dev/null >/dev/null 2>&1 &
        CHECK_PID=$!
    fi
    quick=0
    while [ -f "$FLAG" ]; do
        started=$(date +%s)
        case "$started" in ''|*[!0-9]*) started=0 ;; esac
        "$LUNA" -i "$FRONT_URI" '{"subscribe":true}' 2>/dev/null | while IFS= read -r report; do watch_report "$report"; done
        [ -n "$DRY_RUN" ] && break
        _now_end=$(date +%s)
        case "$_now_end" in ''|*[!0-9]*) _now_end=0 ;; esac
        if [ $(( _now_end - started )) -lt 5 ]; then quick=$((quick + 1)); else quick=0; fi
        if [ "$quick" -ge 2 ]; then
            log "watch: the subscription keeps ending: asking once a second instead"
            while [ -f "$FLAG" ]; do
                watch_report "$(lsend "$FRONT_URI" '{}')"
                sleep 1
            done
        fi
        sleep 1
    done
    cancel_empty
    [ -n "$CHECK_PID" ] && { kill_tree "$CHECK_PID" 9; kill "$CHECK_PID" 2>/dev/null; }
    log "watcher stopped"
    rm -f "$WATCH_PID" "$WATCH_VER" "$EMPTY_PID" "$EMPTY_SEQ"
}

# After Hearth was asked for: has it shown itself? It must touch the alive file after the mark, as under the release helper:
# the TV can report an app in front when its process has been closed, which is a black screen, so "something other than
# LG Home is in front" is not proof. If not, ask again; on the third ask Hearth is closed first, so it starts afresh.
# Hearth can take 20 s to load on a slow TV, so it is given time: six more asks, six seconds apart. Then the takeover
# is switched off, so a TV is never left on a black screen for good.
cmd_verify () {
    if alive "$VERIFY_PID" && [ "$other" != "$$" ]; then exit 0; fi
    echo "$$" > "$VERIFY_PID"
    [ -f "$MARK" ] || touch "$MARK"
    n=0
    while [ "$n" -le 6 ]; do
        $NAP 6
        if [ -f "$ALIVE" ] && [ "$ALIVE" -nt "$MARK" ]; then rm -f "$VERIFY_PID"; exit 0; fi   # Hearth has shown itself
        front=$(lsend "$FRONT_URI" '{}')
        case "$front" in
            *'"appId"'*)
                if is_empty_report "$front"; then
                    if app_opening || ! tv_active; then rm -f "$VERIFY_PID"; exit 0; fi
                    st=$(sam_type)
                    if [ "$st" != web ]; then
                        where="SAM reports ${st:-unknown}, not the stand-in"
                    else
                        where="an empty screen"
                    fi
                elif is_home_report "$front"; then
                    st=$(sam_type)
                    if [ "$st" != web ]; then
                        where="SAM reports ${st:-unknown}, not the stand-in"
                    else
                        where="the stand-in"
                    fi
                elif is_launcher_report "$front"; then
                    st=$(sam_type)
                    if [ "$st" != web ]; then
                        where="SAM reports ${st:-unknown}, not the stand-in"
                    else
                        where="Hearth, reported in front"
                    fi
                else
                    rm -f "$VERIFY_PID"; exit 0   # another app is in front
                fi
                ;;
            *)
                if app_opening || ! tv_active; then rm -f "$VERIFY_PID"; exit 0; fi
                st=$(sam_type)
                if [ "$st" != web ]; then
                    where="SAM reports ${st:-unknown}, not the stand-in"
                else
                    where="SAM did not answer"
                fi
                ;;
        esac
        [ "$n" -eq 6 ] && break
        n=$((n + 1))
        log "verify: Hearth has not shown itself ($where is in front): asking again ($n of 6)"
        if [ "$n" -eq 3 ]; then
            log "verify: closing Hearth so it starts afresh"
            lsend luna://com.webos.applicationManager/closeByAppId "{\"id\":\"$LAUNCHER_ID\"}" >/dev/null
            $NAP 1
        fi
        touch "$MARK"
        open_hearth >/dev/null
    done
    log "verify: Hearth did not show itself after six more tries: switching the takeover off"
    keep_log
    rm -f "$VERIFY_PID"
    sh "$0" off >/dev/null 2>&1
}

cmd_on () {
    [ -f "$LAUNCHER/appinfo.json" ] || { echo launcher-missing; return 2; }
    [ -f "$DIR/shim.html" ] || { echo files-missing; return 4; }
    : > "$FLAG"
    result=$(take | last_word)
    case "$result" in
        applied)
            mkdir -p "$(dirname "$LINK")" 2>/dev/null
            ln -sf "$DIR/takeover.sh" "$LINK" 2>/dev/null || log "could not add the start-at-boot link"
            ;;
        busy) ;;
        *) rm -f "$FLAG" "$LINK" ;;
    esac
    echo "$result"
}

stop_guard () {
    pid=$(cat "$GUARD_PID" 2>/dev/null)
    [ -n "$pid" ] && [ "$pid" != "$$" ] && kill "$pid" 2>/dev/null
    rm -f "$GUARD_PID"
}

cmd_off () {
    log "off: switching the takeover off"
    keep_log
    stop_guard
    stop_watcher
    rm -f "$FLAG" "$LINK" "$EMPTY_PID" "$EMPTY_SEQ"
    _got_lock=0
    trap 'if [ "$_got_lock" = 1 ]; then unlock; fi' EXIT
    trap 'if [ "$_got_lock" = 1 ]; then unlock; fi; exit 143' TERM INT
    if lock; then
        _got_lock=1
    else
        log "off: another run holds the lock; waiting"
        _lw=0
        while [ "$_lw" -lt 10 ]; do
            $NAP 1
            if lock; then _got_lock=1; break; fi
            _lw=$((_lw + 1))
        done
    fi
    if [ "$_got_lock" = 1 ]; then
        if is_mounted; then put_back; fi
        rm -f "$METHOD"
        unlock
        _got_lock=0
    else
        log "off: could not acquire lock after waiting; leaving mount state untouched"
        trap - EXIT TERM INT
        if is_mounted; then
            echo still-mounted
            return 5
        fi
    fi
    trap - EXIT TERM INT
    list_restore
    echo removed
}

# LG's own Home is wanted: put it back now, and take the place again once LG Home has been left.
cmd_stock () {
    if [ "$(cat "$METHOD" 2>/dev/null)" = restart ]; then
        log "stock: LG Home can only be put back by restarting sam again; not done"
        echo unsupported
        return 0
    fi
    stop_guard
    stop_watcher
    if is_mounted; then
        lock || { echo busy; return 5; }
        trap 'unlock' EXIT
        trap 'unlock; exit 143' TERM INT
        put_back
        unlock
        trap - EXIT TERM INT
    fi
    if [ -z "$DRY_RUN" ]; then ( { fdclean; exec nohup sh "$0" guard; } >/dev/null 2>&1 </dev/null & ); fi
    echo stock
}

# Waits for LG Home to have been in front and left again (or 90 s), then takes the place again.
cmd_guard () {
    echo "$$" > "$GUARD_PID"
    trap 'rm -f "$GUARD_PID"; exit 0' TERM INT
    seen=0; waited=0
    while [ -f "$FLAG" ]; do
        front=$(lsend luna://com.webos.applicationManager/getForegroundAppInfo '{}' | tr -d '\n')
        case "$front" in
            *"\"appId\": \"$LG_HOME\""*|*"\"appId\":\"$LG_HOME\""*) seen=1 ;;
            *)
                if [ "$seen" = 1 ] || [ "$waited" -ge 90 ]; then
                    $NAP 1
                    result=$(take | last_word)
                    log "guard: LG Home was left: $result"
                    break
                fi
                ;;
        esac
        $NAP 2
        waited=$((waited + 2))
        [ -n "$DRY_RUN" ] && [ "$waited" -ge 8 ] && break
    done
    rm -f "$GUARD_PID"
}

cmd_apply () {
    [ -f "$FLAG" ] || { echo off; return 0; }
    # at once, whatever else is decided below: from now on Home opens Hearth (with a flash of LG Home until the stand-in is in place)
    start_watcher
    if [ -L "$LINK" ] && ! is_mounted; then
        up=$(cut -d. -f1 "$UPTIME_FILE" 2>/dev/null)
        case "$up" in ''|*[!0-9]*) up=999 ;; esac
        # the start-up hook is about to put the stand-in in place; leave $LOCK and any sam rescan to it early in a boot
        if [ "$up" -lt 120 ]; then echo busy; return 0; fi
    fi
    take
}

boot_job () {
    log "boot job started ($(fdnote))"
    # Where this needs sam restarted, a start-up that never finishes (the TV left black and power-cycled) is not repeated:
    # the mark is only taken off once the take has come back, healthy or not.
    [ "$(cat "$METHOD" 2>/dev/null)" = restart ] && : > "$BOOT_ATTEMPT"
    n=0
    while [ "$n" -lt 2 ]; do
        result=$(take | last_word)
        log "boot, try $((n + 1)): $result"
        case "$result" in applied|launcher-missing|files-missing|needs-restart) break ;; esac
        n=$((n + 1))
        $NAP 15
    done
    rm -f "$BOOT_ATTEMPT"
    # not in place (this TV would not take it): the watcher still works as the release build's helper does
    case "$result" in applied) ;; *) [ -f "$FLAG" ] && [ -f "$LAUNCHER/appinfo.json" ] && start_watcher ;; esac
    keep_log
}

cmd_boot () {
    [ -f "$FLAG" ] || exit 0
    if [ -f "$BOOT_ATTEMPT" ]; then
        log "boot: the last start-up takeover was not seen to finish, so it is switched off (LG Home stays)"
        rm -f "$BOOT_ATTEMPT" "$FLAG" "$LINK" "$METHOD"
        exit 0
    fi
    log "boot: Hearth takes LG Home's place"
    start_watcher
    # a block cut short in an earlier run would leave LG Home unable to launch
    lsend luna://com.webos.applicationManager/releaseBlockSystemApp "{\"id\":\"$LG_HOME\"}" >/dev/null
    if [ -n "$DRY_RUN" ]; then boot_job; else ( { fdclean; exec nohup sh "$0" bootjob; } >/dev/null 2>&1 </dev/null & ); fi
}

cmd_status () {
    [ -f "$FLAG" ] && echo enabled
    is_mounted && echo mounted
    [ "$(sam_type)" = web ] && echo web
    [ -L "$LINK" ] && echo linked
    alive "$WATCH_PID" && echo watching
    [ -f "$ALLOW_RESTART" ] && echo restart-allowed
    [ "$(cat "$METHOD" 2>/dev/null)" = restart ] && echo restart-used
    true
}

cmd_diagnose () {
    {
    echo "== time"; date
    echo "== files"; ls -l "$DIR" "$STAGE" 2>&1
    echo "== switched on (flag file)?"; ls -l "$FLAG" 2>&1
    echo "== start-at-boot link"; ls -l "$LINK" 2>&1
    echo "== restart allowed / method used / start-up attempt pending"; ls -l "$ALLOW_RESTART" "$METHOD" "$BOOT_ATTEMPT" 2>&1
    echo "== mounted over LG Home's folder?"; grep " $APP_DIR " "$MOUNTS" || echo "no"
    echo "== what sam has for LG Home (type web = the shim)"; lsend luna://com.webos.applicationManager/getAppInfo "{\"id\":\"$LG_HOME\"}"
    echo "== LG Home process(es) (should be none while the shim has the place)"; lg_home_pids
    echo "== app in front"; lsend luna://com.webos.applicationManager/getForegroundAppInfo '{}'
    echo "== is Hearth installed?"; ls "$LAUNCHER" 2>&1 | head -5
    echo "== the watcher that opens Hearth (pid file; should be alive while the takeover is on)"; cat "$WATCH_PID" 2>&1; alive "$WATCH_PID" && echo alive || echo "not running"
    echo "== the guard (runs only after 'LG Home' was chosen in Hearth)"; cat "$GUARD_PID" 2>&1
    echo "== log"; tail -n 60 "$LOG" 2>&1
    echo "== end"
    } 2>&1 | tee /tmp/launcher-takeover-diagnose.txt
}

case "${1:-boot}" in
    on) cmd_on ;;
    off) cmd_off ;;
    apply) cmd_apply ;;
    stock) cmd_stock ;;
    boot) cmd_boot ;;
    bootjob) boot_job ;;
    guard) cmd_guard ;;
    watch) cmd_watch ;;
    verify) cmd_verify ;;
    status) cmd_status ;;
    diagnose) cmd_diagnose ;;
    *) echo "usage: takeover.sh on|off|apply|stock|status|diagnose|boot"; exit 1 ;;
esac
