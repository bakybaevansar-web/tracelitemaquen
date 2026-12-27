const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const {
  root,
  W,
  RULES,
  parse,
  score,
  accounts,
  accountReasons,
  chains,
  groups,
  runModel,
  resultsCsv,
  decodeFile,
  markHeld,
  heldAccounts,
  byPriority,
  momentScore,
  runAttacks,
  BENCHMARK,
  CHECK,
  LEGIT,
  analyse,
  findOp,
  reply,
  topicAnswer,
  topicsFor,
  sha256,
  addRecord,
  brokenRecord,
  ruleFeedback,
  setStatus,
  records,
} = require("../scripts/engine");
const engine = { parse, score };
const scenarios = require("./scenarios");
const { benchmark } = require("../scripts/benchmark");
const questions = require("./questions");

const csv = fs.readFileSync(path.join(root, "data", "transactions.csv"), "utf8");
const head = csv.split("\n")[0];
const demo = score(parse(csv));
const byId = new Map(demo.map((t) => [t.transaction_id, t]));
const one = (row) => parse(head + "\n" + row)[0];

test("results.csv совпадает с расчётом и имеет нужный формат", () => {
  const saved = fs.readFileSync(path.join(root, "results.csv"), "utf8");
  assert.equal(saved, resultsCsv(demo));
  assert.equal(saved.split("\n")[0], "transaction_id,risk_score");
  assert.equal(saved.trim().split("\n").length, 1001);
});

test("одиночные очень крупные суммы получают высокий риск", () => {
  for (const id of ["T000095", "T000240", "T000432", "T000642", "T000840"]) {
    assert.ok(byId.get(id).score >= 70, id);
    assert.match(byId.get(id).why, /Очень крупная сумма/);
  }
});

test("у каждой оценки от 0 до 100 есть причина", () => {
  for (const t of demo) {
    assert.ok(t.score >= 0 && t.score <= 100);
    if (t.score) assert.ok(Object.keys(t.hits).length > 0);
  }
});

test("город, ночь и возраст счёта сами по себе не дают высокий риск", () => {
  const weak = ["city_jump", "country", "night", "new_large"];
  for (const t of demo) if (Object.keys(t.hits).every((k) => weak.includes(k))) assert.ok(t.score < 70);
});

test("находятся три цепочки посредников и скор счетов", () => {
  assert.deepEqual(
    chains(demo)
      .map((c) => c[0].sender_account)
      .sort(),
    ["ACC0010", "ACC0011", "ACC0012"],
  );
  assert.ok(accounts(demo).get("ACC0901") >= 70);
});

test("у каждого счёта с риском есть 1–3 причины", () => {
  for (const [a, s] of accounts(demo)) {
    const n = accountReasons(demo, a).length;
    assert.ok(n <= 3 && (s === 0 || n >= 1), a);
  }
});

test("причина относится к правильной стороне перевода", () => {
  const mule = accountReasons(demo, "ACC0902").find((r) => r.key === "transit_out");
  assert.equal(mule.example.transaction_id, "T000129");
  assert.ok(mule.own && mule.sent);
  const receiver = accountReasons(demo, "ACC0143")[0];
  assert.ok(!receiver.own && receiver.other === "ACC0063");
});

test("у каждого признака есть вес и описание для справки", () => {
  assert.deepEqual(Object.keys(RULES).sort(), Object.keys(W).sort());
  for (const k of Object.keys(RULES)) assert.ok(RULES[k].name && RULES[k].when, k);
});

test("группы связанных счетов", () => {
  const big = groups(demo).filter((g) => g.accounts.length >= 3);
  assert.deepEqual(
    big.map((g) => g.accounts.length),
    [8, 7, 6, 5, 5, 5, 3],
  );
  assert.equal(big[0].scheme, "Сбор средств на ACC0950");
  assert.equal(big[6].scheme, "Круговое движение средств через ACC0071");
  assert.equal(big.filter((g) => g.kind === "Цепочка посредников").length, 3);
  assert.ok(big.some((g) => g.scheme === "Цепочка посредников от ACC0010"));
  assert.deepEqual(groups([]), []);
});

test("честные сценарии не получают высокий риск", () => {
  for (const [name, s] of Object.entries(scenarios.honest))
    for (const t of scenarios.run(engine, csv, s)) assert.ok(t.score < 70, `${name}: ${t.score}`);
});

test("мошеннические сценарии получают высокий риск", () => {
  for (const [name, s] of Object.entries(scenarios.fraud))
    for (const t of scenarios.run(engine, csv, s)) assert.ok(t.score >= 70, `${name}: ${t.score}`);
});

test("смена города: время в пути, написание и страна", () => {
  const pair = (c1, t1, c2, t2) =>
    score(parse(`${head}\nA,${t1},S,X,100,web,${c1},500\nB,${t2},S,Y,100,web,${c2},500`))[1].hits.city_jump ||
    "";
  const day = "2026-11-01 ";
  assert.match(
    pair("Астана", day + "10:00:00", "Алматы", day + "10:00:00"),
    /преодолеть расстояние невозможно/,
  );
  assert.match(
    pair("Актобе", day + "10:00:00", "Алматы", day + "12:05:00"),
    /преодолеть расстояние невозможно/,
  );
  assert.match(pair("Алматы", day + "10:00:00", "London", day + "13:00:00"), /смена страны: Великобритания/);
  assert.match(pair("Город1", day + "10:00:00", "Город2", day + "11:00:00"), /Смена города/);
  assert.equal(pair("Астана", day + "10:00:00", "Алматы", day + "14:00:00"), "");
  assert.equal(pair("г. Алматы", day + "10:00:00", "almaty", day + "10:01:00"), "");
  assert.equal(pair("Алматы", day + "10:00:00", "Талгар", day + "10:20:00"), "");
});

test("знакомый получатель: регулярная помощь не поднимает тревогу, резкий рост суммы поднимает", () => {
  const row = (id, day, to, amount) => `${id},2026-11-${day} 12:00:00,DAD,${to},${amount},web,Тараз,900`;
  const base = ["02", "04", "06", "08"].map((d, i) => row("H" + i, d, "SHOP" + i, 9000 + i * 500));
  const run = (last) =>
    score(
      parse(
        [
          head,
          ...base,
          row("A", "12", "SON", 300000),
          row("B", "17", "SON", 300000),
          row("C", "24", "SON", last),
        ].join("\n"),
      ),
    ).map((t) => t.score);
  const usual = run(300000);
  assert.ok(usual[4] >= 70 && usual[5] >= 70, "первые два перевода проверяются");
  assert.equal(usual[6], 0);
  assert.ok(run(900000)[6] >= 70, "сумма втрое больше привычной");
});

test("разогрев: постепенный рост сумм не делает крупный перевод обычным", () => {
  const day = (d) => `2026-11-${String(d).padStart(2, "0")} 12:00:00`;
  const rows = [2, 3, 4, 5].map((d) => `H${d},${day(d)},S,SHOP,${9000 + d * 300},web,Алматы,900`);
  for (let i = 0; i < 20; i++)
    rows.push(`R${i},${day(7 + i)},S,FRIEND,${95000 * 2 ** (i >> 1)},web,Алматы,900`);
  const t = score(parse([head, ...rows].join("\n")));
  for (const x of t) if (x.amount >= 380000) assert.ok(x.score >= 70, `${x.amount}: ${x.score}`);
});

test("известному получателю от 1 000 000 ₸ остаётся средний риск", () => {
  const rows = ["01", "03", "05", "07"].map(
    (d, i) => `H${i},2026-11-${d} 12:00:00,S,SHOP${i},9000,web,Алматы,900`,
  );
  for (const d of ["09", "16", "24"]) rows.push(`R${d},2026-11-${d} 12:00:00,S,BANK,1200000,web,Алматы,900`);
  const last = score(parse([head, ...rows].join("\n"))).at(-1);
  assert.equal(last.score, 40);
  assert.ok(last.hits.known_large);
});

test("проверка на обход: что ловится, а что честно пропускается", () => {
  const r = Object.fromEntries(runAttacks(demo).map((x) => [x.name, x.result]));
  assert.deepEqual(r, {
    "Разогрев счёта": "high",
    "Дробление крупной суммы": "high",
    "Цепочка с паузами": "medium",
    "Цепочка с большой комиссией": "high",
    "Медленный круг": "high",
    "Длинный круг": "high",
    "Сбор малой группой": "medium",
    "Веер чуть ниже порога": "high",
    "Мелкие переводы со счёта без истории": "missed",
    "Потеря 40% на каждом шаге": "missed",
  });
  assert.equal(
    resultsCsv(demo),
    fs.readFileSync(path.join(root, "results.csv"), "utf8"),
    "оценки файла не изменились",
  );
});

test("остаток средств: цепочка заканчивается на последнем счёте", () => {
  const tx = markHeld(score(parse(csv))),
    held = heldAccounts(tx);
  assert.equal(held.find((a) => a.account === "ACC0904").held, 840499);
  assert.equal(held.find((a) => a.account === "ACC0902").held, 912000 - 875520);
  for (const t of tx) assert.ok(t.held >= 0 && t.held <= t.amount && (t.score >= 70 || !t.held));
  // Первой в очереди стоит операция, средства которой ещё не ушли.
  assert.equal([...tx].sort(byPriority)[0].transaction_id, "T000670");
});

test("оценка в момент платежа не использует будущие операции", () => {
  const high = demo.filter((t) => t.score >= 70),
    late = high.filter((t) => momentScore(demo, t).score < 70).map((t) => t.transaction_id);
  assert.deepEqual(late, ["T000257", "T000258", "T000259", "T000260"]);
  assert.ok(!momentScore(demo, byId.get("T000127")).hits.transit_in);
});

test("30 000 операций с крупным магазином считаются быстро", () => {
  const rows = [];
  for (let i = 0; i < 30000; i++) {
    const s = (i * 80) % (28 * 86400),
      d = new Date(Date.UTC(2026, 10, 1) + s * 1000).toISOString().slice(0, 19).replace("T", " ");
    rows.push(
      `T${i},${d},U${(i * 7919) % 3000},${i % 2 ? "SHOP" : "V" + ((i * 7) % 3000)},${1000 + ((i * 137) % 90000)},web,Алматы,500`,
    );
  }
  const begin = Date.now();
  score(parse(head + "\n" + rows.join("\n")));
  assert.ok(Date.now() - begin < 5000, `${Date.now() - begin} мс`);
});

test("новые данные: 40 случайных файлов с известными ответами", () => {
  const b = benchmark(40, 101),
    text = (v) => (100 * v).toFixed(1).replace(".", ",");
  assert.ok(b.recall >= 0.97 && b.precision >= 0.85);
  assert.deepEqual(
    { recall: text(b.recall), precision: text(b.precision) },
    BENCHMARK,
    "числа в интерфейсе и README",
  );
});

test("ассистент: вопросы и ожидаемые ответы", () => {
  analyse(csv);
  for (const [about, question, must, not] of questions) {
    const op = findOp(about),
      topic = { account: op ? op.sender_account : about, op: op || null };
    const text = reply(question, topic)
      .blocks.flatMap((b) => b.ask || b.report || b)
      .join(" ")
      .replace(/\s/g, " ");
    assert.match(text, must, `${about || "файл"}: ${question}`);
    if (not) assert.doesNotMatch(text, not, `${about || "файл"}: ${question}`);
    assert.doesNotMatch(text, /undefined|NaN|\[object/, question);
    // Ассистент не может назвать операцию или счёт, которых нет в файле.
    for (const id of text.match(/\b(T\d{6}|ACC\d{4})\b/g) || [])
      if (!question.includes(id))
        assert.ok(id[0] === "T" ? findOp(id) : accounts(demo).has(id), `${question}: ${id}`);
  }
});

test("ассистент: все темы работают для каждого счёта", () => {
  analyse(csv);
  for (const a of ["", ...accounts(demo).keys()]) {
    const topic = { account: a, op: null };
    for (const id of topicsFor(topic)) {
      const text = topicAnswer(id, topic).flat().join(" ");
      assert.ok(text.length > 20 && !/undefined|NaN/.test(text), `${a} ${id}`);
    }
  }
  for (const k of Object.keys(RULES)) assert.ok(CHECK[k] && LEGIT[k], k);
});

test("журнал: контрольные суммы и защита от правки", () => {
  const { createHash } = require("node:crypto");
  for (const s of ["", "abc", "Отчёт ₸ 1", "x".repeat(200)])
    assert.equal(sha256(s), createHash("sha256").update(s).digest("hex"));
  analyse(csv);
  addRecord("T000127", "check");
  addRecord("T000127", "note", "документы запрошены");
  addRecord("T000127", "confirmed");
  assert.equal(brokenRecord(), 0);
  records()[1].note = "документы получены";
  assert.equal(brokenRecord(), 2);
  records().splice(1, 1);
  assert.equal(brokenRecord(), 2, "удалённая запись");
});

test("подсказка по весам появляется только после трёх заключений", () => {
  analyse(csv);
  setStatus("T000257", "false");
  setStatus("T000258", "false");
  assert.ok(ruleFeedback().every((r) => !r.advice));
  setStatus("T000259", "false");
  const r = ruleFeedback().find((x) => x.name === "Сбор средств");
  assert.deepEqual(r.advice, { weight: 40, before: 41, after: 39 });
});

test("ML-модель: повторяемый результат и согласие с правилами", () => {
  const m = runModel(demo),
    { high, same } = m.agreement();
  assert.equal(high, 41);
  assert.ok(same >= 34, `совпало ${same}`);
  assert.deepEqual(runModel(demo).agreement(), { high, same });
  assert.ok(m.percent(byId.get("T000128")) > 95 && m.percent(byId.get("T000001")) < 90);
  assert.equal(runModel(demo.slice(0, 50)), null);
});

test("CSV: точка с запятой, кавычки и формат даты ISO", () => {
  assert.equal(parse(csv.replace(/,/g, ";")).length, 1000);
  assert.equal(one('T1,2026-11-01 08:00:00,A,B,"1,500",web,Алматы,10').amount, 1500);
  assert.equal(one("T1,2026-11-01T03:00:00+05:00,A,B,1500,web,Алматы,10").timestamp, "2026-11-01 03:00:00");
});

test("CSV: кодировки Excel, даты и суммы", () => {
  const bytes = (table) =>
    Uint8Array.from([...csv].map((c) => (c.charCodeAt(0) < 128 ? c.charCodeAt(0) : (table[c] ?? 63))));
  const win = {},
    dos = {};
  for (let i = 0; i < 64; i++) {
    const c = String.fromCharCode(0x410 + i);
    win[c] = 0xc0 + i;
    dos[c] = i < 48 ? 0x80 + i : 0xe0 + i - 48;
  }
  for (const [table, name] of [
    [win, "Windows-1251"],
    [dos, "CP866"],
  ]) {
    const { text, encoding } = decodeFile(bytes(table).buffer);
    assert.equal(encoding, name);
    assert.equal(resultsCsv(score(parse(text))), resultsCsv(demo), name);
  }
  assert.equal(decodeFile(new TextEncoder().encode(csv).buffer).text, csv);
  const row = (time, amount) => one(`T1,"${time}",A,B,"${amount}",web,Алматы,10`);
  assert.equal(row("14.11.2026 03:12", "1 500,50 ₸").timestamp, "2026-11-14 03:12:00");
  assert.equal(row("14.11.2026 03:12", "1 500,50 ₸").amount, 1500.5);
  assert.equal(row("2026-11-14 03:12", "1.500.000").amount, 1500000);
  for (const bad of ["2026-02-31 10:00:00", "2026-11-14", "1", "2026-11-14 25:00:00", "31.04.2026 10:00"])
    assert.throws(() => row(bad, "100"), /непонятная дата/, bad);
  for (const bad of ["1e6", "0x1F", "-5", "0", "Infinity", ""])
    assert.throws(() => row("2026-11-14 03:12", bad));
  assert.throws(() => row("2026-11-14 03:12", "9".repeat(20)), /слишком большая сумма/);
  assert.equal(parse(head + '\nT1,2026-11-14 03:12:00,A,B,100,"we\nb",Алматы,10')[0].channel, "we\nb");
  assert.throws(() => parse(head + '\nT1,"2026-11-14 03:12:00,A,B,100,web,Алматы,10'), /не закрыта кавычка/);
  assert.equal(
    one("T1,2026-11-14 03:12:00,A,A,100,web,Алматы,10") &&
      parse(head + "\nT1,2026-11-14 03:12:00,A,A,100,web,Алматы,10").notes.length,
    1,
  );
});

test("results.csv: номер операции не ломает колонки и не становится формулой", () => {
  const tx = score(
    parse(
      head +
        '\n"=1+1",2026-11-14 03:12:00,A,B,100,web,Алматы,10\n"a,b",2026-11-14 03:12:00,A,B,100,web,Алматы,10',
    ),
  );
  assert.equal(resultsCsv(tx), 'transaction_id,risk_score\n\'=1+1,10\n"a,b",10\n');
});

test("CSV с ошибкой даёт понятное сообщение", () => {
  assert.throws(() => parse("a,b\n1,2"), /Нет обязательных колонок/);
  assert.throws(() => parse(head), /не содержит транзакций/);
  assert.throws(() => one("T1,2026-11-01 08:00:00,A,B,abc,web,Алматы,10"), /Строка 2: сумма/);
  assert.throws(
    () => one("T1,2026-11-01 08:00:00,A,B,100,web,Алматы,"),
    /пустое поле sender_account_age_days/,
  );
});

test("скрипты страницы не объявляют одно имя дважды", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const files = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  const code = files.map((f) => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n");
  assert.ok(files.length > 10);
  assert.doesNotThrow(() => new (require("vm").Script)(code));
});
