// Проверка на обход: учебные схемы, придуманные против собственных правил. Операции вымышленные,
// добавляются к копии данных после последнего дня файла и на оценки самого файла не влияют.
const ATTACK_TEXT = { high: "Высокий риск", medium: "Средний риск", missed: "Пропущено" };
const steps = (n, f) => Array.from({ length: n }, (_, i) => f(i));
// Строка: день, час, минута, отправитель, получатель, сумма, возраст счёта отправителя.
const usualLife = (a) => steps(5, (i) => [i, 12, i, a, `${a}-магазин`, 9000 + i * 700, 700, true]);
const ATTACKS = [
  {
    name: "Разогрев счёта",
    how: "Суммы одному получателю удваиваются, чтобы крупный перевод выглядел привычным.",
    rows: () => [
      ...usualLife("А1"),
      ...steps(12, (i) => [7 + i, 14, 0, "А1", "А1-цель", 95000 * 2 ** Math.floor(i / 2), 700]),
    ],
  },
  {
    name: "Дробление крупной суммы",
    how: "Вместо 975 000 ₸ пять переводов по 195 000 ₸ разным получателям за день.",
    rows: () => [...usualLife("А2"), ...steps(5, (i) => [10, 9 + 2 * i, 0, "А2", `А2-${i}`, 195000, 700])],
  },
  {
    name: "Цепочка с паузами",
    how: "Каждый посредник ждёт 61 минуту, чтобы обойти правило «в течение часа».",
    rows: () => steps(4, (i) => [10, 10 + i, i, `А3-${i}`, `А3-${i + 1}`, 180000 * 0.97 ** i, 400]),
  },
  {
    name: "Цепочка с большой комиссией",
    how: "Посредник оставляет себе 21%, чтобы суммы выглядели разными.",
    rows: () => steps(3, (i) => [10, 10, i * 12, `А4-${i}`, `А4-${i + 1}`, 190000 * 0.79 ** i, 400]),
  },
  {
    name: "Медленный круг",
    how: "Средства возвращаются первому отправителю через двое суток.",
    rows: () => steps(3, (i) => [10 + i, 10, 0, `А5-${i}`, `А5-${(i + 1) % 3}`, 190000 * 0.98 ** i, 400]),
  },
  {
    name: "Длинный круг",
    how: "Пять счетов вместо трёх.",
    rows: () => steps(5, (i) => [10, 10 + i, 0, `А6-${i}`, `А6-${(i + 1) % 5}`, 90000 * 0.98 ** i, 400]),
  },
  {
    name: "Сбор малой группой",
    how: "Четыре отправителя вместо пяти, чтобы не сработал «Сбор средств».",
    rows: () => steps(4, (i) => [10, 10, i * 8, `А7-${i}`, "А7-сбор", 190000, 400]),
  },
  {
    name: "Веер чуть ниже порога",
    how: "Шесть переводов по 199 000 ₸: ниже границы крупной суммы.",
    rows: () => [...usualLife("А8"), ...steps(6, (i) => [10, 10, i * 9, "А8", `А8-${i}`, 199000, 700])],
  },
  {
    name: "Мелкие переводы со счёта без истории",
    how: "Двадцать переводов по 48 000 ₸ за два дня. Обычных операций у счёта нет, сравнивать не с чем.",
    rows: () => steps(20, (i) => [10 + Math.floor(i / 10), 9 + (i % 10), 0, "А9", `А9-${i % 4}`, 48000, 400]),
  },
  {
    name: "Потеря 40% на каждом шаге",
    how: "Посредники оставляют себе почти половину: суммы перестают быть сопоставимыми.",
    rows: () => steps(4, (i) => [10, 10, i * 12, `Б1-${i}`, `Б1-${i + 1}`, 190000 * 0.6 ** i, 400]),
  },
];
// Все схемы считаем за один проход: счета у них разные, друг на друга они не влияют.
function runAttacks(tx) {
  const last = tx.reduce((m, t) => Math.max(m, t.time), 0),
    start = (Math.floor(last / DAY) + 1) * DAY;
  const city = tx[0]?.city || "Алматы",
    added = [];
  ATTACKS.forEach((attack, n) =>
    attack.rows().forEach(([d, h, min, from, to, amount, age, quiet], i) => {
      const time = start + d * DAY + h * H + min * 6e4;
      added.push({
        transaction_id: `атака-${n}-${i}`,
        sender_account: "§" + from,
        receiver_account: "§" + to,
        amount: Math.round(amount),
        channel: "",
        city,
        country: "",
        age,
        time,
        timestamp: new Date(time).toISOString().slice(0, 19).replace("T", " "),
        attack: n,
        quiet, // обычная жизнь счёта, а не сама схема
      });
    }),
  );
  score([...tx.map((t) => ({ ...t })), ...added]);
  return ATTACKS.map((attack, n) => {
    const own = added.filter((t) => t.attack === n && !t.quiet),
      max = Math.max(...own.map((t) => t.score));
    const keys = [...new Set(own.flatMap((t) => Object.keys(t.hits)))].sort((a, b) => W[b] - W[a]);
    return {
      name: attack.name,
      how: attack.how,
      result: max >= 70 ? "high" : max >= 40 ? "medium" : "missed",
      score: max,
      found: own.filter((t) => t.score >= 40).length,
      count: own.length,
      total: own.reduce((s, t) => s + t.amount, 0),
      quiet: own.filter((t) => t.score < 40).reduce((s, t) => s + t.amount, 0), // сколько прошло незамеченным
      rules: [...new Set(keys.map((k) => RULES[k].name))].slice(0, 3),
    };
  });
}
