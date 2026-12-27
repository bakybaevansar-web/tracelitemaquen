// Карта месяца: все операции на одном экране. По горизонтали день, по вертикали время суток, размер зависит от суммы.
// Рисуем на canvas, поэтому карта остаётся быстрой и на 50 000 операций.
const PAD = { left: 60, right: 22, top: 28, bottom: 30 };
const MONTH_OF = "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(
  " ",
);
const dayName = (time) => `${new Date(time).getUTCDate()} ${MONTH_OF[new Date(time).getUTCMonth()]}`;
const clock = (time) => new Date(time).toISOString().slice(11, 16);
let view = null, // размеры и шкалы карты
  points = [], // { t, x, y, r } в порядке времени
  quietLayer = null, // готовый слой с обычными операциями
  glow = null, // свечение вокруг операции с высоким риском
  picked = null, // выделенный участок { from, to, h0, h1 }
  playing = null, // проигрывание месяца
  aimed = null; // операция под указателем

function canvasOf(w, h, dpr) {
  const c = document.createElement("canvas");
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const g = c.getContext("2d");
  g.scale(dpr, dpr);
  return [c, g];
}
function buildMap() {
  const w = $("map").clientWidth,
    h = $("map").clientHeight,
    dpr = Math.min(2, devicePixelRatio || 1);
  if (!w || !tx.length) return;
  let first = Infinity,
    last = 0,
    top = 0;
  for (const t of tx) {
    first = Math.min(first, t.time);
    last = Math.max(last, t.time);
    top = Math.max(top, t.amount);
  }
  const start = Math.floor(first / DAY) * DAY,
    days = Math.floor(last / DAY) - Math.floor(first / DAY) + 1,
    plotW = w - PAD.left - PAD.right,
    plotH = h - PAD.top - PAD.bottom;
  view = {
    w,
    h,
    dpr,
    start,
    days,
    end: start + days * DAY,
    x: (time) => PAD.left + ((time - start) / (days * DAY)) * plotW,
    y: (time) => PAD.top + ((time % DAY) / DAY) * plotH,
    plotH,
  };
  const small = tx.length > 5000 ? 0.9 : w < 500 ? 1.1 : 1.4,
    grow = w < 500 ? 6 : 9;
  points = tx
    .map((t) => ({ t, x: view.x(t.time), y: view.y(t.time), r: small + grow * Math.sqrt(t.amount / top) }))
    .sort((a, b) => a.t.time - b.t.time);
  const mc = $("mc");
  mc.width = Math.round(w * dpr);
  mc.height = Math.round(h * dpr);
  let g;
  [quietLayer, g] = canvasOf(w, h, dpr);
  for (const p of points) if (!isHigh(p.t)) drawQuiet(g, p);
  [glow, g] = canvasOf(128, 128, 1);
  const shade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  shade.addColorStop(0, "rgba(255,106,69,.6)");
  shade.addColorStop(1, "rgba(255,106,69,0)");
  g.fillStyle = shade;
  g.fillRect(0, 0, 128, 128);
  const high = points.filter((p) => isHigh(p.t)).length;
  mc.setAttribute(
    "aria-label",
    `Карта операций: всего ${tx.length} за ${days} ${plural(days, "день", "дня", "дней")}, с высоким риском ${high}. Стрелки влево и вправо переходят между операциями с высоким риском, Enter открывает операцию.`,
  );
  paintMap();
  showPick();
}
function drawQuiet(g, p) {
  g.globalAlpha = p.t.score >= 40 ? 0.95 : tx.length > 5000 ? 0.28 : 0.55;
  g.fillStyle = p.t.score >= 40 ? color(p.t.score) : "#8fa0dc";
  g.beginPath();
  g.arc(p.x, p.y, p.r, 0, 7);
  g.fill();
  g.globalAlpha = 1;
}
// until: момент проигрывания; quiet: слой с обычными операциями; flashes: вспышки только что появившихся.
function paintMap(until = Infinity, quiet = quietLayer, seenAt = null, now = 0) {
  if (!view) return;
  const g = $("mc").getContext("2d"),
    { w, h, dpr, start, days, x, y, plotH } = view;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.fillStyle = "rgba(111,134,255,.10)";
  g.fillRect(0, PAD.top, w, plotH / 4);
  g.font = "12px Onest, system-ui, sans-serif";
  g.textBaseline = "alphabetic";
  for (const hour of [0, 6, 12, 18]) {
    const line = PAD.top + (plotH * hour) / 24;
    g.fillStyle = "#26304f";
    g.fillRect(0, Math.round(line), w, 1);
    g.fillStyle = "#97a2c4";
    g.fillText(`${pad(hour)}:00`, 16, line + (hour ? -6 : -8));
  }
  if (w > 500) g.fillText("ночь", 16, PAD.top + plotH / 8 + 4);
  const step = Math.max(1, Math.ceil(days / Math.max(2, Math.floor((w - PAD.left) / 92))));
  g.textAlign = "center";
  for (let d = 0; d < days; d += step) {
    const time = start + d * DAY + DAY / 2;
    g.fillText(
      `${new Date(time).getUTCDate()} ${MONTH_OF[new Date(time).getUTCMonth()].slice(0, 3)}`,
      x(time),
      h - 10,
    );
  }
  g.textAlign = "left";
  g.drawImage(quiet, 0, 0, w, h);
  const lit = (t) => (playing?.lit.get(t) ?? t.time) <= until;
  g.lineWidth = 1.5;
  g.strokeStyle = "rgba(255,194,163,.75)";
  for (const s of schemes) {
    const list = [...s.edges].sort((a, b) => a.time - b.time).filter(lit);
    if (list.length < 2) continue;
    g.beginPath();
    list.forEach((t, i) => g[i ? "lineTo" : "moveTo"](x(t.time), y(t.time)));
    g.stroke();
  }
  const hot = points.filter((p) => isHigh(p.t) && p.t.time <= until);
  g.globalCompositeOperation = "lighter";
  // Несколько операций подряд почти в одной точке: светим один раз, иначе пятно забивает карту.
  const near = [];
  for (const p of hot) {
    if (!lit(p.t) || near.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 14)) continue;
    near.push(p);
    const size = w < 500 ? 8 + p.r * 2.6 : 14 + p.r * 3.4;
    g.drawImage(glow, p.x - size, p.y - size, size * 2, size * 2);
  }
  g.globalCompositeOperation = "source-over";
  for (const p of hot) {
    if (!lit(p.t)) {
      drawQuiet(g, { ...p, t: { score: 0 } });
      continue;
    }
    g.fillStyle = "#ff6a45";
    g.strokeStyle = "#0b1022";
    g.lineWidth = 1;
    g.beginPath();
    g.arc(p.x, p.y, p.r, 0, 7);
    g.fill();
    g.stroke();
    const age = seenAt?.has(p.t) ? (now - seenAt.get(p.t)) / 700 : 1;
    if (age < 1) {
      g.strokeStyle = `rgba(255,220,205,${1 - age})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(p.x, p.y, p.r + 34 * age, 0, 7);
      g.stroke();
    }
  }
  if (aimed) {
    g.strokeStyle = "#e8ecfa";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(aimed.x, aimed.y, aimed.r + 4, 0, 7);
    g.stroke();
  }
}

// ---------- Подсказка и выбор операции ----------
function nearest(x, y) {
  let best = null,
    bestCost = 18;
  for (const p of points) {
    const cost = Math.hypot(p.x - x, p.y - y) - p.r * 0.5 - (isHigh(p.t) ? 5 : 0);
    if (cost < bestCost) [best, bestCost] = [p, cost];
  }
  return best;
}
function aim(p) {
  if (p === aimed) return;
  aimed = p;
  const tip = $("mtip");
  tip.hidden = !p;
  if (!playing) paintMap();
  if (!p) return;
  const t = p.t,
    scheme = schemeOf.get(t);
  tip.innerHTML = `<b>${money(t.amount)}</b><span>${esc(t.sender_account)} → ${esc(t.receiver_account)}</span><span>${dayName(t.time)}, ${clock(t.time)}. Риск ${t.score}</span>${scheme ? `<span class="soft">${esc(scheme.kind)}</span>` : ""}`;
  const w = tip.offsetWidth,
    h = tip.offsetHeight,
    left = p.x + 16 + w > view.w ? p.x - w - 16 : p.x + 16;
  tip.style.transform = `translate(${Math.max(4, left)}px, ${Math.max(4, Math.min(p.y + 12, view.h - h - 4))}px)`;
}

// ---------- Выделение участка ----------
const inPick = (t) =>
  !picked ||
  (t.time >= picked.from &&
    t.time < picked.to &&
    (t.time % DAY) / H >= picked.h0 &&
    (t.time % DAY) / H < picked.h1);
const pickText = () =>
  `${dayName(picked.from)}${Math.floor(picked.from / DAY) === Math.floor((picked.to - 1) / DAY) ? "" : ` – ${dayName(picked.to - 1)}`}, ${pad(picked.h0)}:00–${pad(picked.h1)}:00`;
function showPick() {
  const box = $("mpick"),
    chip = $("mchip");
  box.hidden = chip.hidden = $("mres").hidden = !picked;
  if (!picked || !view) return;
  const x0 = view.x(picked.from),
    x1 = view.x(picked.to),
    y0 = PAD.top + (view.plotH * picked.h0) / 24,
    y1 = PAD.top + (view.plotH * picked.h1) / 24;
  box.style.cssText = `left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px`;
  const list = tx.filter(inPick),
    high = list.filter(isHigh).length;
  $("mres").innerHTML =
    `${pickText()}: операций ${list.length}, высокий риск ${high} <button data-pick="show">Показать в таблице</button> <button data-pick="clear">Снять</button>`;
  chip.innerHTML = `Участок карты: ${pickText()} <button data-pick="clear" aria-label="Снять выделение на карте">×</button>`;
}
// Границы участка округляем до суток и часов: так выделение легко назвать словами.
function setPick(x0, y0, x1, y1) {
  const time = (x) => view.start + ((x - PAD.left) / (view.w - PAD.left - PAD.right)) * view.days * DAY,
    hour = (y) => ((y - PAD.top) / view.plotH) * 24,
    clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const from = clamp(Math.floor(time(Math.min(x0, x1)) / DAY) * DAY, view.start, view.end - DAY),
    to = clamp(Math.ceil(time(Math.max(x0, x1)) / DAY) * DAY, from + DAY, view.end),
    h0 = clamp(Math.floor(hour(Math.min(y0, y1))), 0, 23),
    h1 = clamp(Math.ceil(hour(Math.max(y0, y1))), h0 + 1, 24);
  picked = { from, to, h0, h1 };
  showPick();
  risks();
}
function clearPick() {
  if (!picked) return;
  picked = null;
  showPick();
  risks();
}

// ---------- Проигрывание месяца ----------
// Операция с высоким риском останавливает время на мгновение, поэтому цепочки видны по шагам.
const SWEEP = 8000,
  HOLD = 110;
function playMap() {
  if (playing) return stopMap();
  if (!view) return;
  aim(null);
  const hot = points.filter((p) => isHigh(p.t)).map((p) => p.t),
    total = view.end - view.start,
    [layer, g] = canvasOf(view.w, view.h, view.dpr),
    seenAt = new Map();
  playing = { lit: litTimes(), begin: performance.now(), frame: 0 };
  let drawn = 0,
    passed = 0;
  $("play").querySelector("b").textContent = "Остановить";
  $("play").classList.add("on");
  $("map").classList.add("playing");
  const step = (now) => {
    if (!playing) return;
    const e = now - playing.begin;
    while (passed < hot.length && e >= ((hot[passed].time - view.start) / total) * SWEEP + passed * HOLD)
      passed++;
    const holdEnd = passed ? ((hot[passed - 1].time - view.start) / total) * SWEEP + passed * HOLD : 0;
    const time =
      passed && e < holdEnd ? hot[passed - 1].time : view.start + ((e - passed * HOLD) / SWEEP) * total;
    while (drawn < points.length && points[drawn].t.time <= time) {
      if (!isHigh(points[drawn].t)) drawQuiet(g, points[drawn]);
      drawn++;
    }
    const found = hot.filter((t) => (playing.lit.get(t) ?? t.time) <= time);
    for (const t of found) if (!seenAt.has(t)) seenAt.set(t, now);
    paintMap(time, layer, seenAt, now);
    const cursor = $("mcur");
    cursor.hidden = false;
    cursor.style.transform = `translateX(${view.x(Math.min(time, view.end))}px)`;
    $("now").textContent =
      `${dayName(Math.min(time, view.end - 1))}, ${clock(Math.min(time, view.end - 1))}. Высокий риск: ${found.length} на ${money(sumOf(found))}`;
    if (time >= view.end) return stopMap();
    playing.frame = requestAnimationFrame(step);
  };
  playing.frame = requestAnimationFrame(step);
}
function stopMap() {
  if (!playing) return;
  cancelAnimationFrame(playing.frame);
  playing = null;
  $("mcur").hidden = true;
  $("play").querySelector("b").textContent = "Проиграть месяц";
  $("play").classList.remove("on");
  $("map").classList.remove("playing");
  const high = tx.filter(isHigh);
  $("now").textContent = high.length ? `Высокий риск: ${high.length} на ${money(sumOf(high))}` : "";
  paintMap();
}

// ---------- События ----------
function bindMap() {
  const mc = $("mc");
  let down = null; // начало выделения мышью
  const at = (e) => {
    const r = mc.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  mc.tabIndex = 0;
  mc.addEventListener("pointermove", (e) => {
    if (playing || e.pointerType === "touch") return;
    const [x, y] = at(e);
    if (down && (down.moved || Math.hypot(x - down.x, y - down.y) > 6)) {
      down.moved = true;
      aim(null);
      const box = $("mpick");
      box.hidden = false;
      box.style.cssText = `left:${Math.min(x, down.x)}px;top:${Math.min(y, down.y)}px;width:${Math.abs(x - down.x)}px;height:${Math.abs(y - down.y)}px`;
      return;
    }
    const p = nearest(x, y);
    mc.style.cursor = p ? "pointer" : "crosshair";
    aim(p);
  });
  mc.addEventListener("pointerdown", (e) => {
    if (playing || e.pointerType === "touch" || e.button) return;
    const [x, y] = at(e);
    down = { x, y, moved: false };
    mc.setPointerCapture(e.pointerId);
  });
  mc.addEventListener("pointerup", (e) => {
    if (!down) return;
    const [x, y] = at(e),
      { moved } = down;
    if (moved) setPick(down.x, down.y, x, y);
    down = moved ? { skip: true } : null; // нажатие после выделения не должно открывать операцию
  });
  mc.addEventListener("pointercancel", () => ((down = null), showPick()));
  mc.addEventListener("pointerleave", () => aim(null));
  let tapped = null;
  mc.addEventListener("click", (e) => {
    if (playing) return stopMap();
    if (down?.skip) return void (down = null);
    const p = nearest(...at(e));
    // На телефоне первое касание показывает подсказку, второе открывает операцию.
    if (e.pointerType === "touch" && p && tapped !== p) {
      tapped = p;
      return aim(p);
    }
    tapped = null;
    if (p) openOperation(p.t.transaction_id);
    else aim(null);
  });
  mc.addEventListener("keydown", (e) => {
    const hot = points.filter((p) => isHigh(p.t));
    if (!hot.length || playing) return;
    const i = hot.indexOf(aimed);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = e.key === "ArrowRight" ? i + 1 : i < 0 ? hot.length - 1 : i - 1;
      aim(hot[(next + hot.length) % hot.length]);
    } else if (e.key === "Enter" && aimed) openOperation(aimed.t.transaction_id);
    else if (e.key === "Escape") aim(null);
  });
  mc.addEventListener("blur", () => aim(null));
  $("play").onclick = playMap;
  $("play").hidden = calm.matches;
  document.addEventListener("click", (e) => {
    const kind = e.target.dataset?.pick;
    if (kind === "clear") clearPick();
    if (kind === "show") $("risks").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
  });
  let wait;
  new ResizeObserver(() => {
    cancelAnimationFrame(wait);
    wait = requestAnimationFrame(() => {
      if ($("map").clientWidth === view?.w && $("map").clientHeight === view?.h) return;
      stopMap();
      aimed = null;
      buildMap();
    });
  }).observe($("map"));
}
