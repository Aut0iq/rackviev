#!/bin/bash
set -Eeuo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 077
case "${1:-}" in
  -h|--help)
    echo "RackView 1.1.0 · Debian 12 / Proxmox VE 9 · @ARCH@"
    echo "  sudo bash $0 [--update] [--host 127.0.0.1] [--port 5173]"
    echo "  bash $0 --proxmox [--bridge vmbr0] [--storage local-lvm] [--vlan 20] [--ctid 110]"
    echo "  bash $0 --proxmox --update --ctid 110"
    echo "  bash $0 --extract NEW_DIRECTORY"
    echo "LXC использует IPv4 DHCP. На Debian для доступа из ЛВС задайте --host. Авторизации нет."
    exit 0 ;;
  --extract)
    [[ $# == 2 ]] || { echo 'Укажите новую папку для распаковки.' >&2; exit 2; }
    mkdir -m 700 -- "$2"
    dest=$(realpath -- "$2") ;;
  *)
    [[ $EUID == 0 ]] || { echo "Запустите с правами root: sudo bash $0" >&2; exit 1; }
    dest=$(mktemp -d /var/tmp/rackview.XXXXXXXX)
    trap 'rm -rf -- "$dest"' EXIT ;;
esac
payload() { tail -n +@LINE@ -- "$0"; }
actual=$(payload | sha256sum)
[[ ${actual%% *} == '@HASH@' ]] || { echo 'Повреждён файл установщика.' >&2; exit 1; }
payload | tar -xzf - --no-same-owner -C "$dest"
if [[ ${1:-} == --extract ]]; then
  echo "Распаковано в $dest"
  exit 0
fi
bash "$dest/install.sh" "$@"
exit 0
# ARCHIVE
