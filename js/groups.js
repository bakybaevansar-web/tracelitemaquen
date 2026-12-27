// Фильтр таблицы рисков и схемы (группы связанных счетов): метка в строке и граф группы.
// Что означает каждая схема, простыми словами (для отчёта).
const SCHEME_INFO = {
  Круг: "Деньги прошли через несколько счетов и вернулись к первому отправителю. Обычного смысла в таком движении нет.",
  "Сбор средств":
    "Много разных людей за короткое время перевели деньги на один счёт. Так собирают деньги обманутых, но так же выглядит и магазин.",
  "Веерная рассылка":
    "Один счёт быстро разослал деньги многим получателям. Так их труднее вернуть, но так же выглядит и зарплата.",
  "Транзит по частям":
    "Счёт получил деньги и сразу отправил почти столько же другими суммами. Это скрывает источник.",
  Цепочка:
    "Деньги быстро прошли через несколько счетов-посредников, и каждый переслал почти всю сумму дальше.",
  Связаны: "Несколько счетов связаны переводами с высоким риском.",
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
      ["no", "Высокий риск, ещё не отмечены"],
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
