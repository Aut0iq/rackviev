#!/bin/bash
# Called by install.sh on a Proxmox VE 9 node.
export LC_ALL=C
[[ $arch == amd64 ]] || fail 'Для Proxmox требуется сборка amd64.'
[[ -z $ctid || $ctid =~ ^[1-9][0-9]{2,8}$ ]] || fail 'Проверьте CTID (100–999999999).'
[[ -z $vlan || ( $vlan =~ ^[1-9][0-9]{0,3}$ && $vlan -le 4094 ) ]] || fail 'VLAN должен быть от 1 до 4094.'
[[ $bridge =~ ^[a-zA-Z0-9_.-]{1,15}$ ]] || fail 'Недопустимое имя моста.'
cts=$(pct list)
if [[ -z $ctid ]]; then
  existing=$(awk '$NF=="rackview" {print $1}' <<<"$cts")
  if [[ -n $existing ]]; then
    [[ $existing =~ ^[0-9]+$ ]] || fail 'Несколько LXC rackview. Укажите --ctid.'
    ctid=$existing
  elif ((update)); then
    fail 'Контейнер rackview на узле не найден.'
  else
    ctid=$(pvesh get /cluster/nextid)
  fi
fi
[[ $ctid =~ ^[1-9][0-9]{2,8}$ ]] || fail 'Не получен свободный CTID.'
choose_storage() {
  local kind=$1 chosen=$2 preferred=$3 stores
  stores=$(pvesm status --content "$kind" --enabled 1 | awk '$3=="active"{print $1}')
  if [[ -z $chosen ]]; then
    if grep -Fxq -- "$preferred" <<<"$stores"; then chosen=$preferred
    else chosen=$(head -n1 <<<"$stores"); fi
  fi
  [[ -n $chosen && $chosen =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] && grep -Fxq -- "$chosen" <<<"$stores" ||
    fail "Нет активного хранилища для $kind ($chosen)."
  echo "$chosen"
}
if ((update)); then
  config=$(pct config "$ctid")
  grep -Eq '^tags: .*\brackview\b' <<<"$config" && grep -qx 'hostname: rackview' <<<"$config" &&
    grep -qx 'unprivileged: 1' <<<"$config" || fail 'Обновление разрешено только для созданного установщиком LXC rackview.'
  if ! pct status "$ctid" | grep -q 'status: running'; then pct start "$ctid"; fi
else
  if awk -v id="$ctid" '$1==id {found=1} END{exit !found}' <<<"$cts"; then
    fail "LXC $ctid уже существует. Для обновления RackView повторите с --update --ctid $ctid."
  fi
  pvesh get /cluster/nextid --vmid "$ctid" >/dev/null || fail "ID $ctid уже используется."
  ip link show dev "$bridge" >/dev/null || fail "Не найден мост $bridge. Укажите --bridge."
  storage=$(choose_storage rootdir "$storage" local-lvm)
  templates=$(choose_storage vztmpl "$templates" local)
  image=$(pveam list "$templates" | awk '$1 ~ /:vztmpl\/debian-12-standard_[A-Za-z0-9.+~-]+_amd64\.tar\.(zst|gz|xz)$/ {print $1}' | sort -V | tail -n1)
  if [[ -z $image ]]; then
    pveam update
    name=$(pveam available --section system | awk '$2 ~ /^debian-12-standard_[A-Za-z0-9.+~-]+_amd64\.tar\.(zst|gz|xz)$/ {print $2}' | sort -V | tail -n1)
    [[ -n $name ]] || fail "Шаблон Debian 12 не найден. Загрузите debian-12-standard для amd64 в $templates."
    pveam download "$templates" "$name"
    image=$templates:vztmpl/$name
  fi
  net="name=eth0,bridge=$bridge,ip=dhcp,type=veth"
  if [[ -n $vlan ]]; then net+=",tag=$vlan"; fi
  echo "RackView   LXC $ctid   $storage   $net   $image"
  pct create "$ctid" "$image" --hostname rackview --tags rackview --ostype debian \
    --unprivileged 1 --cores 1 --memory 256 --swap 256 --rootfs "$storage:2" \
    --net0 "$net" --onboot 1 --start 0
  echo "Создан CT $ctid. Для повторной установки используйте --update --ctid $ctid."
  pct start "$ctid"
fi

guest() { pct exec "$ctid" -- "$@"; }
for ((i=0;i<60;i++)); do
  if guest test -d /run/systemd/system 2>/dev/null; then break; fi
  sleep 1
done
guest test -d /run/systemd/system || fail "systemd в CT $ctid недоступен."
guest grep -qx 'VERSION_ID="12"' /etc/os-release || fail "В CT $ctid не обнаружена Debian 12."
# Send only the application and its private runtime. The guest needs no external package repositories.
mkdir -p "$work/bundle/runtime" "$work/bundle/debian"
tar -cf - "${files[@]}" data/rackview.sqlite install.sh debian/{native.sh,rackview.service} |
  tar -xf - -C "$work/bundle"
cp "$runtime/node" "$runtime/LICENSE" "$work/bundle/runtime/"
echo amd64 > "$work/bundle/runtime/arch"
tar -C "$work/bundle" -cf "$work/install.tar" .
guestdir=$(guest mktemp -d /root/rackview.XXXXXXXX)
[[ $guestdir =~ ^/root/rackview\.[[:alnum:]]{8}$ ]] || fail 'Не удалось подготовить каталог внутри контейнера.'
pct push "$ctid" "$work/install.tar" "$guestdir/install.tar" --perms 0600
guest tar -xf "$guestdir/install.tar" -C "$guestdir"
guest rm -f "$guestdir/install.tar"
if ((update)); then
  args=(--update)
else
  args=(--host 0.0.0.0)
fi
if [[ -n $port ]]; then args+=(--port "$port"); fi
guest bash "$guestdir/install.sh" "${args[@]}"
guest rm -rf -- "$guestdir"
port=$(guest sed -n 's/^RACK_PORT=//p' /etc/default/rackview)
addr=''
for ((i=0;i<45;i++)); do
  addr=$(guest ip -o -4 addr show dev eth0 scope global | awk 'NR==1 {split($4,a,"/");print a[1]}')
  if [[ -n $addr ]]; then break; fi
  sleep 2
done
[[ -n $addr ]] || fail "Сайт установлен, DHCP не выдал IPv4. Проверьте сеть моста и выполните pct exec $ctid -- ip -4 addr show eth0"
echo "RackView   CT $ctid   http://$addr:$port/"
echo "Консоль: pct enter $ctid"
echo "У сайта нет авторизации. Ограничьте доступ доверенной сетью."
