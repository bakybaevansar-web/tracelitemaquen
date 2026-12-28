// Открытый файл и результаты расчёта. Работы со страницей здесь нет, поэтому этот код проверяют автотесты.
let tx = [], // операции в порядке файла
  acc = new Map(), // счёт -> оценка
  ch = [], // цепочки посредников
  schemes = [], // группы связанных счетов
  schemeOf = new Map(), // операция -> её схема
  byAccount = new Map(), // счёт -> его операции по времени
  forest; // ML-модель обучаем при первом обращении и один раз для каждого файла

function analyse(text) {
  const next = markHeld(score(parse(text))); // если файл с ошибкой, прежние данные остаются
  tx = next;
  acc = accounts(tx);
  ch = chains(tx);
  schemes = groups(tx).filter((g) => g.accounts.length >= 3);
  schemeOf = new Map(schemes.flatMap((g) => g.edges.map((t) => [t, g])));
  byAccount = new Map();
  for (const t of [...tx].sort((a, b) => a.time - b.time))
    for (const a of new Set([t.sender_account, t.receiver_account]))
      (byAccount.get(a) || byAccount.set(a, []).get(a)).push(t);
  forest = undefined;
  reviews = new Map();
}
const isHigh = (t) => t.score >= 70;
const model = () => (forest === undefined ? (forest = runModel(tx)) : forest);
const accountTx = (a) => byAccount.get(a) || [];
const findOp = (id) => tx.find((t) => t.transaction_id === id);
const heldOn = (a) => accountTx(a).reduce((s, t) => s + (t.receiver_account === a ? t.held : 0), 0);
const ruleKeys = (t) => Object.keys(t.hits).sort((a, b) => W[b] - W[a]);
// Почему оценка меньше суммы баллов сработавших признаков.
function capText(t) {
  if (ruleKeys(t).reduce((s, k) => s + W[k], 0) <= t.score) return "";
  if (t.score === 100) return "максимальная оценка 100";
  return t.hits.known_large
    ? `без сильных признаков крупный перевод известному получателю ограничен ${t.score} баллами`
    : `признаки места, времени и возраста счёта без иных оснований ограничены ${t.score} баллами`;
}
const reasonText = (r) => (r.own ? "" : `Контрагент ${r.other}. `) + r.text;

function role(a) {
  const r = new Set();
  for (const c of ch) {
    if (c[0].sender_account === a) r.add("начало цепочки");
    if (c[c.length - 1].receiver_account === a) r.add("конец цепочки");
    if (c.slice(1).some((t) => t.sender_account === a)) r.add("посредник");
  }
  for (const t of accountTx(a)) {
    if (t.receiver_account === a && (t.hits.fan_in || t.hits.fan_in_few || t.hits.many_in))
      r.add("сбор средств");
    if (t.sender_account !== a) continue;
    if (t.hits.split_out) r.add("транзит по частям");
    if (t.hits.fan_out) r.add("веерная рассылка");
    if ((t.hits.structured || t.hits.split_sum) && !t.hits.fan_out) r.add("дробление суммы");
    if (t.hits.cycle) r.add("участник кругового движения средств");
  }
  return [...r].join(", ") || "не определена";
}

// Заключения аналитика: статус и комментарий по операции. На расчётную оценку и results.csv не влияют.
const STATUSES = {
  check: { action: "Отметить для проверки", label: "На проверке", color: "#ffd23f" },
  confirmed: { action: "Подозрение подтверждено", label: "Подтверждено", color: "#ff5c5c" },
  false: { action: "Ложная тревога", label: "Ложная тревога", color: "#4bb58a" },
};
let reviews = new Map();
const statusOf = (id) => reviews.get(id)?.status || "";
const statusLabel = (id) => STATUSES[statusOf(id)]?.label || "";
const noteOf = (id) => reviews.get(id)?.note || "";
// Рассмотренной считаем операцию с итоговым заключением, а не просто отмеченную.
const isDone = (id) => ["confirmed", "false"].includes(statusOf(id));
