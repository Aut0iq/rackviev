#!/bin/bash
# Test command generation with no Proxmox access or privileged operations.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
scenario() (
  local work="$tmp/$1" runtime="$tmp/runtime" arch=amd64
  local ctid='' storage='' templates='' bridge=vmbr0 vlan='' port='' update=0
  local files=(server.cjs network.js data/initial.json)
  mkdir -p "$work" "$runtime"
  touch "$runtime/node" "$runtime/LICENSE"
  fail() { echo "$*" >&2; exit 1; }
  ip() { [[ $* == 'link show dev vmbr0' ]]; }
  pvesh() { echo 121; }
  pvesm() {
    case $3 in
      rootdir) echo 'local-lvm lvmthin active 20000000 0 20000000' ;;
      vztmpl) echo 'local dir active 20000000 0 20000000' ;;
    esac
  }
  pveam() {
    echo "$*" >>"$work/actions"
    case $1 in
      list) if [[ $mode == cached ]]; then echo 'local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst 100MB'; fi ;;
      available) echo 'system debian-12-standard_12.9-1_amd64.tar.zst' ;;
    esac
  }
  pct() {
    echo "$*" >>"$work/actions"
    case $1 in
      list) if [[ $mode == update || $mode == duplicate ]]; then echo '121 running rackview'; fi ;;
      status) echo 'status: running' ;;
      config) printf 'tags: rackview\nhostname: rackview\nunprivileged: 1\n' ;;
      push) tar -tf "$3" | grep -Fx './data/rackview.sqlite' >/dev/null ;;
      exec)
        case $4 in
          mktemp) echo /root/rackview.12345678 ;;
          sed) echo 5173 ;;
          ip) echo '2: eth0 inet 192.168.10.23/24 brd 192.168.10.255 scope global dynamic eth0' ;;
        esac ;;
    esac
  }
  local mode=$1
  if [[ $mode == update ]]; then update=1; fi
  if [[ $mode == cached ]]; then vlan=20; fi
  # shellcheck source=debian/proxmox.sh
  source debian/proxmox.sh
)
for mode in new cached update; do
  scenario "$mode" > "$tmp/$mode.log"
  grep -q 'http://192.168.10.23:5173/' "$tmp/$mode.log"
  if [[ $mode == update ]]; then
    grep -q 'exec 121 -- bash .* --update$' "$tmp/$mode/actions"
  else
    grep -q 'exec 121 -- bash .* --host 0.0.0.0' "$tmp/$mode/actions"
  fi
done
grep -q 'download local debian-12-standard_' "$tmp/new/actions"
grep -q 'create 121 local:vztmpl/debian-12-standard_.*--unprivileged 1 --cores 1 --memory 256 --swap 256 --rootfs local-lvm:2 .*ip=dhcp' "$tmp/new/actions"
grep -q 'tag=20' "$tmp/cached/actions"
if grep -q 'download' "$tmp/cached/actions" || grep -q 'create' "$tmp/update/actions"; then exit 1; fi
if scenario duplicate 2>/dev/null; then exit 1; fi
echo 'Proxmox CLI simulation OK'
