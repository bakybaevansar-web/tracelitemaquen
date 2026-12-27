// Чтение и проверка CSV, выгрузка results.csv.
const DELIMITERS = [",", ";", "\t"];
const MAX_AMOUNT = 1e12; // больше похоже на ошибку в файле, чем на перевод

// Excel в Казахстане и России часто сохраняет CSV не в UTF-8. Определяем кодировку, чтобы города не превратились
// в набор символов: иначе смена города и страны молча перестала бы работать.
function decodeFile(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return { text: decodeAs("utf-16le", bytes), encoding: "UTF-16" };
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return { text: decodeAs("utf-16be", bytes), encoding: "UTF-16" };
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), encoding: "UTF-8" };
  } catch {
    // В CP866 буквы занимают 0x80–0xAF, в Windows-1251 они начинаются с 0xC0.
    let dos = 0,
      win = 0;
    for (const b of bytes) {
      if (b >= 0x80 && b <= 0xaf) dos++;
      else if ((b >= 0xc0 && b <= 0xdf) || b >= 0xf0) win++;
    }
    return dos > win
      ? { text: decodeAs("ibm866", bytes), encoding: "CP866" }
      : { text: decodeAs("windows-1251", bytes), encoding: "Windows-1251" };
  }
}
const decodeAs = (name, bytes) => new TextDecoder(name).decode(bytes);

// Делит текст на строки и поля. Внутри кавычек могут стоять разделитель и перенос строки.
function readRows(text, sep) {
  const rows = [];
  let row = [],
    cur = "",
    quoted = false,
    line = 1,
    start = 1;
  const endField = () => {
    row.push(cur.trim());
    cur = "";
  };
  const endRow = () => {
    endField();
    if (row.some((v) => v !== "")) rows.push({ row, n: start });
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\n") line++;
    if (quoted) {
      if (c !== '"') cur += c;
      else if (text[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !cur.trim()) {
      quoted = true;
      cur = "";
    } else if (c === sep) endField();
    else if (c === "\n") {
      endRow();
      start = line;
    } else cur += c;
  }
  if (quoted) throw Error(`Строка ${start}: не закрыта кавычка`);
  if (cur || row.length) endRow();
  return rows;
}
// Понимает 1500, 1 500, 1,500, 1500.50, 1500,50, 1.500,50 и сумму с обозначением тенге.
function parseAmount(v) {
  let s = v.replace(/[\s\u00a0\u202f]/g, "").replace(/(₸|kzt|тенге|тг\.?)$/i, "");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s) || /^\d{1,3}(\.\d{3}){2,}$/.test(s))
    s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d+,\d+$/.test(s)) s = s.replace(",", ".");
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
// Дата и время в виде 2026-11-14 03:12:45 или 14.11.2026 03:12. Часовой пояс отбрасываем: время считаем местным,
// чтобы ночь осталась ночью. Несуществующую дату (31 февраля) не принимаем.
function parseTime(v) {
  const iso = v.match(
      /^(\d{4})-(\d{2})-(\d{2})[T ]+(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(?:Z|[+-]\d{2}:?\d{2})?$/i,
    ),
    local = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})[, ]+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!iso && !local) return null;
  const [y, m, d, h, min, s] = (
    iso ? iso.slice(1, 7) : [local[3], local[2], local[1], local[4], local[5], local[6]]
  ).map((x) => Number(x || 0));
  const date = new Date(Date.UTC(y, m - 1, d, h, min, s));
  const same =
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d &&
    date.getUTCHours() === h &&
    date.getUTCMinutes() === min &&
    date.getUTCSeconds() === s;
  if (!same || y < 1990 || y > 2100) return null;
  return { time: date.getTime(), text: date.toISOString().slice(0, 19).replace("T", " ") };
}
function parse(text) {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"),
    first = clean.trimStart().split("\n", 1)[0];
  const sep = DELIMITERS.reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const lines = readRows(clean, sep);
  const head = (lines.shift()?.row || []).map((h) => h.toLowerCase()),
    miss = COLS.filter((c) => !head.includes(c)),
    twice = COLS.find((c) => head.indexOf(c) !== head.lastIndexOf(c));
  if (miss.length) throw Error("Нет обязательных колонок: " + miss.join(", "));
  if (twice) throw Error(`Колонка ${twice} указана дважды`);
  if (!lines.length) throw Error("Файл не содержит транзакций");
  const at = new Map(COLS.map((c) => [c, head.indexOf(c)])),
    country = head.indexOf("country"), // необязательная колонка
    ids = new Set();
  let own = 0;
  const tx = lines.map(({ row, n }) => {
    const t = {};
    for (const [c, i] of at) t[c] = row[i] || "";
    const empty = COLS.find((c) => t[c] === "");
    if (empty) throw Error(`Строка ${n}: пустое поле ${empty}`);
    t.country = row[country] || "";
    const when = parseTime(t.timestamp);
    if (!when) throw Error(`Строка ${n}: непонятная дата, нужен вид 2026-11-14 03:12:45`);
    t.timestamp = when.text;
    t.time = when.time;
    t.amount = parseAmount(t.amount);
    t.age = /^\d+(\.\d+)?$/.test(t.sender_account_age_days) ? Number(t.sender_account_age_days) : NaN;
    if (!(t.amount > 0)) throw Error(`Строка ${n}: сумма должна быть числом больше 0`);
    if (t.amount > MAX_AMOUNT) throw Error(`Строка ${n}: слишком большая сумма, проверьте файл`);
    if (!(t.age >= 0)) throw Error(`Строка ${n}: возраст счёта должен быть числом от 0`);
    if (ids.has(t.transaction_id)) throw Error("Повторяется transaction_id: " + t.transaction_id);
    ids.add(t.transaction_id);
    if (t.sender_account === t.receiver_account) own++;
    return t;
  });
  // Замечания не мешают расчёту, но аналитик должен о них знать.
  tx.notes = own ? [`Операций, где отправитель и получатель совпадают: ${own}. Проверьте выгрузку.`] : [];
  return tx;
}
// Значение для CSV: кавычки по правилам формата; апостроф не даёт Excel выполнить значение как формулу.
function csvCell(v, sep) {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const resultsCsv = (tx) =>
  "transaction_id,risk_score\n" +
  tx.map((t) => csvCell(t.transaction_id, ",") + "," + t.score).join("\n") +
  "\n";
