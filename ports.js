'use strict';
const registry = $('#registry');
const deviceStrip = $('#deviceStrip');
const fields = [$('#query'), $('#vlanFilter'), $('#stateFilter')];
const portRows = $('#portRows');
let selectedDevice = 'A2';
let tableFloor = 0;
let cameraMode = 'rack';
let lastEdit = null;
const allPorts = Object.values(ports);

const floorTabs = $('#floorTabs');
floorTabs.innerHTML = floors
  .map(
    (n) =>
      '<button data-floor="' +
      n +
      '">' +
      (n ? dot(colors[n - 1]) : icon('front')) +
      areaName(n) +
      '</button>',
  )
  .join('');
function showDeviceStrip() {
  deviceStrip.classList.toggle('pair', !!tableFloor);
  deviceStrip.innerHTML =
    '<button data-device="all" title="Порты всех устройств">' +
    icon('table') +
    'Все</button>' +
    (tableFloor ? '<button data-device="pair" title="Все порты этажа">Оба</button>' : '') +
    areaDevices[tableFloor]
      .map(
        (d) =>
          '<button data-device="' +
          d.id +
          '">' +
          thumb(d) +
          '<span><b data-id="' +
          d.id +
          '">' +
          d.id +
          ' · ' +
          d.type +
          '</b><small>' +
          model(d) +
          '</small></span></button>',
      )
      .join('');
}
floorTabs.onclick = (e) => {
  const btn = e.target.closest('[data-floor]');
  if (!btn) return;
  tableFloor = Number(btn.dataset.floor);
  selectedDevice = tableFloor ? 'pair' : 'A2';
  resetFilters();
};
$('#vlanFilter').insertAdjacentHTML(
  'beforeend',
  networks.map((n) => '<option value="' + n.id + '">VLAN ' + n.id + ' · ' + n.name + '</option>').join(''),
);

function firstFreePort() {
  const available = (p) => !attached(p.id) && !(p.pair && attached(p.pair));
  return (
    currentRows().find(available)?.id || allPorts.find((p) => p.device === selectedDevice && available(p))?.id
  );
}
function currentRows() {
  const [query, vlan, state] = fields.map((el) => el.value.toLowerCase().trim());
  return allPorts.filter((p) => {
    if (
      selectedDevice === 'pair'
        ? !inArea(getDevice(p.device), tableFloor)
        : selectedDevice !== 'all' && selectedDevice !== p.device
    )
      return false;
    if (vlan && !inVlan(p, Number(vlan))) return false;
    const c = attached(p.id);
    if (
      (state === 'busy' && !c) ||
      (state === 'free' && (c || (p.pair && attached(p.pair)))) ||
      (state === 'note' && !comments[p.id])
    )
      return false;
    const raw = [
      p.id,
      portTitle(p.id),
      p.sfp ? p.name : 'ether' + p.name,
      portInfo(p),
      ...p.tagged.map((id) => 'VLAN ' + id + ' ' + getNetwork(id)[p.device]),
      comments[p.id],
      c?.label,
      c && route(c),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return !query || raw.includes(query);
  });
}
function connection(p) {
  const c = attached(p.id);
  if (!c && p.pair && attached(p.pair))
    return '<span class="blocked">Занят ' + ports[p.pair].name + '</span>';
  let contents;
  if (c) {
    const other = c.a === p.id ? c.b : c.a;
    contents =
      dot(c.color) +
      '<span>' +
      esc(c.label || portTitle(other)) +
      '<small>' +
      [c.label ? portTitle(other) : '', c.sample ? 'Пример' : ''].filter(Boolean).join(' · ') +
      '</small></span>';
  } else contents = icon('plus') + 'Подключить';
  return (
    '<button class="patch ' +
    (c ? 'connected' : '') +
    '" data-patch="' +
    p.id +
    '" title="' +
    (c ? route(c) : 'Подключить к ' + portTitle(p.id)) +
    '">' +
    contents +
    '</button>'
  );
}
function tableRow(p) {
  const network = getNetwork(p.vlan);
  const title = portTitle(p.id);
  const id = p.sfp ? p.name : getDevice(p.device).ip ? 'ether' + p.name : 'Порт ' + p.name;
  const note = comments[p.id] || '';
  return (
    '<tr><th scope="row"><span class="portName">' +
    icon('jack') +
    (!getDevice(selectedDevice) ? p.device + ' / ' : '') +
    id +
    '</span></th><td>' +
    (p.tagged.length
      ? '<span class="chip" style="--color:#4671d7">Tagged</span><small>' + trunkCaption + '</small>'
      : network
        ? '<span class="chip" style="--color:' +
          network.color +
          '">' +
          dot(network.color) +
          'VLAN ' +
          network.id +
          '</span>'
        : '<span class="dash">—</span>') +
    '</td><td class="assignment">' +
    p.role +
    (p.vlan ? ' · PVID ' + p.pvid : '') +
    (p.info ? '<small>' + p.info + '</small>' : '') +
    '</td><td>' +
    connection(p) +
    '</td><td><label class="note">' +
    icon('pencil') +
    '<textarea rows="1" maxlength="1000" data-note="' +
    p.id +
    '" placeholder="Добавить комментарий" aria-label="Комментарий · ' +
    title +
    '">' +
    esc(note) +
    '</textarea></label></td></tr>'
  );
}
function growNote(field) {
  field.style.height = 'auto';
  field.style.height = Math.min(152, field.scrollHeight + 2) + 'px';
}
function renderTable(reset = false) {
  if (registry.hidden) return;
  const device = getDevice(selectedDevice);
  if (device) tableFloor = device.floor || 0;
  if (deviceStrip.dataset.floor !== String(tableFloor)) {
    showDeviceStrip();
    deviceStrip.dataset.floor = tableFloor;
  }
  for (const btn of floorTabs.children)
    btn.setAttribute('aria-pressed', Number(btn.dataset.floor) === tableFloor && selectedDevice !== 'all');
  const rows = currentRows();
  deviceStrip
    .querySelectorAll('button')
    .forEach((el) => el.setAttribute('aria-pressed', el.dataset.device === selectedDevice));
  $('#portTitle').innerHTML =
    (selectedDevice === 'all'
      ? 'Все порты'
      : selectedDevice === 'pair'
        ? areaName(tableFloor)
        : 'Порты ' + selectedDevice) +
    ' <span class="count">' +
    rows.length +
    '</span>' +
    (device ? '<small>' + model(device) + '</small>' : '');
  if (device?.version) {
    $('#portTitle').insertAdjacentHTML(
      'beforeend',
      '<button id="routerInfo" title="Параметры RouterOS" aria-label="Параметры RouterOS">' +
        icon('info') +
        '<span>RouterOS</span></button>',
    );
    $('#routerInfo').onclick = () => showModal(device.id + ' · ' + device.model, routerInfo(device));
  }
  portRows.innerHTML = rows.map(tableRow).join('');
  $('#empty').hidden = !!rows.length;
  if (reset) $('#tableScroll').scrollTop = 0;
  portRows.querySelectorAll('textarea').forEach((field) => {
    if (field.value) growNote(field);
  });
}
function resetFilters() {
  fields.forEach((el) => (el.value = ''));
  $('#tableScroll').scrollTop = 0;
  renderTable(true);
}
$('#clearFilters').onclick = resetFilters;
fields.forEach((el) => (el.oninput = () => renderTable(true)));
deviceStrip.onclick = (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  selectedDevice = button.dataset.device;
  resetFilters();
  button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
};
portRows.onclick = (e) => {
  const btn = e.target.closest('[data-patch]');
  if (btn) activate({ port: btn.dataset.patch, cable: attached(btn.dataset.patch) });
};
portRows.oninput = (e) => {
  const field = e.target;
  const id = field.dataset.note;
  if (!id) return;
  if (lastEdit !== field) remember();
  lastEdit = field;
  comments = { ...comments };
  if (field.value.trim()) comments[id] = field.value;
  else delete comments[id];
  growNote(field);
  serverSync.changed('', 250);
};
portRows.addEventListener('focusout', () => {
  lastEdit = null;
  serverSync.flush();
});
portRows.onkeydown = (e) => {
  if (e.target.dataset.note && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    e.target.blur();
  }
};
new ResizeObserver(() => {
  if (!registry.hidden)
    portRows.querySelectorAll('textarea').forEach((field) => {
      if (field.value) growNote(field);
    });
}).observe($('#tableScroll'));

function changeCamera(next) {
  cameraMode = next;
  $('#rackLink').href = '#' + next;
  history.replaceState(null, '', '#' + next);
  setCamera(next);
}
function showPage() {
  const page = location.hash.slice(1);
  const showRack = ['rack', 'front', 'flat'].includes(page);
  if (document.activeElement?.matches('[data-note]')) document.activeElement.blur();
  if (!showRack && document.body.classList.contains('wide')) toggleWide();
  $('#cabinet').hidden = !showRack;
  registry.hidden = showRack;
  $('#guide').hidden = !showRack;
  $('#rackLink').setAttribute('aria-current', showRack ? 'page' : 'false');
  $('#tableLink').setAttribute('aria-current', showRack ? 'false' : 'page');
  $('#toast').hidden = true;
  document.title = showRack ? 'RackView — Коммутационный шкаф' : 'RackView — Порты';
  if (showRack) {
    if (cameraMode !== page || view.locked === undefined) setCamera(page);
    cameraMode = page;
    $('#rackLink').href = '#' + page;
    renderPanel();
    camera();
  } else renderTable();
}
window.addEventListener('hashchange', showPage);
showPage();
serverSync.start();
$('#startup').remove();
