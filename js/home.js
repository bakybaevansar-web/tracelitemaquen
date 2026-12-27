// Первый экран: главное по файлу в виде блоков разного размера.
const share = (part, whole) => (whole ? Math.round((100 * part) / whole) : 0);
let moments = null, // операция -> оценка в момент платежа
  momentJob = 0;

function renderHome() {
  const high = tx.filter(isHigh),
    held = heldAccounts(tx),
    heldSum = held.reduce((s, x) => s + x.held, 0),
    days = view?.days || 1,
    count = (l) => tx.filter((t) => level(t.score) === l).length;
  const what = `${tx.length.toLocaleString("ru-RU")} ${plural(tx.length, "операция", "операции", "операций")} за ${days} ${plural(days, "день", "дня", "дней")}`;
  $("ht1").innerHTML =
    `<span>${what}.</span> <span>${high.length ? `Проверить нужно <em>${high.length}</em>` : "Высокого риска не найдено"}</span>`;
  const lvl = (l, s) =>
    `<button class="lvl" data-l="${l}" style="--c:${color(s)}" title="Показать эти операции"><b class="num">${count(l).toLocaleString("ru-RU")}</b>${l}</button>`;
  $("home").innerHTML = `
<article class="tile first" id="t-first"></article>
<article class="tile held">
  <h3>Деньги ещё здесь</h3>
  <p class="big num">${money(heldSum)}</p>
  <p class="soft">поступили с высоким риском и до конца файла не списаны со счетов</p>
  ${
    held.length
      ? `<ul class="bars">${held
          .slice(0, 4)
          .map(
            (x) =>
              `<li><button class="acc" data-n="${esc(x.account)}">${esc(x.account)}</button><i style="--w:${(100 * x.held) / held[0].held}%"></i><span>${money(x.held)}</span></li>`,
          )
          .join("")}</ul><button data-held>Все счета: ${held.length}</button>`
      : ""
  }
</article>
<article class="tile share"><p class="huge">${share(sumOf(high), sumOf(tx))}%</p><p>всей суммы файла приходится на ${high.length} ${plural(high.length, "операцию", "операции", "операций")} с высоким риском</p></article>
<article class="tile done"><h3 id="done"></h3><div id="seg" class="seg" aria-hidden="true"></div><p class="soft" id="wait"></p></article>
<article class="tile levels"><h3>Уровень риска</h3><div class="lvls">${lvl("высокий", 70)}${lvl("средний", 40)}${lvl("низкий", 0)}</div><p class="soft">Счетов: ${acc.size}. Общая сумма: ${money(sumOf(tx))}</p></article>
<article class="tile moment" id="t-moment"></article>
<article class="tile ml" id="t-ml"></article>
<article class="tile ask"><h3>Спросить ассистента о файле</h3><form id="af"><input id="aq" autocomplete="off" maxlength="200" placeholder="Например: с чего начать?" aria-label="Вопрос ассистенту о файле"><button class="primary">Спросить</button></form><p class="asks"><button class="tag" data-file-ask="где остановились средства">Где остановились средства?</button> <button class="tag" data-file-ask="какие схемы найдены">Какие схемы найдены?</button> <button class="tag" data-file-ask="операции ночью больше 300 тысяч">Ночью больше 300 тысяч</button></p></article>`;
  renderFirst();
  renderModel();
  showProgress();
  countUp($("home"));
  startMoments();
}
// Первая в очереди: наибольшая оценка, а среди равных та, чьи средства ещё не ушли.
function renderFirst() {
  const box = $("t-first");
  if (!box) return;
  const t = tx.filter((x) => isHigh(x) && !isDone(x.transaction_id)).sort(byPriority)[0];
  if (!t) {
    box.innerHTML = `<h3>${tx.some(isHigh) ? "Очередь пуста" : "Операций с высоким риском нет"}</h3><p class="soft">${tx.some(isHigh) ? "Все операции с высоким риском рассмотрены." : "Известные признаки не сработали. Это не гарантирует отсутствия нарушений."}</p>`;
    return;
  }
  const keys = ruleKeys(t).slice(0, 4),
    max = W[keys[0]],
    id = esc(t.transaction_id);
  box.innerHTML = `<h3>Проверить первой</h3>
<div class="lead-op"><p class="score" aria-label="Оценка ${t.score} из 100">${t.score}</p><div><p class="big">${money(t.amount)}</p><p>${esc(t.sender_account)} → ${esc(t.receiver_account)}</p><p class="soft">${id}, ${dayName(t.time)}, ${clock(t.time)}, ${esc(t.city)}</p></div></div>
<ul class="why-bars">${keys.map((k) => `<li><span>${esc(RULES[k].name)}</span><b>+${W[k]}</b><i style="--w:${(100 * W[k]) / max}%"></i></li>`).join("")}</ul>
${t.held >= 1 ? `<p class="now">На счёте ${esc(t.receiver_account)} ещё не списано ${money(t.held)}</p>` : ""}
<div class="bar"><button class="primary" data-open="${id}">Открыть операцию</button><button data-graph-of="${id}">Граф связей</button><button data-id="${id}">Спросить ассистента</button></div>`;
}
function renderModel() {
  const m = tx.length > MODEL_AUTO ? null : model(),
    a = m?.agreement();
  $("t-ml").innerHTML =
    `<h3>Второе мнение: ML-модель</h3>` +
    (a?.high
      ? `<p class="big">${a.same} из ${a.high}</p><p class="soft">самых необычных для модели операций имеют высокий риск и по правилам. Правил модель не знает</p>`
      : `<p class="soft">${tx.length > MODEL_AUTO ? "Файл большой: модель обучится, когда вы откроете операцию." : `Модели нужно не менее ${MODEL.minRows} операций.`}</p>`);
}
function showProgress() {
  if (!$("done")) return;
  const high = tx.filter(isHigh),
    done = high.filter((t) => isDone(t.transaction_id)).length,
    wait = high.filter((t) => statusOf(t.transaction_id) === "check").length;
  $("done").textContent = `Рассмотрено: ${done} из ${high.length}`;
  $("wait").textContent = wait
    ? `На проверке: ${wait}`
    : high.length && done === high.length
      ? "Очередь пройдена"
      : "";
  const order = { confirmed: 0, false: 1, check: 2, "": 3 },
    states = high.map((t) => statusOf(t.transaction_id)).sort((a, b) => order[a] - order[b]);
  $("seg").innerHTML =
    high.length <= 80
      ? states.map((s) => `<i${s ? ` style="background:${STATUSES[s].color}"` : ""}></i>`).join("")
      : `<b class="track"><i id="bar" style="width:${share(done, high.length)}%"></i></b>`;
}

// ---------- Оценка в момент платежа ----------
// Считаем по одной операции за кадр, чтобы страница оставалась отзывчивой.
const MODEL_AUTO = 20000; // на больших файлах модель обучаем только по запросу
function startMoments() {
  const high = tx.filter(isHigh),
    job = ++momentJob;
  moments = new Map();
  const box = $("t-moment"),
    head = "<h3>Можно было остановить до отправки</h3>";
  if (!high.length || tx.length > 5000 || tx.length * high.length > 2e6) {
    box.innerHTML = `${head}<p class="soft">${high.length ? "Файл большой: оценка в момент платежа рассчитывается в карточке операции." : "Операций с высоким риском нет."}</p>`;
    return;
  }
  box.innerHTML = `${head}<p class="soft">Рассчитывается…</p>`;
  let i = 0;
  const step = () => {
    if (job !== momentJob) return; // открыт другой файл
    const until = performance.now() + 12;
    while (i < high.length && performance.now() < until)
      moments.set(high[i], momentScore(tx, high[i++]).score);
    if (i < high.length) return void setTimeout(step, 0);
    const early = high.filter((t) => moments.get(t) >= 70),
      late = high.length - early.length;
    box.innerHTML = `${head}<p class="big num">${money(sumOf(early))}</p><p class="soft">${early.length} из ${high.length} ${plural(high.length, "операции", "операций", "операций")} ${plural(early.length, "получила", "получили", "получили")} бы высокий риск уже в момент платежа${late ? `. Ещё ${late} ${plural(late, "проявилась", "проявились", "проявились")} позже, когда сложилась схема` : ""}</p>`;
    countUp(box);
  };
  setTimeout(step, 60);
}
// Когда операция стала заметна: сразу или после следующих переводов схемы. Нужно для проигрывания месяца.
function litTimes() {
  const lit = new Map();
  for (const t of tx) {
    if (!isHigh(t) || !moments?.has(t) || moments.get(t) >= 70) continue;
    const later = (schemeOf.get(t)?.edges || [])
      .filter((x) => x.time > t.time)
      .sort((a, b) => a.time - b.time);
    const at = later.find((x) => {
      const past = score(tx.filter((y) => y.time <= x.time).map((y) => ({ ...y })));
      return past.find((y) => y.transaction_id === t.transaction_id).score >= 70;
    });
    lit.set(t, at ? at.time : t.time);
  }
  return lit;
}

function heldHtml() {
  const list = heldAccounts(tx);
  return `<h3>Где остановились средства</h3>
<p>Поступления с высоким риском, которые до конца файла не списаны со счёта. Баланса в файле нет, поэтому это нижняя граница: собственные средства клиента не учитываются.</p>
<div class="s"><table class="plain"><tr><th scope="col">Счёт<th scope="col">Не списано<th scope="col">Поступило с высоким риском<th scope="col">Последнее поступление<th scope="col">Оценка</tr>${list
    .map(
      (x) =>
        `<tr><td><button class="acc" data-n="${esc(x.account)}">${esc(x.account)}</button><td><b>${money(x.held)}</b><td>${money(x.got)}<td>${moment(x.last)}<td style="color:${color(acc.get(x.account))}"><b>${acc.get(x.account)}</b></tr>`,
    )
    .join("")}</table></div>`;
}
document.addEventListener("click", (e) => {
  if (e.target.closest?.("[data-held]")) {
    $("li").innerHTML = heldHtml();
    $("ld").showModal();
  }
  const q = e.target.dataset?.fileAsk;
  if (q) openAssistant({ account: "", op: null }, q);
  const id = e.target.dataset?.graphOf;
  if (id) openInGraph(findOp(id));
});
