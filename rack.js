'use strict';
// Orthographic camera, in cabinet coordinates. Z points out of the front panel.
const rack = (() => {
  const canvas = document.querySelector('#scene'),
    ctx = canvas.getContext('2d');
  const defaults = { yaw: 0.31, pitch: 0.208, zoom: 1, dx: 0, dy: 0 };
  const view = {
    ...defaults,
    floor: 0,
    region: -1,
    lettering: true,
    wires: true,
    active: null,
    hover: null,
    drag: null,
  };
  const clamp = (v, l, h) => Math.max(l, Math.min(v, h));
  const { sin, cos, hypot } = Math;
  let scale = 1,
    W,
    H,
    center,
    frame,
    front,
    hitLines = [],
    hitPlugs = [];
  const surfaces = new Map();
  function texture(name, w, h, paint, ratio = 3) {
    if (surfaces.has(name)) return surfaces.get(name);
    let s = document.createElement('canvas');
    s.width = w * ratio;
    s.height = h * ratio;
    const c = s.getContext('2d');
    c.scale(ratio, ratio);
    paint(c);
    surfaces.set(name, s);
    return s;
  }
  function rect(c, x, y, w, h, fill, r = 0) {
    c.fillStyle = fill;
    if (r) {
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      c.fill();
    } else c.fillRect(x, y, w, h);
  }
  function grad(c, x, y, w, h, ...cols) {
    let g = c.createLinearGradient(x, y, x + w, y + h);
    cols.forEach((v, i) => g.addColorStop(i / (cols.length - 1), v));
    return g;
  }
  function label(c, str, x, y, s, col = '#eee', weight = 600, align = 'center', style = '') {
    c.fillStyle = col;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.font = style + ' ' + weight + ' ' + s + 'px Arial';
    c.fillText(str, x, y);
  }
  function disc(c, x, y, r, color) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  }
  function screw(c, x, y, r = 3.65) {
    c.save();
    c.translate(x, y);
    disc(c, 0, 0.4, r + 1.1, '#ffffff27');
    disc(c, 0, 0, r + 0.9, '#070a0d');
    disc(c, 0, 0, r, grad(c, -r * 0.45, -r, r * 0.7, r * 2, '#ced4db', '#707983', '#232932', '#646a72'));
    c.rotate(x * y);
    rect(c, -r * 0.66, -0.48, r * 1.32, 0.96, '#13161a');
    rect(c, -0.48, -r * 0.66, 0.96, r * 1.32, '#13161a');
    c.restore();
  }
  function light(c, x, y, on, r = 1.1) {
    disc(c, x, y, r + 0.4, '#0e1919');
    if (on) {
      c.save();
      c.shadowBlur = 4 * r;
      c.shadowColor = '#65ff2b';
      disc(c, x, y, r, '#99ff48');
      c.restore();
    }
  }
  function grain(c, w, h) {
    let seed = 4;
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < w * h * 0.48; i++)
      rect(c, rand() * w, rand() * h, 0.65, 0.55, rand() > 0.5 ? '#ffffff0d' : '#00000012');
  }
  function top(c) {
    rect(c, 0, 0, 600, 230, grad(c, 45, 0, 290, 245, '#646c76', '#484f5a', '#363c46'));
    for (let x of [30, 423]) {
      for (let j = 0; j < 16; j++)
        for (let i = 0; i < 30; i++) {
          let xx = x + i * 4.85 + (j % 2) * 2.4,
            yy = 60 + j * 6.8;
          rect(c, xx, yy + 1, 3.55, 5, '#737982', 1.5);
          rect(c, xx, yy, 3.55, 5, '#141920', 1.4);
        }
    }
    for (let x of [14, 586]) for (let y of [16, 214]) screw(c, x, y);
    rect(c, 0, 216, 600, 1, '#1b2028');
    rect(c, 0, 217, 600, 0.8, '#80868e');
    grain(c, 600, 230);
  }
  const visiblePort = (id) => !!id && inArea(getDevice(ports[id].device), view.floor);
  const cabinetHeight = () => (view.floor ? 190 : 400);
  function side(c) {
    c.scale(1, cabinetHeight() / 400);
    rect(c, 0, 0, 230, 400, grad(c, 0, 0, 130, 390, '#30353d', '#191e26', '#272c34'));
    rect(c, 13, 16, 203, 368, '#0d1016', 4);
    rect(c, 15, 18, 199, 364, grad(c, 20, 10, 95, 320, '#3b4149', '#2b3038', '#242930'), 3);
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 27; i++) {
        const x = 35 + i * 6,
          y = j ? 303 : 49;
        rect(c, x + 0.6, y + 0.8, 3.3, 48, '#ffffff24', 1.5);
        rect(c, x, y, 3.4, 48, '#0a0e13', 1.5);
      }
    for (let x of [24, 205]) for (let y of [28, 372]) screw(c, x, y, 3);
    rect(c, 6, 0, 1.4, 400, '#454a52');
    rect(c, 222, 0, 1.5, 400, '#161922');
    grain(c, 230, 400);
  }
  function face(c) {
    const h = cabinetHeight();
    rect(c, 0, 0, 600, h, '#070a10');
    for (let j = 0; j <= areaDevices[view.floor].length; j++) {
      const y = 30 + j * 70;
      rect(c, 24, y - 6, 552, 13, grad(c, 0, y - 6, 0, 12, '#000', '#101318', '#030507'));
      for (let i = 0; i < 120; i++) rect(c, 27 + i * 4.5, y - 3, 3, 6, '#010204', 1);
    }
    for (let x of [0, 571]) {
      rect(c, x, 0, 29, h, grad(c, x, 0, 29, 0, '#1f242b', '#474d56', '#30363f', '#262c35', '#131720'));
      for (let y = 31; y < h - 20; y += 11.7) {
        rect(c, x + 10, y, 8, 7, '#5a6068', 1);
        rect(c, x + 10, y - 0.9, 8, 7, '#0a0c11', 1);
      }
    }
    for (let y of [0, h - 23]) {
      rect(c, 0, y, 600, 23, grad(c, 0, y, 0, 23, '#4e5560', '#333943', '#282e37', '#191e27'));
      rect(c, 1, y, 598, 1, '#777e87');
      rect(c, 1, y + 22, 598, 1, '#090d13');
      for (let x of [13, 587]) screw(c, x, y + 11.5);
      for (let k = 0; k < 2; k++)
        for (let i = 0; i < 45; i++) {
          let x = 40 + k * 302 + i * 4.9;
          rect(c, x, y + 7.5, 3.1, 9, '#ffffff20', 1);
          rect(c, x, y + 6.6, 3.1, 9, '#0c1016', 1);
        }
    }
    for (let d of areaDevices[view.floor]) {
      const y = h / 2 + d.y;
      for (let x of [22, 546]) {
        rect(c, x, y - 26, 32, 52, grad(c, x, 0, 31, 0, '#181c22', '#40464d', '#24282e'), 2);
        for (let off of [-16, 16]) {
          rect(c, x + 2, y + off - 5, 16, 10, '#111419', 5);
          screw(c, x + 10, y + off);
        }
      }
    }
    grain(c, 600, h);
  }
  function socket(c, x, y, w, h, flip, on) {
    c.save();
    c.translate(x, y);
    if (flip) c.scale(1, -1);
    rect(c, -w / 2, -h / 2, w, h, '#101416', 0.6);
    rect(
      c,
      -w / 2 + 0.38,
      -h / 2 + 0.25,
      w - 0.76,
      h - 0.5,
      grad(c, 0, -h / 2, 0, h, '#dae0e0', '#8c959b', '#b1b8bb', '#636970'),
    );
    rect(c, -w * 0.44, -h * 0.338, w * 0.88, h * 0.737, '#23262a');
    rect(c, -w * 0.385, -h * 0.298, w * 0.77, h * 0.68, '#04070a');
    rect(c, -w * 0.196, -h * 0.447, w * 0.392, h * 0.26, '#05070a');
    for (let i = 0; i < 8; i++) rect(c, (i - 3.5) * w * 0.082, h * 0.178, 0.55, h * 0.158, '#c7a263');
    rect(c, -w * 0.435, -h * 0.439, w * 0.182, 1.4, on ? '#89ff43' : '#494c40');
    rect(c, w * 0.254, -h * 0.439, w * 0.182, 1.4, on ? '#fbb628' : '#41463a');
    c.restore();
  }
  function panel(c, d) {
    const white = !!d.ip,
      r = d.id === 'A1',
      ink = white ? '#1a232b' : '#f8fafc';
    const fill = white
      ? ['#ffffff', '#ebedf0', '#e1e4e6', '#c8cdd3']
      : ['#464c54', '#343a41', '#2c323b', '#20252d'];
    rect(c, 0, 0, 504, 54, grad(c, 0, 0, 0, 54, ...fill), 1.6);
    rect(c, 0, 0, 504, 1, white ? '#fff' : '#747980');
    rect(c, 0, 53, 504, 1, white ? '#777e84' : '#090b0f');
    rect(c, 0, 1, 504, 52, grad(c, 0, 0, 504, 0, '#0003', '#fff1', '#fff0', '#0001'));
    grain(c, 504, 54);
    c.translate(252, 27);
    if (!white) {
      if (d.floor) rect(c, -250, -26, 4, 52, colors[d.floor - 1]);
      label(c, d.floor ? areaName(d.floor) : d.combo ? 'D-Link' : 'tp-link', -213, -9, 12, '#fff', 600);
      label(
        c,
        d.floor ? '24 × RJ-45' : d.combo ? 'DGS-1210-52' : d.count + '-Port Gigabit Switch',
        -213,
        13,
        4.4,
        '#d7e0e6',
      );
      light(c, -226, 2, true, 1.9);
      label(c, 'Power', -212, 2, 5);
      if (d.id === 'SW2' || d.floor) {
        for (let col = 0; col < 12; col++) {
          const x = -163 + col * 7 + Math.floor(col / 4) * 4;
          for (let row = 0; row < 2; row++) {
            const n = col * 2 + row + 1;
            light(c, x, row ? 4 : -4, !!attached(d.id + ':' + n), 1.45);
            label(c, n, x, row ? 11 : -11, 4.4, ink, 500);
          }
        }
      } else {
        for (let j = 0; j < 2; j++)
          for (let i = 0; i < 2; i++) light(c, -184 + i * 3.7, -2 + j * 4, (i + j) % 3 !== 1, 0.85);
      }
    } else {
      label(c, r ? 'MikroTik' : 'Cloud Router Switch', 239, -3, r ? 14 : 9.5, ink, 700, 'right', 'italic');
      label(c, d.model.slice(9), 239, 8, 5.7, ink, 600, 'right');
      if (!r) label(c, 'MikroTik', -241, -14, 9, ink, 700, 'left', 'italic');
      if (r) {
        for (let x = -246; x < 238; x += 6) {
          if (x > -171 && x < 13) continue;
          c.save();
          c.translate(x, -16);
          c.rotate(Math.floor(x / 24) % 2 ? -0.72 : 0.72);
          rect(c, -1, -5, 2, 10, ink);
          c.restore();
        }
        rect(c, 50, -1, 8, 17, '#555d66', 1);
        rect(c, 51, 0, 6, 15, '#151921', 1);
        rect(c, 52, 1, 2.4, 13, '#c4cbd0');
        ['USR', 'PWR 1', 'PWR 2', 'FAN'].forEach((t, i) => {
          light(c, 69, -6 + i * 6, i === 1 || i === 2, 1.55);
          label(c, t, 74, -6 + i * 6, 4.2, ink, 600, 'left');
        });
      }
      const x = r ? 28 : -220;
      socket(c, x, 8, 18, 15, false, false);
      label(c, 'CONSOLE', x, 20, 4, ink);
    }
    for (const p of Object.values(ports))
      if (p.device === d.id) {
        const { x } = p,
          y = p.y - d.y,
          on = !!attached(p.id);
        if (p.sfp) {
          rect(c, x - 10, y - 7, 20, 14, '#848990');
          rect(c, x - 9, y - 6, 18, 12, '#161a20');
          rect(c, x - 6, y + 2, 12, 1, '#555b62');
          if (!d.combo) light(c, x, y - 11, on);
          label(c, p.name, x, y < 0 ? -21 : 21, 4.6, ink);
        } else {
          socket(c, x, y, d.combo ? 13.4 : 18.8, d.combo ? 16 : 18, y > 0, on);
          label(c, p.name, x, y < 0 ? -21.7 : 21.7, d.combo ? 5 : 5.4, ink, 500);
        }
      }
  }
  function project(x, y, z = 0) {
    const a = cos(view.yaw),
      b = sin(view.yaw),
      u = sin(view.pitch),
      v = cos(view.pitch);
    z += 115;
    return [center[0] + scale * (x * a - z * b), center[1] + scale * (y * v + (x * b + z * a) * u)];
  }
  // The schematic has larger numbered sockets and separate wiring lanes.
  const diagramPitch = 94;
  // Clockwise around the main cabinet, leaving corridors between groups for uplinks.
  const groups = [
    [0, 0],
    [0, -414],
    [553, -108],
    [350, 414],
    [-350, 414],
    [-553, -108],
  ].map(([x, y], area) => ({ x, y, area, w: area ? 402 : 628, h: area ? 254 : 532 }));
  const diagramDevices = areaDevices.flatMap((rows, n) =>
    rows.map((d, i) => ({
      ...d,
      x: groups[n].x,
      y: groups[n].y + (i - (rows.length - 1) / 2) * diagramPitch + (n ? 15 : 0),
    })),
  );
  const diagramPorts = Object.values(ports).map((p) => {
    const d = getDevice(p.device);
    const number = Number(p.id.split(':')[1].replace('S', ''));
    const column = p.sfp
      ? d.combo
        ? 24 + Math.floor((number - 1) / 2)
        : d.count / 2 + number - 1
      : Math.floor((number - 1) / 2);
    const spacing = d.combo ? 15.3 : 28;
    const area = d.floor || 0;
    const x = area
      ? groups[area].x - 75 + column * 21 + Math.floor(column / 4) * 3
      : -137 + column * spacing + (d.combo ? Math.floor(column / 8) * 4 : Math.floor(column / 4) * 6);
    const direction = p.y < d.y ? -1 : 1;
    return {
      ...p,
      x,
      y: diagramDevices.find((row) => row.id === p.device).y + direction * 9,
      direction,
      area,
      width: area ? 19 : d.combo ? 13.6 : 25,
      text: p.sfp ? (d.combo ? p.name.slice(-2) : 'S' + p.name.slice(-1)) : p.name,
    };
  });
  const diagramIndex = Object.fromEntries(diagramPorts.map((p) => [p.id, p]));
  function portPoint(port) {
    const p = view.flat ? diagramIndex[port.id] : port;
    return project(p.x, p.y, 25);
  }
  function wireSide(a, b) {
    if (b && a.area !== b.area) return Math.sign(groups[b.area].x - groups[a.area].x) || 1;
    return a.x + (b?.x ?? a.x) - groups[a.area].x * 2 > 50 ? 1 : -1;
  }
  const gapCenter = (p) => p.y + p.direction * (diagramPitch / 2 - 9);
  const sameGap = (a, b) => !!b && a.area === b.area && gapCenter(a) === gapCenter(b);
  function circuit(c, i, lanes) {
    const a = diagramIndex[c.a],
      b = diagramIndex[c.b];
    const side = wireSide(a, b);
    const edge = groups[a.area].x + side * (a.area ? 185 + 4 * (i % 4) : 281 + 9 * (i % 4));
    const start = lanes.get(a.id);
    const direct = sameGap(a, b);
    const nodes = [[a.x, a.y]];
    if (!direct || a.x !== b.x) {
      nodes.push([a.x, start]);
      if (!direct) {
        if (b && a.area !== b.area) {
          const channel = (p, peer) => {
            const g = groups[p.area];
            if (p.area === 2 || p.area === 5) return Math.sign(g.x) * (330 + (i % 5) * 3);
            return g.x + wireSide(p, peer) * (g.w / 2 + 8 + (i % 5) * 3);
          };
          const ax = channel(a, b),
            bx = channel(b, a);
          const via = (a.area === 1 || b.area === 1 ? -1 : 1) * (271 + (i % 5) * 3);
          nodes.push([ax, start], [ax, via], [bx, via], [bx, lanes.get(b.id)]);
        } else {
          nodes.push([edge, start]);
          if (b) nodes.push([edge, lanes.get(b.id)]);
        }
      }
      if (b) nodes.push([b.x, direct ? start : lanes.get(b.id)]);
    }
    if (b) nodes.push([b.x, b.y]);
    const line = [];
    for (let n = 1; n < nodes.length; n++) {
      const [x, y] = nodes[n - 1],
        [xx, yy] = nodes[n];
      const steps = Math.ceil(hypot(xx - x, yy - y) / 4);
      for (let j = 0; j < steps; j++)
        line.push(project(x + ((xx - x) * j) / steps, y + ((yy - y) * j) / steps));
    }
    line.push(project(...nodes.at(-1)));
    return { c, line, direct };
  }
  function wireLanes() {
    const gaps = new Map(),
      lanes = new Map();
    for (const c of cables) {
      const a = diagramIndex[c.a],
        b = diagramIndex[c.b];
      const side = wireSide(a, b);
      // Both ends in one gap share a lane. A vertical patch needs no lane.
      const direct = sameGap(a, b);
      if (direct && a.x === b.x) continue;
      for (const p of direct || !b ? [a] : [a, b]) {
        const gap = gapCenter(p);
        const key = p.area + '/' + gap + '/' + side;
        if (!gaps.has(key)) gaps.set(key, { gap, group: [] });
        gaps.get(key).group.push(p);
      }
    }
    for (const { gap, group } of gaps.values()) {
      group.sort((a, b) => b.direction - a.direction || a.x - b.x);
      const step = Math.min(9.8, (diagramPitch - 56) / Math.max(1, group.length - 1));
      group.forEach((p, i) => lanes.set(p.id, gap + (i - (group.length - 1) / 2) * step));
    }
    return lanes;
  }
  function focusedDevices(focus) {
    const ids = new Set();
    if (focus?.area !== undefined) {
      for (const d of areaDevices[focus.area]) ids.add(d.id);
    } else if (focus?.cable) {
      const { a, b } = focus.cable;
      ids.add(ports[a].device);
      if (b) ids.add(ports[b].device);
    } else {
      const device = focus?.device ?? ports[focus?.port]?.device;
      if (device) ids.add(device);
    }
    return ids;
  }
  function highlights() {
    const focus = view.hover || view.active;
    const outlined = focusedDevices(focus);
    const connected = new Set();
    const matches = (id) =>
      id && (outlined.has(ports[id].device) || (focus.vlan && inVlan(ports[id], focus.vlan)));
    // Outlining both endpoints of a cable must not select their other connections.
    const links = focus?.cable
      ? [focus.cable]
      : focus
        ? cables.filter((c) => matches(c.a) || matches(c.b))
        : [];
    for (const c of links) {
      connected.add(c.a);
      if (c.b) connected.add(c.b);
    }
    return { focus, outlined, connected };
  }
  const paintOrder = (a, b) => Number(a.lit) - Number(b.lit) || Number(a.direct) - Number(b.direct);
  const shown = (area) => view.region === -1 || area === view.region;
  function schematic() {
    const { focus, outlined, connected } = highlights();
    const lanes = wireLanes();
    const routes = cables.flatMap((c, i) => {
      const a = shown(diagramIndex[c.a].area),
        b = c.b && shown(diagramIndex[c.b].area);
      if (!a && !b) return [];
      if (!c.b || (a && b)) return circuit(c, i, lanes);
      const stub = circuit({ a: a ? c.a : c.b, b: null }, i, lanes);
      return { ...stub, c };
    });
    for (const r of routes) r.lit = connected.has(r.c.a);
    routes.sort(paintOrder);
    ctx.save();
    ctx.translate(...center);
    ctx.scale(scale, scale);
    for (const g of groups) {
      const { x, y, w, h, area } = g;
      if (!shown(area)) continue;
      const left = x - w / 2,
        top = y - h / 2,
        accent = area ? colors[area - 1] : '#235eef';
      const lit = view.hover?.area === area;
      rect(ctx, left, top + 5, w, h, '#233e6b12', 16);
      rect(ctx, left, top, w, h, lit ? accent : '#c1cfe4', 16);
      rect(ctx, left + 2, top + 2, w - 4, h - 4, lit ? '#eff5ff' : '#ffffff', 14);
      disc(ctx, left + 25, top + 23, 7, accent);
      label(ctx, areaName(area), left + 43, top + 24, clamp(14 / scale, 21, 32), '#193052', 700, 'left');
      label(
        ctx,
        area ? '2 × 24 порта' : '5 устройств',
        x + w / 2 - 20,
        top + 24,
        clamp(10 / scale, 15, 22),
        '#5c7190',
        500,
        'right',
      );
    }
    for (const d of diagramDevices) {
      if (!shown(d.floor || 0)) continue;
      const lit = outlined.has(d.id);
      if (d.floor) {
        const left = d.x - 182;
        rect(ctx, left, d.y - 24, 364, 48, lit ? '#3473f2' : '#bbcbe1', 6);
        rect(ctx, left + 1.5, d.y - 22.5, 361, 45, '#f6f9fe', 5);
        rect(ctx, left + 5, d.y - 19, 80, 38, lit ? '#1d55c9' : '#21324a', 4);
        rect(ctx, left + 5, d.y - 19, 5, 38, colors[d.floor - 1], 2);
        label(ctx, d.id, left + 47, d.y + 1, clamp(11 / scale, 17, 25), 'white', 700);
        continue;
      }
      if (lit) rect(ctx, -273, d.y - 24, 546, 48, '#3473f2', 6);
      else rect(ctx, -272, d.y - 23, 544, 46, '#bfcddf', 5);
      rect(ctx, -271, d.y - 22, 542, 44, '#ffffff', 4);
      rect(ctx, -267, d.y - 18, 107, 36, lit ? '#1d55c9' : '#21324a', 3);
      if (scale < 0.92) label(ctx, d.id, -213, d.y, clamp(11 / scale, 18, 26), 'white', 700);
      else {
        label(ctx, d.id, -258, d.y - 5, 10.5, 'white', 700, 'left');
        label(ctx, d.model.split(' ')[0], -168, d.y - 5, 7.5, '#c6daff', 550, 'right');
        label(ctx, d.model.split(' ')[1] || '24 × RJ-45', -258, d.y + 8, 7.3, '#cfdeef', 500, 'left');
      }
      if (d.ip) label(ctx, d.ip, 231, d.id === 'A2' ? d.y - 9 : d.y, 8.5, '#516583', 550);
      if (d.combo) label(ctx, 'SFP', 250, d.y - 19.2, 5.1, '#5772a8', 600);
    }
    ctx.restore();
    if (view.wires) {
      const print = cablePrinter(routes, 8);
      for (const [index, r] of routes.entries()) {
        const { line, c, lit } = r;
        ctx.save();
        if (focus && !lit) ctx.globalAlpha = 0.16;
        strokeLine(line, (lit ? 11 : 9.5) * scale, '#fff');
        strokeLine(line, (lit ? 9 : 8) * scale, c.color);
        print(c, line, index);
        ctx.restore();
        hitLines.push({ line, c });
      }
    }
    ctx.save();
    ctx.translate(...center);
    ctx.scale(scale, scale);
    for (const p of diagramPorts) {
      if (!shown(p.area)) continue;
      const { x, y, width: w } = p;
      const wire = attached(p.id);
      const color = wire?.color || getNetwork(p.vlan)?.color || (p.tagged.length ? '#4671d7' : null);
      const blocked = p.pair && attached(p.pair);
      const lit =
        focus?.port === p.id ||
        view.drag?.target === p.id ||
        (focus?.vlan && inVlan(p, focus.vlan)) ||
        connected.has(p.id);
      if (lit) rect(ctx, x - w / 2 - 1.3, y - 9, w + 2.6, 18, '#2064ed', 2.4);
      rect(ctx, x - w / 2, y - 7.5, w, 15, color || '#c5d0df', 2);
      rect(
        ctx,
        x - w / 2 + 0.8,
        y - 6.7,
        w - 1.6,
        13.4,
        blocked ? '#d7dee7' : wire ? tint(color, 1.8) : p.sfp ? '#e4e9f4' : '#f6f9fd',
        1.5,
      );
      if (wire) rect(ctx, x - w / 2 + 1, y + (p.direction < 0 ? -7 : 4.7), w - 2, 2.4, color, 0.7);
      label(ctx, p.text, x, y + 0.5, p.width < 15 ? 8.3 : 9.5, blocked ? '#8190a4' : '#192944', 600);
      if (comments[p.id]) disc(ctx, x + w / 2 - 1.5, y - 5.7, 1.7, '#2464de');
    }
    ctx.restore();
    if (view.drag) {
      const { from, x, y, c } = view.drag;
      strokeLine([portPoint(ports[from]), [x, y]], 2.5 * scale, c?.color || '#2064ed');
    }
  }
  function plane(origin, ux, uy, w, h, draw) {
    const [x, y] = project(...origin);
    const step = (dir) => project(...origin.map((n, i) => n + dir[i]));
    const [x1, y1] = step(ux),
      [x2, y2] = step(uy);
    ctx.save();
    ctx.transform(x1 - x, y1 - y, x2 - x, y2 - y, x, y);
    if (typeof draw === 'function') draw(ctx);
    else ctx.drawImage(draw, 0, 0, w, h);
    ctx.restore();
  }
  const X = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1];
  function frontPlane(x, y, z, w, h, draw) {
    plane([x, y, z], X, Y, w, h, draw);
  }
  function housing() {
    const h = cabinetHeight();
    const right = view.yaw >= 0;
    ctx.save();
    const [sx, sy] = project(10, h / 2 + 3, -115);
    ctx.translate(sx, sy);
    ctx.scale(1, Math.max(0.052, Math.abs(sin(view.pitch)) * 0.51));
    let g = ctx.createRadialGradient(0, 0, 0, 0, 0, 387 * scale);
    g.addColorStop(0, '#19263980');
    g.addColorStop(0.64, '#2431464d');
    g.addColorStop(1, '#31405a00');
    disc(ctx, 0, 0, 388 * scale, g);
    ctx.restore();
    if (view.yaw) plane([right ? 300 : -300, -h / 2, -230], Z, Y, 230, h, texture('side' + h, 230, h, side));
    if (view.pitch)
      plane([-300, view.pitch > 0 ? -h / 2 : h / 2, -230], X, Z, 600, 230, texture('top', 600, 230, top));
    frontPlane(-300, -h / 2, 0, 600, h, texture('face' + h, 600, h, face));
    for (const d of areaDevices[view.floor]) {
      const y = d.y - 27;
      plane([-252, view.pitch >= 0 ? y : y + 54, 0], X, Z, 504, 7, (c) =>
        rect(c, 0, 0, 504, 7, d.ip ? '#aab0b8' : '#373b42'),
      );
      plane([right ? 252 : -252, y, 0], Z, Y, 7, 54, (c) =>
        rect(c, 0, 0, 7, 54, d.ip ? '#747983' : '#24292f'),
      );
      frontPlane(
        -252,
        y,
        7,
        504,
        54,
        texture(d.id, 504, 54, (c) => panel(c, d), 4),
      );
      frontPlane(-290, d.y - 11, 9, 37, 22, (c) => {
        rect(c, 0, 0.6, 37, 22, '#0b0c0e', 2);
        rect(c, 0, 0, 37, 21, grad(c, 0, 0, 0, 21, '#59616d', '#343b47', '#2a3039'), 2);
        rect(c, 0.7, 0.7, 35.6, 19.5, '#20262f', 1.5);
        label(c, d.id, 18.5, 10.8, d.floor ? 10.6 : 12.2, '#f9fafc', 700);
      });
    }
  }

  function tint(hex, f) {
    const val = parseInt(hex.slice(1), 16);
    return (
      'rgb(' +
      [16, 8, 0]
        .map((k) => {
          let n = (val >> k) & 255;
          return Math.round(f > 1 ? n + (255 - n) * (f - 1) : n * f);
        })
        .join(',') +
      ')'
    );
  }
  function plug(p, color) {
    let { x, y } = p;
    const tx = tint(color, 0.66),
      hi = tint(color, 1.35);
    const w = p.sfp ? 15 : 10.4;
    frontPlane(x - w / 2 - 1, y - 5.8, 8, 0, 0, (c) => {
      rect(c, 0, 0, w + 2, 11.6, '#a4a9ab', 1);
      rect(c, 0.6, 0.7, w + 0.8, 10.2, '#30343a', 1);
    });
    plane([x + (view.yaw > 0 ? w / 2 : -w / 2), y - 5, 8], Z, Y, 15, 10, (c) => {
      rect(c, 0, 0, 15, 10, tx);
      for (let i = 3; i < 15; i += 3) rect(c, i, 0, 1.3, 10, tint(color, 0.49));
    });
    plane([x - w / 2, y + (view.pitch > 0 ? -5 : 5), 8], X, Z, w, 15, (c) => {
      rect(c, 0, 0, w, 15, hi);
      for (let i = 3; i < 15; i += 3) rect(c, 0, i, w, 1, tint(color, 0.8));
    });
    frontPlane(x - w / 2, y - 5, 23, w, 10, (c) => {
      rect(c, 0, 0, w, 10, grad(c, 1, 0, 0, 10, hi, color, tx), 1.5);
      disc(c, w / 2, 5, 4.4, tx);
    });
    hitPlugs.push({ p, a: project(x, y, 8), b: project(x, y, 23) });
  }
  function curve(c, index, short) {
    const a = ports[c.a],
      b = ports[c.b],
      row = getDevice(a.device).y;
    const depth = 61 + (index % 4) * 8;
    let end, bend1, bend2;
    if (b) {
      const dy = b.y - a.y,
        dx = b.x - a.x;
      const h = clamp(35 + Math.abs(dx) * 0.1, 38, 96);
      const sign = a.x + b.x < 0 ? -1 : 1;
      const sway = !short && Math.abs(dy) > 40 ? sign * (42 + (index % 4) * 10) : 0;
      end = [b.x, b.y, 23];
      bend1 = short ? [a.x, a.y + dy * 0.3, 53] : [a.x + sway, a.y + h, depth + 21];
      bend2 = short ? [b.x, b.y - dy * 0.3, 53] : [b.x + sway, b.y + h, depth + 18];
    } else {
      const sign = a.x < -48 ? -1 : 1;
      end = [sign * (222 + (index % 4) * 7), row + 34, 1];
      const lane = clamp(((end[0] - a.x) * sign) / 260, 0, 1);
      const sag = 20 + lane * 32;
      bend1 = [a.x, a.y + sag, depth];
      bend2 = [a.x + (end[0] - a.x) * 0.69, row + sag + 3, depth - 22];
    }
    const start = [a.x, a.y, 23];
    const points = [];
    for (let i = 0; i <= 64; i++) {
      const t = i / 64,
        v = 1 - t;
      points.push(
        project(
          ...start.map(
            (n, j) =>
              v * v * v * n + 3 * t * v * v * bend1[j] + 3 * t * t * v * bend2[j] + t * t * t * end[j],
          ),
        ),
      );
    }
    return points;
  }
  function strokeLine(points, width, color, offset = 0) {
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const a = points[Math.max(0, i - 1)],
        b = points[Math.min(i + 1, points.length - 1)];
      const l = hypot(a[0] - b[0], a[1] - b[1]) || 1;
      const [x, y] = points[i];
      const dx = (b[1] - a[1]) / l,
        dy = (a[0] - b[0]) / l;
      const light = (dx * 0.52 + dy * 0.86) * offset;
      ctx.lineTo(x - dx * light, y - dy * light);
    }
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  // Lay out the inscription in screen-space arc length. That keeps the letters
  // upright as the projected cable changes direction with the camera.
  function cablePrinter(routes, diameter) {
    if (!view.lettering) return () => {};
    const width = diameter * scale;
    // Only cables painted later can cover the lettering. Index their samples
    // spatially so each candidate can check nearby strokes at any zoom.
    const key = (x, y) => Math.floor(x / width) * 65536 + Math.floor(y / width);
    const occupied = new Map();
    for (const [index, { line }] of routes.entries()) {
      for (const [x, y] of line) {
        const k = key(x, y);
        if (!occupied.has(k)) occupied.set(k, []);
        occupied.get(k).push({ x, y, index });
      }
    }
    function overlap([x, y], index) {
      const k = key(x, y);
      let nearest = width * width;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = occupied.get(k + dx * 65536 + dy);
          if (!bucket) continue;
          for (const p of bucket) {
            if (p.index > index) nearest = Math.min(nearest, (x - p.x) ** 2 + (y - p.y) ** 2);
          }
        }
      }
      return 1 - nearest / (width * width);
    }
    return (c, line, index) => {
      if (!c.label || line.length < 2) return;
      const lengths = [0];
      for (let i = 1; i < line.length; i++) {
        lengths.push(lengths[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
      }
      const length = lengths.at(-1);
      if (length < width) return;
      function at(distance) {
        let lo = 0,
          hi = lengths.length - 1;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (lengths[mid] < distance) lo = mid;
          else hi = mid;
        }
        const t = clamp((distance - lengths[lo]) / (lengths[hi] - lengths[lo] || 1), 0, 1);
        return [line[lo][0] * (1 - t) + line[hi][0] * t, line[lo][1] * (1 - t) + line[hi][1] * t];
      }
      const size = width * 0.93;
      ctx.font = 'bold ' + size + 'px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const letters = Array.from(c.label);
      const advances = letters.map((ch) => ctx.measureText(ch).width + size * 0.06);
      const total = advances.reduce((x, y) => x + y, 0);
      const margin = Math.min(length * 0.14, width * (view.flat ? 1.65 : 0.9));
      const span = Math.min(total, length - margin * 2);
      const ratio = span / total;
      let start = margin,
        best = Infinity;
      // Prefer a straight stretch near the first plug away from crossings.
      for (let i = 0; i <= 24; i++) {
        const s = margin + ((length - 2 * margin - span) * i) / 24;
        const [x, y] = at(s),
          [x2, y2] = at(s + span);
        let score =
          25 * (1 - hypot(x2 - x, y2 - y) / span) +
          (Math.abs(y2 - y) / span) * (view.flat ? 8 : 0.7) +
          Math.abs(i - 7) / 40;
        for (let j = 0; j <= 6; j++) {
          score += overlap(at(s + (j * span) / 6), index) * 2;
        }
        if (score < best) {
          best = score;
          start = s;
        }
      }
      const a = at(start),
        b = at(start + span);
      const dir = (Math.abs(b[0] - a[0]) < span * 0.07 ? a[1] < b[1] : a[0] > b[0]) ? -1 : 1;
      const rgb = parseInt(c.color.slice(1), 16);
      const dark = (rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114 < 145;
      ctx.fillStyle = dark ? '#ffffff' : '#091320';
      ctx.strokeStyle = dark ? '#00142d88' : '#ffffff65';
      ctx.lineWidth = size * 0.085;
      let cursor = dir === 1 ? start : start + span;
      letters.forEach((ch, i) => {
        const advance = advances[i] * ratio * dir;
        const center = cursor + advance / 2;
        const [x, y] = at(center);
        const left = at(center - dir * size * 0.34),
          right = at(center + dir * size * 0.34);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(right[1] - left[1], right[0] - left[0]));
        ctx.scale(ratio, 1);
        ctx.strokeText(ch, 0, size * 0.045);
        ctx.fillText(ch, 0, size * 0.045);
        ctx.restore();
        cursor += advance;
      });
    };
  }
  function cableLayer() {
    const { focus, outlined, connected } = highlights();
    const lines = cables
      .filter((c) => visiblePort(c.a) || visiblePort(c.b))
      .map((c, i) => {
        const local = visiblePort(c.a) ? { a: c.a, b: visiblePort(c.b) ? c.b : null } : { a: c.b, b: null };
        const a = ports[local.a],
          b = ports[local.b];
        const direct =
          b &&
          sameGap(diagramIndex[c.a], diagramIndex[c.b]) &&
          Math.abs(b.x - a.x) < 70 &&
          Math.abs(b.y - a.y) > 40;
        return { c, line: curve(local, i, direct), direct, lit: connected.has(c.a) };
      });
    lines.sort(paintOrder);
    for (const device of outlined) {
      const d = getDevice(device);
      if (!inArea(d, view.floor)) continue;
      frontPlane(-253, d.y - 28, 8, 0, 0, (c) => {
        c.strokeStyle = '#589aff';
        c.lineWidth = 2.1;
        c.strokeRect(0, 0, 506, 56);
      });
    }
    if (view.wires) {
      const print = cablePrinter(lines, 10);
      ctx.save();
      ctx.translate(scale * 2.7, scale * 4);
      for (const { line, lit } of lines) if (!focus || lit) strokeLine(line, 11 * scale, '#0000004a');
      ctx.restore();
      for (const [index, { c, line, lit }] of lines.entries()) {
        const { color } = c;
        ctx.save();
        if (focus && !lit) ctx.globalAlpha = 0.05;
        for (const id of [c.a, c.b]) if (visiblePort(id)) plug(ports[id], color);
        if (lit) strokeLine(line, 13 * scale, '#ffffffcd');
        strokeLine(line, 10 * scale, tint(color, 0.42));
        strokeLine(line, 9 * scale, tint(color, 0.76), scale * 0.5);
        strokeLine(line, 7.1 * scale, color, scale * 1.45);
        strokeLine(line, 2.4 * scale, tint(color, 1.27), scale * 2.6);
        strokeLine(line, 0.8 * scale, tint(color, 1.5), scale * 2.95);
        print(c, line, index);
        hitLines.push({ line, c });
        ctx.restore();
      }
    }
    for (const p of Object.values(ports)) {
      if (!visiblePort(p.id)) continue;
      if (
        connected.has(p.id) ||
        (focus?.vlan && inVlan(p, focus.vlan)) ||
        p.id === focus?.port ||
        p.id === view.drag?.target
      ) {
        frontPlane(p.x - 7, p.y - 7, 8, 0, 0, (c) => {
          c.strokeStyle =
            view.drag && attached(p.id) ? '#ff6747' : getNetwork(focus?.vlan || p.vlan)?.color || '#47acff';
          c.lineWidth = 2;
          c.strokeRect(-1, -1, 16, 16);
        });
      }
    }
    if (view.drag) {
      let { x, y, from, c } = view.drag;
      let p = ports[from],
        a = project(p.x, p.y, 25);
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.bezierCurveTo(a[0], a[1] + 50, x, y + 50, x, y);
      ctx.strokeStyle = c?.color || '#2773ff';
      ctx.lineWidth = 6 * scale;
      ctx.stroke();
      disc(ctx, x, y, 6 * scale, '#c9ddff');
    }
  }
  function axis() {
    const el = document.querySelector('#axis'),
      c = el.getContext('2d');
    c.setTransform(2, 0, 0, 2, 82, 82);
    c.clearRect(-42, -42, 84, 84);
    const o = project(0, 0);
    const items = [
      [X, 'X', '#eb5967'],
      [[0, -1, 0], 'Y', '#1fba79'],
      [Z, 'Z', '#3878ff'],
    ];
    for (const [dir, txt, col] of items) {
      const target = project(...dir);
      let [x, y] = target.map((n, i) => (n - o[i]) / scale);
      let len = hypot(x, y) || 1;
      if (len < 0.1) {
        x = -0.52;
        y = 0.68;
        len = hypot(x, y);
      }
      x *= 27 / len;
      y *= 27 / len;
      strokeAxis(c, x, y, col);
      disc(c, x, y, 7.3, col);
      label(c, txt, x, y + 0.5, 9.3, 'white', 700);
    }
    disc(c, 0, 0, 3.8, '#8997a9');
  }
  function strokeAxis(c, x, y, col) {
    c.beginPath();
    c.moveTo(-x * 0.49, -y * 0.49);
    c.lineTo(x, y);
    c.lineWidth = 1.6;
    c.strokeStyle = col;
    c.stroke();
  }
  function render() {
    frame = 0;
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!W || !H) return;
    const ratio = clamp(window.devicePixelRatio, 1.5, 2.25);
    if (canvas.width !== Math.round(W * ratio) || canvas.height !== Math.round(H * ratio)) {
      canvas.width = Math.round(W * ratio);
      canvas.height = Math.round(H * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingQuality = 'high';
    scale =
      Math.min(
        W / (W < 670 ? 714 : 762),
        Math.max(100, H - (H < 490 ? 103 : H < 620 ? 155 : 178)) / (view.floor ? 310 : 482),
      ) * view.zoom;
    center = [W / 2 + view.dx, H / 2 + view.dy];
    hitLines = [];
    hitPlugs = [];
    if (view.flat) {
      const target = groups[view.region] || { w: 1498, h: 1082, x: 0, y: 0 };
      scale =
        Math.min(W / (target.w + 44), Math.max(100, H - (H < 490 ? 96 : 138)) / (target.h + 28)) * view.zoom;
      center[0] -= scale * target.x;
      center[1] -= scale * target.y;
      schematic();
    } else {
      housing();
      cableLayer();
      if (!view.locked) axis();
    }
    front = project(0, 0, 7);
  }
  function draw() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  function resetTextures() {
    for (let d of devices) surfaces.delete(d.id);
    draw();
  }
  function local(x, y) {
    const u = (x - front[0]) / scale / cos(view.yaw);
    return [u, ((y - front[1]) / scale - u * sin(view.yaw) * sin(view.pitch)) / cos(view.pitch)];
  }
  function atPort(x, y) {
    const [u, v] = local(x, y);
    if (view.flat)
      return diagramPorts.find(
        (p) => shown(p.area) && Math.abs(p.x - u) <= p.width / 2 + 0.6 && Math.abs(p.y - v) <= 8,
      )?.id;
    let found,
      dist = 100;
    for (const p of Object.values(ports)) {
      if (!visiblePort(p.id)) continue;
      const l = hypot(u - p.x, v - p.y);
      if (l < dist) {
        found = p;
        dist = l;
      }
    }
    return dist < 10 ? found?.id : null;
  }
  function hit(x, y) {
    const [u, v] = local(x, y);
    if (view.flat) {
      const port = atPort(x, y);
      if (port) return { port, cable: attached(port) };
    }
    const plug = hitPlugs.findLast(
      (t) => hypot((t.a[0] + t.b[0]) / 2 - x, (t.a[1] + t.b[1]) / 2 - y) < scale * 7,
    );
    if (plug) return { port: plug.p.id, cable: attached(plug.p.id) };
    let line,
      distance = Math.max(scale * 5.5, 5);
    for (const t of hitLines) {
      for (const pt of t.line) {
        const delta = hypot(pt[0] - x, pt[1] - y);
        if (delta <= distance) {
          line = t;
          distance = delta;
        }
      }
    }
    if (line) return { cable: line.c };
    const port = atPort(x, y);
    if (port) return { port, cable: attached(port) };
    const device = (view.flat ? diagramDevices : areaDevices[view.floor]).find(
      (d) =>
        (!view.flat || shown(d.floor || 0)) &&
        Math.abs(v - d.y) <= (view.flat ? 23 : 27) &&
        (view.flat ? Math.abs(u - d.x) <= (d.floor ? 182 : 272) : u >= -291 && u <= 252),
    );
    if (device) return { device: device.id };
    if (view.flat) {
      const g = groups.find(
        (g) => shown(g.area) && Math.abs(u - g.x) <= g.w / 2 && Math.abs(v - g.y + g.h / 2 - 22) <= 22,
      );
      if (g) return { area: g.area };
    }
    return null;
  }
  new ResizeObserver(draw).observe(canvas);
  return { view, draw, resetTextures, hit, atPort, canvas, defaults, clamp, portPoint, focusedDevices };
})();
