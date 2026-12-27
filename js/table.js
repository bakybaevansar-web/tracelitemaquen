// Таблицы операций: фильтры, показ частями, раскрытие и управление с клавиатуры.
const PAGE = 100; // столько строк показываем сразу, остальные добавляются при прокрутке: большой файл не тормозит
const SORTS = { score: byPriority, amount: (a, b) => b.amount - a.amount };
let found = [], // операции, прошедшие фильтр, в порядке показа
  limit = PAGE;

function rowHtml(t, first) {
  const id = esc(t.transaction_id),
    st = STATUSES[statusOf(t.transaction_id)];
  return `<tr data-row="${id}" title="Двойной щелчок: показать связи и посредников" aria-expanded="false"${st ? ` class="mk" style="--stamp:${st.color}"` : ""} tabindex="${first ? 0 : -1}"><td data-mark="${st?.label || ""}">▸ ${id}<td>${esc(t.sender_account)} → ${esc(t.receiver_account)}<td>${t.amount.toLocaleString("ru-RU")}<td>${schemeTag(t)}<td style="color:${color(t.score)}"><b>${t.score}</b></tr><tr hidden><td colspan="5" style="text-align:left;white-space:normal"></tr>`;
}
function table(el, rows) {
  el.innerHTML =
    '<tr class="hd"><th scope="col">ID<th scope="col">Отправитель → получатель<th scope="col">Сумма, ₸<th scope="col">Схема<th scope="col">Риск</tr>' +
    rows.map((t, i) => rowHtml(t, !i)).join("");
}
// Подробности строим при раскрытии: так таблица остаётся быстрой.
function detail(t) {
  const id = esc(t.transaction_id);
  return `${esc(t.timestamp)}, ${esc(t.city)}, ${esc(t.channel)}, счёт отправителя открыт ${t.age} дн. назад${scoreBreakdown(t)}${modelLine(t)}<div class="bar"><button data-id="${id}">Спросить ассистента</button> <button data-g="${id}">Граф связей</button></div>${reviewForm(t.transaction_id)}`;
}
function toggle(row) {
  const box = row.nextElementSibling;
  if (box.hidden) box.cells[0].innerHTML = detail(findOp(row.dataset.row));
  box.hidden = !box.hidden;
  row.setAttribute("aria-expanded", String(!box.hidden));
  row.cells[0].textContent = (box.hidden ? "▸" : "▾") + row.cells[0].textContent.slice(1);
}
document.addEventListener("click", (e) => {
  const row = e.target.closest?.("tr[data-row]");
  if (!row || e.target.closest("[data-scheme]")) return;
  focusRow(row);
  toggle(row);
});
// На таблицу приходится одна остановка Tab, внутри работают стрелки, Home, End, Enter и пробел.
function focusRow(row) {
  row.parentElement.querySelectorAll('tr[data-row][tabindex="0"]').forEach((r) => (r.tabIndex = -1));
  row.tabIndex = 0;
  row.focus({ preventScroll: true });
}
document.addEventListener("keydown", (e) => {
  const row = e.target;
  if (!row.matches?.("tr[data-row]")) return;
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    return toggle(row);
  }
  const rows = [...row.parentElement.querySelectorAll("tr[data-row]")],
    i = rows.indexOf(row),
    next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  if (!rows[next]) return;
  focusRow(rows[next]);
  rows[next].scrollIntoView({ block: "nearest" });
});

// Что ищем: номер, счёт, город, сумма или название схемы.
const searchText = (t) =>
  `${t.transaction_id} ${t.sender_account} ${t.receiver_account} ${t.city} ${t.amount} ${schemeOf.get(t)?.kind || ""}`.toLowerCase();
// e: событие; при наборе в поиске строки не анимируем, чтобы таблица не мигала.
function risks(e) {
  const q = $("q")
    .value.toLowerCase()
    .trim()
    .replace(/(\d)\s+(?=\d)/g, "$1"); // «950 000» ищем как 950000
  found = tx.filter((t) => passesFilter(t) && (!q || searchText(t).includes(q))).sort(SORTS[$("so").value]);
  limit = PAGE;
  $("tb").classList.toggle("fresh", e?.type !== "input");
  table($("tb"), found.slice(0, limit));
  $("none").hidden = found.length > 0;
}
document.addEventListener(
  "scroll",
  (e) => {
    const box = e.target,
      body = document.getElementById("tb").tBodies[0];
    if (limit >= found.length || !box.contains?.(body) || box === document) return;
    if (box.scrollTop + box.clientHeight < box.scrollHeight - 800) return;
    const rows = found.slice(limit, limit + PAGE);
    body.insertAdjacentHTML("beforeend", rows.map((t) => rowHtml(t)).join(""));
    limit += PAGE;
  },
  true,
);
// Из ассистента: показать одну операцию раскрытой.
function openOperation(id) {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  setFilter("");
  $("q").value = id;
  risks();
  const row = $("tb").querySelector(`tr[data-row="${CSS.escape(id)}"]`);
  if (row?.nextElementSibling.hidden) toggle(row);
  $("lv").scrollIntoView({ ...smooth(), block: "start" });
}
