'use strict';
const initialState = JSON.parse(document.getElementById('initial').textContent);
const { devices, networks, ports } = initialState;
const floors = [0, 1, 2, 3, 4, 5];
const areaName = (n) => (n === -1 ? 'Вся схема' : n === 0 ? 'Основной шкаф' : n + ' этаж');
const inArea = (d, n) => (d.floor || 0) === n;
const areaDevices = floors.map((n) => devices.filter((d) => inArea(d, n)));
const { trunkCaption, inVlan, colors, getNetwork, getDevice, validate, validateComments } =
  networkModel(initialState);
let cables = validate(initialState.cables);
let comments = validateComments(initialState.comments);
const attached = (id) => cables.find((c) => c.a === id || c.b === id);
const portTitle = (id) =>
  id ? ports[id].device + ' · ' + (ports[id].sfp ? '' : 'порт ') + ports[id].name : 'Вне шкафа';
const route = (c) => portTitle(c.a) + ' ↔ ' + portTitle(c.b);

function downloadRack() {
  const blob = new Blob(
    [JSON.stringify({ rackView: 1, cables, comments, devices, networks, ports }, null, 2)],
    { type: 'application/json' },
  );
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'RackView.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

const serverSync = (() => {
  let base = initialState;
  let dirty = false,
    writing = false,
    reading = false,
    conflict = false;
  let timer,
    message = '';
  function status(text, ok = false) {
    const el = $('#saveState');
    el.textContent = text;
    if (ok) el.insertAdjacentHTML('afterbegin', icon('check'));
  }
  function alertUser(text = '') {
    $('#syncAlert span').textContent = text;
    $('#syncAlert').hidden = !text;
    $('#recover').hidden = !conflict;
  }
  function saved() {
    alertUser();
    status('Сохранено на сервере', true);
  }
  function changed(notice, delay = 0) {
    message = notice;
    dirty = true;
    if (conflict) return;
    status('Сохранение…');
    clearTimeout(timer);
    if (delay) timer = setTimeout(flush, delay);
    else flush();
  }
  function forgetHistory() {
    historyBack.length = historyNext.length = 0;
    lastEdit = null;
    $('#undo').disabled = $('#redo').disabled = true;
  }
  function editing() {
    return modal.open || down || view.drag || document.activeElement?.matches('[data-note], .search input');
  }
  // Rebase independent comment edits. A cable change is validated as a complete
  // wiring diagram because several cables can claim the same physical socket.
  function rebase(remote) {
    const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const wireEdit = !equal(cables, base.cables);
    const otherWires = !equal(remote.cables, base.cables);
    if (wireEdit && otherWires && !equal(cables, remote.cables)) return false;
    const merged = { ...remote.comments };
    for (const id of Object.keys(ports)) {
      const before = base.comments[id],
        local = comments[id],
        other = remote.comments[id];
      if (before === local) continue;
      if (other !== before && other !== local) return false;
      if (local === undefined) delete merged[id];
      else merged[id] = local;
    }
    if (!wireEdit && otherWires && (modal.open || down || view.drag)) return false;
    base = remote;
    forgetHistory();
    if (otherWires && !wireEdit) {
      cables = remote.cables;
      rack.resetTextures();
    }
    comments = merged;
    refresh();
    return true;
  }
  function refresh() {
    if (editing()) {
      setTimeout(refresh, 400);
      return;
    }
    displayState(snapshot());
  }
  async function flush() {
    if (!dirty || writing || conflict) return;
    clearTimeout(timer);
    writing = true;
    const pending = snapshot();
    let retry = false;
    try {
      const body = JSON.stringify({ revision: base.revision, ...pending });
      const res = await fetch('/api/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: new Blob([body]).size < 60000,
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 409) {
        if (!rebase(await res.json())) {
          conflict = true;
          status('Конфликт изменений');
          alertUser('Эту схему уже изменили. Ваши правки не записаны поверх чужих.');
        }
        return;
      }
      if (!res.ok) throw Error('Ошибка записи');
      base = await res.json();
      dirty = pending.cables !== cables || pending.comments !== comments;
      if (!dirty) {
        saved();
        if (message) toast(message);
        message = '';
      }
    } catch {
      retry = true;
      status('Не сохранено');
      alertUser('Нет подтверждения от сервера. Не закрывайте страницу. Повторяем сохранение.');
    } finally {
      writing = false;
      if (dirty && !conflict) {
        clearTimeout(timer);
        timer = setTimeout(flush, retry ? 3000 : 0);
      }
    }
  }
  async function poll() {
    if (dirty || reading || document.hidden || editing()) return;
    const previous = base;
    reading = true;
    try {
      const res = await fetch('/api/state?since=' + previous.revision, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw Error('Ошибка чтения');
      const remote = res.status === 204 ? null : await res.json();
      if (dirty || editing() || base !== previous) return;
      if (remote) {
        base = remote;
        forgetHistory();
        displayState(remote);
      }
      if (!$('#syncAlert').hidden || remote) saved();
    } catch {
      if (!dirty) {
        status('Нет связи');
        alertUser('Сервер недоступен. Проверяем соединение.');
      }
    } finally {
      reading = false;
    }
  }
  function start() {
    $('#recover').onclick = () => {
      downloadRack();
      dirty = false;
      location.reload();
    };
    window.addEventListener('beforeunload', (e) => {
      if (!dirty) return;
      flush();
      e.preventDefault();
      e.returnValue = true;
    });
    document.addEventListener('visibilitychange', () => (document.hidden ? flush() : poll()));
    window.addEventListener('online', () => (dirty ? flush() : poll()));
    setInterval(poll, 2500);
  }
  return { start, changed, flush };
})();
