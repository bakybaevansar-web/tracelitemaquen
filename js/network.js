// Скор счетов и поиск цепочек посредников.
function accounts(tx) {
  const m = new Map();
  for (const t of tx)
    for (const a of new Set([t.sender_account, t.receiver_account]))
      (m.get(a) || m.set(a, []).get(a)).push(t);
  return new Map(
    [...m]
      .map(([a, g]) => {
        const top = g.sort((x, y) => y.score - x.score).slice(0, 3);
        return [
          a,
          Math.floor(0.8 * top[0].score + (0.2 * top.reduce((s, t) => s + t.score, 0)) / top.length + 0.5),
        ];
      })
      .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])),
  );
}
// Эти признаки описывают получателя, остальные описывают отправителя; круг и цепочка касаются обоих.
const ABOUT_RECEIVER = new Set(["fan_in", "fan_in_few", "many_in", "transit_in", "split_in"]);
// До трёх главных причин риска счёта с примером операции.
// own: признак описывает сам счёт, иначе это поведение второй стороны перевода.
function accountReasons(tx, a) {
  const found = new Map();
  for (const t of tx) {
    const sent = t.sender_account === a;
    if (!sent && t.receiver_account !== a) continue;
    for (const key of Object.keys(t.hits)) {
      const own = key === "cycle" || key === "slow_chain" || sent !== ABOUT_RECEIVER.has(key);
      const r = found.get(key);
      if (!r || (own && !r.own)) found.set(key, { key, own, list: [t] });
      else if (own === r.own) r.list.push(t);
    }
  }
  // Вход и выход одного транзита это один факт: оставляем выход.
  for (const [i, o] of [
    ["transit_in", "transit_out"],
    ["split_in", "split_out"],
  ])
    if (found.get(o)?.own && found.get(i)?.own) found.delete(i);
  return [...found.values()]
    .sort((x, y) => W[y.key] - W[x.key] || y.own - x.own)
    .slice(0, 3)
    .map(({ key, own, list }) => {
      const t = list.reduce((x, y) => (y.score > x.score ? y : x));
      const sent = t.sender_account === a;
      return {
        key,
        own,
        text: t.hits[key],
        example: t,
        sent,
        other: sent ? t.receiver_account : t.sender_account,
        count: list.length,
        ids: [...list]
          .sort((x, y) => y.score - x.score)
          .slice(0, 5)
          .map((x) => x.transaction_id),
      };
    });
}
// Цепочки посредников: от трёх переводов подряд, паузы между ними не больше суток.
const chains = (tx) => moneyPaths(tx, DAY);
// Группы счетов, связанных переводами с высоким риском (компоненты связности графа).
// Обычные переводы не берём: через них связаны почти все счета, и группа теряет смысл.
function groups(tx) {
  const edges = tx.filter((t) => t.score >= 70 || t.hits.slow_chain),
    parent = new Map();
  const find = (a) => {
    if (!parent.has(a)) parent.set(a, a);
    while (parent.get(a) !== a) a = parent.get(a);
    return a;
  };
  for (const t of edges) parent.set(find(t.sender_account), find(t.receiver_account));
  const byRoot = new Map();
  for (const t of edges) {
    const root = find(t.sender_account);
    (byRoot.get(root) || byRoot.set(root, []).get(root)).push(t);
  }
  return [...byRoot.values()]
    .map((list) => {
      const degree = new Map();
      for (const t of list)
        for (const a of [t.sender_account, t.receiver_account]) degree.set(a, (degree.get(a) || 0) + 1);
      const center = [...degree].reduce((x, y) => (y[1] > x[1] ? y : x))[0];
      return { edges: list, accounts: [...degree.keys()], center, ...schemeName(list, center) };
    })
    .sort((x, y) => y.accounts.length - x.accounts.length);
}
// kind: короткое имя для метки, scheme: полное имя с главным счётом.
function schemeName(list, center) {
  const has = (k) => list.some((t) => t.hits[k]);
  const received = new Set(list.map((t) => t.receiver_account));
  const source = list.find((t) => !received.has(t.sender_account))?.sender_account || center;
  const found = [
    has("cycle") && ["Круговое движение средств", `через ${center}`],
    (has("fan_in") || has("fan_in_few")) && ["Сбор средств", `на ${center}`],
    has("fan_out") && ["Веерная рассылка", `с ${center}`],
    has("split_out") && ["Транзит по частям", `через ${center}`],
    !has("cycle") && (has("transit_out") || has("slow_chain")) && ["Цепочка посредников", `от ${source}`],
    !has("fan_out") && (has("structured") || has("split_sum")) && ["Дробление суммы", `со счёта ${center}`],
  ].filter(Boolean);
  if (!found.length)
    return { kind: "Связанные переводы", scheme: `Связанные переводы, главный счёт ${center}` };
  return { kind: found.map((f) => f[0]).join(" + "), scheme: found.map((f) => f.join(" ")).join(" + ") };
}
// Что означает каждая схема, простыми словами (для отчёта).
const SCHEME_INFO = {
  "Круговое движение средств":
    "Средства последовательно прошли через несколько счетов и вернулись первому отправителю. Очевидная экономическая цель операций отсутствует.",
  "Сбор средств":
    "За короткое время на один счёт поступили переводы от нескольких отправителей. Характерно для сбора средств пострадавших лиц, но возможно и у торговых организаций.",
  "Веерная рассылка":
    "За короткое время с одного счёта выполнены переводы нескольким получателям. Затрудняет возврат средств, но возможно и при выплате заработной платы.",
  "Транзит по частям":
    "Поступившие средства в течение часа переведены далее другими суммами, что затрудняет установление их источника.",
  "Цепочка посредников":
    "Средства последовательно прошли через несколько счетов-посредников, каждый из которых перевёл далее почти всю полученную сумму.",
  "Дробление суммы":
    "Крупная сумма за короткое время переведена несколькими частями. Может указывать на намерение избежать проверки, но возможно и при оплате нескольких счетов.",
  "Связанные переводы": "Несколько счетов связаны переводами с высоким риском.",
};
