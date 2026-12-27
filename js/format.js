// Числа, даты и слова: общие функции оформления текста.
const money = (v) => Math.round(v).toLocaleString("ru-RU") + " ₸";
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const percentText = (p) => p.toFixed(1).replace(".", ",") + "%";
const plural = (n, one, few, many) =>
  n % 10 === 1 && n % 100 !== 11
    ? one
    : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 > 20)
      ? few
      : many;
const transfers = (n) => `${n} ${plural(n, "перевод", "перевода", "переводов")}`;
const sumOf = (list) => list.reduce((s, t) => s + t.amount, 0);
const day = (t) => `${t.timestamp.slice(8, 10)}.${t.timestamp.slice(5, 7)}.${t.timestamp.slice(0, 4)}`;
const moment = (t) => `${day(t)} ${t.timestamp.slice(11, 16)}`;
const shortTime = (t) =>
  `${t.timestamp.slice(8, 10)}.${t.timestamp.slice(5, 7)} ${t.timestamp.slice(11, 16)}`;
const gap = (a, b) => {
  const m = Math.round((b.time - a.time) / 6e4);
  return m < 1
    ? "менее чем через минуту"
    : m < 120
      ? `через ${m} мин`
      : m < 2880
        ? `через ${Math.round(m / 60)} ч`
        : `через ${Math.round(m / 1440)} дн.`;
};
