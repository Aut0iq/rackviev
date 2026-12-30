'use strict';
const { DatabaseSync } = require('node:sqlite');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const networkModel = require('./network.js');

// Version 1 installations already have their own cables and comments. Extend
// the inventory in place without reimporting the original wiring diagram.
function addFloorSwitches(db) {
  const device = db.prepare('INSERT INTO devices VALUES (?, ?)');
  const port = db.prepare('INSERT INTO ports VALUES (?, ?, ?)');
  for (let floor = 1; floor <= 5; floor++) {
    for (const unit of [1, 2]) {
      const id = 'F' + floor + '-' + unit;
      const y = unit === 1 ? -35 : 35;
      const d = { id, floor, unit, y, count: 24, type: 'Коммутатор', model: 'Модель не указана' };
      device.run(id, JSON.stringify(d));
      for (let n = 1; n <= 24; n++) {
        const col = Math.floor((n - 1) / 2);
        const p = {
          id: id + ':' + n,
          name: String(n),
          device: id,
          pair: null,
          sfp: false,
          x: -54 + col * 19 + Math.floor(col / 4) * 10,
          y: y + (n % 2 ? -9 : 9),
          vlan: null,
          tagged: [],
          pvid: null,
          bridge: null,
          role: floor + ' этаж',
          info: '',
        };
        port.run(p.id, id, JSON.stringify(p));
      }
    }
  }
  db.exec('PRAGMA user_version=2');
}

function openRack(filename) {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function putRows(cables, comments) {
    db.exec('DELETE FROM cables; DELETE FROM comments');
    const cable = db.prepare('INSERT INTO cables VALUES (?, ?, ?, ?, ?, ?)');
    cables.forEach(({ a, b, label, color, sample }, i) => cable.run(i, a, b, label, color, +sample));
    const note = db.prepare('INSERT INTO comments VALUES (?, ?)');
    for (const [id, text] of Object.entries(comments)) note.run(id, text);
  }
  transaction(() => {
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (version === 2) return;
    if (version === 1) return addFloorSwitches(db);
    if (version !== 0) throw Error('Неизвестная версия базы RackView');
    const seed = require('./data/initial.json');
    const model = networkModel(seed);
    db.exec(`
      CREATE TABLE rack (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL);
      INSERT INTO rack VALUES (1,1);
      CREATE TABLE devices (id TEXT PRIMARY KEY, config TEXT NOT NULL);
      CREATE TABLE networks (id INTEGER PRIMARY KEY, config TEXT NOT NULL);
      CREATE TABLE ports (id TEXT PRIMARY KEY, device TEXT NOT NULL REFERENCES devices(id), config TEXT NOT NULL);
      CREATE TABLE cables (position INTEGER PRIMARY KEY, a TEXT NOT NULL REFERENCES ports(id),
        b TEXT REFERENCES ports(id), label TEXT NOT NULL, color TEXT NOT NULL, sample INTEGER NOT NULL);
      CREATE TABLE comments (port TEXT PRIMARY KEY REFERENCES ports(id), body TEXT NOT NULL);
      PRAGMA user_version=1;
    `);
    const device = db.prepare('INSERT INTO devices VALUES (?, ?)');
    const network = db.prepare('INSERT INTO networks VALUES (?, ?)');
    const port = db.prepare('INSERT INTO ports VALUES (?, ?, ?)');
    for (const d of seed.devices) device.run(d.id, JSON.stringify(d));
    for (const n of seed.networks) network.run(n.id, JSON.stringify(n));
    for (const p of Object.values(seed.ports)) port.run(p.id, p.device, JSON.stringify(p));
    putRows(model.validate(seed.cables), model.validateComments(seed.comments));
    addFloorSwitches(db);
  });
  const configs = (table) =>
    db
      .prepare('SELECT config FROM ' + table + ' ORDER BY rowid')
      .all()
      .map((row) => JSON.parse(row.config));
  const inventory = {
    devices: configs('devices'),
    networks: configs('networks'),
    ports: Object.fromEntries(configs('ports').map((p) => [p.id, p])),
  };
  const model = networkModel(inventory);
  const version = db.prepare('SELECT revision FROM rack WHERE id=1');
  const rows = db.prepare('SELECT a,b,label,color,sample FROM cables ORDER BY position');
  const notes = db.prepare('SELECT port,body FROM comments ORDER BY port');
  const read = () => ({
    revision: version.get().revision,
    cables: rows.all().map((c) => ({ ...c, sample: !!c.sample })),
    comments: Object.fromEntries(notes.all().map((r) => [r.port, r.body])),
  });
  function write(input) {
    let cables, comments;
    try {
      if (!Number.isSafeInteger(input.revision)) throw Error('Нет версии схемы');
      cables = model.validate(input.cables);
      comments = model.validateComments(input.comments);
    } catch (error) {
      return [400, { error: error instanceof TypeError ? 'Неверный формат схемы' : error.message }];
    }
    return transaction(() => {
      if (version.get().revision !== input.revision) return [409, read()];
      putRows(cables, comments);
      db.exec('UPDATE rack SET revision=revision+1 WHERE id=1');
      return [200, read()];
    });
  }
  return { inventory, read, write, close: () => db.close() };
}

// Only serve the public client. Neither the database nor backups are static assets.
const files = [
  'app.css',
  'ports.css',
  'logo.svg',
  'network.js',
  'sync.js',
  'app.js',
  'rack.js',
  'ports.js',
  'fonts/inter-cyrillic-wght-normal.woff2',
  'fonts/inter-latin-wght-normal.woff2',
  'fonts/LICENSE',
];
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
function createServer(filename, host = '127.0.0.1') {
  const rack = openRack(filename);
  const server = http.createServer(async (req, res) => {
    function send(code, body, type = 'application/json') {
      res.writeHead(code, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      });
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
    }
    try {
      const authority = req.headers.host;
      const local = host === '127.0.0.1' || host === 'localhost';
      if (
        !authority ||
        (local && !/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(authority)) ||
        (req.headers.origin && req.headers.origin !== 'http://' + authority)
      ) {
        return send(403, { error: 'Недопустимый источник' });
      }
      const url = new URL(req.url, 'http://localhost');
      const file = url.pathname.slice(1);
      if (file === 'api/state' && req.method === 'PUT') {
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') return send(415, {});
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > 4000000) return send(413, {});
          chunks.push(chunk);
        }
        let input;
        try {
          input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          return send(400, { error: 'Ошибка JSON' });
        }
        return send(...rack.write(input));
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, {});
      if (file === 'api/state') {
        const state = rack.read();
        if (url.searchParams.get('since') === String(state.revision)) return send(204);
        return send(200, state);
      }
      if (file === '' || file === 'index.html') {
        const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
        const snapshot = JSON.stringify({ ...rack.inventory, ...rack.read() }).replaceAll('<', '\\u003c');
        return send(
          200,
          html.replace('<!--RACK_DATA-->', () => snapshot),
          'text/html; charset=utf-8',
        );
      }
      if (!files.includes(file)) return send(404, {});
      send(200, fs.readFileSync(path.join(__dirname, file)), types[path.extname(file)] || 'text/plain');
    } catch (error) {
      console.error(error);
      send(500, { error: 'Ошибка сервера RackView' });
    }
  });
  server.once('close', rack.close);
  return server;
}
module.exports = { createServer, openRack };
if (require.main === module) {
  const host = process.env.RACK_HOST || '127.0.0.1';
  const port = Number(process.env.RACK_PORT || 5173);
  const filename = process.env.RACK_DB || path.join(__dirname, 'data', 'rackview.sqlite');
  const server = createServer(filename, host);
  server.listen(port, host, () =>
    console.log('RackView  http://' + host + ':' + port + '/   SQLite  ' + filename),
  );
}
