// Путь средств по цепочке: толщина потока соответствует сумме, под счетами видно, сколько на них осталось.
const FLOW_TONES = ["#ff6a45", "#ea5531", "#d04524", "#b1391d", "#943019", "#7a2916"];
function flowHtml(c) {
  const first = c[0].amount,
    last = c[c.length - 1];
  const column = (t, i) => {
    const kept = i ? c[i - 1].amount - t.amount : 0;
    return `<div class="step" style="--d:${i * 0.35}s">${accountHead(t.sender_account, i ? "посредник" : "источник")}
      <div class="pipe" style="--h:${Math.max(18, (t.amount / first) * 100)}%;--tone:${FLOW_TONES[Math.min(i, FLOW_TONES.length - 1)]}"><span><b>${money(t.amount)}</b>${i ? gap(c[i - 1], t) : `${dayName(t.time)}, ${clock(t.time)}`}</span></div>
      <p class="kept">${kept > 0 ? `<b>${money(kept)}</b> осталось` : kept < 0 ? `<b>${money(-kept)}</b> добавлено` : ""}</p></div>`;
  };
  return `<div class="flow">${c.map(column).join("")}<div class="step end" style="--d:${c.length * 0.35}s">${accountHead(last.receiver_account, "получатель")}<div class="pool" style="--h:${Math.max(18, (last.amount / first) * 100)}%"><span><b>${money(last.held)}</b>${last.held >= 1 ? "не списано до конца файла" : "средства списаны"}</span></div></div></div>`;
}
const accountHead = (a, what) =>
  `<p class="who"><button class="acc" data-n="${esc(a)}">${esc(a)}</button> <small>${what}</small></p>`;
function chainView() {
  const c = ch[$("ch").value];
  if (!c) {
    $("cg").innerHTML =
      `<p>${ch.length ? "Выберите цепочку в списке." : "Цепочки посредников в файле не найдены."}</p>`;
    $("ct").innerHTML = "";
    return;
  }
  const last = c[c.length - 1];
  $("cg").innerHTML =
    `<p class="flow-title"><b>${money(c[0].amount)}</b> отправлено, <b>${money(last.amount)}</b> дошло ${gap(c[0], last)}. Счетов: ${c.length + 1}</p>` +
    flowHtml(c);
  table($("ct"), c);
}
