// Проверка на новых данных: создаёт случайные файлы, где заранее известно, что подозрительно,
// и считает полноту и ложные тревоги. Запуск: npm run benchmark
const { parse, score } = require("./engine");

// Генератор случайных чисел с начальным значением: результаты повторяются при каждом запуске.
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const CITIES_HOME = ["Алматы", "Астана", "Шымкент", "Караганда", "Актобе", "Тараз", "Павлодар"];
const MIN = 6e4,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;

function makeFile(seed) {
  const r = random(seed),
    int = (a, b) => Math.floor(a + r() * (b - a + 1)),
    pick = (list) => list[Math.floor(r() * list.length)],
    start = Date.UTC(2027, 0, 1);
  const rows = [];
  const add = (time, from, to, amount, label, city = from.city) =>
    rows.push({ time, from, to, amount: Math.round(amount), label, city });
  const account = (id, usual, age = int(60, 2000)) => ({ id, usual, age, city: pick(CITIES_HOME) });
  const people = Array.from({ length: 160 }, (_, i) => account("P" + i, 4000 * Math.exp(r() * 2.6)));
  const daytime = () => start + int(0, 44) * DAY + int(8, 22) * HOUR + int(0, 59) * MIN + int(0, 59) * 1000;
  let fresh = 0;
  const mule = () => account("M" + fresh++, 5000, int(2, 40));

  // Обычная жизнь
  for (let i = 0; i < 1500; i++) {
    const a = pick(people),
      b = pick(people);
    if (a !== b) add(daytime(), a, b, a.usual * Math.exp((r() - 0.5) * 1.6), "обычные");
  }
  for (let k = 0; k < 3; k++) {
    const shop = account("SHOP" + k, 8000);
    for (let i = 0; i < 90; i++) add(daytime(), pick(people), shop, int(1500, 25000), "магазин");
  }
  const firm = account("FIRM", 180000),
    staff = people.slice(0, 9);
  for (const day of [4, 19, 34])
    staff.forEach((p, i) =>
      add(start + day * DAY + 10 * HOUR + i * int(3, 6) * MIN, firm, p, int(150000, 260000), "зарплата"),
    );
  for (let k = 0; k < 4; k++) {
    const a = people[20 + k],
      b = people[40 + k],
      sum = int(200, 450) * 1000;
    for (const day of [2, 12, 22, 32, 42])
      add(start + day * DAY + 12 * HOUR + k * HOUR, a, b, sum, "помощь родным");
  }
  for (let k = 0; k < 8; k++) {
    const a = people[60 + k],
      t = daytime();
    add(t, a, pick(people), a.usual, "поездка");
    add(t + int(6, 14) * HOUR, a, pick(people.slice(100)), a.usual, "поездка", pick(CITIES_HOME));
  }

  // Мошеннические схемы со случайными параметрами
  const when = () => start + int(6, 43) * DAY + int(0, 23) * HOUR + int(0, 59) * MIN;
  for (let k = 0; k < 3; k++) {
    let t = when(),
      sum = int(80, 1500) * 1000,
      from = pick(people);
    for (let i = 0, n = int(3, 5); i < n; i++) {
      const to = mule();
      add(t, from, to, sum, "цепочка");
      from = to;
      sum *= 0.9 + r() * 0.09;
      t += int(4, 50) * MIN;
    }
  }
  for (let k = 0; k < 2; k++) {
    const drop = mule(),
      t = when();
    for (let i = 0, n = int(5, 11); i < n; i++)
      add(t + (i * 55 * MIN) / n, people[(k * 40 + i * 3) % 160], drop, int(45, 180) * 1000, "сбор");
  }
  for (let k = 0; k < 2; k++) {
    const a = people[120 + k],
      t = when(),
      sum = int(90, 480) * 1000;
    for (let i = 0, n = int(5, 9); i < n; i++)
      add(t + (i * 50 * MIN) / n, a, mule(), sum * (0.9 + r() * 0.1), "веер");
  }
  for (let k = 0; k < 2; k++) {
    const ring = Array.from({ length: int(3, 4) }, () => pick(people.slice(130))).filter(
      (v, i, all) => all.indexOf(v) === i,
    );
    if (ring.length < 3) continue;
    let t = when(),
      sum = int(80, 900) * 1000;
    ring.forEach((a, i) => {
      add(t, a, ring[(i + 1) % ring.length], sum, "круг");
      sum *= 0.95 + r() * 0.04;
      t += int(15, 85) * MIN;
    });
  }
  for (let k = 0; k < 2; k++) {
    const mid = mule(),
      t = when(),
      n = int(2, 4),
      m = n === 3 ? 2 : 3;
    let total = 0;
    for (let i = 0; i < n; i++) {
      const s = int(50, 160) * 1000;
      total += s;
      add(t + i * 6 * MIN, pick(people), mid, s, "транзит частями");
    }
    for (let i = 0; i < m; i++)
      add(t + (28 + i * 5) * MIN, mid, mule(), (total * 0.95) / m, "транзит частями");
  }
  for (let k = 0; k < 4; k++) {
    const a = people[80 + k],
      t = when();
    add(t, a, pick(people), a.usual, "обычные");
    add(
      t + int(10, 80) * MIN,
      a,
      mule(),
      Math.max(100000, a.usual * int(12, 40)),
      "взлом счёта",
      a.city === "Алматы" ? "Актобе" : "Алматы",
    );
  }
  rows.sort((x, y) => x.time - y.time);
  const csv =
    "transaction_id,timestamp,sender_account,receiver_account,amount,channel,city,sender_account_age_days\n" +
    rows
      .map(
        (x, i) =>
          `B${i},${new Date(x.time).toISOString().slice(0, 19).replace("T", " ")},${x.from.id},${x.to.id},${x.amount},mobile,${x.city},${x.from.age}`,
      )
      .join("\n");
  return { csv, labels: rows.map((x) => x.label) };
}

const HONEST = new Set(["обычные", "магазин", "зарплата", "помощь родным", "поездка"]);
function benchmark(files = 20, firstSeed = 1, engine = { parse, score }) {
  const stats = new Map();
  let found = 0,
    fraud = 0,
    alarms = 0;
  const examples = [];
  for (let seed = firstSeed; seed < firstSeed + files; seed++) {
    const { csv, labels } = makeFile(seed);
    engine.score(engine.parse(csv)).forEach((t, i) => {
      const label = labels[i],
        high = t.score >= 70,
        s = stats.get(label) || stats.set(label, { all: 0, high: 0 }).get(label);
      s.all++;
      if (high) s.high++;
      if (HONEST.has(label)) {
        if (high) alarms++;
      } else {
        fraud++;
        if (high) found++;
      }
      if (high === HONEST.has(label))
        examples.push({ seed, label, id: t.transaction_id, amount: t.amount, score: t.score, why: t.why });
    });
  }
  return {
    stats,
    recall: found / fraud,
    precision: found / (found + alarms),
    alarms,
    fraud,
    found,
    examples,
  };
}
module.exports = { benchmark, makeFile };

if (require.main === module) {
  const b = benchmark(40, 101); // файлы, по которым правила не настраивались
  const pct = (v) => (Math.floor(1000 * v) / 10).toFixed(1) + "%";
  console.log("40 случайных файлов с известными ответами:");
  for (const [label, s] of b.stats)
    console.log(
      `${HONEST.has(label) ? "честные      " : "мошеннические"} ${label.padEnd(16)} высокий риск у ${s.high} из ${s.all} (${pct(s.high / s.all)})`,
    );
  console.log(`Полнота: ${pct(b.recall)}. Точность: ${pct(b.precision)}. Ложных тревог: ${b.alarms}.`);
}
