// Отрисовка графа связей (SVG) и подсветка соседей при наведении.
let hl = new Set();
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
  const W = Math.max(360, ...rows.map((r) => r.length * 105)),
    pos = new Map();
  rows.forEach((r, j) => r.forEach((a, i) => pos.set(a, [(W * (i + 0.5)) / r.length, 40 + j * 120])));
  el.innerHTML =
    `<svg width="${W}" height="${80 + (rows.length - 1) * 120}" style="margin:auto">` +
    edges
      .map((t) => {
        const [x, y] = pos.get(t.sender_account),
          [u, v] = pos.get(t.receiver_account),
          a = (Math.atan2(v - y, u - x) * 180) / Math.PI,
          c = hl.has(t) ? "#4da3ff" : color(t.score);
        return `<g data-s="${esc(t.sender_account)}" data-r="${esc(t.receiver_account)}"><title>${esc(t.transaction_id)}: ${money(t.amount)}, риск ${t.score}</title><line x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="${c}" stroke-width="${hl.has(t) ? 5 : t.score >= 40 ? 3 : 1}"/>${edges.length <= 8 ? `<text x="${(x + u) / 2 + 8}" y="${(y + v) / 2}" style="paint-order:stroke;stroke:var(--bg);stroke-width:4px">${money(t.amount)}, ${t.timestamp.slice(11, 16)}</text>` : ""}<path d="M-22-6L-10 0L-22 6Z" fill="${c}" transform="translate(${u} ${v}) rotate(${a})"/></g>`;
      })
      .join("") +
    [...pos]
      .map(
        ([a, [x, y]]) =>
          `<circle data-n="${esc(a)}" cx="${x}" cy="${y}" r="${a === sel ? 14 : 8}" fill="${color(acc.get(a))}"${a === sel ? ' stroke="currentColor" stroke-width="3"' : ""}/><text data-n="${esc(a)}" x="${x + 16}" y="${y + 4}" style="paint-order:stroke;stroke:var(--bg);stroke-width:4px;font-weight:${a === sel ? 700 : 400}">${esc(a)}</text>`,
      )
      .join("") +
    "</svg>";
}
const focusNode = (n) => {
  const svg = n.ownerSVGElement,
    a = n.dataset.n,
    near = new Set([a]);
  svg.querySelectorAll("g[data-s]").forEach((g) => {
    const on = g.dataset.s === a || g.dataset.r === a;
    g.classList.toggle("dim", !on);
    if (on) {
      near.add(g.dataset.s);
      near.add(g.dataset.r);
    }
  });
  svg.querySelectorAll("[data-n]").forEach((x) => x.classList.toggle("dim", !near.has(x.dataset.n)));
};
document.addEventListener("mouseover", (e) => {
  const n = e.target.closest?.("svg [data-n]");
  if (n) focusNode(n);
});
document.addEventListener("mouseout", (e) => {
  const n = e.target.closest?.("svg [data-n]");
  if (n) n.ownerSVGElement.querySelectorAll(".dim").forEach((x) => x.classList.remove("dim"));
});
