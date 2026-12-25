#!/bin/sh
# Test of public/netfolder/netfolder.sh on a fake TV in a temp folder (fake mount, umount, nslookup, a fake /proc/mounts).
# Usage: sh scripts/test-netfolder.sh   (prints "ok" lines, exits 1 on the first failure)
HERE="$(cd "$(dirname "$0")/.." && pwd)"
SH="$HERE/public/netfolder/netfolder.sh"
S=$(mktemp -d); trap 'rm -rf "$S"' EXIT
mkdir -p "$S/bin"
: > "$S/mounts"; : > "$S/mount_calls"
cat > "$S/bin/mount" <<'EOT'
#!/bin/sh
# mount -t cifs //IP/SHARE MNT -o OPTIONS ; FAKE_ERR (text) makes it fail with that message
echo "$*" >> "$FAKE/mount_calls"
case "$*" in
  *credentials=*)
    cf=$(printf '%s' "$*" | sed -n 's/.*credentials=\([^,]*\).*/\1/p')
    echo "$cf" > "$FAKE/last_credfile"
    if [ -f "$cf" ]; then
      if stat -c %a "$cf" 2>/dev/null; then :; else stat -f %Lp "$cf"; fi > "$FAKE/last_credmode"
      cp "$cf" "$FAKE/last_credcontent"
    fi
    ;;
esac
if [ -n "$FAKE_ERR" ]; then echo "mount error: $FAKE_ERR" >&2; exit 1; fi
echo "//x $4 cifs ro 0 0" >> "$FAKE/mounts"
EOT
cat > "$S/bin/umount" <<'EOT'
#!/bin/sh
[ "$1" = -l ] && shift
grep -v " $1 " "$FAKE/mounts" > "$FAKE/mounts.new"; mv "$FAKE/mounts.new" "$FAKE/mounts"; echo "$1" >> "$FAKE/umounted"
EOT
cat > "$S/bin/nslookup" <<'EOT'
#!/bin/sh
[ -n "$FAKE_NOHOST" ] && exit 1
printf 'Server: 1.1.1.1\nAddress: 1.1.1.1:53\n\nName: %s\nAddress: 192.168.1.71\n' "$1"
EOT
cat > "$S/bin/mount.cifs" <<'EOT'
#!/bin/sh
exit 0
EOT
chmod +x "$S/bin/"*
export FAKE="$S" PATH="$S/bin:$PATH" CONFDIR="$S/conf" NETMNT="$S/mnt" MOUNTS="$S/mounts" LOG="$S/log"
mkdir -p "$S/mnt"
fail () { echo "FAIL $1"; exit 1; }
ok () { echo "ok   $1"; }
run () { sh "$SH" "$@"; }
calls () { wc -l < "$S/mount_calls" | tr -d ' '; }

[ "$(run status)" = "net none" ] && ok "status: nothing saved" || fail "status none"
[ "$(run mount)" = "result=none" ] && ok "mount: nothing saved" || fail "mount none"

[ "$(run set 'evil;h' Video)" = result=badhost ] && [ "$(run set 192.168.1.71 "V';x")" = result=badshare ] && [ "$(run set 192.168.1.71 V "u'x" p)" = result=baduser ] && ok "bad text refused" || fail "bad text"
[ ! -e "$S/conf/net.conf" ] && [ "$(calls)" = 0 ] && ok "nothing saved or mounted after a refusal" || fail "refusal side effects"

# guest, by IP address
[ "$(run set 192.168.1.71 'My Videos')" = result=ok ] && ok "guest: connected" || fail "guest connect"
mode () { if stat -c %a "$1" 2>/dev/null; then :; else stat -f %Lp "$1"; fi; }
[ "$(mode "$S/conf/net.conf")" = 600 ] && ok "net.conf is mode 600" || fail "mode"
grep -q '^user=$' "$S/conf/net.conf" && ok "guest: no user saved" || fail "guest user"
head -n 1 "$S/mount_calls" | grep -q 'credentials=/tmp/' && ! head -n 1 "$S/mount_calls" | grep -qE 'username=|password=' && head -n 1 "$S/mount_calls" | grep -q 'vers=3.0' && head -n 1 "$S/mount_calls" | grep -q ',ro,' && ok "first try: credentials file in /tmp (no creds in argv), SMB 3.0, read-only" || fail "first mount call"
[ "$(cat "$S/last_credmode" 2>/dev/null)" = 600 ] && [ ! -e "$(cat "$S/last_credfile" 2>/dev/null)" ] && grep -q '^username=guest$' "$S/last_credcontent" && grep -q '^password=$' "$S/last_credcontent" && ok "guest credentials file mode 600, cleaned up" || fail "guest credfile"
[ "$(run status)" = "net on 192.168.1.71 My+Videos guest $S/mnt" ] && ok "status: on, share with a plus, guest, mount point" || fail "status on"
n=$(calls); [ "$(run mount)" = result=ok ] && [ "$(calls)" = "$n" ] && ok "mount when connected: no second mount" || fail "mount twice"

# a user with a comma in the password
: > "$S/mount_calls"
[ "$(run set nas.local Video max 'p,w d')" = result=ok ] && ok "user: connected by name (looked up)" || fail "user connect"
! grep -qE 'username=|password=|p,w d' "$S/mount_calls" && ok "user/password absent from mount argv (ps safe)" || fail "password leaked to mount argv"
grep -q '^username=max$' "$S/last_credcontent" && grep -qx 'password=p,w d' "$S/last_credcontent" && [ "$(cat "$S/last_credmode" 2>/dev/null)" = 600 ] && [ ! -e "$(cat "$S/last_credfile" 2>/dev/null)" ] && ok "user credentials file has exact password, mode 600, cleaned up" || fail "user credfile"
# fallback when mount.cifs is absent (bare BusyBox mount -t cifs, as on webOS)
: > "$S/mounts"; : > "$S/mount_calls"
mv "$S/bin/mount.cifs" "$S/mount.cifs.bak"
PATH_NO_CIFS="$S/bin:/usr/bin:/bin"
[ "$(PATH="$PATH_NO_CIFS" run set nas.local Video max 'p,w d')" = result=ok ] &&
grep -q 'username=max,password=p,,w d' "$S/mount_calls" &&
! grep -q 'credentials=' "$S/mount_calls" &&
ok "without mount.cifs: falls back to inline username/password with doubled comma" || fail "no mount.cifs fallback"
mv "$S/mount.cifs.bak" "$S/bin/mount.cifs"
# reject control chars / CR / LF in pass, user, share, host
CR=$(printf '\r'); LF='
'; TAB=$(printf '\t')
[ "$(run set "bad${CR}host" Video)" = result=badhost ] &&
[ "$(run set 192.168.1.71 "bad${LF}share")" = result=badshare ] &&
[ "$(run set 192.168.1.71 Video "bad${TAB}user" pw)" = result=baduser ] &&
[ "$(run set 192.168.1.71 Video max "p${LF}w")" = result=badpass ] &&
[ "$(run set 192.168.1.71 Video max "p${CR}w")" = result=badpass ] &&
[ "$(run set 192.168.1.71 Video max "p${TAB}w")" = result=badpass ] &&
ok "control chars / CR / LF refused in host, share, user, pass" || fail "ctrl chars"
# reject tampered net.conf with CR/LF in pass on mount
: > "$S/mounts"
mkdir -p "$S/conf_bad"
printf 'host=192.168.1.71\nshare=Video\nuser=%s\npass=%s\n' "$(printf 'max' | base64 | tr -d '\n')" "$(printf 'a\nb' | base64 | tr -d '\n')" > "$S/conf_bad/net.conf"
[ "$(CONFDIR="$S/conf_bad" run mount)" = result=badpass ] && ok "tampered net.conf with newline in pass refused" || fail "tampered net.conf"
printf 'host=192.168.1.71\nshare=Video\nuser=%s\npass=%s\n' "$(printf 'max' | base64 | tr -d '\n')" "$(printf 'ab\n' | base64 | tr -d '\n')" > "$S/conf_bad/net.conf"
[ "$(CONFDIR="$S/conf_bad" run mount)" = result=badpass ] && ok "tampered net.conf with trailing newline in pass refused" || fail "tampered trailing newline"
grep -q 'p,w d' "$S/conf/net.conf" && fail "password in clear text"; ok "the password is not in clear text"
grep -q '^pass=' "$S/conf/net.conf" && [ "$(run status | cut -d' ' -f5)" = user ] && ok "status: user" || fail "status user"

# failures: the reason, and the earlier settings stay
try () { : > "$S/mounts"; : > "$S/mount_calls"; FAKE_ERR="$1" run set "${2:-192.168.1.71}" Video ${3:-} ${4:-}; }
[ "$(try 'Permission denied' 192.168.1.71 max pw)" = result=login ] && ok "refused user: login" || fail "login"
[ "$(try 'Permission denied')" = result=guest ] && ok "refused guest: guest" || fail "guest"
[ "$(try 'Host is down')" = result=down ] && ok "no answer: down" || fail "down"
[ "$(try 'cannot resolve: No such file or directory')" = result=share ] && ok "no such folder: share" || fail "share"
[ "$(try 'weird failure')" = "result=other weird failure" ] && ok "other: the text" || fail "other"
[ "$(FAKE_NOHOST=1 run set nas.local Video)" = result=host ] && ok "unknown address: host" || fail "host"
grep -q '^host=nas.local' "$S/conf/net.conf" && ok "a failed set keeps the earlier settings" || fail "kept settings"
try 'Permission denied' > /dev/null
[ "$(calls)" = 2 ] && sed -n 2p "$S/mount_calls" | grep -q 'sec=none' && ok "a guest is tried as guest, then anonymous" || fail "guest tries"

# forget
rm -f "$S/umounted"; run set 192.168.1.71 Video > /dev/null
[ "$(run forget)" = result=ok ] && [ ! -e "$S/conf/net.conf" ] && [ -s "$S/umounted" ] && [ "$(run status)" = "net none" ] && ok "forget: unmounted, settings gone" || fail "forget"
[ ! -e "$S/conf/net.conf.old" ] && [ ! -e "$S/conf/net.conf.new" ] && ok "no leftover files" || fail "leftovers"
echo "all ok"
