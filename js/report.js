// Отчёт по одному счёту: CSV для таблиц и печатная страница, которую браузер сохраняет в PDF.
const accountTx = (a) =>
  tx.filter((t) => t.sender_account === a || t.receiver_account === a).sort((x, y) => x.time - y.time);

function accountCsv(a) {
  // Кавычки по правилам CSV; апостроф не даёт Excel выполнить значение как формулу.
  const cell = (v) => {
    let s = String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [
    ["Счёт", a],
    ["Риск счёта", acc.get(a), level(acc.get(a))],
    ["Возможная роль", role(a)],
    ...accountReasons(tx, a).map((r, i) => [`Причина ${i + 1}`, reasonText(r), r.example.transaction_id]),
    ["Важно", "Скор это подсказка, а не вывод о нарушении. Решение принимает аналитик."],
    [],
    [
      "ID",
      "Время",
      "Направление",
      "Второй счёт",
      "Сумма, ₸",
      "Канал",
      "Город",
      "Риск",
      "Причины",
      "Отмечено",
    ],
    ...accountTx(a).map((t) => {
      const sent = t.sender_account === a;
      return [
        t.transaction_id,
        t.timestamp,
        sent ? "отправил" : "получил",
        sent ? t.receiver_account : t.sender_account,
        t.amount,
        t.channel,
        t.city,
        t.score,
        t.why,
        marked.has(t.transaction_id) ? "да" : "",
      ];
    }),
  ];
  // BOM и точка с запятой нужны, чтобы русский Excel открыл файл без настройки.
  return "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}

function accountPage(a) {
  const list = accountTx(a),
    sum = (l) => money(l.reduce((s, t) => s + t.amount, 0)),
    inc = list.filter((t) => t.receiver_account === a),
    out = list.filter((t) => t.sender_account === a),
    reasons = accountReasons(tx, a),
    checks = reasons.map((r) => CHECK[r.key]);
  const el = $("report");
  el.innerHTML = `<h1>Отчёт по счёту ${esc(a)}</h1>
  <p>TRACE Lite, составлен ${new Date().toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}. Черновик для аналитика.</p>
  <p><b>Риск: ${acc.get(a)} (${level(acc.get(a))}).</b> Возможная роль: ${role(a)}.<br>Получил ${sum(inc)}, переводов: ${inc.length}. Отправил ${sum(out)}, переводов: ${out.length}.</p>
  <h2>Почему счёт стоит проверить</h2>
  ${reasons.length ? `<ol>${reasons.map((r) => `<li>${esc(reasonText(r))} (${esc(r.example.transaction_id)})</li>`).join("")}</ol><p><b>Что проверить:</b> ${checks.join("; ")}.</p>` : "<p>Признаки риска не сработали.</p>"}
  <h2>Граф связей</h2><div id="rg"></div>
  <h2>Операции счёта</h2>
  <table><tr><th>ID<th>Время<th>Направление<th>Сумма<th>Риск<th>Причины</tr>${list
    .map((t) => {
      const sent = t.sender_account === a;
      return `<tr><td>${esc(t.transaction_id)}${marked.has(t.transaction_id) ? "<br>на проверке" : ""}<td class="time">${esc(t.timestamp.slice(0, 16))}<td>${sent ? "→" : "←"} ${esc(sent ? t.receiver_account : t.sender_account)}<td>${money(t.amount)}<td>${t.score}<td>${t.score ? esc(t.why) : ""}`;
    })
    .join("")}</table>
  <p>Скор это подсказка, а не вывод о нарушении. Крупная покупка или поездка тоже могут выглядеть необычно. Решение принимает человек.</p>`;
  const chain = ch.find((c) => c.some((t) => t.sender_account === a || t.receiver_account === a)) || [];
  const edges = [...new Set([...chain, ...[...list].sort((x, y) => y.score - x.score)])].slice(0, 20);
  const before = hl;
  hl = new Set(chain);
  draw($("rg"), edges, a);
  hl = before;
  const svg = $("rg").firstElementChild;
  svg.setAttribute("viewBox", `0 0 ${svg.getAttribute("width")} ${svg.getAttribute("height")}`);
}

// Одна кнопка отчёта открывает выбор формата.
let reportAccount = "";
document.addEventListener("click", (e) => {
  const button = e.target.closest?.("[data-report]");
  if (!button) return;
  reportAccount = button.dataset.report || $("ac").value;
  $("rh").textContent = `Отчёт по счёту ${reportAccount}`;
  $("rd").showModal();
});
document.addEventListener("click", (e) => {
  const kind = e.target.closest?.("[data-rep]")?.dataset.rep;
  if (!kind) return;
  const a = reportAccount;
  $("rd").close();
  if (kind === "csv") {
    dl?.save({ filename: `report-${a.replace(/[^\w-]/g, "_")}.csv`, data: accountCsv(a) }).catch(() => {});
    return;
  }
  accountPage(a);
  const title = document.title;
  document.title = `report-${a}`; // имя PDF по умолчанию
  document.documentElement.classList.add("printing");
  window.addEventListener(
    "afterprint",
    () => {
      document.documentElement.classList.remove("printing");
      document.title = title;
    },
    { once: true },
  );
  window.print();
});
