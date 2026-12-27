// Интерфейс: загрузка файла, граф, профиль счёта и общие события.
const $ = (id) => document.getElementById(id),
  esc = (v) => String(v).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const color = (s) => (s >= 70 ? "#ff6a45" : s >= 40 ? "#f5b83d" : "#7c89b5");
const smooth = () => ({ behavior: calm.matches ? "auto" : "smooth" });
let dl = null; // сохранение файлов через Claude, если страница открыта там

function reasonsBlock(a) {
  const reasons = accountReasons(accountTx(a), a);
  if (!reasons.length) return `<p>${NO_SIGNS}</p>`;
  const item = (r) =>
    `<li>${esc(reasonText(r))} ${RULES[r.key].own ? OWN_BADGE : ""}<br><small>${esc(r.example.transaction_id)}: ${r.sent ? "списание" : "поступление"} ${money(r.example.amount)}${r.count > 1 ? `, аналогичных операций: ${r.count}` : ""}</small></li>`;
  return `<div class="reasons" style="border-color:${color(acc.get(a))}"><b>${acc.get(a) >= 40 ? "Основания для проверки" : "Незначительные признаки"}</b><ol>${reasons.map(item).join("")}</ol><small>Оценка носит рекомендательный характер и не является выводом о нарушении. Решение принимает аналитик.</small></div>`;
}
// inDialog: профиль открыт в окне, поэтому нужен переход к графу этого счёта.
function info(a, inDialog) {
  const list = accountTx(a);
  const link = (k) => `<button class="acc" data-n="${esc(k)}">${esc(k)}</button>`;
  const inc = list.filter((t) => t.receiver_account === a),
    out = list.filter((t) => t.sender_account === a);
  const card = (title, l, key) =>
    `<div class="card"><b>${title}: ${money(l.reduce((s, t) => s + t.amount, 0))}</b><br>переводов: ${l.length}, счетов: ${new Set(l.map((t) => t[key])).size}${l.length ? `<br>с ${moment(l[0])}<br>по ${moment(l[l.length - 1])}` : ""}</div>`;
  return `<div class="info"><h3>Счёт ${esc(a)}, риск ${acc.get(a)} (${level(acc.get(a))})</h3>${reasonsBlock(a)}<p>Возможная роль: ${role(a)}${heldOn(a) >= 1 ? `. <span class="now">Не списано средств с высоким риском: ${money(heldOn(a))}</span>` : ""}</p><p><button data-help-account="${esc(a)}">Спросить ассистента</button> <button data-report="${esc(a)}">Скачать отчёт по счёту</button>${inDialog ? ` <button data-go="${esc(a)}">Граф счёта</button>` : ""}</p><div class="cards">${card("⬇ Поступления", inc, "sender_account")}${card("⬆ Списания", out, "receiver_account")}</div>
  <p><button data-f="all">Все</button> <button data-f="in">Поступления</button> <button data-f="out">Списания</button></p>
  <div class="s" style="max-height:320px"><table><tr><th>Время<th>Тип<th>Контрагент<th>Сумма<th>Риск<th>Причина</tr>${list
    .map((t) => {
      const i = t.receiver_account === a;
      return `<tr class="${i ? "in" : "out"}"><td>${moment(t)}<td>${i ? "⬇ Поступление" : "⬆ Списание"}<td>${link(i ? t.sender_account : t.receiver_account)}<td>${money(t.amount)}<td style="color:${color(t.score)}"><b>${t.score}</b><td class="reason">${statusOf(t.transaction_id) ? `<b>${statusLabel(t.transaction_id)}.</b> ` : ""}${t.score ? esc(t.why) : "—"}`;
    })
    .join("")}</table></div>
  <p>Чтобы открыть профиль контрагента, нажмите на номер счёта.</p></div>`;
}

// ---------- Граф ----------
const MAX_EDGES = 60; // больше связей на одном рисунке не прочитать
const edgeNote = (shownCount, all) =>
  all > shownCount
    ? `Показано связей: ${shownCount} из ${all}, сначала с наибольшей оценкой риска. Остальные доступны в истории переводов счёта.`
    : "";
// focus: операция, по которой открыли граф; её стрелка выделяется всегда.
function graphView(focus) {
  const sel = $("ac").value;
  const has = (c) => c && c.some((t) => t.sender_account === sel || t.receiver_account === sel),
    n = has(ch[$("ch").value]) ? +$("ch").value : ch.findIndex(has);
  hl = new Set(n >= 0 ? ch[n] : []);
  if (n >= 0) $("ch").value = n;
  if (focus?.transaction_id) hl.add(focus);
  $("gi").innerHTML = info(sel);
  const top = topOp(sel);
  $("why").innerHTML =
    `<p class="risk-title">Счёт ${esc(sel)}: риск ${acc.get(sel)}, ${level(acc.get(sel))}</p>` +
    (top?.score
      ? `<p class="hint">Операция с наибольшей оценкой риска: ${esc(top.transaction_id)}, ${top.sender_account === sel ? "списание" : "поступление"} ${money(top.amount)}</p><ul>${ruleKeys(
          top,
        )
          .slice(0, 3)
          .map((k) => `<li>${esc(top.hits[k])}</li>`)
          .join("")}</ul>`
      : `<p>${NO_SIGNS}</p>`);
  let near = new Set([sel]);
  for (let i = 0; i < +$("st").value; i++) {
    const add = new Set(near);
    for (const a of near)
      for (const t of accountTx(a)) {
        add.add(t.receiver_account);
        add.add(t.sender_account);
      }
    near = add;
  }
  const own = (t) => t.sender_account === sel || t.receiver_account === sel,
    edges = tx
      .filter((t) => hl.has(t) || (near.has(t.sender_account) && near.has(t.receiver_account)))
      .sort((a, b) => hl.has(b) - hl.has(a) || own(b) - own(a) || b.score - a.score);
  $("gl").textContent = edgeNote(MAX_EDGES, edges.length);
  draw($("g"), edges.slice(0, MAX_EDGES), sel);
  chainView();
}
// Двойное нажатие на операцию: граф её счёта и вся цепочка посредников, если операция в неё входит.
function openInGraph(t) {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  const n = ch.findIndex((c) => c.includes(t));
  if (n >= 0) $("ch").value = n;
  $("ac").value = t.sender_account;
  $("st").value = "1";
  $("gs").value = "";
  graphView(t);
  const chain = ch[n];
  const middle = chain ? chain.slice(1).map((x) => x.sender_account) : [];
  $("gm").textContent =
    `Операция ${t.transaction_id}: ${t.sender_account} → ${t.receiver_account}, ${money(t.amount)}, риск ${t.score}. ` +
    (chain
      ? `Входит в цепочку, переводов: ${chain.length}, посредники: ${middle.join(", ")}.`
      : `В цепочку посредников не входит. Роль отправителя: ${role(t.sender_account)}, получателя: ${role(t.receiver_account)}.`);
  $("gr").scrollIntoView(smooth());
}
// Пояснение относится к одной операции, поэтому при другом выборе его убираем.
for (const id of ["ac", "ch", "file"]) $(id).addEventListener("change", () => ($("gm").textContent = ""));
document.addEventListener("dblclick", (e) => {
  if (e.target.closest?.("[data-scheme]")) return;
  const t = findOp(e.target.closest?.("tr[data-row]")?.dataset.row);
  if (!t) return;
  getSelection()?.removeAllRanges();
  openInGraph(t);
});
document.addEventListener("click", (e) => {
  const t = findOp(e.target.dataset?.g);
  if (!t) return;
  const pair = [t.sender_account, t.receiver_account],
    near = [...new Set(pair.flatMap(accountTx))].filter((x) => x !== t).sort((a, b) => b.score - a.score);
  $("gh").textContent = `${t.transaction_id}: ${pair.join(" → ")}, риск ${t.score}`;
  $("gd").showModal();
  draw($("gv"), [t, ...near.slice(0, 39)], t.sender_account);
  $("gvl").textContent = edgeNote(40, near.length + 1);
});

// ---------- Проверка на обход ----------
function renderAttacks() {
  const list = runAttacks(tx),
    ok = list.filter((r) => r.result !== "missed").length;
  $("atk").innerHTML =
    `<p class="flow-title">Система замечает <b>${ok} из ${list.length}</b> схем</p><div class="s"><table class="plain attacks"><tr><th scope="col">Схема<th scope="col">Как пытается обойти правила<th scope="col">Результат<th scope="col">Что сработало</tr>${list
      .map(
        (r) =>
          `<tr><td><b>${r.name}</b><td>${r.how}<td><span class="verdict ${r.result}">${ATTACK_TEXT[r.result]}${r.score ? `, ${r.score}` : ""}</span><td>${r.rules.join(", ") || `Ничего: незамеченными прошли ${money(r.quiet)}`}</tr>`,
      )
      .join("")}</table></div>`;
}
$("attack").addEventListener("toggle", () => $("attack").open && !$("atk").innerHTML && renderAttacks());

// ---------- Загрузка ----------
function load(text) {
  try {
    analyse(text);
  } catch (e) {
    $("err").textContent = "Ошибка: " + e.message + ". Отображаются ранее загруженные данные.";
    return false;
  }
  $("err").textContent = tx.notes.join(" ");
  loadReviews(text);
  stopMap();
  picked = aimed = null;
  buildMap();
  renderHome();
  $("ac").innerHTML = [...acc]
    .map(([a, s]) => `<option value="${esc(a)}">${esc(a)}, риск ${s}</option>`)
    .join("");
  $("ch").hidden = !ch.length;
  $("ch").innerHTML = ch
    .map(
      (c, i) =>
        `<option value="${i}">${esc([c[0].sender_account, ...c.map((t) => t.receiver_account)].join(" → "))}</option>`,
    )
    .join("");
  if (ch.length) $("ac").value = ch[0][1].sender_account; // сразу показываем цепочку посредников
  $("q").value = $("gs").value = "";
  $("atk").innerHTML = "";
  if ($("attack").open) renderAttacks();
  const high = tx.filter(isHigh);
  $("now").textContent = high.length ? `Высокий риск: ${high.length} на ${money(sumOf(high))}` : "";
  setFilter("");
  risks();
  graphView();
  return true;
}
$("lv").onchange = () => {
  setFilter($("lv").value);
  risks();
};
$("so").onchange = $("sc").onchange = $("q").oninput = risks;
$("more").onclick = () => {
  const rows = found.slice(limit, limit + PAGE);
  $("tb").tBodies[0].insertAdjacentHTML("beforeend", rows.map((t) => rowHtml(t)).join(""));
  limit += PAGE;
  showCount();
};
$("ac").onchange = $("st").onchange = graphView;
$("ch").onchange = () => {
  const c = ch[$("ch").value];
  $("ac").value = c[0].receiver_account;
  graphView();
};
$("file").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const { text, encoding } = decodeFile(await f.arrayBuffer());
  if (load(text))
    $("fn").textContent =
      `Открыт файл ${f.name}${encoding === "UTF-8" ? "" : ` в кодировке ${encoding}`}. Данные обрабатываются в браузере.`;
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
// Поиск по графу: номер счёта или операции. Если подходит несколько счетов, предлагаем выбрать, а не угадываем.
$("gs").oninput = () => {
  const q = $("gs").value.trim();
  $("gm").textContent = "";
  if (!q) return;
  const ids = findIds(q),
    t = findOp(ids.op[0]),
    part = [...acc.keys()].filter((a) => a.toLowerCase().includes(q.toLowerCase())),
    found = t ? t.sender_account : ids.account[0] || (part.length === 1 ? part[0] : "");
  if (found) {
    $("ac").value = found;
    graphView(t);
    $("gm").textContent = t ? `Операция ${t.transaction_id}, выбран счёт отправителя ${found}` : `Выбран счёт ${found}`;
  } else if (part.length)
    $("gm").innerHTML =
      `Подходит счетов: ${part.length}. ` +
      part
        .slice(0, 6)
        .map((a) => `<button class="tag" data-go="${esc(a)}">${esc(a)}</button>`)
        .join(" ");
  else $("gm").textContent = "Счёт или операция не найдены";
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
document.addEventListener("click", (e) => {
  const c = e.target.closest?.("[data-l]");
  if (!c) return;
  picked = null;
  showPick();
  setFilter("risk", c.dataset.l);
  $("q").value = "";
  risks();
  $("risks").scrollIntoView(smooth());
});
// Окна закрываются крестиком, клавишей Esc и нажатием мимо окна.
document.addEventListener("click", (e) => {
  if (e.target.closest?.("[data-close]")) return e.target.closest("dialog").close();
  if (e.target.tagName !== "DIALOG") return;
  const r = e.target.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    e.target.close();
});

if (window.IntersectionObserver && !calm.matches) {
  const io = new IntersectionObserver((list) =>
    list.forEach((x) => {
      if (!x.isIntersecting) return;
      x.target.classList.add("in");
      io.unobserve(x.target);
    }),
  );
  document.querySelectorAll(".tile, .block > h2, .block > .s, .section").forEach((x) => {
    x.classList.add("rv");
    io.observe(x);
  });
}
bindMap();
load(DEMO_CSV);
