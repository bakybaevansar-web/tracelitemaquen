// Интерфейс: таблицы, карточки, фильтры и события.
const $ = (id) => document.getElementById(id),
  esc = (v) => String(v).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const color = (s) => (s >= 70 ? "#ff5c5c" : s >= 40 ? "#e0a030" : "#7d8a99");
let tx,
  acc,
  ch,
  dl = null;
function table(el, rows) {
  el.innerHTML =
    '<tr class="hd"><th>ID<th>Отправитель → получатель<th>Сумма, ₸<th>Схема<th>Риск</tr>' +
    rows
      .map((t) => {
        const id = esc(t.transaction_id),
          st = STATUSES[statusOf(t.transaction_id)];
        return `<tr data-row="${id}" title="Двойной щелчок: показать связи и посредников"${st ? ` class="mk" style="--stamp:${st.color}"` : ""} tabindex="0"><td data-mark="${st?.label || ""}">▸ ${id}<td>${esc(t.sender_account)} → ${esc(t.receiver_account)}<td>${t.amount.toLocaleString("ru-RU")}<td>${schemeTag(t)}<td style="color:${color(t.score)}"><b>${t.score}</b></tr><tr hidden><td colspan="5" style="text-align:left;white-space:normal"></tr>`;
      })
      .join("");
}
// Подробности строим при раскрытии: так таблица на тысячи операций остаётся быстрой.
function detail(t) {
  const id = esc(t.transaction_id);
  return `${esc(t.timestamp)}, ${esc(t.city)}, ${esc(t.channel)}, счёт отправителя открыт ${t.age} дн. назад${scoreBreakdown(t)}${modelLine(t)}<div class="bar"><button data-id="${id}">Спросить ассистента</button> <button data-g="${id}">Граф связей</button></div>${reviewForm(t.transaction_id)}`;
}
function toggle(e) {
  const r = e.target.closest?.("tr[data-row]");
  if (!r || e.target.closest("[data-scheme]")) return;
  const d = r.nextElementSibling;
  if (d.hidden) d.cells[0].innerHTML = detail(tx.find((t) => t.transaction_id === r.dataset.row));
  d.hidden = !d.hidden;
  r.cells[0].textContent = (d.hidden ? "▸" : "▾") + r.cells[0].textContent.slice(1);
}
document.addEventListener("click", toggle);
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter") toggle(e);
});
// Двойной щелчок по операции: граф её счёта и вся цепочка посредников, если операция в неё входит.
function openInGraph(t) {
  const n = ch.findIndex((c) => c.includes(t));
  $("ch").value = n >= 0 ? n : "";
  $("ac").value = t.sender_account;
  $("st").value = "1";
  $("gs").value = "";
  graphView(t);
  const chain = ch[n];
  const middle = chain ? chain.slice(1).map((x) => x.sender_account) : [];
  $("gm").textContent =
    `Операция ${t.transaction_id}: ${t.sender_account} → ${t.receiver_account}, ${money(t.amount)}, риск ${t.score}. ` +
    (chain
      ? `Входит в цепочку из ${chain.length} переводов, посредники: ${middle.join(", ")}.`
      : `В цепочку посредников не входит. Роль отправителя: ${role(t.sender_account)}, получателя: ${role(t.receiver_account)}.`);
  $("gr").scrollIntoView({ behavior: "smooth" });
}
// Пояснение относится к одной операции, поэтому при другом выборе его убираем.
for (const id of ["ac", "ch", "file"]) $(id).addEventListener("change", () => ($("gm").textContent = ""));
document.addEventListener("dblclick", (e) => {
  if (e.target.closest?.("[data-scheme]")) return;
  const id = e.target.closest?.("tr[data-row]")?.dataset.row;
  const t = id && tx.find((x) => x.transaction_id === id);
  if (!t) return;
  getSelection()?.removeAllRanges();
  openInGraph(t);
});
// ML-модель обучаем при первом обращении к ней и один раз для каждого файла.
let forest;
const model = () => (forest === undefined ? (forest = runModel(tx)) : forest);
const money = (v) => Math.round(v).toLocaleString("ru-RU") + " ₸";
const reasonText = (r) => (r.own ? "" : `Контрагент ${r.other}. `) + r.text;
function reasonsBlock(a) {
  const reasons = accountReasons(tx, a);
  if (!reasons.length) return `<p>Признаки риска не выявлены.</p>`;
  const item = (r) =>
    `<li>${esc(reasonText(r))} ${RULES[r.key].own ? OWN_BADGE : ""}<br><small>${esc(r.example.transaction_id)}: ${r.sent ? "списание" : "поступление"} ${money(r.example.amount)}${r.count > 1 ? `, аналогичных операций: ${r.count}` : ""}</small></li>`;
  return `<div class="reasons" style="border-color:${color(acc.get(a))}"><b>${acc.get(a) >= 40 ? "Основания для проверки" : "Незначительные признаки"}</b><ol>${reasons.map(item).join("")}</ol><small>Оценка носит рекомендательный характер и не является выводом о нарушении. Решение принимает аналитик.</small></div>`;
}
// inDialog: профиль открыт в окне, поэтому нужен переход к графу этого счёта.
function info(a, inDialog) {
  const list = tx
    .filter((t) => t.sender_account === a || t.receiver_account === a)
    .sort((x, y) => x.time - y.time);
  const when = (t) =>
    `${t.timestamp.slice(8, 10)}.${t.timestamp.slice(5, 7)}.${t.timestamp.slice(0, 4)} ${t.timestamp.slice(11, 16)}`;
  const link = (k) => `<button class="acc" data-n="${esc(k)}">${esc(k)}</button>`;
  const inc = list.filter((t) => t.receiver_account === a),
    out = list.filter((t) => t.sender_account === a);
  const card = (title, l, key) =>
    `<div class="card"><b>${title}: ${money(l.reduce((s, t) => s + t.amount, 0))}</b><br>переводов: ${l.length}, счетов: ${new Set(l.map((t) => t[key])).size}${l.length ? `<br>с ${when(l[0])}<br>по ${when(l[l.length - 1])}` : ""}</div>`;
  return `<div class="info"><h3>Счёт ${esc(a)}, риск ${acc.get(a)} (${level(acc.get(a))})</h3>${reasonsBlock(a)}<p>Возможная роль: ${role(a)}</p><p><button data-help-account="${esc(a)}">Спросить ассистента</button> <button data-report="${esc(a)}">Скачать отчёт по счёту</button>${inDialog ? ` <button data-go="${esc(a)}">Граф счёта</button>` : ""}</p><div class="cards">${card("⬇ Поступления", inc, "sender_account")}${card("⬆ Списания", out, "receiver_account")}</div>
  <p><button data-f="all">Все</button> <button data-f="in">Поступления</button> <button data-f="out">Списания</button></p>
  <div class="s" style="max-height:320px"><table><tr><th>Время<th>Тип<th>Контрагент<th>Сумма<th>Риск<th>Причина</tr>${list
    .map((t) => {
      const i = t.receiver_account === a;
      return `<tr class="${i ? "in" : "out"}"><td>${when(t)}<td>${i ? "⬇ Поступление" : "⬆ Списание"}<td>${link(i ? t.sender_account : t.receiver_account)}<td>${money(t.amount)}<td style="color:${color(t.score)}"><b>${t.score}</b><td class="reason">${statusOf(t.transaction_id) ? `<b>${statusLabel(t.transaction_id)}.</b> ` : ""}${t.score ? esc(t.why) : "—"}`;
    })
    .join("")}</table></div>
  <p>Чтобы открыть профиль контрагента, нажмите на номер счёта.</p></div>`;
}
function role(a) {
  const r = new Set();
  for (const c of ch) {
    if (c[0].sender_account === a) r.add("начало цепочки");
    if (c[c.length - 1].receiver_account === a) r.add("конец цепочки");
    if (c.slice(1).some((t) => t.sender_account === a)) r.add("посредник");
  }
  for (const t of tx) {
    if (t.receiver_account === a && (t.hits.fan_in || t.hits.many_in)) r.add("сбор средств");
    if (t.sender_account === a && t.hits.split_out) r.add("транзит по частям");
    if (t.sender_account === a && t.hits.fan_out) r.add("веерная рассылка");
    if (t.sender_account === a && t.hits.cycle) r.add("участник кругового движения средств");
  }
  return [...r].join(", ") || "не определена";
}
// e: событие; при наборе в поиске строки не анимируем, чтобы таблица не мигала.
function risks(e) {
  $("tb").classList.toggle("fresh", e?.type !== "input");
  const q = $("q").value.toLowerCase(),
    byAmount = $("so").value === "amount";
  const rows = tx
    .filter(
      (t) =>
        passesFilter(t) &&
        [t.transaction_id, t.sender_account, t.receiver_account, t.city].join(" ").toLowerCase().includes(q),
    )
    .sort((a, b) => (byAmount ? b.amount - a.amount : b.score - a.score));
  table($("tb"), rows);
  $("none").hidden = rows.length > 0;
}
// focus: операция, по которой открыли граф; её стрелка выделяется всегда.
function graphView(focus) {
  const sel = $("ac").value;
  const has = (c) => c && c.some((t) => t.sender_account === sel || t.receiver_account === sel),
    n = has(ch[$("ch").value]) ? +$("ch").value : ch.findIndex(has);
  if (n >= 0) {
    $("ch").value = n;
    hl = new Set(ch[n]);
    chainView();
  } else {
    $("ch").value = "";
    hl = new Set();
    $("cg").textContent = `Счёт ${sel} не входит ни в одну цепочку посредников`;
    $("ct").innerHTML = "";
  }
  if (focus?.transaction_id) hl.add(focus);
  $("gi").innerHTML = info(sel);
  const top = tx
    .filter((t) => t.sender_account === sel || t.receiver_account === sel)
    .sort((a, b) => b.score - a.score)[0];
  $("why").innerHTML =
    `<p class="risk-title">Счёт ${esc(sel)}: риск ${acc.get(sel)}, ${level(acc.get(sel))}</p>` +
    (top?.score
      ? `<p class="hint">Операция с наибольшей оценкой риска: ${esc(top.transaction_id)}, ${top.sender_account === sel ? "списание" : "поступление"} ${money(top.amount)}</p><ul>${ruleKeys(
          top,
        )
          .slice(0, 3)
          .map((k) => `<li>${esc(top.hits[k])}</li>`)
          .join("")}</ul>`
      : "<p>Признаки риска не выявлены.</p>");
  let seen = new Set([sel]);
  for (let i = 0; i < +$("st").value; i++) {
    const add = new Set(seen);
    for (const t of tx) {
      if (seen.has(t.sender_account)) add.add(t.receiver_account);
      if (seen.has(t.receiver_account)) add.add(t.sender_account);
    }
    seen = add;
  }
  const e = tx.filter((t) => hl.has(t) || (seen.has(t.sender_account) && seen.has(t.receiver_account))),
    own = (t) => t.sender_account === sel || t.receiver_account === sel;
  draw(
    $("g"),
    e.sort((a, b) => hl.has(b) - hl.has(a) || own(b) - own(a) || b.score - a.score).slice(0, 60),
    sel,
  );
}
function chainView() {
  const c = ch[$("ch").value];
  if (!c) {
    $("cg").textContent = "Цепочки не найдены";
    $("ct").innerHTML = "";
    return;
  }
  const f = c[0],
    l = c[c.length - 1],
    link = (a) =>
      `<span class="who"><button class="acc node" data-n="${esc(a)}" style="color:${color(acc.get(a))}">${esc(a)}</button>`;
  $("cg").innerHTML = `<div class="cards">${[
    ["Начальная сумма", money(f.amount)],
    ["Конечная сумма", money(l.amount)],
    ["Длительность, мин", Math.round((l.time - f.time) / 6e4)],
    ["Счетов", c.length + 1],
  ]
    .map(([k, v]) => `<span class="card">${k}<b class="num">${v}</b></span>`)
    .join(
      "",
    )}</div><div class="ribbon">${link(f.sender_account)}<small>источник</small></span>${c.map((t, i) => `<span class="hop" style="--d:${i * 0.45}s"><b>${money(t.amount)}</b><i></i>${i ? `через ${Math.round((t.time - c[i - 1].time) / 6e4)} мин` : t.timestamp.slice(11, 16)}<br>${Math.round((t.amount / f.amount) * 100)}% от начальной суммы</span>${link(t.receiver_account)}<small>${i === c.length - 1 ? "получатель" : "посредник"}</small></span>`).join("")}</div>`;
  countUp($("cg"));
  table($("ct"), c);
}
function load(text) {
  try {
    tx = score(parse(text));
  } catch (e) {
    $("err").textContent = "Ошибка: " + e.message + ". Отображаются ранее загруженные данные.";
    return;
  }
  $("err").textContent = "";
  loadReviews(text);
  forest = undefined;
  acc = accounts(tx);
  ch = chains(tx);
  const amount = (l) => tx.filter((t) => level(t.score) === l).length;
  const stat = (name, value) => `<span class="card">${name}<b class="num">${value}</b></span>`;
  const riskStat = (l, name, s, main) =>
    `<span class="card ${main}" data-l="${l}" role="button" tabindex="0" title="Показать эти операции" style="--c:${color(s)}">${name}<b class="num">${amount(l)}</b>${main && `<small id="done"></small><i class="track"><i id="bar"></i></i>`}</span>`;
  $("sum").innerHTML =
    `<div class="cards stats">${riskStat("высокий", "Высокий риск: приоритетная проверка", 70, "main")}${riskStat("средний", "Средний риск", 40, "")}${riskStat("низкий", "Низкий риск", 0, "")}${stat("Операций", tx.length)}${stat("Счетов", acc.size)}${stat("Общая сумма", money(tx.reduce((s, t) => s + t.amount, 0)))}</div>`;
  countUp($("sum"));
  showProgress();
  $("ac").innerHTML = [...acc]
    .map(([a, s]) => `<option value="${esc(a)}">${esc(a)}, риск ${s}</option>`)
    .join("");
  $("ch").innerHTML =
    `<option value="">${ch.length ? "Выберите цепочку" : "Цепочек нет"}</option>` +
    ch
      .map(
        (c, i) =>
          `<option value="${i}">${esc([c[0].sender_account, ...c.map((t) => t.receiver_account)].join(" → "))}</option>`,
      )
      .join("");
  if (ch.length) $("ac").value = ch[0][1].sender_account; // сразу показываем цепочку посредников
  findSchemes();
  risks();
  graphView();
}
$("lv").onchange = () => {
  setFilter($("lv").value);
  risks();
};
$("so").onchange = $("sc").onchange = $("q").oninput = risks;
$("ac").onchange = $("st").onchange = graphView;
$("ch").onchange = () => {
  chainView();
  const c = ch[$("ch").value];
  if (!c) return;
  hl = new Set(c);
  $("ac").value = c[0].receiver_account;
  $("st").value = "2";
  graphView();
  $("gr").scrollIntoView({ behavior: "smooth" });
};
$("file").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  load(await f.text());
  if (!$("err").textContent)
    $("fn").textContent = `Открыт файл ${f.name}. Данные обрабатываются локально, в браузере.`;
  e.target.value = ""; // чтобы исправленный файл с тем же именем можно было выбрать снова
};
// Сохранение файла: через Claude, если страница открыта там, иначе обычной загрузкой браузера.
window.claude?.use?.("downloads")?.then(
  (d) => (dl = d),
  () => {},
);
async function saveFile(filename, data) {
  if (dl) return dl.save({ filename, data });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([data], { type: filename.endsWith(".pdf") ? "application/pdf" : "text/csv" }),
  );
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
$("dl").onclick = () => saveFile("results.csv", resultsCsv(tx)).catch(() => {});
document.addEventListener("click", (e) => {
  const id = e.target.dataset?.g;
  if (!id) return;
  const t = tx.find((x) => x.transaction_id === id),
    pair = [t.sender_account, t.receiver_account];
  const near = tx
    .filter((x) => x !== t && (pair.includes(x.sender_account) || pair.includes(x.receiver_account)))
    .sort((a, b) => b.score - a.score);
  $("gh").textContent = `${id}: ${pair.join(" → ")}, риск ${t.score}`;
  draw($("gv"), [t, ...near.slice(0, 39)], t.sender_account);
  $("gd").showModal();
});
$("gs").oninput = () => {
  const q = $("gs").value.trim().toLowerCase();
  $("gm").textContent = "";
  if (!q) return;
  const t = tx.find((x) => x.transaction_id.toLowerCase() === q),
    list = [...acc.keys()];
  const found = t
    ? t.sender_account
    : list.find((a) => a.toLowerCase() === q) || list.find((a) => a.toLowerCase().includes(q));
  if (!found) {
    $("gm").textContent = "Счёт или операция не найдены";
    return;
  }
  $("ac").value = found;
  $("gm").textContent = "Выбран счёт " + found;
  graphView();
};
document.addEventListener("click", (e) => {
  const a = e.target.dataset?.n;
  if (a && !e.target.ownerSVGElement) openProfile(a); // нажатия на графе разбирает graph-hover.js
});
function openProfile(a) {
  $("ni").innerHTML = info(a, true);
  if (!$("nd").open) $("nd").showModal();
  $("nd").scrollTop = 0; // причины всегда видны сразу
}
document.addEventListener("click", (e) => {
  const f = e.target.dataset?.f;
  if (f) e.target.closest(".info").dataset.show = f;
});
const pick = (e) => {
  const c = e.target.closest?.("[data-l]");
  if (!c) return;
  setFilter("risk", c.dataset.l);
  $("q").value = "";
  risks();
  $("tb").scrollIntoView({ behavior: "smooth", block: "center" });
};
document.addEventListener("click", pick);
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter") pick(e);
});

if (window.IntersectionObserver && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const io = new IntersectionObserver((es) =>
    es.forEach((x) => {
      if (x.isIntersecting) {
        x.target.classList.add("in");
        io.unobserve(x.target);
      }
    }),
  );
  document.querySelectorAll("h2,body>.s,body>details").forEach((x) => {
    x.classList.add("rv");
    io.observe(x);
  });
}
load(DEMO_CSV);
