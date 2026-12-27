// Объяснение скора: из каких баллов он сложился и справка «Методика оценки риска».
const OWN_BADGE = '<span class="own" title="Признак разработан командой">авторский признак</span>';

const ruleKeys = (t) => Object.keys(t.hits).sort((a, b) => W[b] - W[a]);
// Причины операции с баллами каждого признака и итоговой суммой.
function scoreBreakdown(t) {
  const keys = ruleKeys(t);
  if (!keys.length) return "<p>Признаки риска не выявлены: 0 баллов.</p>";
  const top = keys.slice(0, 3),
    rest = keys.slice(3),
    sum = keys.reduce((s, k) => s + W[k], 0);
  const item = (k) =>
    `<li><b class="pts">+${W[k]}</b> ${esc(t.hits[k])} ${RULES[k].own ? OWN_BADGE : ""}</li>`;
  const more = rest.length
    ? `<li>Дополнительно: ${rest.map((k) => `${RULES[k].name.toLowerCase()} +${W[k]}`).join(", ")}</li>`
    : "";
  const cap =
    sum > t.score
      ? t.score === 100
        ? ", максимальная оценка 100"
        : `, но признаки места, времени и возраста счёта без иных оснований ограничены ${t.score} баллами`
      : "";
  const total = keys.length > 1 ? `${keys.map((k) => W[k]).join(" + ")} = ${sum}` : `${sum}`;
  return `<ul class="why">${top.map(item).join("")}${more}</ul><p class="hint">Оценка ${t.score}: ${total}${cap}.</p>`;
}

function rulesHelp() {
  const seen = new Set();
  const rows = Object.keys(RULES)
    .filter((k) => !seen.has(RULES[k].name) && seen.add(RULES[k].name))
    .sort((a, b) => W[b] - W[a])
    .map(
      (k) =>
        `<tr><td><b>+${W[k]}</b><td>${RULES[k].name} ${RULES[k].own ? OWN_BADGE : ""}<td class="reason">${RULES[k].when}<br><small>${RULES[k].why}</small>`,
    );
  return `<h3>Методика оценки риска</h3>
  <p>Каждая операция проверяется по признакам, указанным в таблице. Баллы выявленных признаков суммируются. Максимальная оценка: 100.</p>
  <p><b>Пример:</b> перевод превышает обычную сумму в 20 раз (+70) и совершён ночью (+10). Оценка 80, высокий риск.</p>
  <p><b style="color:${color(0)}">0–39 низкий</b>, <b style="color:${color(40)}">40–69 средний</b>, <b style="color:${color(70)}">70–100 высокий</b></p>
  <p><b>Обоснование весов.</b> Вес тем выше, чем менее вероятно обычное объяснение признака. 70 баллов: одного признака достаточно для проверки. От 35 до 60: требуется подтверждение другим признаком. 25 и менее: признак учитывается только в сочетании с другими.</p>
  <div class="s" id="ht"><table><tr><th>Баллы<th>Признак<th style="text-align:left">Условие и обоснование</tr>${rows.join("")}</table></div>
  <p><b>Обычная сумма</b> рассчитывается как медиана операций счёта. Операции в пределах суток от проверяемой не учитываются. При недостаточной истории счёта применяется медиана по всему файлу.</p>
  <p><b>Оценка счёта</b> на 80% определяется операцией с наибольшей оценкой и на 20% средним значением трёх наибольших оценок.</p>
  <p><b>Город, страна, ночь и возраст счёта</b> без иных оснований не приводят к высокой оценке, в том числе в совокупности.</p>`;
}
document.addEventListener("click", (e) => {
  if (!e.target.closest?.("[data-help]")) return;
  $("hi").innerHTML = rulesHelp();
  $("hd").showModal();
  $("hd").scrollTop = 0;
});
