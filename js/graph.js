// Отрисовка графа связей (SVG). Суммы и переход к счёту: graph-hover.js, масштаб: graph-zoom.js.
let hl = new Set();
const shown = new WeakMap(); // что нарисовано в каждом svg: операции и координаты счетов
function draw(el, edges, sel) {
  const root = sel || edges[0]?.sender_account,
    lv = new Map([[root, 0]]),
    queue = [root];
  for (const a of queue) {
    for (const t of edges)
      if (t.receiver_account === a && !lv.has(t.sender_account)) {
        lv.set(t.sender_account, lv.get(a) - 1);
        queue.push(t.sender_account);
      }
    for (const t of edges)
      if (t.sender_account === a && !lv.has(t.receiver_account)) {
        lv.set(t.receiver_account, lv.get(a) + 1);
        queue.push(t.receiver_account);
      }
  }
  for (const t of edges) for (const a of [t.sender_account, t.receiver_account]) if (!lv.has(a)) lv.set(a, 1);
  const rows = [];
  for (const l of [...new Set(lv.values())].sort((a, b) => a - b)) {
    const g = [...lv.keys()].filter((a) => lv.get(a) === l);
    for (let i = 0; i < g.length; i += 7) rows.push(g.slice(i, i + 7));
  }
  const W = Math.max(360, ...rows.map((r) => r.length * 120)),
    pos = new Map();
  rows.forEach((r, j) => r.forEach((a, i) => pos.set(a, [(W * (i + 0.5)) / r.length, 40 + j * 120])));
  // Место подписи на стрелке: у счёта с многими связями сдвигаем подписи к краям и чередуем высоту.
  const links = (a) => edges.filter((t) => t.sender_account === a || t.receiver_account === a).length;
  const at = (t, i) => {
    const s = links(t.sender_account),
      r = links(t.receiver_account);
    if (Math.max(s, r) < 3) return 0.5;
    const near = i % 2 ? 0.4 : 0.22;
    return s <= r ? near : 1 - near;
  };
  // Замкнутый круг переводов рисуем кольцом: сверху вниз он выглядел бы как прямая линия.
  const names = [...pos.keys()],
    count = (key, a) => edges.filter((t) => t[key] === a).length;
  const ring =
    names.length >= 3 &&
    edges.length === names.length &&
    names.every((a) => count("sender_account", a) === 1 && count("receiver_account", a) === 1);
  if (ring) {
    let a = root;
    names.forEach((_, i) => {
      const angle = (2 * Math.PI * i) / names.length - Math.PI / 2;
      pos.set(a, [210 + 110 * Math.cos(angle), 150 + 110 * Math.sin(angle)]);
      a = edges.find((t) => t.sender_account === a).receiver_account;
    });
  }
  // В кольце подписи стоят снаружи, чтобы не перекрывать стрелки.
  const outside = (x, y, gap) => {
    const dx = x - 210,
      dy = y - 150,
      d = Math.hypot(dx, dy) || 1,
      anchor = dx > 20 ? "start" : dx < -20 ? "end" : "middle";
    return `x="${x + (dx / d) * gap}" y="${y + (dy / d) * gap + 4}" text-anchor="${anchor}"`;
  };
  // Очередь появления: сначала цепочка по времени, затем остальные связи.
  const inOrder = [...edges].sort((x, y) => hl.has(y) - hl.has(x) || (hl.has(x) ? x.time - y.time : 0));
  const turn = new Map(inOrder.map((t, i) => [t, Math.min(i, 14)]));
  el.innerHTML =
    `<svg width="${W + 60}" height="${ring ? 300 : 80 + (rows.length - 1) * 120}" style="margin:auto">` +
    edges
      .map((t, i) => {
        const [x, y] = pos.get(t.sender_account),
          [u, v] = pos.get(t.receiver_account),
          a = (Math.atan2(v - y, u - x) * 180) / Math.PI,
          c = hl.has(t) ? "#7fb2ff" : color(t.score);
        return `<g style="--i:${turn.get(t)}" data-e="${i}" data-s="${esc(t.sender_account)}" data-r="${esc(t.receiver_account)}" role="img" aria-label="${esc(t.transaction_id)}: ${money(t.amount)}, риск ${t.score}"><line class="hit" x1="${x}" y1="${y}" x2="${u}" y2="${v}"/><line class="edge" pathLength="1" x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="${c}" stroke-width="${hl.has(t) ? 5 : t.score >= 40 ? 3 : 1}"/>${edges.length <= 8 ? `<text class="cap" ${ring ? outside((x + u) / 2, (y + v) / 2, 14) : `x="${x + (u - x) * at(t, i) + 8}" y="${y + (v - y) * at(t, i)}"`} style="paint-order:stroke;stroke:var(--bg);stroke-width:4px">${money(t.amount)}, ${t.timestamp.slice(11, 16)}</text>` : ""}${hl.has(t) ? `<line class="flow" x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="none"/>` : ""}<path class="tip-arrow" d="M-22-6L-10 0L-22 6Z" fill="${c}" transform="translate(${u} ${v}) rotate(${a})"/></g>`;
      })
      .join("") +
    [...pos]
      .map(
        ([a, [x, y]]) =>
          `<circle data-n="${esc(a)}" tabindex="${a === root ? 0 : -1}" role="button" aria-label="Счёт ${esc(a)}, риск ${acc.get(a)}" cx="${x}" cy="${y}" r="${a === sel ? 14 : 8}" fill="${color(acc.get(a))}"${a === sel ? ' stroke="currentColor" stroke-width="3"' : ""}/><text data-n="${esc(a)}" ${ring ? outside(x, y, 24) : `x="${x + (a === sel ? 22 : 16)}" y="${y + 5}"`} style="paint-order:stroke;stroke:var(--bg);stroke-width:4px;font-weight:${a === sel ? 700 : 400}">${esc(a)}</text>`,
      )
      .join("") +
    "</svg>";
  const svg = el.firstChild,
    width = svg.width.baseVal.value,
    height = svg.height.baseVal.value;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  shown.set(svg, { edges, pos, width, height, zoom: 1 });
  el.style.height = "";
  showZoom(el);
  // Если граф больше экрана, сразу показываем главный счёт по центру.
  const main = pos.get(sel);
  if (main)
    requestAnimationFrame(() =>
      el.scrollTo(main[0] - el.clientWidth / 2, Math.max(0, main[1] - el.clientHeight / 2)),
    );
}
