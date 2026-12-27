// Схемы (группы связанных счетов) в таблице рисков: метка в строке, фильтр и граф группы.
const MAX_SCHEMES = 30; // больше в списке фильтра уже неудобно
let schemes = [],
  schemeOf = new Map(); // операция -> её схема
function findSchemes() {
  schemes = groups(tx).filter((g) => g.accounts.length >= 3);
  schemeOf = new Map(schemes.flatMap((g) => g.edges.map((t) => [t, g])));
  $("sc").innerHTML =
    `<option value="">Все схемы (${schemes.length})</option>` +
    schemes
      .slice(0, MAX_SCHEMES)
      .map((g, i) => `<option value="${i}">${esc(g.scheme)}, счетов: ${g.accounts.length}</option>`)
      .join("");
  $("sc").hidden = !schemes.length;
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
