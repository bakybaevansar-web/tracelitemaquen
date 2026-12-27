// Отчёт по одному счёту: таблица CSV или готовый файл PDF.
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
    ...schemes
      .filter((g) => g.accounts.includes(a))
      .map((g) => ["Возможная схема", g.scheme, g.accounts.join(", ")]),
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

// Граф счёта для PDF: берём тот же рисунок, что на странице, и перекрашиваем под белый лист.
function graphImage(a, edges, chain) {
  const box = document.createElement("div"),
    before = hl;
  hl = new Set(chain);
  draw(box, edges, a);
  hl = before;
  const svg = box.firstElementChild,
    w = +svg.getAttribute("width"),
    h = +svg.getAttribute("height");
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svg.style.color = INK;
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = `text{fill:${INK};font:14px monospace}`;
  svg.prepend(style);
  const code = new XMLSerializer().serializeToString(svg).replaceAll("var(--bg)", "#fff");
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => done({ img, w, h });
    img.onerror = () => done(null); // отчёт полезен и без рисунка
    img.width = w * 2;
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(code);
  });
}

const PRINT_COLOR = (s) => (s >= 70 ? "#c62828" : s >= 40 ? "#a86400" : "#5b6875"); // темнее, чем на экране: лист белый
const MAX_REPORT_ROWS = 400;

async function accountPdf(a) {
  const list = accountTx(a),
    inc = list.filter((t) => t.receiver_account === a),
    out = list.filter((t) => t.sender_account === a),
    sum = (l) => l.reduce((s, t) => s + t.amount, 0),
    risk = acc.get(a),
    reasons = accountReasons(tx, a),
    own = schemes.filter((g) => g.accounts.includes(a)),
    risky = list.filter((t) => t.score >= 70),
    other = (t) => (t.sender_account === a ? t.receiver_account : t.sender_account);
  const doc = new PdfDoc("TRACE Lite. Скор это подсказка, а не обвинение. Решение принимает человек.");
  const width = PDF_W - 2 * PDF_M;

  // Шапка
  doc.write("TRACE Lite · отчёт для аналитика", PDF_M, doc.y, { size: 11, color: MUTED });
  const now = new Date().toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
  doc.write(`Составлен ${now}`, PDF_W - PDF_M, doc.y, { size: 11, color: MUTED, align: "right" });
  doc.y += 24;
  doc.write(`Счёт ${a}`, PDF_M, doc.y, { size: 28, bold: true });
  doc.y += 44;
  doc.rect(PDF_M, doc.y, width, 76, SOFT_BG);
  doc.rect(PDF_M, doc.y, 6, 76, PRINT_COLOR(risk));
  doc.write(String(risk), PDF_M + 24, doc.y + 16, { size: 40, bold: true, color: PRINT_COLOR(risk) });
  const summary =
    risk >= 70
      ? `Высокий риск. Операций с высоким риском: ${risky.length} из ${list.length}. Проверьте счёт в первую очередь.`
      : risk >= 40
        ? `Средний риск. Есть признаки, которые стоит уточнить. Операций с высоким риском: ${risky.length} из ${list.length}.`
        : "Низкий риск. Сильных признаков не найдено.";
  doc
    .lines(summary, width - 150, 13, true)
    .forEach((l, i) => doc.write(l, PDF_M + 120, doc.y + 14 + i * 18, { size: 13, bold: true }));
  doc.write(`Возможная роль: ${role(a)}`, PDF_M + 120, doc.y + 52, { size: 12, color: MUTED });
  doc.y += 92;

  // Коротко о счёте
  const facts = [
    ["Получил", money(sum(inc)), `переводов: ${inc.length}`],
    ["Отправил", money(sum(out)), `переводов: ${out.length}`],
    ["Связан со счетами", String(new Set(list.map(other)).size), `операций: ${list.length}`],
    [
      "Возраст счёта",
      out.length ? `${out[out.length - 1].age} дн.` : "нет данных",
      out.length ? "на дату последнего перевода" : "счёт не отправлял деньги",
    ],
  ];
  facts.forEach(([name, value, note], i) => {
    const x = PDF_M + (i * width) / 4;
    doc.write(name, x, doc.y, { size: 11, color: MUTED });
    doc.write(value, x, doc.y + 16, { size: 17, bold: true });
    doc.write(note, x, doc.y + 40, { size: 10, color: MUTED });
  });
  doc.y += 64;
  const cities = [...new Set(out.map((t) => t.city))].join(", ") || "нет данных",
    channels = [...new Set(out.map((t) => t.channel))].join(", ") || "нет данных";
  doc.text(
    `Период: ${list[0].timestamp.slice(0, 16)} — ${list[list.length - 1].timestamp.slice(0, 16)}. Города отправки: ${cities}. Каналы: ${channels}.`,
    { size: 11.5, color: MUTED },
  );

  // Причины
  doc.heading("Почему счёт стоит проверить");
  if (!reasons.length) doc.text("Признаки риска не сработали.");
  reasons.forEach((r, i) => {
    const rule = RULES[r.key].why || RULES[r.key.replace("_in", "_out")].why;
    doc.need(70);
    doc.write(`+${W[r.key]}`, PDF_M, doc.y, { size: 14, bold: true, color: PRINT_COLOR(risk) });
    doc.text(`${i + 1}. ${RULES[r.key].name}`, { x: PDF_M + 44, size: 13, bold: true, gap: 0 });
    doc.text(reasonText(r), { x: PDF_M + 44, gap: 0 });
    doc.text(`Почему это важно: ${rule}`, { x: PDF_M + 44, color: MUTED, gap: 0 });
    doc.text(
      `Пример: ${r.example.transaction_id}, ${r.example.timestamp.slice(0, 16)}, счёт ${r.sent ? "отправил" : "получил"} ${money(r.example.amount)}${r.count > 1 ? `. Всего таких операций: ${r.count}` : ""}.`,
      { x: PDF_M + 44, color: MUTED, gap: 10 },
    );
  });

  // Схемы
  doc.heading("Возможные схемы");
  if (!own.length) doc.text("Счёт не входит ни в одну найденную группу связанных счетов.");
  for (const g of own) {
    doc.text(g.scheme, { size: 13, bold: true, gap: 0 });
    for (const k of g.kind.split(" + ")) doc.text(SCHEME_INFO[k], { gap: 2 });
    doc.text(`Участники (${g.accounts.length}): ${g.accounts.join(", ")}.`, { color: MUTED });
    doc.table(
      [
        { title: "Время", width: 118 },
        { title: "Операция", width: 90 },
        { title: "Откуда → куда", width: 250 },
        { title: "Сумма", width: 150, align: "right" },
        { title: "Риск", width: 90, align: "right" },
      ],
      [...g.edges]
        .sort((x, y) => x.time - y.time)
        .slice(0, 30)
        .map((t) => [
          t.timestamp.slice(0, 16),
          t.transaction_id,
          {
            text: `${t.sender_account} → ${t.receiver_account}`,
            bold: t.sender_account === a || t.receiver_account === a,
          },
          money(t.amount),
          { text: String(t.score), color: PRINT_COLOR(t.score), bold: true },
        ]),
    );
    if (g.edges.length > 30) doc.text(`Показаны первые 30 переводов из ${g.edges.length}.`, { color: MUTED });
  }

  // Граф
  const chain = ch.find((c) => c.some((t) => t.sender_account === a || t.receiver_account === a)) || [];
  const edges = [...new Set([...chain, ...[...list].sort((x, y) => y.score - x.score)])].slice(0, 20);
  const pic = await graphImage(a, edges, chain);
  if (pic) {
    const k = Math.min(1, width / pic.w, 360 / pic.h);
    doc.heading("Граф связей", pic.h * k + 40);
    doc.c.drawImage(pic.img, PDF_M + (width - pic.w * k) / 2, doc.y, pic.w * k, pic.h * k);
    doc.y += pic.h * k + 6;
    doc.text(
      `Красный: высокий риск, оранжевый: средний, серый: низкий.${chain.length ? " Синие стрелки: цепочка посредников." : ""}${list.length > 20 ? " Показаны 20 самых рискованных переводов." : ""}`,
      { size: 11, color: MUTED },
    );
  }

  // Что проверить
  doc.heading("Что проверить");
  const checks = [...new Set(reasons.map((r) => CHECK[r.key]))];
  if (!checks.length) doc.text("Дополнительная проверка по правилам не требуется.");
  for (const c of checks) {
    doc.need(24);
    doc.c.strokeStyle = INK;
    doc.c.strokeRect(PDF_M + 1, doc.y + 2, 11, 11);
    doc.text(c[0].toUpperCase() + c.slice(1), { x: PDF_M + 24 });
  }

  // Связанные счета
  doc.heading("С какими счетами связан");
  const partners = new Map();
  for (const t of list) {
    const k = other(t),
      p = partners.get(k) || partners.set(k, { inc: 0, out: 0, n: 0 }).get(k);
    p[t.sender_account === a ? "out" : "inc"] += t.amount;
    p.n++;
  }
  const people = [...partners].sort((x, y) => acc.get(y[0]) - acc.get(x[0]));
  doc.table(
    [
      { title: "Счёт", width: 128 },
      { title: "Получено от него", width: 170, align: "right" },
      { title: "Отправлено ему", width: 170, align: "right" },
      { title: "Переводов", width: 110, align: "right" },
      { title: "Риск счёта", width: 120, align: "right" },
    ],
    people
      .slice(0, 60)
      .map(([k, p]) => [
        k,
        p.inc ? money(p.inc) : "—",
        p.out ? money(p.out) : "—",
        String(p.n),
        { text: String(acc.get(k)), color: PRINT_COLOR(acc.get(k)), bold: acc.get(k) >= 40 },
      ]),
  );
  if (people.length > 60)
    doc.text(`Показаны 60 самых рискованных счетов из ${people.length}.`, { color: MUTED });

  // Операции
  doc.heading("Все операции счёта");
  doc.table(
    [
      { title: "ID", width: 78 },
      { title: "Время", width: 108 },
      { title: "Направление", width: 116 },
      { title: "Сумма", width: 88, align: "right" },
      { title: "Город, канал", width: 92 },
      { title: "Риск", width: 40, align: "right" },
      { title: "Причины", width: 176 },
    ],
    list.slice(0, MAX_REPORT_ROWS).map((t) => [
      t.transaction_id + (marked.has(t.transaction_id) ? " (на проверке)" : ""),
      t.timestamp.slice(0, 16),
      `${t.sender_account === a ? "отправил" : "получил от"} ${other(t)}`,
      money(t.amount),
      `${t.city}, ${t.channel}`,
      { text: String(t.score), color: PRINT_COLOR(t.score), bold: t.score >= 40 },
      ruleKeys(t)
        .map((k) => RULES[k].name)
        .filter((v, i, all) => all.indexOf(v) === i)
        .join(", ") || "—",
    ]),
  );
  if (list.length > MAX_REPORT_ROWS)
    doc.text(`Показаны первые ${MAX_REPORT_ROWS} из ${list.length}. Полный список есть в отчёте CSV.`, {
      color: MUTED,
    });

  // Ограничения и решение
  doc.heading("Важно помнить", 90);
  doc.text(
    "Система видит только переводы, а не их смысл. Покупка машины, зарплата сотрудникам, помощь родным или поездка тоже могут выглядеть необычно. Перед выводом уточните обстоятельства у клиента.",
  );
  doc.need(60);
  doc.y += 14;
  doc.write("Решение аналитика:", PDF_M, doc.y, { bold: true });
  doc.rect(PDF_M + 130, doc.y + 15, 300, 1, INK);
  doc.write("Дата:", PDF_M + 460, doc.y, { bold: true });
  doc.rect(PDF_M + 500, doc.y + 15, width - 500, 1, INK);
  return doc.blob();
}

// Одна кнопка отчёта открывает выбор формата.
let reportAccount = "";
document.addEventListener("click", (e) => {
  const button = e.target.closest?.("[data-report]");
  if (!button) return;
  reportAccount = button.dataset.report || $("ac").value;
  $("rh").textContent = `Отчёт по счёту ${reportAccount}`;
  $("rs").textContent = "";
  $("rd").showModal();
});
document.addEventListener("click", async (e) => {
  const kind = e.target.closest?.("[data-rep]")?.dataset.rep;
  if (!kind) return;
  const a = reportAccount,
    status = $("rs");
  status.textContent = "Готовлю отчёт…";
  try {
    await document.fonts?.ready;
    const data = kind === "csv" ? accountCsv(a) : await accountPdf(a);
    await saveFile(`report-${a.replace(/[^\w-]/g, "_")}.${kind}`, data);
    $("rd").close();
  } catch (err) {
    status.textContent =
      err?.code === "declined"
        ? "Сохранение отменено."
        : "Не удалось сохранить файл. Откройте страницу в обычном браузере и попробуйте снова.";
  }
});
