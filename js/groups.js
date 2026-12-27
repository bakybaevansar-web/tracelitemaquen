// Фильтр таблицы рисков и схемы (группы связанных счетов): метка в строке и граф группы.
// Что означает каждая схема, простыми словами (для отчёта).
const SCHEME_INFO = {
  "Круговое движение средств":
    "Средства последовательно прошли через несколько счетов и вернулись первому отправителю. Очевидная экономическая цель операций отсутствует.",
  "Сбор средств":
    "За короткое время на один счёт поступили переводы от нескольких отправителей. Характерно для сбора средств пострадавших лиц, но возможно и у торговых организаций.",
  "Веерная рассылка":
    "За короткое время с одного счёта выполнены переводы нескольким получателям. Затрудняет возврат средств, но возможно и при выплате заработной платы.",
  "Транзит по частям":
    "Поступившие средства в течение часа переведены далее другими суммами, что затрудняет установление их источника.",
  "Цепочка посредников":
    "Средства последовательно прошли через несколько счетов-посредников, каждый из которых перевёл далее почти всю полученную сумму.",
  "Связанные переводы": "Несколько счетов связаны переводами с высоким риском.",
};
const MAX_SCHEMES = 30; // больше в списке фильтра уже неудобно
let schemes = [],
  schemeOf = new Map(); // операция -> её схема
function findSchemes() {
  schemes = groups(tx).filter((g) => g.accounts.length >= 3);
  schemeOf = new Map(schemes.flatMap((g) => g.edges.map((t) => [t, g])));
  setFilter("");
}
// Фильтр в два шага: сначала вид (риск, схема, проверка), затем уточнение. Второй список виден, только когда нужен.
function filterOptions(kind) {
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
      ["yes", "Отмеченные для проверки"],
      ["no", "Высокий риск, не отмечены"],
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
function passesFilter(t) {
  const kind = $("lv").value,
    v = $("sc").value;
  if (kind === "risk") return level(t.score) === v;
  if (kind === "scheme") return v === "" ? schemeOf.has(t) : schemeOf.get(t) === schemes[v];
  if (kind === "check")
    return v === "yes"
      ? marked.has(t.transaction_id)
      : level(t.score) === "высокий" && !marked.has(t.transaction_id);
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
  draw($("gv"), g.edges.slice(0, 60), g.center);
  hl = before;
  $("gd").showModal();
});
