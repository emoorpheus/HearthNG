#!/bin/sh
# Hearth: a network folder (SMB share on a NAS, a router with a disk or a computer) as one more place in the file
# pickers (rooted TVs). Ships inside Hearth; nothing to copy by hand. Only READS are needed (pictures, themes, languages).
#
# The way to connect (kernel SMB client, server asked by IP address, SMB versions tried 3.0 to 1.0, guest as
# "guest" and then anonymous) follows PR #53 by lordmax895-oss (Apple TV Aerials); the code here is our own.
# Mounted on demand only: no start-up link, nothing runs at boot. The mount lives in /tmp, so a restart of the TV
# drops it and the next use connects again from the saved settings.
#
# Settings: $CONFDIR/net.conf (mode 600): host, share, user and pass (base64). Never written to a log.
#
# Usage: sh netfolder.sh set HOST SHARE [USER PASS]   save and connect              -> result=...
#        sh netfolder.sh mount                        connect from the saved settings (on demand) -> result=...
#        sh netfolder.sh forget                       disconnect and forget         -> result=ok
#        sh netfolder.sh status                       -> "net none" | "net on|off HOST SHARE guest|user MOUNTPOINT" (spaces in SHARE as +)
# result=ok | none (nothing saved) | badhost | badshare | baduser | badpass (refused before anything is saved)
#        | login (user name or password refused) | guest (guests not let in) | share (no such shared folder)
#        | down (the server does not answer) | host (the address is not found) | other TEXT
# Every command ends well (exit 0) so Hearth can read the result line.

CONFDIR="${CONFDIR:-/media/developer/launcher-netfolder}"
NETCONF="$CONFDIR/net.conf"
NETMNT="${NETMNT:-/tmp/hearth-netfolder}"
MOUNTS="${MOUNTS:-/proc/mounts}"
LOG="${LOG:-/tmp/hearth-netfolder.log}"

log () { echo "$(date '+%H:%M:%S') $*" >> "$LOG" 2>/dev/null; }
is_clean () {
	_orig=$(printf '%s' "$1" | wc -c | tr -d ' \t\r\n')
	_filt=$(printf '%s' "$1" | LC_ALL=C tr -d '\001-\037\177' | wc -c | tr -d ' \t\r\n')
	[ "$_orig" = "$_filt" ]
}

conf () { sed -n "s/^$1=//p" "$NETCONF" 2>/dev/null | head -n 1; }
net_mounted () { awk -v m="$NETMNT" '$2 == m {f = 1} END {exit !f}' "$MOUNTS" 2>/dev/null; }
# a mount whose server went away makes ls wait for ever: give it 5 seconds where the TV has `timeout`
answers () {
	if command -v timeout >/dev/null 2>&1; then timeout 5 ls "$NETMNT" >/dev/null 2>&1; else ls "$NETMNT" >/dev/null 2>&1; fi
}
unmount () { umount "$NETMNT" 2>/dev/null || umount -l "$NETMNT" 2>/dev/null; }

resolve () {
	case "$1" in *[!0-9.]*) ;; *) echo "$1"; return 0 ;; esac
	nslookup "$1" 2>/dev/null | awk '/^Address/ {a = $NF} END {print a}' | grep -E '^[0-9]+(\.[0-9]+){3}$'
}

# Connects from the saved settings. Prints result=...; returns 0 when connected.
net_mount () {
	[ -s "$NETCONF" ] || { echo result=none; return 1; }
	if net_mounted; then
		answers && { echo result=ok; return 0; }
		unmount
		net_mounted && { echo "result=other the old connection did not close"; return 1; }
	fi
	host=$(conf host); share=$(conf share)
	user=$(conf user | base64 -d 2>/dev/null; printf x); user=${user%x}
	pass=$(conf pass | base64 -d 2>/dev/null; printf x); pass=${pass%x}
	is_clean "$host" || { echo result=badhost; return 1; }
	is_clean "$share" || { echo result=badshare; return 1; }
	is_clean "$user" || { echo result=baduser; return 1; }
	is_clean "$pass" || { echo result=badpass; return 1; }
	ip=$(resolve "$host"); [ -n "$ip" ] || { log "cannot find the address"; echo result=host; return 1; }
	mkdir -p "$NETMNT"
	# The reason comes from mount's own message: "Permission denied": login refused; "does not exist" / "No such file":
	# no such shared folder; "not supported": try an older SMB version; "Host is down", "No route", "timed out",
	# "refused": no answer.
	denied=0; reason=""; detail=""; credfile=""
	trap 'rm -f "$credfile"' EXIT INT TERM
	if [ -n "$user" ]; then modes="cred"; else modes="guest anon"; fi
	use_credfile=0
	if command -v mount.cifs >/dev/null 2>&1 || [ -x /sbin/mount.cifs ]; then use_credfile=1; fi
	for mode in $modes; do
		if [ "$mode" = anon ]; then
			opt_cred="sec=none"
		elif [ "$use_credfile" = 1 ]; then
			credfile=$(umask 077; mktemp /tmp/hearth-netcred.XXXXXX 2>/dev/null)
			if [ -z "$credfile" ]; then
				credfile="/tmp/hearth-netcred.$$"
				if [ -L "$credfile" ]; then echo "result=other unsafe credentials path"; trap - EXIT INT TERM; return 1; fi
				(umask 077; : > "$credfile") || { echo "result=other could not create credentials file"; trap - EXIT INT TERM; return 1; }
			fi
			chmod 600 "$credfile" 2>/dev/null
			if [ "$mode" = guest ]; then
				printf 'username=guest\npassword=\n' > "$credfile"
			else
				printf 'username=%s\npassword=%s\n' "$user" "$pass" > "$credfile"
			fi
			opt_cred="credentials=$credfile"
		elif [ "$mode" = guest ]; then
			opt_cred="username=guest,password="
		else
			# Bare BusyBox mount -t cifs has no mount.cifs helper to parse credentials=<file>.
			# Escape commas (,,) as expected by the kernel CIFS option parser.
			esc_user=$(printf '%s' "$user" | sed 's/,/,,/g')
			esc_pass=$(printf '%s' "$pass" | sed 's/,/,,/g')
			opt_cred="username=$esc_user,password=$esc_pass"
		fi
		for v in 3.0 2.1 2.0 1.0; do
			err=$(mount -t cifs "//$ip/$share" "$NETMNT" -o "$opt_cred,ip=$ip,vers=$v,ro,uid=0,gid=0,file_mode=0644,dir_mode=0755,noperm" 2>&1)
			if net_mounted; then
				rm -f "$credfile"; credfile=""
				if answers; then trap - EXIT INT TERM; log "connected (SMB $v)"; echo result=ok; return 0; fi
				unmount
				detail="the shared folder cannot be read"
				break
			fi
			case "$err" in
				*"Permission denied"*) denied=1; break ;;
				*"does not exist"*|*"No such file"*) reason=share; break 2 ;;
				*"not supported"*) continue ;;
				*"Host is down"*|*"No route"*|*"timed out"*|*refused*|*unreachable*) reason=down; break 2 ;;
				*) detail="${err##*: }" ;;
			esac
		done
		rm -f "$credfile"; credfile=""
	done
	rm -f "$credfile"; credfile=""
	trap - EXIT INT TERM
	if [ -z "$reason" ] && [ "$denied" = 1 ]; then
		if [ -n "$user" ]; then reason=login; else reason=guest; fi
	fi
	log "not connected: ${reason:-other}"
	if [ -n "$reason" ]; then echo "result=$reason"; else echo "result=other $(printf %.120s "${detail:-could not connect}")"; fi
	return 1
}

cmd_set () {
	host="$1"; share="$2"; user="$3"; pass="$4"
	is_clean "$host" || { echo result=badhost; return 0; }
	is_clean "$share" || { echo result=badshare; return 0; }
	is_clean "$user" || { echo result=baduser; return 0; }
	is_clean "$pass" || { echo result=badpass; return 0; }
	case "$host" in ''|*[!A-Za-z0-9.-]*) echo result=badhost; return 0 ;; esac
	case "$share" in ''|*[!A-Za-z0-9._\$/\ -]*) echo result=badshare; return 0 ;; esac
	case "$user" in *[!A-Za-z0-9._@\\-]*) echo result=baduser; return 0 ;; esac
	[ "${#pass}" -le 200 ] || { echo result=badpass; return 0; }
	mkdir -p "$CONFDIR"
	rm -f "$NETCONF.old"
	[ -s "$NETCONF" ] && cp -p "$NETCONF" "$NETCONF.old"
	net_mounted && unmount
	(
		umask 077
		{ echo "host=$host"; echo "share=$share"; printf 'user=%s\n' "$(printf %s "$user" | base64 | tr -d '\n')"; printf 'pass=%s\n' "$(printf %s "$pass" | base64 | tr -d '\n')"; } > "$NETCONF.new"
	)
	chmod 600 "$NETCONF.new"
	mv -f "$NETCONF.new" "$NETCONF"
	out=$(net_mount)
	echo "$out"
	if [ "$out" != result=ok ]; then
		# nothing that does not work stays saved: the earlier settings (if any) come back
		if [ -s "$NETCONF.old" ]; then mv -f "$NETCONF.old" "$NETCONF"; else rm -f "$NETCONF"; fi
	fi
	rm -f "$NETCONF.old"
	return 0
}

cmd_forget () {
	net_mounted && unmount
	rm -f "${NETCONF:?}" "${NETCONF:?}.old" "${NETCONF:?}.new"
	rmdir "$NETMNT" 2>/dev/null
	echo result=ok
}

cmd_status () {
	if [ -s "$NETCONF" ]; then
		kind=guest; [ -n "$(conf user)" ] && kind=user
		state=off; net_mounted && state=on
		echo "net $state $(conf host) $(conf share | tr ' ' '+') $kind $NETMNT"
	else
		echo "net none"
	fi
}

case "$1" in
	set) shift; cmd_set "$@" ;;
	mount) net_mount; exit 0 ;;
	forget) cmd_forget ;;
	status) cmd_status ;;
	*) echo "usage: $0 set HOST SHARE [USER PASS]|mount|forget|status" >&2; exit 1 ;;
esac
exit 0
