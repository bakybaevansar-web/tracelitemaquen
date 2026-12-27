// Чтение и проверка CSV, выгрузка results.csv.
const DELIMITERS = [",", ";", "\t"];
// Делит строку CSV на поля с учётом кавычек: "1,500" остаётся одним полем.
function splitLine(line, sep) {
  const out = [];
  let cur = "",
    quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c !== '"') cur += c;
      else if (line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      out.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}
// Понимает 1500, 1 500, 1,500, 1500.50 и 1500,50.
function parseAmount(v) {
  let s = v.replace(/[\s\u00a0\u202f]/g, "");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  else if (/^\d+,\d+$/.test(s)) s = s.replace(",", ".");
  return s === "" ? NaN : Number(s);
}
// Время считаем местным: часовой пояс из файла отбрасываем, чтобы ночь осталась ночью.
function normalizeTime(v) {
  return v.replace("T", " ").replace(/(\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/i, "");
}
function parse(text) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line, i) => ({ line, n: i + 1 }))
    .filter((x) => x.line.trim());
  const first = lines.shift()?.line || "";
  const sep = DELIMITERS.reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const head = splitLine(first, sep).map((h) => h.toLowerCase()),
    miss = COLS.filter((c) => !head.includes(c));
  if (miss.length) throw Error("Нет обязательных колонок: " + miss.join(", "));
  if (!lines.length) throw Error("Файл не содержит транзакций");
  const ids = new Set();
  return lines.map(({ line, n }) => {
    const r = splitLine(line, sep),
      t = {};
    COLS.forEach((c) => (t[c] = r[head.indexOf(c)] || ""));
    const empty = COLS.find((c) => t[c] === "");
    if (empty) throw Error(`Строка ${n}: пустое поле ${empty}`);
    t.country = r[head.indexOf("country")] || ""; // необязательная колонка
    t.timestamp = normalizeTime(t.timestamp);
    t.time = Date.parse(t.timestamp.replace(" ", "T") + "Z");
    t.amount = parseAmount(t.amount);
    t.age = Number(t.sender_account_age_days);
    if (isNaN(t.time)) throw Error(`Строка ${n}: непонятная дата, нужен вид 2026-11-14 03:12:45`);
    if (!(t.amount > 0 && isFinite(t.amount))) throw Error(`Строка ${n}: сумма должна быть числом больше 0`);
    if (!(t.age >= 0)) throw Error(`Строка ${n}: возраст счёта должен быть числом от 0`);
    if (ids.has(t.transaction_id)) throw Error("Повторяется transaction_id: " + t.transaction_id);
    ids.add(t.transaction_id);
    return t;
  });
}
const resultsCsv = (tx) =>
  "transaction_id,risk_score\n" + tx.map((t) => t.transaction_id + "," + t.score).join("\n") + "\n";
