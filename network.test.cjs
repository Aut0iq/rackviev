const assert = require('node:assert/strict');
const test = require('node:test');
const { devices, cables, ports, networks } = require('./data/initial.json');
const { validate, validateComments, inVlan } = require('./network.js')({ devices, ports, networks });
const cable = (a, b = null) => ({ ...cables[0], a, b });
test('Comments round-trip separately for each connector, including paired sockets', () => {
  const notes = Object.fromEntries(Object.keys(ports).map((id) => [id, 'Запись для ' + id]));
  const loaded = validateComments(JSON.parse(JSON.stringify(notes)));
  assert.deepEqual({ ...loaded }, notes);
  assert.throws(() => validateComments({ 'A2:99': 'Invalid' }));
  assert.throws(() => validateComments({ 'A1:1': 42 }));
  assert.deepEqual({ ...validateComments({ 'SW1:S1': ' ' }) }, {});
});
test('Rack order, physical connectors and migrated connections', () => {
  assert.equal(devices.map((d) => d.id).join('/'), 'SW1/SW2/SW3/A2/A1');
  assert.equal(Object.keys(ports).length, 180);
  assert.equal(validate(cables).length, 7);
  assert.equal(
    cables.every((c) => !c.sample),
    true,
  );
});
test('SW2 has twelve paired columns with odd ports on top', () => {
  const sw = Object.values(ports).filter((p) => p.device === 'SW2');
  assert.equal(sw.length, 24);
  assert.equal(new Set(sw.map((p) => p.y)).size, 2);
  assert.equal(new Set(sw.map((p) => p.x)).size, 12);
  for (let n = 1; n <= 23; n += 2) {
    const top = ports['SW2:' + n],
      bottom = ports['SW2:' + (n + 1)];
    assert.equal(top.x, bottom.x);
    assert.ok(top.y < bottom.y);
  }
});
test('A2 numbers RJ-45 ports left to right with even numbers above odd numbers', () => {
  const a2 = devices.find((d) => d.id === 'A2');
  let lastX = -Infinity;
  for (let n = 2; n <= a2.count; n += 2) {
    const top = ports['A2:' + n];
    const bottom = ports['A2:' + (n - 1)];
    assert.ok(top.x > lastX);
    assert.equal(top.x, bottom.x);
    assert.ok(top.y < a2.y && bottom.y > a2.y);
    lastX = top.x;
  }
});
test('Management, floors, LAN and reserved ports', () => {
  assert.equal(ports['A1:1'].role, 'WAN');
  assert.match(ports['A1:2'].info, /11\.5\.0\.1\/24/);
  assert.match(ports['A2:1'].info, /11\.5\.0\.2\/24/);
  for (const id of ['A1:2', 'A2:1']) {
    assert.deepEqual([...ports[id].tagged], [11, 12, 13, 14, 15, 20, 99]);
    assert.equal(ports[id].pvid, null);
    for (const n of networks) assert.ok(inVlan(ports[id], n.id));
    assert.ok(!inVlan(ports[id], 50));
  }
  assert.equal(ports['A1:16'].role, 'BOOT');
  for (let i = 3; i < 16; i++) assert.equal(ports['A1:' + i].role, 'Не настроен');
  [null, 11, 12, 13, 15, null, null, null, ...Array(8).fill(14), ...Array(8).fill(20)].forEach((v, i) => {
    const p = ports['A2:' + (i + 1)];
    assert.equal(p.vlan, v);
    if (v >= 11 && v <= 15) assert.equal(p.info, '192.168.' + (v - 10) + '.0/24');
    assert.equal(p.pvid, v);
    if (v === 20) assert.equal(p.info, '172.16.0.0/16 · 100 Мбит/с');
  });
  for (const n of [1, 2]) assert.equal(ports['A2:S' + n].bridge, 'bridge');
  assert.equal(Object.values(ports).filter((p) => inVlan(p, 20)).length, 10);
  assert.equal(Object.values(ports).filter((p) => inVlan(p, 99)).length, 2);
});
test('RJ-45 and SFP in the same D-Link combo cannot be used together', () => {
  for (let dev of ['SW1', 'SW3'])
    for (let i = 1; i <= 4; i++) {
      const sfp = dev + ':S' + i,
        rj = dev + ':' + (48 + i);
      assert.equal(ports[sfp].pair, rj);
      assert.throws(() => validate([cable(rj), cable(sfp)]));
      assert.throws(() => validate([cable(sfp), cable('SW2:2', rj)]));
      assert.doesNotThrow(() => validate([cable(sfp, 'A2:S1')]));
    }
});
test('Reject incompatible, duplicate and malformed endpoints', () => {
  assert.throws(() => validate([cable('A1:1', 'A1:1')]));
  assert.throws(() => validate([cable('A2:4', 'A1:S1')]));
  assert.throws(() => validate([cable('SW2:25')]));
  assert.throws(() => validate([cable('A1:3', 'A2:1'), cable('A2:1')]));
  assert.throws(() => validate([cable('__proto__')]));
  assert.throws(() => validate([{ ...cable('SW2:1'), label: 42 }]));
  assert.throws(() => validate([{ ...cable('SW2:1'), label: 'x'.repeat(17) }]));
});
test('Unlabelled cables survive saving and loading', () => {
  for (const label of ['', '  ', undefined]) {
    const saved = JSON.stringify([{ ...cable('SW2:1'), label }]);
    const [wire] = validate(JSON.parse(saved));
    assert.equal(wire.label, '');
    assert.equal(wire.a, 'SW2:1');
  }
});
