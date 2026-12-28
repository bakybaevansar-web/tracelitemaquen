// Граф: суммы при наведении на счёт и нажатии на стрелку, переход к графу счёта двойным нажатием.
const EASE = "cubic-bezier(0.2, 0.7, 0.2, 1)",
  DOUBLE = 320; // мс между нажатиями, которые считаем двойным
let focused = null, // { svg, key, target, point }: на чём сейчас показаны суммы
  pinned = null, // то же для нажатой стрелки: держится, пока её не снимут
  touch = false, // последнее действие было касанием
  freshTap = false, // касание только что показало суммы, профиль откроет следующее
  moving = false; // граф ещё едет к новому счёту, координаты неточны

const svgNode = (name, attrs, text) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (text !== undefined) el.textContent = text;
  return el;
};
const overlap = (a, b) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

function clearFocus() {
  if (!focused) return;
  const { svg } = focused;
  focused = null;
  svg.classList.remove("lit");
  svg.querySelectorAll(".dim, .on").forEach((x) => x.classList.remove("dim", "on"));
  svg.querySelectorAll(".sums").forEach((x) => x.remove());
}

// Видимая часть графа в координатах svg: подписи ставим туда, где их видно без прокрутки.
// Узкий граф стоит посередине широкого блока, поля по бокам тоже можно занимать.
function visibleArea(svg) {
  const s = svg.getBoundingClientRect(),
    c = svg.parentElement.getBoundingClientRect(),
    z = shown.get(svg).zoom,
    y = Math.max(c.top, 0) - s.top;
  return {
    x: (c.left - s.left + 4) / z,
    y: (y + 4) / z,
    w: (c.width - 8) / z,
    h: (Math.min(s.bottom, c.bottom, innerHeight) - s.top - y - 8) / z,
  };
}

// target: счёт (data-n) или стрелка (data-e). Для стрелки из цепочки показываем суммы всей цепочки.
function focusOn(svg, target, point) {
  const node = target.dataset.n,
    key = node === undefined ? "e" + target.dataset.e : "n" + node;
  if (focused?.svg === svg && focused.key === key) return;
  clearFocus();
  focused = { svg, key, target, point };
  // k: подписи сохраняют размер на экране при любом масштабе графа.
  const { edges, pos, zoom, width, height } = shown.get(svg),
    k = 1 / zoom,
    one = edges[target.dataset.e];
  const samePair = (t, x) =>
    t.sender_account === x.sender_account && t.receiver_account === x.receiver_account;
  const active = one
    ? edges.filter((t) => samePair(t, one) || (hl.has(one) && hl.has(t)))
    : edges.filter((t) => t.sender_account === node || t.receiver_account === node);
  const near = new Set(active.flatMap((t) => [t.sender_account, t.receiver_account]));
  if (node !== undefined) near.add(node);

  svg.classList.add("lit");
  svg.querySelectorAll("g[data-e]").forEach((g) => {
    const on = active.includes(edges[g.dataset.e]);
    g.classList.toggle("on", on);
    g.classList.toggle("dim", !on);
  });
  svg.querySelectorAll("[data-n]").forEach((x) => x.classList.toggle("dim", !near.has(x.dataset.n)));

  const layer = svgNode("g", { class: "sums" }),
    area = visibleArea(svg),
    whole = { x: 4, y: 4, w: width - 8, h: height - 8 };
  layer.style.setProperty("--u", k);
  svg.append(layer);
  // Занятые места: счета и их номера. Новые подписи добавляются сюда же и не перекрывают друг друга.
  const taken = [];
  svg.querySelectorAll("[data-n]").forEach((x) => {
    if (!near.has(x.dataset.n)) return;
    const b = x.getBBox();
    taken.push({ x: b.x - 2, y: b.y - 2, w: b.width + 4, h: b.height + 4 });
  });
  const line = (t) => [...pos.get(t.sender_account), ...pos.get(t.receiver_account)];

  // Бегущие точки показывают направление перевода.
  const dots = svgNode("g", { class: "sums" });
  svg.insertBefore(dots, svg.querySelector("circle"));
  for (const t of active) {
    const [x, y, u, v] = line(t);
    dots.append(svgNode("line", { class: "flow", x1: x, y1: y, x2: u, y2: v }));
  }

  // Подпись суммы на каждой стрелке. Несколько переводов между двумя счетами складываем.
  const pairs = [];
  for (const t of active) {
    if (one && samePair(t, one)) continue; // эта сумма уже в карточке
    const p = pairs.find((q) => samePair(q[0], t));
    if (p) p.push(t);
    else pairs.push([t]);
  }
  pairs.sort((a, b) => sumOf(b) - sumOf(a));
  let order = 0,
    missed = 0;
  for (const p of pairs) {
    const g = svgNode("g", { class: "sum" }),
      text = svgNode("text", {}, money(sumOf(p)) + (p.length > 1 ? ` (${p.length})` : ""));
    g.append(text);
    layer.append(g);
    const lw = text.getComputedTextLength() + 16 * k,
      lh = 24 * k,
      [x, y, u, v] = line(p[0]);
    const back = p[0].receiver_account === node;
    let place;
    for (const bounds of [area, whole]) {
      for (const dy of [0, -22 * k, 22 * k]) {
        for (const part of [0.6, 0.5, 0.7, 0.4, 0.8, 0.3, 0.2]) {
          const f = back ? 1 - part : part,
            b = { x: x + (u - x) * f - lw / 2, y: y + (v - y) * f - lh / 2 + dy, w: lw, h: lh };
          if (inside(b, bounds) && !taken.some((q) => overlap(b, q))) {
            place = b;
            break;
          }
        }
        if (place) break;
      }
      if (place) break;
    }
    if (!place) {
      g.remove();
      missed++;
      continue;
    }
    taken.push(place);
    g.style.setProperty("--k", Math.min(order++, 12));
    const worst = Math.max(...p.map((t) => t.score));
    g.prepend(
      svgNode("rect", {
        x: place.x,
        y: place.y,
        width: lw,
        height: lh,
        rx: 12 * k,
        stroke: p.some((t) => hl.has(t)) ? "#4da3ff" : color(worst),
      }),
    );
    text.setAttribute("x", place.x + 8 * k);
    text.setAttribute("y", place.y + 17 * k);
  }
  // Карточка: главное крупно, подробности строками ниже.
  const rows = one ? edgeRows(active.filter((t) => samePair(t, one))) : nodeRows(node, active.length);
  if (missed) rows.push([`Без подписи: ${transfers(missed)}`, "soft"]);
  const card = svgNode("g", { class: "sum-card" }),
    texts = rows.map(([text, cls]) => card.appendChild(svgNode("text", { class: cls || "" }, text)));
  layer.append(card);
  const w = Math.max(...texts.map((t) => t.getComputedTextLength())) + 24 * k,
    h = (rows.length * 20 + 16) * k;
  const [cx, cy] = one ? point : pos.get(node);
  // Ищем ближайшее место, где карточка не закрывает счета, суммы и по возможности стрелки.
  const cover = (box) =>
    taken.reduce((s, b) => s + overlap(box, b) * 8, 0) +
    active.reduce((s, t) => {
      const [x, y, u, v] = line(t);
      for (let f = 0.05; f < 1; f += 0.05)
        s += overlap(box, { x: x + (u - x) * f - 5, y: y + (v - y) * f - 5, w: 10, h: 10 });
      return s;
    }, 0);
  const lim = (v, from, size, own) => Math.max(from, Math.min(v, from + size - own));
  let box,
    best = Infinity;
  for (let dx = -w - 180 * k; dx <= 180 * k; dx += 20 * k)
    for (let dy = -h - 260 * k; dy <= 260 * k; dy += 14 * k) {
      const b = { x: lim(cx + dx, area.x, area.w, w), y: lim(cy + dy, area.y, area.h, h), w, h },
        cost = cover(b) + 3 * Math.hypot(b.x + w / 2 - cx, b.y + h / 2 - cy);
      if (cost < best) [box, best] = [b, cost];
    }
  card.prepend(svgNode("rect", { x: box.x, y: box.y, width: w, height: h, rx: 8 * k }));
  texts.forEach((t, i) => {
    t.setAttribute("x", box.x + 12 * k);
    t.setAttribute("y", box.y + (23 + i * 20) * k);
  });

  layer.dataset.missed = missed;
  layer.dataset.placed = order;
}
function edgeRows(list) {
  const [t] = list,
    way = [`${t.sender_account} → ${t.receiver_account}`];
  if (list.length === 1)
    return [[money(t.amount), "big"], way, [`${t.transaction_id}, ${shortTime(t)}`], [`Риск ${t.score}`]];
  const top = [...list].sort((a, b) => b.amount - a.amount).slice(0, 4);
  return [
    [`${money(sumOf(list))}, ${transfers(list.length)}`, "big"],
    way,
    ...top.map((x) => [`${x.transaction_id}, ${shortTime(x)}: ${money(x.amount)}`]),
    ...(list.length > 4 ? [[`Ещё ${transfers(list.length - 4)}`]] : []),
  ];
}
// Итоги счёта считаем по всему файлу, поэтому они совпадают с профилем, даже если на графе не все связи.
function nodeRows(a, drawn) {
  const inc = tx.filter((t) => t.receiver_account === a),
    out = tx.filter((t) => t.sender_account === a),
    all = inc.length + out.length;
  return [
    [`${a}, риск ${acc.get(a)}`, "big"],
    [`Поступило: ${money(sumOf(inc))} (${inc.length})`],
    [`Списано: ${money(sumOf(out))} (${out.length})`],
    ...(drawn < all ? [[`На графе ${drawn} из ${all} переводов`, "soft"]] : []),
  ];
}

// Возвращает подсветку к нажатой стрелке или убирает её совсем.
function unfocus() {
  if (pinned && !pinned.svg.isConnected) pinned = null;
  if (!pinned) {
    // Счёт, выбранный с клавиатуры, остаётся подсвеченным, даже если под неподвижной мышью сменился элемент.
    const node = document.activeElement?.closest?.("svg circle[data-n]:focus-visible");
    if (node && shown.has(node.ownerSVGElement)) return focusOn(node.ownerSVGElement, node);
    return clearFocus();
  }
  focusOn(pinned.svg, pinned.target, pinned.point);
}
// Наведение работает только на счетах. Стрелка на наведение не реагирует: её суммы открывает нажатие.
document.addEventListener("pointerover", (e) => {
  touch = e.pointerType === "touch";
  if (moving) return;
  const target = e.target.closest?.("svg [data-n]"),
    svg = target?.ownerSVGElement;
  if (!svg || !shown.has(svg)) return unfocus();
  const before = focused?.key;
  focusOn(svg, target);
  freshTap = touch && focused.key !== before;
});
// С клавиатуры: стрелки выбирают ближайший счёт в этом направлении, Enter открывает профиль.
document.addEventListener("focusin", (e) => {
  const node = e.target.closest?.("svg [data-n]"),
    svg = node?.ownerSVGElement;
  if (svg && shown.has(svg) && !moving) focusOn(svg, node);
});
document.addEventListener("focusout", (e) => {
  if (e.target.closest?.("svg [data-n]") && !e.relatedTarget?.closest?.("svg [data-n]")) unfocus();
});
document.addEventListener("keydown", (e) => {
  const node = e.target.closest?.("svg circle[data-n]"),
    svg = node?.ownerSVGElement;
  if (!svg || !shown.has(svg)) return;
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    return openProfile(node.dataset.n);
  }
  const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
  if (!way) return;
  e.preventDefault();
  const { pos } = shown.get(svg),
    [x, y] = pos.get(node.dataset.n);
  let best = null,
    bestCost = Infinity;
  for (const [a, [u, v]] of pos) {
    const along = (u - x) * way[0] + (v - y) * way[1],
      aside = Math.abs((u - x) * way[1]) + Math.abs((v - y) * way[0]);
    if (along > 1 && along + 2 * aside < bestCost) [best, bestCost] = [a, along + 2 * aside];
  }
  if (!best) return;
  const next = svg.querySelector(`circle[data-n="${CSS.escape(best)}"]`);
  node.setAttribute("tabindex", -1);
  next.setAttribute("tabindex", 0);
  next.focus();
});
document.addEventListener("pointerout", (e) => {
  if (e.pointerType !== "touch" && !e.relatedTarget) unfocus(); // указатель ушёл за пределы страницы
});
// Нажатие на стрелку показывает её суммы, повторное нажатие, нажатие мимо или Esc убирает.
document.addEventListener("click", (e) => {
  const svg = e.target.closest?.("#g, #gv")?.querySelector("svg");
  if (!svg || moving || e.target.closest("[data-n]")) return;
  const target = e.target.closest("[data-e]"),
    same = target && pinned?.target === target;
  pinned = null;
  if (!target || same) return clearFocus();
  const r = svg.getBoundingClientRect(),
    z = shown.get(svg).zoom;
  focusOn(svg, target, [(e.clientX - r.left) / z, (e.clientY - r.top) / z]);
  pinned = focused;
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !pinned) return;
  if (pinned.svg.closest("dialog")) e.preventDefault(); // первый Esc снимает стрелку, второй закрывает окно
  pinned = null;
  clearFocus();
});

// Одно нажатие на счёт открывает профиль, двойное переводит граф к этому счёту.
let lastTap = { a: "", at: 0 },
  profileTimer;
document.addEventListener("click", (e) => {
  const node = e.target.closest?.("svg [data-n]");
  if (!node) return;
  const a = node.dataset.n,
    twice = lastTap.a === a && e.timeStamp - lastTap.at < DOUBLE;
  clearTimeout(profileTimer);
  lastTap = twice ? { a: "", at: 0 } : { a, at: e.timeStamp };
  if (twice) goToAccount(a, node.ownerSVGElement);
  else if (!freshTap) profileTimer = setTimeout(() => openProfile(a), DOUBLE);
  freshTap = false;
});

let trail = []; // пройденные счета, чтобы можно было вернуться
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("[data-go], [data-back]");
  if (!b) return;
  if (b.dataset.go !== undefined) return goToAccount(b.dataset.go);
  goToAccount(trail.pop(), $("g").querySelector("svg"), true);
});
function goToAccount(a, svg, back) {
  const from = $("ac").value,
    dialog = svg?.closest("dialog");
  document.querySelectorAll("dialog[open]:not(#tour)").forEach((d) => d.close());
  if (!$("gm").querySelector("[data-back]")) trail = back ? trail : [];
  if (a !== from && !back) trail.push(from);
  const say = () => {
    const prev = trail[trail.length - 1];
    $("gm").innerHTML =
      `Граф счёта ${esc(a)}.` + (prev ? ` <button data-back>Вернуться к ${esc(prev)}</button>` : "");
  };
  const circle = (root) => root?.querySelector(`circle[data-n="${CSS.escape(a)}"]`);
  const center = (root) => {
    const r = circle(root)?.getBoundingClientRect();
    return r && [r.left + r.width / 2, r.top + r.height / 2];
  };
  const swap = (start) => {
    pinned = null;
    clearFocus();
    $("ac").value = a;
    $("gs").value = "";
    graphView();
    say();
    if (!start) {
      $("gr").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
      return;
    }
    // Выбранный счёт плавно переезжает с прежнего места в центр нового графа.
    moving = true;
    setTimeout(() => (moving = false), 520);
    requestAnimationFrame(() => {
      const next = $("g").querySelector("svg"),
        end = center(next);
      if (end)
        next.animate(
          [{ transform: `translate(${start[0] - end[0]}px, ${start[1] - end[1]}px)` }, { transform: "none" }],
          { duration: 500, easing: EASE },
        );
    });
  };
  const start = !dialog && center(svg);
  if (!start || calm.matches) return swap(calm.matches && start ? null : start);
  if (a === from) {
    // Граф этого счёта уже открыт: отмечаем его коротким импульсом.
    circle(svg).animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.7)" }, { transform: "scale(1)" }],
      400,
    );
    return;
  }
  // Прежний граф гаснет, на экране остаётся только выбранный счёт.
  pinned = null;
  clearFocus();
  moving = true;
  svg.querySelectorAll("g, [data-n]").forEach((x) => {
    if (x.dataset.n !== a) x.animate({ opacity: 0 }, { duration: 200, easing: "ease-out", fill: "forwards" });
  });
  setTimeout(() => (svg.isConnected ? swap(center(svg)) : (moving = false)), 210);
}
