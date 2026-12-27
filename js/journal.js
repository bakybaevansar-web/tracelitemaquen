// Журнал действий аналитика. Каждая запись содержит контрольную сумму предыдущей, как в блокчейне, только без сети:
// если изменить или удалить старую запись, суммы перестают сходиться. От подмены всего журнала защищает выгрузка файла.
const ACTIONS = {
  check: "Отмечено для проверки",
  confirmed: "Подозрение подтверждено",
  false: "Отмечено как ложная тревога",
  "": "Заключение снято",
  second: "Подтверждено вторым сотрудником",
  note: "Изменён комментарий",
};
const WHO_KEY = "trace-lite-who";
let journal = [],
  who = "Аналитик 1";
try {
  who = localStorage.getItem(WHO_KEY) || who;
} catch {
  // хранилище недоступно: имя действует до закрытия страницы
}

// SHA-256. Встроенный crypto.subtle работает не везде (например, на странице без https), поэтому считаем сами.
function sha256(text) {
  const bytes = [...new TextEncoder().encode(text)],
    bits = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bits / 2 ** (8 * i)) & 255);
  const rot = (x, n) => (x >>> n) | (x << (32 - n)),
    frac = (x) => ((x - Math.floor(x)) * 2 ** 32) | 0,
    primes = [];
  for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
  const K = primes.map((p) => frac(Math.cbrt(p))),
    h = primes.slice(0, 8).map((p) => frac(Math.sqrt(p)));
  for (let at = 0; at < bytes.length; at += 64) {
    const w = Array.from({ length: 16 }, (_, i) =>
      bytes.slice(at + 4 * i, at + 4 * i + 4).reduce((s, b) => (s << 8) | b, 0),
    );
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15],
        b = w[i - 2];
      w[i] =
        (w[i - 16] +
          (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) +
          w[i - 7] +
          (rot(b, 17) ^ rot(b, 19) ^ (b >>> 10))) |
        0;
    }
    let [a, b, c, d, e, f, g, last] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (last + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0,
        t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [last, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0];
    }
    [a, b, c, d, e, f, g, last].forEach((v, i) => (h[i] = (h[i] + v) | 0));
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}
const recordHash = (r) => sha256(JSON.stringify([r.n, r.at, r.who, r.op, r.action, r.note, r.prev]));
function addRecord(op, action, note = "") {
  const r = {
    n: journal.length + 1,
    at: new Date().toISOString(),
    who,
    op,
    action,
    note,
    prev: journal.at(-1)?.hash || "",
  };
  journal.push({ ...r, hash: recordHash(r) });
}
// Номер первой записи, которая не сходится, или 0.
function brokenRecord(list = journal) {
  const i = list.findIndex(
    (r, k) => r.n !== k + 1 || r.prev !== (list[k - 1]?.hash || "") || r.hash !== recordHash(r),
  );
  return i + 1;
}
function journalCsv() {
  const rows = [
    ["№", "Время (UTC)", "Сотрудник", "Операция", "Действие", "Комментарий", "Контрольная сумма"],
    ...journal.map((r) => [r.n, r.at, r.who, r.op, ACTIONS[r.action], r.note, r.hash]),
  ];
  return "\uFEFF" + rows.map((r) => r.map((v) => csvCell(v, ";")).join(";")).join("\r\n") + "\r\n";
}

// ---------- Чему учат заключения ----------
// Для каждого признака считаем, как часто аналитик не соглашался, и показываем, что изменится при меньшем весе.
// Сами веса не меняем: решение о методике принимает человек.
function ruleFeedback() {
  const stats = new Map(); // признак -> сколько раз подтверждён и сколько раз был ложной тревогой
  for (const t of tx) {
    if (!isDone(t.transaction_id)) continue;
    for (const name of new Set(Object.keys(t.hits).map((k) => RULES[k].name))) {
      const s = stats.get(name) || stats.set(name, { confirmed: 0, false: 0 }).get(name);
      s[statusOf(t.transaction_id)]++;
    }
  }
  const scoreWith = (t, name, weight) => {
    const keys = Object.keys(t.hits);
    return Math.min(
      keys.every((k) => SOFT.includes(k)) ? 65 : 100,
      keys.reduce((s, k) => s + (RULES[k].name === name ? weight : W[k]), 0),
    );
  };
  const before = tx.filter(isHigh).length;
  return [...stats]
    .map(([name, s]) => {
      const all = s.confirmed + s.false,
        weight = W[Object.keys(RULES).find((k) => RULES[k].name === name)],
        lower = Math.round((weight * 0.6) / 5) * 5;
      return {
        name,
        weight,
        ...s,
        all,
        // Меньше трёх заключений мало, чтобы советовать.
        advice:
          all >= 3 && s.false / all >= 0.6
            ? { weight: lower, before, after: tx.filter((t) => scoreWith(t, name, lower) >= 70).length }
            : null,
      };
    })
    .sort((a, b) => b.false / b.all - a.false / a.all || b.all - a.all);
}
