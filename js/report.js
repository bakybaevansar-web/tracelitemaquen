// Отчёт по одному счёту: таблица CSV или готовый файл PDF.
function accountCsv(a) {
  const rows = [
    ["Счёт", a],
    ["Оценка риска", acc.get(a), level(acc.get(a))],
    ["Возможная роль", role(a)],
    ...accountReasons(tx, a).map((r, i) => [`Основание ${i + 1}`, reasonText(r), r.example.transaction_id]),
    ...schemes
      .filter((g) => g.accounts.includes(a))
      .map((g) => ["Возможная схема", g.scheme, g.accounts.join(", ")]),
    [
      "Примечание",
      "Оценка носит рекомендательный характер и не является выводом о нарушении. Решение принимает аналитик.",
    ],
    [],
    [
      "ID",
      "Время",
      "Тип операции",
      "Контрагент",
      "Сумма, ₸",
      "Канал",
      "Город",
      "Оценка риска",
      "Основания",
      "Заключение аналитика",
      "Комментарий аналитика",
    ],
    ...accountTx(a).map((t) => {
      const sent = t.sender_account === a;
      return [
        t.transaction_id,
        t.timestamp,
        sent ? "списание" : "поступление",
        sent ? t.receiver_account : t.sender_account,
        t.amount,
        t.channel,
        t.city,
        t.score,
        t.why,
        statusLabel(t.transaction_id),
        noteOf(t.transaction_id),
      ];
    }),
  ];
  // BOM и точка с запятой нужны, чтобы русский Excel открыл файл без настройки.
  return "\uFEFF" + rows.map((r) => r.map((v) => csvCell(v, ";")).join(";")).join("\r\n") + "\r\n";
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
  style.textContent = `text{fill:${INK};font:14px sans-serif}`;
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
  const doc = new PdfDoc("TRACE Lite. Оценка носит рекомендательный характер. Решение принимает аналитик.");
  const width = PDF_W - 2 * PDF_M;

  // Шапка
  doc.write("TRACE Lite · аналитический отчёт", PDF_M, doc.y, { size: 11, color: MUTED });
  const now = new Date().toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
  doc.write(`Дата составления: ${now}`, PDF_W - PDF_M, doc.y, { size: 11, color: MUTED, align: "right" });
  doc.y += 24;
  doc.write(`Отчёт по счёту ${a}`, PDF_M, doc.y, { size: 28, bold: true });
  doc.y += 44;
  doc.rect(PDF_M, doc.y, width, 76, SOFT_BG);
  doc.rect(PDF_M, doc.y, 6, 76, PRINT_COLOR(risk));
  doc.write(String(risk), PDF_M + 24, doc.y + 16, { size: 40, bold: true, color: PRINT_COLOR(risk) });
  const summary =
    risk >= 70
      ? `Высокий риск. Операций с высокой оценкой: ${risky.length} из ${list.length}. Рекомендуется приоритетная проверка.`
      : risk >= 40
        ? `Средний риск. Операций с высокой оценкой: ${risky.length} из ${list.length}. Рекомендуется уточнить обстоятельства.`
        : "Низкий риск. Существенных признаков не выявлено.";
  doc
    .lines(summary, width - 150, 13, true)
    .forEach((l, i) => doc.write(l, PDF_M + 120, doc.y + 14 + i * 18, { size: 13, bold: true }));
  doc.write(`Возможная роль: ${role(a)}`, PDF_M + 120, doc.y + 52, { size: 12, color: MUTED });
  doc.y += 92;

  // Коротко о счёте
  const facts = [
    ["Поступления", money(sum(inc)), `переводов: ${inc.length}`],
    ["Списания", money(sum(out)), `переводов: ${out.length}`],
    ["Контрагенты", String(new Set(list.map(other)).size), `операций: ${list.length}`],
    [
      "Возраст счёта",
      out.length ? `${out[out.length - 1].age} дн.` : "нет данных",
      out.length ? "на дату последнего списания" : "списания отсутствуют",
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
    `Период: ${list[0].timestamp.slice(0, 16)} — ${list[list.length - 1].timestamp.slice(0, 16)}. Города операций: ${cities}. Каналы: ${channels}.`,
    { size: 11.5, color: MUTED },
  );

  // Причины
  doc.heading("Основания для проверки");
  if (!reasons.length) doc.text("Признаки риска не выявлены.");
  reasons.forEach((r, i) => {
    const rule = RULES[r.key].why || RULES[r.key.replace("_in", "_out")].why;
    doc.need(70);
    doc.write(`+${W[r.key]}`, PDF_M, doc.y, { size: 14, bold: true, color: PRINT_COLOR(risk) });
    doc.text(`${i + 1}. ${RULES[r.key].name}`, { x: PDF_M + 44, size: 13, bold: true, gap: 0 });
    const plain = r.text.replace(`${RULES[r.key].name}: `, ""); // название уже в заголовке
    doc.text(reasonText({ ...r, text: plain[0].toUpperCase() + plain.slice(1) }), { x: PDF_M + 44, gap: 0 });
    doc.text(`Обоснование: ${rule}`, { x: PDF_M + 44, color: MUTED, gap: 0 });
    doc.text(
      `Пример: ${r.example.transaction_id}, ${r.example.timestamp.slice(0, 16)}, ${r.sent ? "списание" : "поступление"} ${money(r.example.amount)}${r.count > 1 ? `. Аналогичных операций: ${r.count}` : ""}.`,
      { x: PDF_M + 44, color: MUTED, gap: 10 },
    );
  });

  if (heldOn(a) >= 1)
    doc.text(
      `Не списано средств, поступивших с высоким риском: ${money(heldOn(a))}. Это нижняя граница по данным файла.`,
      { bold: true },
    );
  if (topOp(a).score >= 70 && tx.length <= MOMENT_MAX)
    doc.text(momentAnswer({ account: a, op: null })[0], { color: MUTED });
  if (model()) {
    const t = topOp(a);
    doc.need(40);
    doc.text(`Второе мнение: ${modelAnswer(t)[0]}`, { color: MUTED });
  }

  // Схемы
  doc.heading("Возможные схемы");
  if (!own.length) doc.text("Участие счёта в известных схемах не выявлено.");
  for (const g of own) {
    doc.text(g.scheme, { size: 13, bold: true, gap: 0 });
    for (const k of g.kind.split(" + ")) doc.text(SCHEME_INFO[k], { gap: 2 });
    doc.text(`Участники (${g.accounts.length}): ${g.accounts.join(", ")}.`, { color: MUTED });
    doc.table(
      [
        { title: "Время", width: 118 },
        { title: "Операция", width: 90 },
        { title: "Отправитель → получатель", width: 250 },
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
    const k = Math.min(1, width / pic.w, 320 / pic.h);
    doc.heading("Граф связей", pic.h * k + 40);
    doc.c.drawImage(pic.img, PDF_M + (width - pic.w * k) / 2, doc.y, pic.w * k, pic.h * k);
    doc.y += pic.h * k + 6;
    doc.text(
      `Красный: высокий риск, оранжевый: средний, серый: низкий.${chain.length ? " Синие стрелки: цепочка посредников." : ""}${list.length > 20 ? " Показаны 20 переводов с наибольшей оценкой риска." : ""}`,
      { size: 11, color: MUTED },
    );
  }

  // Что проверить
  doc.heading("Рекомендуемые проверки");
  const checks = [...new Set(reasons.map((r) => CHECK[r.key]))];
  if (!checks.length) doc.text(NO_SIGNS);
  for (const c of checks) {
    doc.need(24);
    doc.c.strokeStyle = INK;
    doc.c.strokeRect(PDF_M + 1, doc.y + 2, 11, 11);
    doc.text(c, { x: PDF_M + 24 });
  }

  // Связанные счета
  doc.heading("Контрагенты");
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
      { title: "Поступления", width: 170, align: "right" },
      { title: "Списания", width: 170, align: "right" },
      { title: "Операций", width: 110, align: "right" },
      { title: "Оценка риска", width: 120, align: "right" },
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
    doc.text(`Показаны 60 контрагентов с наибольшей оценкой риска из ${people.length}.`, { color: MUTED });

  // Операции
  doc.heading("Операции по счёту");
  doc.table(
    [
      { title: "ID", width: 78 },
      { title: "Время", width: 108 },
      { title: "Тип и контрагент", width: 116 },
      { title: "Сумма", width: 88, align: "right" },
      { title: "Город, канал", width: 92 },
      { title: "Риск", width: 40, align: "right" },
      { title: "Признаки", width: 176 },
    ],
    list.slice(0, MAX_REPORT_ROWS).map((t) => [
      t.transaction_id,
      t.timestamp.slice(0, 16),
      `${t.sender_account === a ? "Списание:" : "Поступление:"} ${other(t)}`,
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
    doc.text(`Показаны первые ${MAX_REPORT_ROWS} из ${list.length}. Полный перечень приведён в отчёте CSV.`, {
      color: MUTED,
    });

  // Заключения аналитика
  const reviewed = list.filter((t) => reviews.has(t.transaction_id));
  if (reviewed.length) {
    doc.heading("Заключения аналитика по операциям");
    doc.table(
      [
        { title: "Операция", width: 82 },
        { title: "Сумма", width: 92, align: "right" },
        { title: "Риск", width: 46, align: "right" },
        { title: "Заключение", width: 134 },
        { title: "Комментарий", width: 250 },
        { title: "Дата", width: 94 },
      ],
      reviewed.map((t) => {
        const r = reviews.get(t.transaction_id);
        return [
          t.transaction_id,
          money(t.amount),
          { text: String(t.score), color: PRINT_COLOR(t.score), bold: true },
          {
            text: STATUSES[r.status]
              ? r.status === "check"
                ? "На проверке"
                : STATUSES[r.status].action
              : "Без заключения",
            bold: true,
            color: { check: "#8a6500", confirmed: "#c62828", false: "#2e7d5b" }[r.status],
          },
          r.note || "—",
          new Date(r.at).toLocaleDateString("ru-RU"),
        ];
      }),
    );
  }

  if (journal.length)
    doc.text(
      `Записей в журнале действий: ${journal.length}. Контрольная сумма последней: ${journal.at(-1).hash}`,
      {
        size: 10,
        color: MUTED,
      },
    );

  // Ограничения и решение
  doc.heading("Ограничения оценки", 90);
  doc.text(
    "Система анализирует параметры переводов и не располагает сведениями об их назначении. Крупная покупка, выплата заработной платы, помощь родственникам или поездка могут соответствовать признакам риска. До принятия решения следует уточнить обстоятельства у клиента.",
  );
  doc.need(60);
  doc.y += 14;
  doc.write("Заключение аналитика:", PDF_M, doc.y, { bold: true });
  doc.rect(PDF_M + 150, doc.y + 15, 285, 1, INK);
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
  status.textContent = "Отчёт формируется…";
  try {
    await Promise.all(["400", "700"].map((w) => document.fonts?.load(`${w} 16px Onest`, "Отчёт 1 ₸")));
    const data = kind === "csv" ? accountCsv(a) : await accountPdf(a);
    await saveFile(`report-${a.replace(/[^\w-]/g, "_")}.${kind}`, data);
    $("rd").close();
  } catch (err) {
    status.textContent =
      err?.code === "declined"
        ? "Сохранение отменено."
        : "Не удалось сохранить файл. Откройте страницу в браузере и повторите попытку.";
  }
});
