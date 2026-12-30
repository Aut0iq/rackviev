#!/bin/bash
# Called by install.sh after checking the platform.
base=/opt/rackview
state=/var/lib/rackview
db=$state/rackview.sqlite
unit=/etc/systemd/system/rackview.service
envfile=/etc/default/rackview
for f in "$base" "$state" "$db" "$envfile" "$unit"; do
  [[ ! -L $f ]] || fail "Путь не должен быть символической ссылкой: $f"
done
if ((update)) && [[ ! -s $db || ! -f $db ]]; then
  fail "Для обновления нужна существующая база $db. Установка остановлена."
fi
if [[ -f $envfile ]]; then
  [[ -n $host ]] || host=$(sed -n 's/^RACK_HOST=//p' "$envfile")
  [[ -n $port ]] || port=$(sed -n 's/^RACK_PORT=//p' "$envfile")
fi
host=${host:-127.0.0.1}
port=${port:-5173}
[[ $host =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || fail 'Нужен IPv4-адрес.'
[[ $port =~ ^[1-9][0-9]{3,4}$ && $port -ge 1024 && $port -le 65535 ]] || fail 'Недопустимый порт.'
if id -u rackview >/dev/null 2>&1; then
  [[ $(id -u rackview) != 0 && $(id -gn rackview) == rackview && $(getent passwd rackview | cut -d: -f6) == "$state" ]] ||
    fail 'Системная учётная запись rackview уже занята.'
else
  useradd --system --user-group --no-create-home --home-dir "$state" --shell /usr/sbin/nologin rackview
fi
install -d -m 0750 -o root -g rackview "$base"
install -d -m 0700 -o rackview -g rackview "$state"
new=$(mktemp -d "$base/release.XXXXXXXX")
install -m 0755 "$runtime/node" "$new/node"
install -m 0644 "$runtime/LICENSE" "$new/NODE-LICENSE"
for f in "${files[@]}"; do
  if [[ -d $f ]]; then
    install -d -m 0755 "$new/$f"
    install -m 0644 "$f"/* "$new/$f/"
  else
    install -D -m 0644 "$f" "$new/$f"
  fi
done
chmod 0755 "$new"
"$new/node" -e 'if(!require("node:net").isIPv4(process.argv[1]))process.exit(1); require("node:sqlite")' "$host" ||
  fail 'Не удалось запустить Node.js или проверить IPv4.'
previous=''
if [[ -L $base/current ]]; then
  previous=$(readlink -f "$base/current")
  [[ $previous == "$base"/release.* && -e $previous/server.cjs && -s $db ]] || fail 'Не найдена предыдущая установка или её база.'
elif [[ -e $base/current || -e $unit || -e $envfile ]]; then
  fail 'Уже есть сторонняя установка RackView. Проверьте конфигурацию.'
fi
if [[ -e $db ]]; then
  [[ -s $db && -f $db ]] || fail 'Проверьте существующую базу.'
  install -d -m 0700 /var/backups/rackview
  backup=$(mktemp -d /var/backups/rackview/backup-XXXXXXXX)
  "$new/node" - "$db" "$backup/rackview.sqlite" <<'JS'
const {DatabaseSync,backup}=require('node:sqlite');
const db=new DatabaseSync(process.argv[2],{readOnly:true});
if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw Error('SQLite integrity check');
db.prepare('SELECT revision FROM rack').get();
backup(db, process.argv[3]).then(()=>db.close());
JS
  echo "Резервная копия $backup/rackview.sqlite"
  # Rehearse on a disposable copy. The backup stays in its original format.
  cp "$backup/rackview.sqlite" "$work/trial.sqlite"
  "$new/node" - "$new/server.cjs" "$work/trial.sqlite" <<'JS'
const {DatabaseSync} = require('node:sqlite');
const {deepStrictEqual} = require('node:assert/strict');
const {openRack} = require(process.argv[2]);
const file = process.argv[3];
function snapshot() {
  const db = new DatabaseSync(file,{readOnly:true});
  try {
    return ['cables ORDER BY position','comments ORDER BY port','rack ORDER BY id']
      .map(table=>db.prepare('SELECT * FROM '+table).all());
  } finally { db.close(); }
}
const before = snapshot();
openRack(file).close();
deepStrictEqual(snapshot(), before, 'Кабели или комментарии изменились. Обновление отменено.');
console.log('Проверено кабелей: '+before[0].length+', комментариев: '+before[1].length);
JS
else
  install -m 0600 -o rackview -g rackview data/rackview.sqlite "$db"
fi
if [[ -n $previous ]]; then
  cp "$unit" "$work/unit"
  cp "$envfile" "$work/defaults"
fi
rollback() {
  trap - ERR
  set +e
  systemctl stop rackview.service
  if [[ -n $previous ]]; then
    ln -sfnT "$previous" "$base/current"
    install -m 0644 "$work/unit" "$unit"
    install -m 0600 "$work/defaults" "$envfile"
    systemctl daemon-reload
    systemctl restart rackview.service
  fi
  echo 'Ошибка запуска. Проверьте journalctl -u rackview.service -n 40' >&2
  exit 1
}
trap rollback ERR
if [[ -n $previous ]]; then systemctl stop rackview.service; fi
printf 'RACK_HOST=%s\nRACK_PORT=%s\n' "$host" "$port" > "$work/env"
install -m 0600 "$work/env" "$envfile"
install -m 0644 debian/rackview.service "$unit"
ln -sfnT "$new" "$base/current"
systemctl daemon-reload
systemctl enable rackview.service
systemctl restart rackview.service
probe=$host
if [[ $host == 0.0.0.0 ]]; then probe=127.0.0.1; fi
"$new/node" - "$probe" "$port" <<'JS'
const http = require('node:http');
const until=Date.now()+25000;
function attempt(){
  const req=http.get({host:process.argv[2],port:Number(process.argv[3]),path:'/api/state',agent:false},res=>{
    let buf='';
    res.on('data',chunk=>buf+=chunk);
    res.on('end',()=>{
      if(res.statusCode!==200 || !Array.isArray(JSON.parse(buf).cables))process.exit(1);
    });
  });
  req.setTimeout(3000,()=>req.destroy(new Error('timeout')));
  req.on('error',()=>{if(Date.now()>until)process.exit(1);setTimeout(attempt,400)});
}
attempt();
JS
systemctl is-active --quiet rackview.service
trap - ERR
if [[ -n $previous && $previous != "$new" ]]; then
  rm -rf -- "$previous"
fi
echo "RackView   http://$probe:$port/   SQLite   $db"
