'use strict';
// Same port and cable rules on the server and in the browser.
function networkModel({ devices, networks, ports }) {
  const trunkCaption = '11–15, 20, 99';
  function inVlan(p, id) {
    return !!p && (p.vlan === id || p.tagged.includes(id));
  }
  const colors = [...networks.map((n) => n.color), '#596575', '#ee721a', '#e3e5e9'];
  const getNetwork = (id) => networks.find((n) => n.id === id);
  const getDevice = (id) => devices.find((d) => d.id === id);
  function validate(list) {
    if (!Array.isArray(list)) throw Error('Нужен файл схемы RackView в формате JSON');
    const used = new Set();
    return list.map(({ a, b, label = '', color, sample }) => {
      if (
        !Object.hasOwn(ports, a) ||
        typeof a !== 'string' ||
        (b !== null && (typeof b !== 'string' || !Object.hasOwn(ports, b)))
      )
        throw Error('Неизвестный порт');
      if (a === b || used.has(a) || used.has(b) || used.has(ports[a].pair) || (b && used.has(ports[b].pair)))
        throw Error('Порт уже занят');
      if (b && ports[a].sfp !== ports[b].sfp) throw Error('Выберите два порта одного типа');
      if (!colors.includes(color) || typeof label !== 'string' || label.length > 16)
        throw Error('Проверьте цвет и надпись');
      used.add(a);
      if (b) used.add(b);
      return { a, b, label: label.trim(), color, sample: sample === true };
    });
  }
  function validateComments(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Неверный формат комментариев');
    const result = {};
    for (const [id, text] of Object.entries(data)) {
      if (!Object.hasOwn(ports, id) || typeof text !== 'string' || text.length > 1000)
        throw Error('Проверьте комментарий к порту ' + id);
      if (text.trim()) result[id] = text;
    }
    return result;
  }

  return { trunkCaption, inVlan, colors, getNetwork, getDevice, validate, validateComments };
}
if (typeof module !== 'undefined') module.exports = networkModel;
