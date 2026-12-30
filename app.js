'use strict';
const $ = (sel) => document.querySelector(sel);
const icons = {
  table: 'M3 4h18v16H3zM3 10h18M3 15h18M10 4v16',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6',
  check: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
  jack: 'M3 5h18v12h-5v3H8v-3H3zM7 5v4m3-4v4m4-4v4m3-4v4',
  pencil: 'm4 16 13-13 4 4L8 20l-5 1zM14 6l4 4',
  undo: 'M9 5 4 10l5 5 M4 10h10a6 6 0 0 1 0 12h-2',
  redo: 'm15 5 5 5-5 5 M20 10H10a6 6 0 0 0 0 12h2',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  cube: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  front: 'M3 4h18v7H3zM3 14h18v6H3zM6 7.5h1M6 17h1',
  text: 'M4 8V5h16v3M12 5v14m-4 0h8',
  wire: 'M3 3h6v5H3zM15 16h6v5h-6zM6 8v9a3 3 0 0 0 6 0V7a3 3 0 0 1 6 0v9',
  max: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  min: 'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5',
  focus: 'M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3m0 8v3q0 2-2 2h-3m-8 0H5q-2 0-2-2v-3M8 8h8v8H8z',
  mouse: 'M5 9a7 7 0 1 1 14 0v6a7 7 0 0 1-14 0zM12 2v8H5',
  move: 'M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3m14-6 3 3-3 3m-10 4 3 3 3-3',
  scroll: 'M5 9a7 7 0 1 1 14 0v6a7 7 0 0 1-14 0zM12 6v4',
  info: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M12 11v5m0-9v.5',
  close: 'M6 6l12 12M6 18 18 6',
  right: 'm9 6 6 6-6 6',
  back: 'M20 12H4m7-7-7 7 7 7',
};
const icon = (name) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[name] +
  '"/></svg>';
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));
const esc = (str) =>
  String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const dot = (color) => '<i class="dot" style="--color:' + color + '"></i>';
const panel = $('#panel'),
  modal = $('#modal'),
  tip = $('#tip'),
  { view, draw, canvas, clamp } = rack;
let mode = 'devices',
  selection = null,
  timeout;
const historyBack = [],
  historyNext = [];
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  clearTimeout(timeout);
  timeout = setTimeout(() => ($('#toast').hidden = true), 2600);
}
function showModal(title, body) {
  modal.innerHTML =
    '<div class="head"><h2>' +
    title +
    '</h2><button title="Закрыть" id="close">' +
    icon('close') +
    '</button></div><div class="content">' +
    body +
    '</div>';
  $('#close').onclick = () => modal.close();
  tip.hidden = true;
  view.hover = null;
  draw();
  modal.showModal();
}
modal.onclick = (e) => {
  const r = modal.getBoundingClientRect();
  if (
    e.target === modal &&
    (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
  )
    modal.close();
};
const description = (d) =>
  d.combo
    ? '48 × RJ-45 и 4 × RJ-45/SFP · L2'
    : d.ip
      ? d.count + ' × RJ-45 и 2 × SFP+'
      : d.floor
        ? '24 × RJ-45 · ' + areaName(d.floor)
        : d.count + ' порта · Неуправляемый';
const model = (d) =>
  d.floor ? '24 порта · ' + d.model.toLowerCase() : d.id === 'SW2' ? d.model + ' · 24 порта' : d.model;
const thumb = (d) => '<span class="thumb ' + (d.ip ? 'white ' : '') + d.id + '"><i></i></span>';
const portInfo = (p) =>
  [
    p.tagged.length
      ? 'Tagged VLAN ' + trunkCaption
      : p.vlan
        ? 'Access · VLAN ' + p.vlan + ' · PVID ' + p.pvid
        : '',
    p.role,
    p.info,
    p.vlan ? 'Шлюз ' + getNetwork(p.vlan).A1.split('/')[0] : '',
  ]
    .filter(Boolean)
    .join(' · ');
const summary = {
  A1: [
    ['1', 'WAN · DHCP-клиент'],
    ['2', 'Транк · VLAN ' + trunkCaption],
    ['3–15', 'Не настроены'],
    ['16', 'BOOT · по сводке'],
  ],
  A2: [
    ['1', 'Транк · VLAN ' + trunkCaption],
    ['2', 'VLAN 11 · 1 этаж'],
    ['3', 'VLAN 12 · 2 этаж'],
    ['4', 'VLAN 13 · 3 этаж'],
    ['5', 'VLAN 15 · 5 этаж'],
    ['6–8', 'Не настроены'],
    ['9–16', 'VLAN 14 · 4 этаж'],
    ['17–24', 'VLAN 20 · ЛВС'],
    ['SFP+ 1–2', 'В мосту bridge'],
  ],
};
function deviceInfo(d) {
  return (
    '<strong>' +
    d.id +
    ' · ' +
    model(d) +
    '</strong><span>' +
    description(d) +
    '</span>' +
    (d.version ? '<span>RouterOS ' + d.version + ' · VLAN 99 · ' + d.ip + '/24</span>' : '') +
    (summary[d.id]?.map(([k, v]) => '<span>Порт ' + k + ' — ' + v + '</span>').join('') ||
      (d.combo ? '<span>Конфигурация не указана</span>' : ''))
  );
}
const rows = (arr) => arr.map(([k, v]) => '<div class="row">' + k + '<span>' + v + '</span></div>').join('');
function routerInfo(d) {
  const interfaces = networks
    .filter((n) => n[d.id])
    .map((n) => [(d.id === 'A1' ? 'vlan' : 'mgmt') + n.id, n[d.id]]);
  return (
    '<p>RouterOS ' +
    d.version +
    '</p>' +
    rows([
      ['Мост', d.bridge],
      ['Фильтрация VLAN', 'Включена'],
      ['Транк', d.trunk],
      ['Tagged VLAN', trunkCaption],
    ]) +
    '<h3>Адреса интерфейсов</h3>' +
    rows(interfaces) +
    (d.gateway
      ? '<p>Шлюз по умолчанию · ' + d.gateway + '</p>'
      : '<p>DHCP-серверы обслуживают VLAN 11–15. Для VLAN 20 заданы две очереди по 100 Мбит/с на загрузку и отдачу.</p>')
  );
}
const item = (c) =>
  '<button class="item link" data-link="' +
  cables.indexOf(c) +
  '">' +
  dot(c.color) +
  '<span class="name">' +
  esc(c.label || 'Без надписи') +
  (c.sample ? ' <span class="count">Пример</span>' : '') +
  '<small>' +
  route(c) +
  '</small></span>' +
  icon('right') +
  '</button>';
function overview() {
  return (
    '<div class="list">' +
    areaDevices[0]
      .map(
        (d) =>
          '<button class="item" data-device="' +
          d.id +
          '">' +
          thumb(d) +
          '<span class="name">' +
          d.id +
          ' · ' +
          d.type +
          '<small>' +
          model(d) +
          '</small></span>' +
          icon('right') +
          '</button>',
      )
      .join('') +
    '</div><div class="floorPairs"><h2>Этажные коммутаторы</h2>' +
    floors
      .slice(1)
      .map(
        (n) =>
          '<div><button data-area="' +
          n +
          '">' +
          dot(colors[n - 1]) +
          areaName(n) +
          '</button>' +
          areaDevices[n]
            .map((d) => '<button class="item" data-device="' + d.id + '">' + d.id + '</button>')
            .join('') +
          '</div>',
      )
      .join('') +
    '</div><div class="legend"><h2>Сети VLAN</h2>' +
    networks
      .map(
        (n) =>
          '<button class="net" data-net="' +
          n.id +
          '">' +
          dot(n.color) +
          '<b>VLAN ' +
          n.id +
          '</b><span>' +
          n.name +
          '</span><small>' +
          n.ip +
          '</small></button>',
      )
      .join('') +
    '</div>'
  );
}
const portList = (ps) =>
  '<div class="portgrid">' +
  ps
    .map((p) => {
      const c = attached(p.id);
      return (
        '<button data-port="' +
        p.id +
        '" title="' +
        portTitle(p.id) +
        ' · ' +
        portInfo(p) +
        (comments[p.id] ? ' · ' + esc(comments[p.id]) : '') +
        (c ? ' · ' + esc(c.label || 'Без надписи') : '') +
        '" ' +
        (c ? 'data-busy style="--busy:' + c.color + '"' : '') +
        (p.sfp ? ' class="sfp"' : '') +
        (p.pair && attached(p.pair) ? ' disabled' : '') +
        '>' +
        p.name +
        '</button>'
      );
    })
    .join('') +
  '</div>';
function details(sel) {
  const d = getDevice(sel.device),
    v = getNetwork(sel.vlan);
  const title = d ? d.id + ' · ' + d.type : 'VLAN ' + v.id + ' · ' + v.name;
  const ps = Object.values(ports).filter((p) => (d ? p.device === d.id : inVlan(p, v.id)));
  const connected = cables.filter((c) => ps.some((p) => c.a === p.id || c.b === p.id));
  let out =
    '<div class="head"><button id="back" title="Назад">' +
    icon('back') +
    '</button><h2>' +
    title +
    '</h2></div><div class="detail">';
  if (d) {
    out += '<b>' + model(d) + '</b><p>' + description(d) + '</p>';
    if (d.ip) out += rows(summary[d.id]);
    if (d.combo) out += '<p>Настройки не указаны. Порты 49–52 используют общий канал для RJ-45 и SFP.</p>';
    out +=
      '<h3>Порты</h3>' +
      portList(ps) +
      '<p>Выберите порт, чтобы подключить или изменить кабель.</p>' +
      '<button class="outline" data-notes="' +
      d.id +
      '">' +
      icon('pencil') +
      'Комментарии к портам</button>';
    if (d.version) out += routerInfo(d);
  } else {
    out +=
      '<p>Подсеть · ' +
      v.ip +
      '</p>' +
      rows([['A1 · vlan' + v.id, v.A1], ...(v.A2 ? [['A2 · mgmt' + v.id, v.A2]] : [])]) +
      (v.pool ? '<p>Пул DHCP · ' + v.pool + '</p>' : '') +
      (v.limit ? '<p>Интернет · ' + v.limit + ' в каждом направлении</p>' : '') +
      '<p>Транк · A1 ether2 и A2 ether1</p>';
    for (let dev of devices) {
      const parts = ps.filter((p) => p.device === dev.id);
      if (parts.length) out += '<h3>' + dev.id + ' · ' + dev.type + '</h3>' + portList(parts);
    }
  }
  return (
    out +
    '<h3>Подключения · ' +
    connected.length +
    '</h3></div><div class="list">' +
    connected.map(item).join('') +
    '</div>'
  );
}
function renderPanel(reset = false) {
  if (reset) panel.scrollTop = 0;
  view.active = selection;
  if (selection) panel.innerHTML = details(selection);
  else
    panel.innerHTML =
      '<div class="tabs"><button class="' +
      (mode === 'devices' ? 'selected' : '') +
      '" id="devices">Устройства <b class="count">' +
      devices.length +
      '</b></button><button class="' +
      (mode === 'cables' ? 'selected' : '') +
      '" id="cables">Кабели <b class="count">' +
      cables.length +
      '</b></button></div>' +
      (mode === 'devices'
        ? overview()
        : '<div class="search"><input type="search" aria-label="Поиск кабеля" placeholder="Кабинет, порт или устройство"></div><div class="list" id="results"></div>');
  if ($('#results')) {
    const search = $('.search input');
    search.oninput = () => {
      const q = search.value.toLowerCase().trim();
      const matches = cables.filter((c) =>
        ((c.label || 'Без надписи') + ' ' + route(c) + ' ' + c.a + ' ' + (c.b || ''))
          .toLowerCase()
          .includes(q),
      );
      $('#results').innerHTML =
        matches.map(item).join('') || '<p class="detail muted">Кабелей не найдено</p>';
    };
    search.oninput();
  }
  $('#undo').disabled = !historyBack.length;
  $('#redo').disabled = !historyNext.length;
  $('#help').innerHTML = icon('info') + (cables.some((c) => c.sample) ? 'Пример коммутации' : 'О схеме');
  draw();
}
function select(sel) {
  if (document.body.classList.contains('wide')) toggleWide();
  if (sel?.device) {
    const floor = getDevice(sel.device).floor || 0;
    if ((!view.flat && floor !== view.floor) || (view.flat && view.region >= 0 && view.region !== floor))
      locate(floor);
  }
  selection = sel;
  view.hover = null;
  tip.hidden = true;
  renderPanel(true);
}
function panelObject(b) {
  if (!b) return;
  const { device, link, net, port } = b.dataset;
  if (b.dataset.area) return { area: +b.dataset.area };
  if (device) return { device };
  if (net) return { vlan: +net };
  if (port) return { port, cable: attached(port) };
  if (link != null) return { cable: cables[link] };
}
function activate(o) {
  if (o?.area !== undefined) return locate(o.area);
  if (o?.cable) editCable(o.cable);
  else if (o?.port) {
    if (ports[o.port].pair && attached(ports[o.port].pair)) return toast('Парный комбо-порт уже занят');
    editCable(null, o.port);
  } else select(o);
}
panel.onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.area) return locate(+b.dataset.area);
  if (b.dataset.notes) {
    selectedDevice = b.dataset.notes;
    resetFilters();
    location.hash = 'ports';
    return;
  }
  if (['devices', 'cables'].includes(b.id)) mode = b.id;
  activate(panelObject(b) || null);
};
panel.onpointerover = (e) => {
  view.hover = panelObject(e.target.closest('button'));
  draw();
};
panel.onpointerleave = () => {
  view.hover = null;
  draw();
};
function snapshot() {
  return { cables, comments };
}
function remember() {
  historyBack.push(snapshot());
  historyNext.length = 0;
  if (historyBack.length > 80) historyBack.shift();
  $('#undo').disabled = false;
  $('#redo').disabled = true;
}
function displayState(next) {
  cables = next.cables;
  comments = next.comments;
  view.hover = null;
  tip.hidden = true;
  rack.resetTextures();
  renderPanel();
  renderTable();
}
function apply(next, message) {
  displayState(next);
  serverSync.changed(message);
}
function commit(list, message, notes = comments) {
  const next = { cables: validate(list), comments: notes };
  remember();
  modal.close();
  apply(next, message);
}
function step(from, to, message) {
  if (!from.length) return;
  to.push(snapshot());
  apply(from.pop(), message);
}
$('#undo').onclick = () => step(historyBack, historyNext, 'Изменение отменено');
$('#redo').onclick = () => step(historyNext, historyBack, 'Изменение повторено');
function editCable(c, start, end) {
  const options = floors
    .map(
      (n) =>
        '<optgroup label="' +
        areaName(n) +
        '">' +
        areaDevices[n].map((d) => '<option value="' + d.id + '">' + d.id + '</option>').join('') +
        '</optgroup>',
    )
    .join('');
  function endpoint(id, name) {
    return (
      '<label for="dev' +
      id +
      '">' +
      name +
      '</label><div class="row"><select id="dev' +
      id +
      '">' +
      (id === 'b' ? '<option value="">Вне шкафа</option>' : '') +
      options +
      '</select><select id="' +
      id +
      '" aria-label="Порт ' +
      (id === 'a' ? 'начала' : 'конца') +
      '"></select></div><p id="desc' +
      id +
      '"></p>'
    );
  }
  showModal(
    c ? 'Изменить кабель' : 'Добавить кабель',
    '<form id="edit">' +
      endpoint('a', 'Откуда') +
      endpoint('b', 'Куда') +
      '<label for="label">Надпись на кабеле / номер кабинета (необязательно)</label><input id="label" maxlength="16" placeholder="Например, 305" value="' +
      esc(c?.label || '') +
      '"><div class="field">Цвет кабеля</div><div class="swatches">' +
      colors
        .map(
          (col, i) =>
            '<button type="button" title="' +
            [
              'Синий',
              'Зелёный',
              'Жёлтый',
              'Фиолетовый',
              'Красный',
              'Бирюзовый',
              'Розовый',
              'Серый',
              'Оранжевый',
              'Белый',
            ][i] +
            '" style="--color:' +
            col +
            '"></button>',
        )
        .join('') +
      '</div><div class="error" role="alert"></div><div class="actions">' +
      (c ? '<button type="button" class="danger" id="remove">Удалить</button>' : '') +
      '<div class="spacer"></div><button type="button" class="outline" id="cancel">Отмена</button><button class="primary">' +
      (c ? 'Сохранить' : 'Добавить') +
      '</button></div></form>',
  );
  let color = c?.color || getNetwork(ports[start]?.vlan)?.color || colors[0],
    manual = !!c;
  function paint(value) {
    color = value;
    document.querySelectorAll('.swatches button').forEach((el, i) => {
      el.setAttribute('aria-pressed', colors[i] === color);
      el.onclick = () => {
        manual = true;
        paint(colors[i]);
      };
    });
  }
  paint(color);
  function refresh(id, wanted) {
    const sel = $('#' + id),
      dev = $('#dev' + id).value;
    const occupied = (pid) => pid && cables.some((w) => w !== c && (w.a === pid || w.b === pid));
    const a = ports[$('#a').value];
    const ps = Object.values(ports).filter((p) => p.device === dev);
    sel.hidden = !dev;
    sel.innerHTML = ps
      .map((p) => {
        const busy = occupied(p.id) || occupied(p.pair);
        const blocked = busy || (id === 'b' && a && (a.sfp !== p.sfp || a.id === p.id));
        return (
          '<option value="' +
          p.id +
          '" ' +
          (blocked ? 'disabled' : '') +
          '>' +
          (p.sfp ? '' : 'Порт ') +
          p.name +
          (busy ? ' · занят' : p.tagged.length ? ' · транк' : p.vlan ? ' · VLAN ' + p.vlan : '') +
          '</option>'
        );
      })
      .join('');
    const allowed = Array.from(sel.options).filter((o) => !o.disabled);
    sel.value = (allowed.find((o) => o.value === wanted) || allowed[0])?.value || '';
    const p = ports[sel.value];
    $('#desc' + id).textContent = p
      ? [portInfo(p), comments[p.id]].filter(Boolean).join(' · ')
      : dev
        ? 'Нет доступных портов'
        : '';
    if (id === 'a' && !manual) paint(getNetwork(p?.vlan)?.color || colors[0]);
  }
  for (const id of ['a', 'b']) {
    const dev = $('#dev' + id),
      sel = $('#' + id);
    const val = id === 'a' ? c?.a || start : c?.b || end;
    dev.value =
      ports[val]?.device ||
      (id === 'a' ? areaDevices[view.flat ? Math.max(view.region, 0) : view.floor][0].id : '');
    refresh(id, val);
    sel.onchange = dev.onchange = () => {
      refresh(id, sel.value);
      if (id === 'a') refresh('b', $('#b').value);
    };
  }
  $('#cancel').onclick = () => modal.close();
  if (c)
    $('#remove').onclick = () =>
      commit(
        cables.filter((w) => w !== c),
        'Кабель удалён',
      );
  $('#edit').onsubmit = (e) => {
    e.preventDefault();
    let a = $('#a').value,
      b = $('#b').value || null;
    const wire = { a, b, label: $('#label').value.trim(), color, sample: false };
    try {
      if (!a || ($('#devb').value && !b)) throw Error('Выберите свободные порты');
      commit(
        c ? cables.map((w) => (w === c ? wire : w)) : [...cables, wire],
        c ? 'Кабель изменён' : 'Кабель добавлен',
      );
      if (!view.wires) $('#wires').click();
    } catch (error) {
      $('.error').textContent = error.message;
    }
  };
}
$('#add').onclick = () => editCable(null, $('#registry').hidden ? undefined : firstFreePort());
$('#files').onclick = () => {
  showModal(
    'Файл схемы',
    '<p>В файле сохраняются подключения, надписи, комментарии и параметры устройств. При импорте подключения и комментарии из файла заменят текущие на сервере для всех пользователей.</p><button class="file" id="save">' +
      icon('download') +
      'Скачать схему JSON</button><button class="file" id="open">' +
      icon('upload') +
      'Загрузить схему RackView</button><input id="file" type="file" accept=".json,application/json" hidden><div class="error" role="alert"></div>',
  );
  $('#save').onclick = () => {
    downloadRack();
    modal.close();
  };
  $('#open').onclick = () => $('#file').click();
  $('#file').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      if (f.size > 4000000) throw Error('Слишком большой файл');
      const data = JSON.parse(await f.text());
      if (data.rackView !== 1) throw Error('Нужен JSON схемы RackView');
      commit(
        data.cables,
        'Схема загружена',
        data.comments === undefined ? comments : validateComments(data.comments),
      );
    } catch (error) {
      $('.error').textContent =
        'Ошибка импорта. ' + (error instanceof SyntaxError ? 'Проверьте формат JSON' : error.message);
    }
    e.target.value = '';
  };
};
$('#help').onclick = () => {
  showModal(
    'О схеме',
    '<p>Адреса и VLAN взяты из экспортов RouterOS. На A1 ether2 и A2 ether1 настроены транки. Физические соединения и номера кабинетов экспорты не подтверждают. Для F1-1 — F5-2 показаны два ряда по 12 портов. Марки и назначения портов не указаны. В 2D нажмите на заголовок группы, чтобы приблизить её. Точная модель TP-Link неизвестна. SW1 и SW3 показаны как D-Link DGS-1210-52 без заданной конфигурации.</p><p>По сводке агрегация перенесена и серверы получили новые адреса. В экспортах A1 и A2 нет интерфейсов bonding. Назначение BOOT для A1 ether16 взято из сводки.</p><p>Кабели и комментарии сохраняются на сервере в SQLite. У всех пользователей общая схема. Изменения в RackView не меняют настройки оборудования.</p><h3>Как переключить кабель</h3><p>Перетащите штекер на свободный порт или нажмите на кабель, чтобы задать оба конца. Для новой перемычки протяните линию между свободными портами. Надпись служит для номера кабинета или названия линии.</p><p>Вращайте шкаф мышью, меняйте масштаб колесом и перемещайте с зажатым Shift. На сенсорном экране используйте два пальца для перемещения и масштаба.</p>' +
      (cables.some((c) => c.sample)
        ? '<button id="samples" class="outline">Убрать примеры кабелей</button>'
        : ''),
  );
  if ($('#samples'))
    $('#samples').onclick = () =>
      commit(
        cables.filter((c) => !c.sample),
        'Примеры убраны',
      );
};
function toggleWide() {
  const wide = document.body.classList.toggle('wide');
  $('#expand').innerHTML = icon(wide ? 'min' : 'max');
  $('#expand').title = wide ? 'Свернуть модель' : 'Развернуть модель';
}
$('#expand').onclick = toggleWide;
function camera() {
  $('#persp').setAttribute('aria-pressed', !view.locked);
  $('#front').setAttribute('aria-pressed', view.locked && !view.flat);
  $('#flat').setAttribute('aria-pressed', view.flat);
  $('#axis').hidden = view.locked;
  $('#rotateHint').hidden = view.locked;
  $('#percent').textContent = Math.round(100 * view.zoom) + '%';
  $('#less').disabled = view.zoom <= 0.45;
  $('#more').disabled = view.zoom >= 5;
  tip.hidden = true;
  view.hover = null;
  draw();
}
function zoom(next, x = 0, y = 0) {
  const z = clamp(next, 0.45, 5);
  view.dx = x + ((view.dx - x) * z) / view.zoom;
  view.dy = y + ((view.dy - y) * z) / view.zoom;
  view.zoom = z;
  camera();
}
const locationMenu = $('#rackLocation');
function locate(area) {
  panel.querySelectorAll('.lit').forEach((el) => el.classList.remove('lit'));
  if (view.flat) view.region = area;
  if (area >= 0) view.floor = area;
  if (selection) select(null);
  view.dx = view.dy = 0;
  view.zoom = 1;
  locationMenu.value = area;
  camera();
}
locationMenu.onchange = () => locate(+locationMenu.value);
function setCamera(mode) {
  view.flat = mode === 'flat';
  view.locked = view.flat || mode === 'front';
  if (view.flat) view.region = -1;
  else if (selection?.device) view.floor = getDevice(selection.device).floor || 0;
  locationMenu.innerHTML = (view.flat ? [-1, ...floors] : floors)
    .map((n) => '<option value="' + n + '">' + areaName(n) + '</option>')
    .join('');
  locationMenu.value = view.flat ? view.region : view.floor;
  canvas.setAttribute(
    'aria-label',
    (view.flat ? 'Схема 2D. ' : view.locked ? 'Вид спереди зафиксирован. ' : 'Вращение стрелками. ') +
      'Масштаб клавишами плюс и минус. Список портов доступен в панели оборудования.',
  );
  Object.assign(view, rack.defaults);
  if (view.locked) view.pitch = view.yaw = 0;
  camera();
}
$('#persp').onclick = () => changeCamera('rack');
$('#front').onclick = () => changeCamera('front');
$('#flat').onclick = () => changeCamera('flat');
$('#fit').onclick = () => setCamera(view.flat ? 'flat' : view.locked ? 'front' : 'rack');
$('#percent').onclick = () => {
  view.dx = view.dy = 0;
  zoom(1);
};
$('#more').onclick = () => zoom(view.zoom * 1.25);
$('#less').onclick = () => zoom(view.zoom / 1.25);
for (let id of ['wires', 'lettering'])
  $('#' + id).onclick = () => {
    view[id] = !view[id];
    $('#' + id).setAttribute('aria-pressed', view[id]);
    $('#lettering').disabled = !view.wires;
    draw();
  };
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(
    view.zoom * Math.exp(clamp(-e.deltaY * 0.0012, -0.25, 0.25)),
    e.offsetX - canvas.clientWidth / 2,
    e.offsetY - canvas.clientHeight / 2,
  );
};
function hover(x, y, obj) {
  view.hover = obj;
  canvas.style.cursor = obj ? 'pointer' : 'grab';
  draw();
  document.querySelectorAll('.lit').forEach((el) => el.classList.remove('lit'));
  if (!obj) {
    tip.hidden = true;
    return;
  }
  const { cable: c, device, port } = obj,
    p = ports[port];
  const d = getDevice(device || p?.device);
  for (const id of rack.focusedDevices(obj))
    panel.querySelector('[data-device="' + id + '"]')?.classList.add('lit');
  if (p)
    for (const n of networks)
      if (inVlan(p, n.id)) panel.querySelector('[data-net="' + n.id + '"]')?.classList.add('lit');
  let body =
    obj.area !== undefined
      ? '<strong>' + areaName(obj.area) + '</strong><span>Нажмите, чтобы приблизить</span>'
      : p
        ? '<strong>' + portTitle(port) + '</strong><span>' + portInfo(p) + '</span>'
        : d
          ? deviceInfo(d)
          : '';
  if (c)
    body +=
      '<strong>' +
      (c.label ? esc(c.label) : 'Без надписи') +
      (c.sample ? ' · Пример' : '') +
      '</strong><span>' +
      route(c) +
      '</span>';
  else if (p) body += '<span>' + (p.pair && attached(p.pair) ? 'Парный порт занят' : 'Свободен') + '</span>';
  if (p && comments[p.id]) body += '<span class="tipNote">' + esc(comments[p.id]) + '</span>';
  tip.innerHTML = body;
  tip.hidden = false;
  // Keep the entire wiring diagram visible while inspecting a device.
  const side = device && panel.getBoundingClientRect();
  const docked = side && side.width > 0 && side.left >= canvas.getBoundingClientRect().right - 1;
  tip.classList.toggle('docked', !!docked);
  if (docked) {
    tip.style.left = side.left + 12 + 'px';
    tip.style.top = Math.max(side.top + 8, side.bottom - tip.offsetHeight - 12) + 'px';
    return;
  }
  tip.style.left =
    clamp(
      x + tip.offsetWidth + 23 > canvas.clientWidth ? x - tip.offsetWidth - 18 : x + 18,
      6,
      canvas.clientWidth - tip.offsetWidth - 6,
    ) + 'px';
  tip.style.top = clamp(y + 14, 6, canvas.clientHeight - tip.offsetHeight - 6) + 'px';
}
let down = null,
  pinch = null;
const pointers = new Map();
function touches() {
  let [[x, y], [u, v]] = [...pointers.values()];
  return { x: (x + u) / 2, y: (y + v) / 2, dist: Math.hypot(u - x, v - y) || 1 };
}
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerdown = (e) => {
  const { offsetX: x, offsetY: y } = e;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [x, y]);
  const pan = e.shiftKey || e.button !== 0;
  down = { x, y, pan, hit: pan ? null : rack.hit(x, y), start: { ...view } };
  view.hover = null;
  tip.hidden = true;
  if (pointers.size >= 2) {
    pinch = touches();
    down = view.drag = null;
  }
};
canvas.onpointermove = (e) => {
  const { offsetX: x, offsetY: y } = e;
  if (modal.open) return;
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [x, y]);
  if (pinch && pointers.size >= 2) {
    let next = touches();
    view.dx += next.x - pinch.x;
    view.dy += next.y - pinch.y;
    zoom(
      (view.zoom * next.dist) / pinch.dist,
      next.x - canvas.clientWidth / 2,
      next.y - canvas.clientHeight / 2,
    );
    pinch = next;
    return;
  }
  if (!down) {
    if (e.pointerType !== 'touch') hover(x, y, rack.hit(x, y));
    return;
  }
  const { start, hit } = down,
    dx = x - down.x,
    dy = y - down.y;
  if (!down.moved && Math.hypot(dx, dy) < 5) return;
  down.moved = true;
  if (hit?.port || hit?.cable) {
    const c = hit.cable;
    let from = hit.port || c.a;
    const area = view.flat ? view.region : view.floor;
    const visible = (id) => area < 0 || inArea(getDevice(ports[id].device), area);
    if (c?.b && !visible(from)) from = c.b;
    if (!hit.port && c.b && [c.a, c.b].every(visible)) {
      const dist = (id) => {
        let p = ports[id],
          a = rack.portPoint(p);
        return Math.hypot(down.x - a[0], down.y - a[1]);
      };
      if (dist(c.b) < dist(c.a)) from = c.b;
    }
    const target = rack.atPort(x, y);
    view.drag = { x, y, from, c, target };
    canvas.style.cursor = target ? 'crosshair' : 'grabbing';
    draw();
  } else {
    canvas.style.cursor = 'grabbing';
    if (down.pan || (view.locked && view.zoom > 1)) {
      view.dx = start.dx + dx;
      view.dy = start.dy + dy;
    } else if (!view.locked) {
      view.yaw = clamp(start.yaw - dx * 0.006, -1.16, 1.16);
      view.pitch = clamp(start.pitch + dy * 0.005, -0.55, 1.05);
    }
    camera();
  }
};
function release(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  const click = down,
    drag = view.drag;
  down = view.drag = null;
  canvas.style.cursor = 'grab';
  draw();
  if (!click || click.pan || e.type === 'pointercancel') return;
  if (!click.moved) {
    activate(click.hit);
    return;
  }
  if (!drag) return;
  const { c, from } = drag,
    to = rack.atPort(e.offsetX, e.offsetY);
  if (!to || to === from) return;
  if (attached(to)) return toast('Порт занят. Выберите свободный порт');
  if (!c) {
    if (ports[from].sfp !== ports[to].sfp) return toast('Выберите разъёмы одного типа');
    if ([from, to].some((id) => ports[id].pair && attached(ports[id].pair)))
      return toast('Парный порт занят');
    return editCable(null, from, to);
  }
  try {
    const moved = { ...c, [from === c.a ? 'a' : 'b']: to, sample: false };
    commit(
      cables.map((w) => (w === c ? moved : w)),
      (c.label ? 'Кабель ' + c.label : 'Кабель') + ' → ' + portTitle(to),
    );
  } catch (error) {
    toast(error.message);
  }
}
canvas.onpointerup = canvas.onpointercancel = release;
canvas.onpointerleave = () => hover(0, 0, null);
document.addEventListener('keydown', (e) => {
  if (modal.open || e.target.matches('input,select,textarea')) return;
  if ((e.ctrlKey || e.metaKey) && ['KeyZ', 'KeyY'].includes(e.code)) {
    e.preventDefault();
    $(e.code === 'KeyY' || e.shiftKey ? '#redo' : '#undo').click();
    return;
  }
  if (e.key === 'Escape') {
    if (down) {
      view.drag = down = null;
      draw();
      return;
    }
    if (document.body.classList.contains('wide')) toggleWide();
    else select(null);
  }
  if (e.target !== canvas) return;
  if (['+', '=', '-'].includes(e.key)) $(e.key === '-' ? '#less' : '#more').click();
  if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    if (view.locked) return;
    view.yaw = clamp(
      view.yaw + (e.key === 'ArrowLeft' ? 0.1 : e.key === 'ArrowRight' ? -0.1 : 0),
      -1.16,
      1.16,
    );
    view.pitch = clamp(
      view.pitch + (e.key === 'ArrowUp' ? -0.1 : e.key === 'ArrowDown' ? 0.1 : 0),
      -0.55,
      1.05,
    );
    camera();
  }
});
renderPanel();
