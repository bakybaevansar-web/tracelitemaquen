// Масштаб графа: жест двумя пальцами на тачпаде, Ctrl и колесо мыши, кнопки.
// Обычная прокрутка двумя пальцами не перехватывается: ею двигают граф и страницу.
const ZOOM_MIN = 0.4,
  ZOOM_MAX = 4;
const zoomBars = new Map(); // блок графа и его панель кнопок

function showZoom(el) {
  const svg = el.querySelector("svg"),
    bar = zoomBars.get(el);
  if (!svg || !bar) return;
  const { zoom } = shown.get(svg);
  bar.querySelector("output").textContent = `${Math.round(zoom * 100)}%`;
  bar.querySelector("[data-zoom=out]").disabled = zoom <= ZOOM_MIN;
  bar.querySelector("[data-zoom=in]").disabled = zoom >= ZOOM_MAX;
}
// Точка под указателем остаётся на месте. Без указателя (кнопки) держим центр видимой части.
function zoomGraph(el, zoom, clientX, clientY) {
  const svg = el.querySelector("svg"),
    view = shown.get(svg);
  if (!view) return;
  const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
  if (next === view.zoom) return;
  const box = el.getBoundingClientRect(),
    x = clientX ?? box.left + el.clientWidth / 2,
    y = clientY ?? box.top + el.clientHeight / 2;
  // Высоту блока закрепляем, чтобы страница ниже графа не прыгала.
  if (!el.style.height) el.style.height = `${Math.max(box.height, 360)}px`;
  const before = svg.getBoundingClientRect(),
    px = (x - before.left) / view.zoom,
    py = (y - before.top) / view.zoom;
  view.zoom = next;
  svg.setAttribute("width", view.width * next);
  svg.setAttribute("height", view.height * next);
  const after = svg.getBoundingClientRect();
  el.scrollLeft += after.left + px * next - x;
  el.scrollTop += after.top + py * next - y;
  showZoom(el);
  refreshSums(svg);
}
// Суммы на экране сохраняют размер, поэтому после смены масштаба расставляем их заново.
let sumsTimer;
function refreshSums(svg) {
  clearTimeout(sumsTimer);
  if (focused?.svg !== svg) return;
  svg.querySelectorAll(".sums").forEach((x) => (x.style.visibility = "hidden"));
  sumsTimer = setTimeout(() => {
    if (focused?.svg !== svg) return;
    const { key, target, point } = focused,
      wasPinned = pinned?.key === key;
    clearFocus();
    focusOn(svg, target, point);
    if (wasPinned) pinned = focused;
  }, 120);
}

// В окне схемы панель стоит над графом, под заголовком.
for (const id of ["g", "gv"]) {
  const el = document.getElementById(id),
    bar = document.createElement("div");
  bar.className = "zoom";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Масштаб графа");
  bar.innerHTML =
    '<button data-zoom="out" aria-label="Уменьшить граф">−</button><output>100%</output><button data-zoom="in" aria-label="Увеличить граф">+</button><button data-zoom="reset">Сбросить</button>';
  el.before(bar);
  zoomBars.set(el, bar);
  bar.addEventListener("click", (e) => {
    const kind = e.target.dataset.zoom,
      svg = el.querySelector("svg");
    if (!kind || !svg) return;
    const { zoom } = shown.get(svg);
    zoomGraph(el, kind === "reset" ? 1 : kind === "in" ? zoom * 1.25 : zoom / 1.25);
  });
  // Chrome, Edge и Firefox сообщают о жесте на тачпаде как о колесе с Ctrl.
  el.addEventListener(
    "wheel",
    (e) => {
      const svg = el.querySelector("svg");
      if (!e.ctrlKey || !svg) return;
      e.preventDefault(); // иначе браузер увеличит всю страницу
      const step = Math.max(-25, Math.min(25, e.deltaMode ? e.deltaY * 16 : e.deltaY));
      zoomGraph(el, shown.get(svg).zoom * Math.exp(-step * 0.01), e.clientX, e.clientY);
    },
    { passive: false },
  );
  // Safari присылает отдельные события жеста.
  let from = 1;
  el.addEventListener("gesturestart", (e) => {
    e.preventDefault();
    from = shown.get(el.querySelector("svg"))?.zoom || 1;
  });
  el.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    zoomGraph(el, from * e.scale, e.clientX, e.clientY);
  });
}
