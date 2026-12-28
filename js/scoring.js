// Признаки риска и итоговый скор каждой операции.
const group = (a, k) =>
  a.reduce((m, t) => (m.get(t[k]) || m.set(t[k], []).get(t[k])).push(t) && m, new Map());
// «23 раза», но «25 раз» и «12 раз».
const times = (n) => n + (/(^|[^1])[234]$/.test(n) ? " раза" : " раз");
const H = 36e5, // один час в миллисекундах
  DAY = 24 * H;
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
// Списки операций отсортированы по времени, поэтому нужный отрезок ищем делением пополам, а не перебором.
function firstAt(list, time) {
  let lo = 0,
    hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].time < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
const between = (list, from, to) => list.slice(firstAt(list, from), firstAt(list, to + 1)); // обе границы входят
const comparable = (next, prev) =>
  next.amount >= SHARE_MIN * prev.amount && next.amount <= SHARE_MAX * prev.amount;

const pairKey = (t) => t.sender_account + "\n" + t.receiver_account;
// Переводов тем же получателям раньше чем за сутки до операции.
const earlierCount = (pairs, t) => firstAt(pairs.get(pairKey(t)), t.time - DAY);
// Известный получатель: ему уже дважды в разные дни отправляли сопоставимую сумму.
function knownCount(pairs, t) {
  const days = new Set(
    pairs
      .get(pairKey(t))
      .slice(0, earlierCount(pairs, t))
      .filter((x) => x.amount >= t.amount * KNOWN_SHARE)
      .map((x) => x.timestamp.slice(0, 10)),
  );
  return days.size >= 2 ? days.size : 0;
}
// Постепенный рост: за 30 дней суммы счёта не менее трёх раз обновляли максимум в полтора и более раза.
// Так «приучают» систему к крупным переводам. Возвращает для каждой операции время начала роста или 0.
function growthStarts(list) {
  const starts = new Map(),
    steps = []; // { time, before }: когда обновлён максимум и каким он был до этого
  let max = list[0]?.amount || 0;
  for (const t of list) {
    if (t.amount >= max * 1.5) {
      if (t.amount >= 5e4) steps.push({ time: t.time, before: max });
      max = t.amount;
    }
    const recent = steps.filter((s) => s.time >= t.time - 30 * DAY);
    if (recent.length >= 3 && t.amount >= 5 * recent[0].before) starts.set(t, recent[0].time);
  }
  return starts;
}
// Крупная сумма. «Обычное» = медиана прошлых операций счёта (входящих и исходящих), без последних суток и без
// операций, которые сами были необычно крупными: иначе серия крупных переводов стала бы «обычной».
// Мало прошлых операций: берём все операции счёта. Мало и их: медиану по файлу, чтобы новый счёт не выпал из проверки.
function markLarge(tx, out, inc, pairs) {
  const all = median(tx.map((t) => t.amount));
  for (const [a, sent] of out) {
    if (!sent.some((t) => t.amount >= SMALL_MIN)) continue;
    const list = [...sent, ...(inc.get(a) || [])].sort((x, y) => x.time - y.time),
      byAmount = [...list].sort((x, y) => x.amount - y.amount),
      growth = growthStarts(sent),
      odd = new Set(); // необычно крупные операции этого счёта
    // Медиана операций, прошедших отбор: список уже отсортирован по сумме, остаётся дойти до середины.
    const middle = (test) => {
      let n = 0;
      for (const x of byAmount) if (test(x)) n++;
      if (n < 3) return 0;
      let i = 0,
        low = 0;
      for (const x of byAmount) {
        if (!test(x)) continue;
        if (i === (n - 1) >> 1) low = x.amount;
        if (i === n >> 1) return (low + x.amount) / 2;
        i++;
      }
    };
    for (const t of sent) {
      if (t.amount < SMALL_MIN) continue;
      const start = growth.get(t),
        until = Math.min(t.time - DAY, start ? start - 1 : Infinity);
      const past = middle((x) => x.time < until && (!odd.has(x) || x.time < t.time - 30 * DAY)),
        base = past || (start ? 0 : middle((x) => Math.abs(x.time - t.time) > DAY && !odd.has(x))) || all,
        ratio = t.amount / base;
      t.usual = base;
      if (start) t.known = 0;
      if (ratio >= SPIKE_RATIO && t.amount >= SPIKE_MIN && !t.known) odd.add(t);
      if (t.amount < SPIKE_MIN) continue;
      const whose = base === all ? "по файлу (история счёта недостаточна)" : "для этого счёта",
        grew = start ? ", суммы росли постепенно" : "";
      if (t.known) {
        // Известный получатель снижает риск с высокого до среднего, но не до нуля.
        const others = middle(
          (x) => x.receiver_account !== t.receiver_account && Math.abs(x.time - t.time) > DAY,
        );
        if (t.amount >= HUGE_MIN && t.amount >= HUGE_RATIO * (others || all))
          t.hits.known_large = `Крупная сумма известному получателю: ранее переводилась в разные дни, раз: ${t.known}`;
      } else if (t.amount >= HUGE_MIN && ratio >= HUGE_RATIO)
        t.hits.huge = `Очень крупная сумма: в ${times(Math.floor(ratio))} выше обычной ${whose}${grew}`;
      else if (base !== all && ratio >= SPIKE_RATIO)
        t.hits.spike = `Сумма выше обычной: в ${times(Math.floor(ratio))} больше обычных операций счёта${grew}`;
    }
  }
}
// Дробление: за сутки несколько переводов чуть меньше границы крупной суммы, каждый заметно выше обычного.
function markStructured(out) {
  for (const g of out.values()) {
    const part = g.filter(
      (t) => t.amount >= SMALL_MIN && t.amount < HUGE_MIN && !t.known && t.amount >= 3 * t.usual,
    );
    part.forEach((t, i) => {
      const w = part.slice(firstAt(part, t.time - DAY), i + 1),
        sum = w.reduce((s, x) => s + x.amount, 0);
      if (w.length >= 3 && sum >= STRUCT_MIN)
        for (const x of w)
          x.hits.structured = `Дробление суммы: переводов за сутки ${w.length}, всего ${Math.round(sum).toLocaleString("ru-RU")} ₸`;
    });
  }
}
// Крупная сумма по частям: вместе переводы за сутки были бы отмечены как очень крупная сумма.
// Требование «каждый в 2 раза выше обычного» не даёт сработать на рядовых платежах организации.
// Пять близких переводов одному получателю за сутки отмечаются и без него: делить такой платёж незачем.
const closeSums = (w) => Math.max(...w.map((t) => t.amount)) <= 1.5 * Math.min(...w.map((t) => t.amount));
function markSplitSum(out) {
  const check = (part, enough) =>
    part.forEach((t, i) => {
      const w = part.slice(firstAt(part, t.time - DAY), i + 1);
      if (w.length < 5) return;
      const sum = w.reduce((s, x) => s + x.amount, 0),
        usual = Math.max(...w.map((x) => x.usual));
      if (sum < STRUCT_MIN || !enough(w, sum, usual)) return;
      for (const x of w) {
        x.hits.split_sum = `Крупная сумма по частям: переводов за сутки ${w.length}, всего ${Math.round(sum).toLocaleString("ru-RU")} ₸, в ${times(Math.floor(sum / usual))} выше обычной`;
        delete x.hits.structured; // один факт не считаем дважды
      }
    });
  for (const g of out.values()) {
    const part = g.filter((t) => t.amount >= SMALL_MIN && t.amount < HUGE_MIN && !t.known);
    if (part.length < 5) continue;
    check(
      part.filter((t) => t.amount >= 2 * t.usual),
      (w, sum, usual) => sum >= HUGE_RATIO * usual,
    );
    for (const same of group(part, "receiver_account").values()) check(same, closeSums);
  }
}
// Транзит по частям с паузами: поступление от нового отправителя за 12 часов ушло тремя и более переводами.
function markSlowSplit(out, inc, pairs) {
  for (const [a, sent] of out)
    for (const x of inc.get(a) || []) {
      if (x.amount < HUGE_MIN || earlierCount(pairs, x)) continue;
      const w = [];
      let sum = 0;
      for (const t of between(sent, x.time + 1, x.time + DAY / 2)) {
        if (t.amount < 2e4) continue;
        if (sum + t.amount > SHARE_MAX * x.amount) break;
        w.push(t);
        sum += t.amount;
      }
      if (w.length < 3 || sum < 0.8 * x.amount) continue;
      // Части схемы близки по размеру, а обычные траты после зарплаты сильно различаются.
      if (!closeSums(w)) continue;
      for (const t of [x, ...w])
        if (!t.hits.split_in && !t.hits.split_out)
          t.hits.slow_split = `Транзит по частям с паузами: поступление ${Math.round(x.amount).toLocaleString("ru-RU")} ₸ за 12 часов списано переводами: ${w.length}`;
    }
}
// Пути средств: следующий перевод получателя на сопоставимую сумму не позже чем через window.
// Из нескольких вариантов берём тот, что даёт самый длинный путь.
function moneyPaths(tx, window) {
  const big = tx.filter((t) => t.amount >= 5e4).sort((a, b) => a.time - b.time),
    by = group(big, "sender_account"),
    next = new Map(),
    length = new Map(),
    used = new Set();
  for (let i = big.length - 1; i >= 0; i--) {
    const t = big[i];
    let best = null;
    for (const x of between(by.get(t.receiver_account) || [], t.time + 1, t.time + window))
      if (
        comparable(x, t) &&
        x.receiver_account !== t.sender_account &&
        (!best || length.get(x) > length.get(best))
      )
        best = x;
    length.set(t, 1 + (best ? length.get(best) : 0));
    if (best) next.set(t, best);
  }
  const paths = [];
  for (const t of big) {
    if (used.has(t) || !next.has(t)) continue;
    const path = [t],
      seen = new Set([t.sender_account, t.receiver_account]);
    let x = t;
    while (next.has(x)) {
      x = next.get(x);
      if (used.has(x) || seen.has(x.receiver_account)) break;
      seen.add(x.receiver_account);
      path.push(x);
    }
    if (path.length < 3) continue;
    path.forEach((p) => used.add(p));
    paths.push(path);
  }
  return paths;
}
// Круг: средства вернулись первому отправителю. steps ограничивает перебор на счетах с тысячами операций.
function markCycles(big) {
  const by = group(big, "sender_account");
  for (const first of big) {
    let steps = 0;
    const walk = (path, seen) => {
      const last = path[path.length - 1];
      for (const t of between(
        by.get(last.receiver_account) || [],
        last.time + 1,
        first.time + CYCLE_HOURS * H,
      )) {
        if (++steps > 400) return;
        if (!comparable(t, last)) continue;
        if (t.receiver_account === first.sender_account && path.length >= 2)
          for (const x of [...path, t])
            x.hits.cycle = `Круговое движение: средства вернулись первому отправителю, переводов: ${path.length + 1}`;
        else if (path.length < 5 && !seen.has(t.receiver_account))
          walk([...path, t], new Set([...seen, t.receiver_account]));
      }
    };
    walk([first], new Set([first.sender_account, first.receiver_account]));
  }
}
function score(tx) {
  const sorted = [...tx].sort((a, b) => a.time - b.time),
    out = group(sorted, "sender_account"),
    inc = group(sorted, "receiver_account"),
    pairs = new Map();
  for (const t of sorted) (pairs.get(pairKey(t)) || pairs.set(pairKey(t), []).get(pairKey(t))).push(t);
  for (const t of tx) {
    t.hits = {};
    t.known = t.amount >= SMALL_MIN ? knownCount(pairs, t) : 0;
  }
  markLarge(tx, out, inc, pairs);
  markStructured(out);
  markSplitSum(out);
  for (const g of out.values()) {
    // Сколько раз счёт платил из каждой страны.
    const countries = new Map();
    for (const t of g) {
      const c = countryOf(t);
      if (c) countries.set(c, (countries.get(c) || 0) + 1);
    }
    g.forEach((t, i) => {
      if (new Date(t.time).getUTCHours() < 6)
        t.hits.night = "Операция совершена в ночное время (00:00–05:59)";
      if (t.age < 30 && t.amount >= HUGE_MIN && !t.known)
        t.hits.new_large = `Крупная сумма с нового счёта: открыт ${t.age} дн. назад`;
      for (const l of [5e4, 1e5, 5e5, 1e6])
        if (t.amount >= 0.98 * l && t.amount < l)
          t.hits.threshold = `Сумма незначительно ниже порога ${l.toLocaleString("ru-RU")} ₸`;
      const n = firstAt(g, t.time + 1) - firstAt(g, t.time - H / 6);
      if (n >= 4) t.hits.burst = `Серия переводов: ${n} за 10 минут`;
      const trip = i && impossibleTrip(g[i - 1], t);
      if (trip) t.hits.city_jump = trip;
      // Обычная страна: нужна история хотя бы из трёх других операций.
      const country = countryOf(t);
      const [home, count] = [...countries]
        .map(([c, k]) => [c, c === country ? k - 1 : k])
        .reduce((x, y) => (y[1] > x[1] ? y : x), ["", 0]);
      if (country && count >= 3 && country !== home)
        t.hits.country = `Нехарактерная страна: ${country}, обычная страна операций: ${home}`;
      const gap = i ? t.time - g[i - 1].time : 0;
      if (gap >= 14 * DAY && t.amount >= HUGE_MIN && !t.known)
        t.hits.dormant = `Возобновление операций: крупный перевод после ${Math.floor(gap / DAY)} дн. без списаний`;
    });
  }
  for (const t of tx) {
    const s = between(inc.get(t.sender_account) || [], t.time - H, t.time - 1).filter(
      (x) => x.amount >= 5e4 && comparable(t, x),
    );
    if (s.length) {
      t.hits.transit_out = "Транзит: полученные средства почти полностью переведены далее в течение часа";
      s[s.length - 1].hits.transit_in = "Транзит: получатель в течение часа перевёл далее почти всю сумму";
    }
  }
  for (const g of inc.values())
    for (const t of g) {
      const n = firstAt(g, t.time + 1) - firstAt(g, t.time - DAY);
      if (n >= 6) t.hits.many_in = `Множественные поступления: ${n} за сутки`;
    }
  for (const [key, map, other, text] of [
    ["fan_in", inc, "sender_account", (n) => `Сбор средств: переводы от ${n} отправителей в течение часа`],
    ["fan_out", out, "receiver_account", (n) => `Веерная рассылка: переводы ${n} получателям в течение часа`],
  ])
    for (const g of map.values())
      for (const t of g) {
        const w = between(g, t.time - H, t.time);
        if (w.length < 3) continue;
        const n = new Set(w.map((x) => x[other])).size,
          total = w.reduce((s, x) => s + x.amount, 0);
        // Постоянные стороны (зарплата, арендаторы): не меньше половины уже переводили друг другу раньше.
        const regular = w.filter((x) => earlierCount(pairs, x)).length >= w.length / 2;
        if (regular) continue;
        if (n >= 5 && total >= FAN_MIN) for (const x of w) x.hits[key] = text(n);
        else if (key === "fan_in" && n >= 3 && total >= FEW_MIN)
          for (const x of w)
            if (x.amount >= 5e4)
              x.hits.fan_in_few = `Сбор от нескольких лиц: отправителей ${n}, всего ${Math.round(total).toLocaleString("ru-RU")} ₸ в течение часа`;
      }
  // Рассылка суммами, непривычными для списаний счёта. У организации с регулярными выплатами такого скачка нет.
  for (const g of out.values()) {
    const fan = g.filter((t) => t.hits.fan_out);
    if (!fan.length) continue;
    const past = g.slice(0, firstAt(g, fan[0].time - DAY)).map((t) => t.amount);
    if (past.length < 2) continue;
    const usual = median(past);
    for (const t of fan)
      if (t.amount >= 3 * usual)
        t.hits.fan_jump = `Рассылка крупнее обычных списаний: в ${times(Math.floor(t.amount / usual))} больше`;
  }
  markCycles(sorted.filter((t) => t.amount >= 5e4));
  for (const path of moneyPaths(tx, DAY))
    if (path.some((t) => !t.hits.transit_in && !t.hits.transit_out))
      for (const t of path)
        t.hits.slow_chain = `Цепочка с паузами: сопоставимые суммы прошли подряд через несколько счетов, переводов: ${path.length}`;
  const part = sorted.filter((t) => t.amount >= 2e4),
    pi = group(part, "receiver_account"),
    po = group(part, "sender_account");
  for (const t of part) {
    const a = t.sender_account,
      i = between(pi.get(a) || [], t.time - H, t.time - 1);
    if (!i.length) continue;
    const o = between(po.get(a), i[0].time + 1, t.time);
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
  markSlowSplit(out, inc, pairs);
  for (const t of tx) {
    if (t.hits.fan_in) delete t.hits.fan_in_few; // один факт не считаем дважды
    if (t.hits.transit_in || t.hits.transit_out) delete t.hits.slow_chain;
    const k = Object.keys(t.hits).sort((a, b) => W[b] - W[a]);
    // Крупный перевод известному получателю остаётся средним риском, пока нет сильного признака (от 50 баллов).
    const mild = (x) => SOFT.includes(x) || (t.hits.known_large && W[x] < 50);
    t.score = Math.min(
      k.every(mild) ? 65 : 100,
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
