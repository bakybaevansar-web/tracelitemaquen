// Объяснение скора: из каких баллов он сложился и справка «Как считается риск».
const OWN_BADGE =
  '<span class="own" title="Этого признака нет в примерах условия, его придумала команда">наш признак</span>';

const ruleKeys = (t) => Object.keys(t.hits).sort((a, b) => W[b] - W[a]);
// Причины операции с баллами каждого признака и итоговой суммой.
function scoreBreakdown(t) {
  const keys = ruleKeys(t);
  if (!keys.length) return "<p>Признаки риска не сработали: 0 баллов.</p>";
  const top = keys.slice(0, 3),
    rest = keys.slice(3),
    sum = keys.reduce((s, k) => s + W[k], 0);
  const item = (k) =>
    `<li><b class="pts">+${W[k]}</b> ${esc(t.hits[k])} ${RULES[k].own ? OWN_BADGE : ""}</li>`;
  const more = rest.length
    ? `<li>Ещё: ${rest.map((k) => `${RULES[k].name.toLowerCase()} +${W[k]}`).join(", ")}</li>`
    : "";
  const cap =
    sum > t.score
      ? t.score === 100
        ? ", но скор не бывает больше 100"
        : `, но место, ночь и новый счёт без других причин дают не больше ${t.score}`
      : "";
  const total = keys.length > 1 ? `${keys.map((k) => W[k]).join(" + ")} = ${sum}` : `${sum}`;
  return `<ul class="why">${top.map(item).join("")}${more}</ul><p class="hint">Скор ${t.score}: ${total}${cap}.</p>`;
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
  return `<h3>Как считается риск</h3>
  <p>Система ищет в каждой операции признаки из таблицы. Каждый найденный признак добавляет баллы, их сумма и есть скор (не больше 100).</p>
  <p><b>Пример:</b> перевод в 20 раз больше обычного (+70) сделан ночью (+10). Скор 80, высокий риск.</p>
  <p><b style="color:${color(0)}">0–39 низкий</b>, <b style="color:${color(40)}">40–69 средний</b>, <b style="color:${color(70)}">70–100 высокий</b></p>
  <p><b>Почему такие веса.</b> Чем труднее объяснить признак обычной жизнью, тем больше баллов. 70: достаточно одного, чтобы проверить операцию. От 35 до 60: нужен ещё один признак. 25 и меньше: слабый сигнал, который только усиливает другие.</p>
  <div class="s" id="ht"><table><tr><th>Баллы<th>Признак<th style="text-align:left">Когда срабатывает и почему это важно</tr>${rows.join("")}</table></div>
  <p><b>Обычная сумма</b> это середина всех сумм счёта: половина операций меньше, половина больше. Операции в пределах суток от проверяемой не учитываются. У счёта с короткой историей крупный перевод сравнивается со всем файлом.</p>
  <p><b>Скор счёта</b>: 80% даёт его самая рискованная операция и 20% среднее трёх самых рискованных.</p>
  <p><b>Город, страна, ночь и возраст счёта</b> сами по себе высокий риск не дают, даже вместе.</p>`;
}
document.addEventListener("click", (e) => {
  if (!e.target.closest?.("[data-help]")) return;
  $("hi").innerHTML = rulesHelp();
  $("hd").showModal();
  $("hd").scrollTop = 0;
});
