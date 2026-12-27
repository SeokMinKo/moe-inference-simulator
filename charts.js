'use strict';
const Plots = (() => {
  const L = 55,
    R = 464,
    T = 24,
    B = 239;
  const log = Math.log10;
  const label = (n) => (n >= 10000 || n < 0.001 ? n.toExponential(0) : Number(n.toPrecision(3)));
  const axis = (a, b, c, d) => (value) => c + ((d - c) * (log(value) - a)) / (b - a);
  function line(x, y, x2, y2, color = '#303139', dash = '') {
    return `<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-dasharray="${dash}"/>`;
  }
  function caption(x, y, s, align = 'middle', cls = '') {
    return `<text x="${x}" y="${y}" text-anchor="${align}" class="${cls}">${s}</text>`;
  }
  function plot(name, vertical, horizontal, body) {
    return `<svg class="plot" viewBox="0 0 480 289" role="img" aria-label="${name}">
      ${caption(L, 12, vertical, 'start')}${body}${caption((L + R) / 2, 286, horizontal)}</svg>`;
  }
  function markers(points) {
    const near = points.length === 2 && Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) < 18;
    return points
      .map(({ x, y, title }, i) => {
        const color = i ? '#5adbc0' : '#a5a4ff';
        const cy = near ? y + (i ? 10 : -10) : y;
        return `<g class="mark" role="img" tabindex="0" aria-label="${title}"><title>${title}</title>
        ${near ? line(x, y, x, cy, color) : ''}<circle cx="${x}" cy="${cy}" r="12" fill="${color}" opacity=".17"/>
        <circle cx="${x}" cy="${cy}" r="6" fill="${color}" stroke="#15151b" stroke-width="2"/></g>`;
      })
      .join('');
  }
  function roof(v, r) {
    const points = [r.prefill, r.decode].filter((p) => !p.absent),
      ridge = (v.peak * 1000) / v.bw;
    const xMin = Math.min(-1, Math.floor(log(Math.min(ridge, ...points.map((p) => p.oi))) - 0.15));
    const xMax = Math.max(4, Math.ceil(log(Math.max(ridge, ...points.map((p) => p.oi))) + 0.2));
    const yMax = Math.ceil(log(v.peak) + 0.16);
    const yMin = Math.floor(log(Math.min(v.peak / 1000, ...points.map((p) => p.tops || v.peak))) - 0.15);
    const x = axis(xMin, xMax, L, R),
      y = axis(yMin, yMax, B, T);
    let body = '';
    for (let i = xMin; i <= xMax; i += Math.ceil((xMax - xMin) / 6)) {
      const a = x(10 ** i);
      body += line(a, T, a, B) + caption(a, B + 19, label(10 ** i));
    }
    for (let i = yMin; i <= yMax; i += Math.ceil((yMax - yMin) / 5)) {
      const a = y(10 ** i);
      body += line(L, a, R, a) + caption(L - 9, a + 4, label(10 ** i), 'end');
    }
    const start = Math.max(10 ** xMin, (10 ** yMin * 1000) / v.bw);
    const path = `M${x(start)} ${y((start * v.bw) / 1000)} L${x(ridge)} ${y(v.peak)} H${R}`;
    body += `<defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="#8884fc" stop-opacity=".17"/><stop offset="1" stop-color="#8884fc" stop-opacity=".015"/></linearGradient></defs>
      <path d="${path} V${B} H${x(start)} Z" fill="url(#shade)"/>
      <path d="${path}" stroke="#bec2d8" fill="none" stroke-width="2.2"/>
      ${line(x(ridge), y(v.peak), x(ridge), B, '#77798a', '4 5')}
      <circle cx="${x(ridge)}" cy="${y(v.peak)}" r="3" fill="#fff"/>`;
    if (r.feasible)
      body += markers(
        points.map((p, i) => ({
          x: x(p.oi),
          y: y(p.tops),
          title: `${i ? 'Decode' : 'Prefill'} · ${label(p.oi)} op/B · ${label(p.tops)} ${Hardware.unit(v)}`,
        })),
      );
    return plot('Roofline', Hardware.unit(v), 'Operational intensity  ·  op/byte', body);
  }
  function map(r, domain = [r]) {
    const pts = [r.prefill, r.decode].filter((p) => !p.absent);
    const all = domain.flatMap((a) => [a.prefill, a.decode]).filter((p) => !p.absent);
    const range = Math.max(2.5, ...all.map((p) => Math.abs(log(p.fit)) + 0.3));
    const vertical = Math.max(1.25, ...all.map((p) => Math.abs(log(p.pressure)) * 1.35 + 0.25));
    const x = axis(-range, range, L, R),
      y = axis(-vertical, vertical, B, T);
    let body = '';
    const regions = [
      ['Offload-required', '#f19490'],
      ['Memory-limited', '#e7bb78'],
      ['Bandwidth-bound', '#94afff'],
      ['Good match', '#65d9bb'],
    ];
    regions.forEach(([name, color], i) => {
      const a = i % 2 ? x(1) : L,
        b = i < 2 ? T : y(1);
      body += `<g style="color:${color}"><rect x="${a}" y="${b}" width="${x(1) - L}" height="${y(1) - T}" fill="currentColor" opacity=".092"/>
        ${caption(a + (R - L) / 4, i < 2 ? T + 18 : B - 11, name, 'middle', 'zone')}</g>`;
    });
    for (const [axisRange, horizontal] of [
      [range, true],
      [vertical, false],
    ]) {
      const step = Math.max(1, Math.floor(axisRange / 2));
      for (let i = -step * Math.floor(axisRange / step); i <= axisRange; i += step) {
        const c = i ? '#ffffff12' : '#8a8d9c',
          dash = i ? '' : '4 4';
        const t = label(10 ** i);
        body += horizontal
          ? line(x(10 ** i), T, x(10 ** i), B, c, dash) + caption(x(10 ** i), B + 19, t)
          : line(L, y(10 ** i), R, y(10 ** i), c, dash) + caption(L - 9, y(10 ** i) + 4, t, 'end');
      }
    }
    body += markers(
      pts.map((p, i) => ({
        x: x(p.fit),
        y: y(p.pressure),
        title: `${i ? 'Decode' : 'Prefill'} · ${p.region} · ${label(p.fit)} × ${label(p.pressure)}`,
      })),
    );
    return plot('Compatibility Map', 'Memory pressure  ·  ×', 'Compute fit  ·  OI / ridge', body);
  }
  function scaling(data, storage, time = false) {
    const series = storage
      ? [['ssdBW', '#5adbc0']]
      : time
        ? [['tpot', '#5adbc0']]
        : [
            ['tps', '#a5a4ff'],
            ['perRequest', '#5adbc0'],
          ];
    const peak = Math.max(...series.flatMap(([key]) => data.map((r) => r[key] ?? 0)));
    const max = peak > 0 ? peak * 1.12 : 1;
    const x = (i) => L + ((R - L) * i) / (data.length - 1),
      y = (n) => B - (n * (B - T)) / max;
    let body = '';
    for (let j = 0; j <= 4; j++) {
      const value = (max * j) / 4;
      body += line(L, y(value), R, y(value)) + caption(L - 8, y(value) + 4, j ? label(value) : 0, 'end');
    }
    data.forEach((r, i) => {
      body += caption(x(i), B + 19, r.batch);
      if (r.tps === null) body += caption(x(i), B - 8, '–');
    });
    for (const [key, color] of series) {
      let start = true,
        path = '',
        dots = '';
      data.forEach((r, i) => {
        if (r[key] === null) {
          start = true;
          return;
        }
        const a = x(i),
          b = y(r[key]);
        path += `${start ? 'M' : 'L'}${a},${b} `;
        start = false;
        dots += `<circle cx="${a}" cy="${b}" r="4" fill="${color}"><title>Batch ${r.batch} · ${key} ${Number(r[key].toPrecision(4))}</title></circle>`;
      });
      if (path) body += `<path stroke="${color}" d="${path}" stroke-width="2.4" fill="none"/>${dots}`;
    }
    return plot(
      storage ? 'Storage pressure' : 'Batch scaling',
      storage ? 'SSD GB/s' : time ? 'TPOT · ms' : 'tok/s',
      'Batch · sequences',
      body,
    );
  }
  return { roof, map, scaling };
})();
