// Признаки риска и итоговый скор каждой операции.
const group = (a, k) =>
  a.reduce((m, t) => (m.get(t[k]) || m.set(t[k], []).get(t[k])).push(t) && m, new Map());
// «23 раза», но «25 раз» и «12 раз».
const times = (n) => n + (/(^|[^1])[234]$/.test(n) ? " раза" : " раз");
const H = 36e5; // один час в миллисекундах
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
// Страна, из которой счёт обычно платит: нужна история хотя бы из трёх других операций.
function usualCountry(list, t) {
  const n = new Map();
  for (const x of list) {
    const c = x !== t && countryOf(x);
    if (c) n.set(c, (n.get(c) || 0) + 1);
  }
  const top = [...n].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= 3 ? top[0] : "";
}
// Прошлые переводы той же паре счетов раньше чем за сутки до операции.
const pairKey = (t) => t.sender_account + "\n" + t.receiver_account;
const earlier = (pairs, t) => pairs.get(pairKey(t)).filter((x) => x.time < t.time - 24 * H);
// Знакомый получатель: ему уже дважды в разные дни отправляли сопоставимую сумму (не меньше половины).
function knownCount(pairs, t) {
  const days = new Set(
    earlier(pairs, t)
      .filter((x) => x.amount >= t.amount / 2)
      .map((x) => x.timestamp.slice(0, 10)),
  );
  return days.size >= 2 ? days.size : 0;
}
// Крупная сумма. «Обычное» = медиана остальных операций счёта (входящих и исходящих). Операции в пределах
// суток не учитываем, иначе серия крупных переводов сама стала бы «обычной». Если операций меньше трёх,
// берём медиану по всему файлу, чтобы счёт без истории не выпадал из проверки.
function markLarge(tx, out, inc) {
  const all = median(tx.map((t) => t.amount));
  for (const t of tx) {
    if (t.amount < SPIKE_MIN || t.known) continue;
    const a = t.sender_account,
      own = [...(out.get(a) || []), ...(inc.get(a) || [])]
        .filter((x) => Math.abs(x.time - t.time) > 24 * H)
        .map((x) => x.amount);
    const enough = own.length >= 3,
      base = enough ? median(own) : all,
      ratio = t.amount / base;
    if (t.amount >= HUGE_MIN && ratio >= HUGE_RATIO)
      t.hits.huge = `Очень крупная сумма: в ${times(Math.floor(ratio))} выше обычной ${enough ? "для этого счёта" : "по файлу (история счёта недостаточна)"}`;
    else if (enough && ratio >= SPIKE_RATIO)
      t.hits.spike = `Сумма выше обычной: в ${times(Math.floor(ratio))} больше обычных операций счёта`;
  }
}
function score(tx) {
  const sorted = [...tx].sort((a, b) => a.time - b.time),
    out = group(sorted, "sender_account"),
    inc = group(sorted, "receiver_account");
  const pairs = new Map();
  for (const t of sorted) (pairs.get(pairKey(t)) || pairs.set(pairKey(t), []).get(pairKey(t))).push(t);
  for (const t of tx) {
    t.hits = {};
    t.known = t.amount >= SPIKE_MIN ? knownCount(pairs, t) : 0;
  }
  for (const g of out.values()) {
    for (const t of g) {
      if (new Date(t.time).getUTCHours() < 6)
        t.hits.night = "Операция совершена в ночное время (00:00–05:59)";
      if (t.age < 30 && t.amount >= 2e5 && !t.known)
        t.hits.new_large = `Крупная сумма с нового счёта: открыт ${t.age} дн. назад`;
      for (const l of [5e4, 1e5, 5e5, 1e6])
        if (t.amount >= 0.98 * l && t.amount < l)
          t.hits.threshold = `Сумма незначительно ниже порога ${l.toLocaleString("ru-RU")} ₸`;
      const n = g.filter((x) => x.time <= t.time && x.time >= t.time - H / 6).length;
      if (n >= 4) t.hits.burst = `Серия переводов: ${n} за 10 минут`;
      const prev = g[g.indexOf(t) - 1],
        trip = prev && impossibleTrip(prev, t);
      if (trip) t.hits.city_jump = trip;
      const country = countryOf(t),
        home = usualCountry(g, t);
      if (country && home && country !== home)
        t.hits.country = `Нехарактерная страна: ${country}, обычная страна операций: ${home}`;
    }
  }
  markLarge(tx, out, inc);
  for (const t of tx) {
    const s = (inc.get(t.sender_account) || []).filter(
      (x) =>
        x.time < t.time &&
        x.time >= t.time - H &&
        x.amount >= 5e4 &&
        t.amount >= 0.8 * x.amount &&
        t.amount <= 1.05 * x.amount,
    );
    if (s.length) {
      t.hits.transit_out = "Транзит: полученные средства почти полностью переведены далее в течение часа";
      s.reduce((a, b) => (b.time > a.time ? b : a)).hits.transit_in =
        "Транзит: получатель в течение часа перевёл далее почти всю сумму";
    }
  }
  for (const g of inc.values())
    for (const t of g) {
      const n = g.filter((x) => x.time <= t.time && x.time >= t.time - 24 * H).length;
      if (n >= 6) t.hits.many_in = `Множественные поступления: ${n} за сутки`;
    }
  for (const [key, map, other, text] of [
    ["fan_in", inc, "sender_account", (n) => `Сбор средств: переводы от ${n} отправителей в течение часа`],
    ["fan_out", out, "receiver_account", (n) => `Веерная рассылка: переводы ${n} получателям в течение часа`],
  ])
    for (const g of map.values())
      for (const t of g) {
        const w = g.filter((x) => x.time <= t.time && x.time >= t.time - H),
          n = new Set(w.map((x) => x[other])).size;
        const total = w.reduce((s, x) => s + x.amount, 0);
        // Постоянные стороны (зарплата, арендаторы): не меньше половины уже переводили друг другу раньше.
        const regular = w.filter((x) => earlier(pairs, x).length).length >= w.length / 2;
        if (n >= 5 && total >= FAN_MIN && !regular) for (const x of w) x.hits[key] = text(n);
      }
  for (const g of out.values())
    for (let i = 1; i < g.length; i++) {
      const gap = g[i].time - g[i - 1].time;
      if (gap >= 14 * 24 * H && g[i].amount >= 2e5 && !g[i].known)
        g[i].hits.dormant =
          `Возобновление операций: крупный перевод после ${Math.floor(gap / (24 * H))} дн. без списаний`;
    }
  const big = sorted.filter((t) => t.amount >= 5e4),
    bs = group(big, "sender_account");
  const walk = (path, seen) => {
    const first = path[0],
      last = path[path.length - 1];
    for (const t of bs.get(last.receiver_account) || []) {
      if (!(
        t.time > last.time &&
        t.time <= first.time + 6 * H &&
        t.amount >= 0.8 * last.amount &&
        t.amount <= 1.05 * last.amount
      ))
        continue;
      if (t.receiver_account === first.sender_account && path.length >= 2)
        for (const x of [...path, t])
          x.hits.cycle = `Круговое движение: средства вернулись первому отправителю, переводов: ${path.length + 1}`;
      else if (path.length < 3 && !seen.has(t.receiver_account))
        walk([...path, t], new Set([...seen, t.receiver_account]));
    }
  };
  for (const t of big) walk([t], new Set([t.sender_account, t.receiver_account]));
  const part = sorted.filter((t) => t.amount >= 2e4),
    pi = group(part, "receiver_account"),
    po = group(part, "sender_account");
  for (const t of part) {
    const a = t.sender_account,
      i = (pi.get(a) || []).filter((x) => x.time < t.time && x.time >= t.time - H);
    if (!i.length) continue;
    const start = Math.min(...i.map((x) => x.time)),
      o = po.get(a).filter((x) => x.time > start && x.time <= t.time);
    const si = i.reduce((s, x) => s + x.amount, 0),
      so = o.reduce((s, x) => s + x.amount, 0);
    if (i.length + o.length >= 3 && si >= 1e5 && so >= 0.8 * si && so <= 1.05 * si) {
      for (const x of o)
        if (!x.hits.transit_out)
          x.hits.split_out = `Транзит по частям: поступлений ${i.length}, списаний ${o.length} в течение часа`;
      for (const x of i)
        if (!x.hits.transit_in)
          x.hits.split_in =
            "Транзит по частям: получатель перевёл средства далее с разделением или объединением сумм";
    }
  }
  for (const t of tx) {
    const k = Object.keys(t.hits).sort((a, b) => W[b] - W[a]);
    t.score = Math.min(
      k.every((x) => SOFT.includes(x)) ? 65 : 100,
      k.reduce((s, x) => s + W[x], 0),
    );
    t.why =
      k
        .slice(0, 3)
        .map((x) => t.hits[x])
        .join("; ") || "Признаки риска не выявлены";
  }
  return tx;
}
