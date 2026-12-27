// Карточки групп связанных счетов. Щелчок по карточке открывает граф только этой группы.
const MAX_GROUPS = 12;
let shownGroups = [];
function groupsView() {
  const all = groups(tx);
  shownGroups = all.filter((g) => g.accounts.length >= 3).slice(0, MAX_GROUPS);
  const total = all.filter((g) => g.accounts.length >= 3).length,
    pairs = all.length - total;
  $("gc").innerHTML = shownGroups
    .map((g, i) => {
      const sum = money(g.edges.reduce((s, t) => s + t.amount, 0));
      return `<button class="card group" data-group="${i}"><b>${esc(g.scheme)}</b><br>Счетов: ${g.accounts.length}, переводов: ${g.edges.length}<br>Сумма переводов: ${sum}</button>`;
    })
    .join("");
  $("gt").textContent =
    (total ? `Найдено групп: ${total}.` : "Групп от 3 счетов не найдено.") +
    (total > MAX_GROUPS ? ` Показаны ${MAX_GROUPS} самых больших.` : "") +
    (pairs ? ` Ещё ${pairs} подозрительных связей только между двумя счетами, они есть в таблице рисков.` : "");
}
document.addEventListener("click", (e) => {
  const card = e.target.closest?.("[data-group]");
  if (!card) return;
  const g = shownGroups[card.dataset.group];
  $("gh").textContent = `${g.scheme}. Счетов: ${g.accounts.length}`;
  const before = hl;
  hl = new Set();
  draw($("gv"), g.edges.slice(0, 60), g.center);
  hl = before;
  $("gd").showModal();
});
