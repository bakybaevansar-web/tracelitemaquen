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
} = require("../scripts/engine");
const engine = { parse, score };
const scenarios = require("./scenarios");
const { benchmark } = require("../scripts/benchmark");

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

test("новые данные: 40 случайных файлов с известными ответами", () => {
  const b = benchmark(40, 101);
  assert.ok(b.recall >= 0.97, `полнота ${b.recall}`);
  assert.ok(b.precision >= 0.85, `точность ${b.precision}`);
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
