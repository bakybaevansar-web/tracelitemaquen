// Фильтр таблицы рисков и схемы (группы связанных счетов): метка в строке и граф группы.
const MAX_SCHEMES = 30; // больше в списке фильтра уже неудобно
// Фильтр в два шага: сначала вид (риск, схема, проверка), затем уточнение. Второй список виден, только когда нужен.
const inReview = (t, v) =>
  v === "new" ? t.score >= 70 && !statusOf(t.transaction_id) : statusOf(t.transaction_id) === v;
function filterOptions(kind) {
  const count = (v) => tx.filter((t) => inReview(t, v)).length;
  if (kind === "risk")
    return ["высокий", "средний", "низкий"].map((l) => [
      l,
      `${l[0].toUpperCase() + l.slice(1)} риск: ${tx.filter((t) => level(t.score) === l).length}`,
    ]);
  if (kind === "scheme")
    return [
      ["", schemes.length ? `Все схемы: ${schemes.length}` : "Схем не найдено"],
      ...schemes.slice(0, MAX_SCHEMES).map((g, i) => [i, `${g.scheme}, счетов: ${g.accounts.length}`]),
    ];
  if (kind === "check")
    return [
      ["new", `Высокий риск, не рассмотрены: ${count("new")}`],
      ["check", `На проверке: ${count("check")}`],
      ["confirmed", `Подозрение подтверждено: ${count("confirmed")}`],
      ["false", `Ложная тревога: ${count("false")}`],
    ];
  return [];
}
function setFilter(kind, value) {
  const options = filterOptions(kind);
  $("lv").value = kind;
  $("sc").innerHTML = options.map(([v, text]) => `<option value="${v}">${esc(text)}</option>`).join("");
  $("sc").hidden = !options.length;
  if (value !== undefined) $("sc").value = value;
}
// После нового заключения обновляем только числа в списке: строка остаётся на месте, пока аналитик с ней работает.
function refreshCheckOptions() {
  if ($("lv").value === "check")
    filterOptions("check").forEach(([, text], i) => ($("sc").options[i].textContent = text));
}
function passesFilter(t) {
  const kind = $("lv").value,
    v = $("sc").value;
  if (kind === "risk") return level(t.score) === v;
  if (kind === "scheme") return v === "" ? schemeOf.has(t) : schemeOf.get(t) === schemes[v];
  if (kind === "held") return t.held >= 1;
  if (kind === "check") return inReview(t, v);
  return true;
}
function schemeTag(t) {
  const g = schemeOf.get(t);
  if (!g) return "";
  return `<button class="tag" data-scheme="${schemes.indexOf(g)}" title="${esc(g.scheme)}. Показать граф схемы">${esc(g.kind)}</button>`;
}
document.addEventListener("click", (e) => {
  const tag = e.target.closest?.("[data-scheme]");
  if (!tag) return;
  const g = schemes[tag.dataset.scheme];
  $("gh").textContent = `${g.scheme}. Счетов: ${g.accounts.length}, переводов: ${g.edges.length}`;
  const before = hl;
  hl = new Set();
  $("gd").showModal();
  draw($("gv"), g.edges.slice(0, MAX_EDGES), g.center);
  $("gvl").textContent = edgeNote(MAX_EDGES, g.edges.length);
  hl = before;
});
