#!/bin/bash
set -Eeuo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 077
cd -- "$(dirname -- "$0")"
fail() { echo "RackView: $*" >&2; exit 1; }
usage() {
  cat <<'HELP'
Debian 12: sudo bash install.sh [--update] [--host 127.0.0.1] [--port 5173]
Proxmox VE 9: bash install.sh --proxmox [--bridge vmbr0] [--storage local-lvm]
   [--template-storage local] [--ctid 110] [--vlan 20] [--port 5173] [--update]
Для смены порта при обновлении укажите --port. Адрес LXC выдаётся по DHCP.
HELP
}
ctid='' storage='' templates='' bridge=vmbr0 vlan='' port='' host=''
update=0 pve=0
if command -v pveversion >/dev/null; then pve=1; fi
while (( $# )); do
  case "$1" in
    --help|-h) usage; exit 0 ;;
    --proxmox) pve=1 ;;
    --update) update=1 ;;
    --ctid|--storage|--bridge|--template-storage|--vlan|--port|--host)
      [[ $# -ge 2 && -n $2 ]] || fail "Укажите значение $1"
      case "$1" in
        --port) port=$2 ;;
        --host) host=$2 ;;
        --ctid) ctid=$2; pve=1 ;;
        --storage) storage=$2; pve=1 ;;
        --bridge) bridge=$2; pve=1 ;;
        --template-storage) templates=$2; pve=1 ;;
        --vlan) vlan=$2; pve=1 ;;
      esac
      shift ;;
    *) usage; fail "Неизвестный параметр $1" ;;
  esac
  shift
done
[[ $EUID -eq 0 ]] || fail 'Требуются права root.'
[[ -z $port || ( $port =~ ^[1-9][0-9]{3,4}$ && $port -ge 1024 && $port -le 65535 ) ]] || fail 'Порт должен быть от 1024 до 65535.'
[[ -s data/rackview.sqlite && -f server.cjs ]] || fail 'Нужны файлы RackView и data/rackview.sqlite.'
exec 9>/run/rackview-install.lock
flock -n 9 || fail 'Установка уже выполняется.'
if ((pve)); then
  if ! command -v pveversion >/dev/null || [[ $(pveversion) != pve-manager/9.* ]]; then
    fail 'Нужен узел Proxmox VE 9.'
  fi
  [[ -z $host ]] || fail 'Адрес контейнера назначает DHCP. Уберите --host.'
else
  # shellcheck disable=SC1091
  . /etc/os-release
  [[ $ID == debian && $VERSION_ID == 12 ]] || fail 'Установщик рассчитан на Debian 12.'
  [[ -d /run/systemd/system ]] || fail 'Не запущен systemd.'
fi
work=$(mktemp -d /var/tmp/rackview-setup.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
arch=$(dpkg --print-architecture)
case "$arch" in
  amd64) cpu=x64; hash=e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17 ;;
  arm64) cpu=arm64; hash=1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31 ;;
  *) fail "Нет комплекта для $arch" ;;
esac
runtime=$PWD/runtime
if [[ ! -s $runtime/node ]]; then
  # The standalone .run includes the runtime. Only a source checkout needs this step.
  for cmd in curl xz; do
    command -v "$cmd" >/dev/null || fail 'Установите curl, ca-certificates и xz-utils или используйте файл .run.'
  done
  runtime=$work/runtime
  mkdir "$runtime"
  file=node-v24.24.0-linux-$cpu
  curl -fsSL --retry 3 --proto '=https' -o "$work/node.tar.xz" "https://nodejs.org/dist/v24.24.0/$file.tar.xz"
  echo "$hash  $work/node.tar.xz" | sha256sum --check -
  tar -xJf "$work/node.tar.xz" -C "$runtime" --strip-components=2 "$file/bin/node"
  tar -xJf "$work/node.tar.xz" -C "$runtime" --strip-components=1 "$file/LICENSE"
else
  [[ $(cat "$runtime/arch") == "$arch" ]] || fail "Скачайте установщик для $arch."
fi
files=(app.css app.js index.html logo.svg network.js ports.css ports.js rack.js server.cjs sync.js fonts data/initial.json)
if ((pve)); then
  # shellcheck source=debian/proxmox.sh
  source debian/proxmox.sh
else
  # shellcheck source=debian/native.sh
  source debian/native.sh
fi
