'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { createServer, openRack } = require('./server.cjs');
const seed = require('./data/initial.json');

test('SQLite imports once and keeps changed wiring and comments after restart', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rackview-'));
  const db = path.join(dir, 'test.sqlite');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const first = openRack(db);
  const original = first.read();
  assert.deepEqual(original.cables, seed.cables);
  assert.deepEqual(original.comments, seed.comments);
  assert.deepEqual(first.inventory.networks, seed.networks);
  assert.deepEqual(
    first.inventory.devices.filter((d) => !d.floor),
    seed.devices,
  );
  for (const p of Object.values(seed.ports)) assert.deepEqual(first.inventory.ports[p.id], p);
  assert.equal(first.inventory.devices.length, 15);
  assert.equal(Object.keys(first.inventory.ports).length, 420);
  const modified = {
    ...original,
    comments: { 'SW2:2': 'Кабинет 205\nТелефон' },
    cables: [...original.cables, { a: 'SW2:2', b: 'SW3:4', color: '#3178ff', label: '205', sample: false }],
  };
  assert.equal(first.write(modified)[0], 200);
  first.close();
  const second = openRack(db);
  try {
    assert.deepEqual(second.read(), { ...modified, revision: original.revision + 1 });
    assert.equal(second.write({ ...second.read(), cables: [], comments: {} })[0], 200);
  } finally {
    second.close();
  }
  const empty = openRack(db);
  assert.deepEqual(empty.read().cables, []);
  assert.deepEqual(empty.read().comments, {});
  empty.close();
});

test('v1 upgrade preserves custom cable rows, comments and revision, even on repeated startup', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rackview-upgrade-'));
  const file = path.join(dir, 'old.sqlite');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { DatabaseSync } = require('node:sqlite');
  openRack(file).close();
  const old = new DatabaseSync(file);
  old.exec(`
    DELETE FROM ports WHERE device LIKE 'F%';
    DELETE FROM devices WHERE id LIKE 'F%';
    PRAGMA user_version=1;
    UPDATE rack SET revision=81;
    DELETE FROM cables WHERE position=0;
    INSERT INTO cables VALUES(42,'SW2:2','A1:13','Каб. 203','#596575',1);
    INSERT INTO comments VALUES('SW2:2','Линия с этажа');
  `);
  const snapshot = (db) =>
    ['cables ORDER BY position', 'comments ORDER BY port', 'rack ORDER BY id'].map((table) =>
      db.prepare('SELECT * FROM ' + table).all(),
    );
  const original = snapshot(old);
  old.close();
  for (let i = 0; i < 2; i++) {
    const rack = openRack(file);
    try {
      for (let n = 1; n <= 5; n++) {
        const pair = rack.inventory.devices.filter((d) => d.floor === n);
        assert.equal(pair.length, 2);
        for (const d of pair) {
          const rows = Object.values(rack.inventory.ports).filter((p) => p.device === d.id);
          assert.equal(rows.length, 24);
          assert.equal(new Set(rows.map((p) => p.y)).size, 2);
        }
      }
    } finally {
      rack.close();
    }
    const check = new DatabaseSync(file, { readOnly: true });
    assert.deepEqual(snapshot(check), original);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
    check.close();
  }
  const rack = openRack(file);
  const state = rack.read();
  state.cables.push({ a: 'F5-2:24', b: 'F1-1:1', label: '', color: '#596575', sample: false });
  state.comments['F5-2:24'] = 'Кабинет 512';
  assert.equal(rack.write(state)[0], 200);
  rack.close();
  const again = openRack(file);
  assert.deepEqual(again.read(), { ...state, revision: 82 });
  again.close();
});

test('HTTP validates writes, rejects stale revisions and does not publish private files', async (t) => {
  const server = createServer(':memory:');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const root = 'http://127.0.0.1:' + server.address().port;
  const state = root + '/api/state';
  const put = (data, origin = root) =>
    fetch(state, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', origin },
      body: JSON.stringify(data),
    });
  const before = await (await fetch(state)).json();
  assert.equal((await fetch(state + '?since=' + before.revision)).status, 204);
  for (const name of ['data/rackview.sqlite', 'data/initial.json', 'server.cjs', 'start.cmd']) {
    assert.equal((await fetch(root + '/' + name)).status, 404);
  }
  assert.equal((await put(before, 'http://other.invalid')).status, 403);
  assert.equal((await put({ ...before, comments: { 'A1:99': 'Oops' } })).status, 400);
  assert.equal((await put({ ...before, cables: [...before.cables, before.cables[0]] })).status, 400);
  const note = '</script><b>$&</b> тест';
  const a = { ...before, comments: { 'A1:2': note } };
  const res = await put(a);
  assert.equal(res.status, 200);
  const after = await res.json();
  const stale = await put(before);
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), after);
  assert.deepEqual(await (await fetch(state)).json(), after);
  const html = await (await fetch(root)).text();
  assert.ok(!html.includes(note));
  const initial = JSON.parse(html.match(/<script id="initial" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.equal(initial.comments['A1:2'], note);
  for (const [, file] of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
    assert.equal((await fetch(root + '/' + file)).status, 200, file);
  }
});
