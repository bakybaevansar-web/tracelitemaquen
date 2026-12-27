// ML-модель Isolation Forest («лес изоляции»): второе мнение рядом с правилами.
// Обучается прямо в браузере на загруженном файле, без разметки и без наших правил. Чем меньше случайных
// делений нужно, чтобы отделить операцию от остальных, тем она необычнее. На оценку риска модель не влияет.
const FEATURES = [
  "сумма операции",
  "отношение к обычной сумме счёта",
  "число списаний отправителя за час",
  "число поступлений получателя за час",
  "недавние поступления на счёт отправителя",
  "быстрый перевод средств получателем далее",
  "возраст счёта",
  "ночное время",
];
const MODEL = { trees: 200, sample: 256, seed: 7, minRows: 100 };

// Случайные числа с начальным значением: модель даёт один и тот же ответ при каждом запуске.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Числовое описание каждой операции в порядке FEATURES.
function modelInput(tx) {
  const sorted = [...tx].sort((a, b) => a.time - b.time),
    out = group(sorted, "sender_account"),
    inc = group(sorted, "receiver_account"),
    typical = median(tx.map((t) => t.amount));
  const sum = (list) => list.reduce((s, x) => s + x.amount, 0);
  return tx.map((t) => {
    const sent = out.get(t.sender_account),
      got = inc.get(t.sender_account) || [];
    const usual = [...sent, ...got].filter((x) => Math.abs(x.time - t.time) > 24 * H).map((x) => x.amount),
      base = usual.length >= 3 ? median(usual) : typical;
    const nearby = (list) => list.filter((x) => x !== t && Math.abs(x.time - t.time) <= H);
    const before = nearby(got).filter((x) => x.time < t.time),
      after = nearby(out.get(t.receiver_account) || []).filter((x) => x.time > t.time);
    return [
      Math.log(t.amount),
      Math.log(t.amount / base),
      nearby(sent).length,
      nearby(inc.get(t.receiver_account)).length,
      Math.min(2, sum(before) / t.amount),
      Math.min(2, sum(after) / t.amount),
      Math.log(1 + t.age),
      new Date(t.time).getUTCHours() < 6 ? 1 : 0,
    ];
  });
}
// Средняя глубина, на которой изолируется точка среди n строк (нормировка из статьи об Isolation Forest).
const averageDepth = (n) => (n < 2 ? 0 : 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n);
function trainForest(rows) {
  const random = seeded(MODEL.seed),
    size = Math.min(MODEL.sample, rows.length),
    maxDepth = Math.ceil(Math.log2(size));
  const grow = (ids, depth) => {
    if (depth >= maxDepth || ids.length < 2) return { size: ids.length };
    const options = [];
    for (let f = 0; f < FEATURES.length; f++) {
      let min = Infinity,
        max = -Infinity;
      for (const i of ids) {
        min = Math.min(min, rows[i][f]);
        max = Math.max(max, rows[i][f]);
      }
      if (max > min) options.push([f, min, max]);
    }
    if (!options.length) return { size: ids.length };
    const [f, min, max] = options[Math.floor(random() * options.length)],
      cut = min + random() * (max - min);
    return {
      f,
      cut,
      left: grow(
        ids.filter((i) => rows[i][f] < cut),
        depth + 1,
      ),
      right: grow(
        ids.filter((i) => rows[i][f] >= cut),
        depth + 1,
      ),
    };
  };
  const trees = Array.from({ length: MODEL.trees }, () => {
    const ids = rows.map((_, i) => i);
    for (let i = 0; i < size; i++) {
      const j = i + Math.floor(random() * (ids.length - i));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return grow(ids.slice(0, size), 0);
  });
  // Необычность от 0 до 1: чем ближе к 1, тем проще отделить операцию от остальных.
  return (row) => {
    let depth = 0;
    for (let node of trees) {
      while (node.f !== undefined) {
        node = row[node.f] < node.cut ? node.left : node.right;
        depth++;
      }
      depth += averageDepth(node.size);
    }
    return 2 ** (-depth / trees.length / averageDepth(size));
  };
}
// Возвращает мнение модели по каждой операции: percent — необычнее скольких процентов операций файла,
// features — параметры, без которых операция выглядела бы заметно обычнее.
function runModel(tx) {
  if (tx.length < MODEL.minRows) return null;
  const rows = modelInput(tx),
    rate = trainForest(rows),
    scores = rows.map(rate),
    order = [...scores].sort((a, b) => a - b);
  const typical = FEATURES.map((_, f) => median(rows.map((r) => r[f])));
  const below = (v) => {
    let lo = 0,
      hi = order.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (order[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const index = new Map(tx.map((t, i) => [t, i]));
  return {
    percent: (t) => (100 * below(scores[index.get(t)])) / tx.length,
    // Заменяем параметр обычным значением и смотрим, насколько падает необычность.
    features: (t) => {
      const i = index.get(t);
      return FEATURES.map((name, f) => {
        const row = [...rows[i]];
        row[f] = typical[f];
        return { name, drop: scores[i] - rate(row) };
      })
        .filter((x) => x.drop > 0.01)
        .sort((a, b) => b.drop - a.drop)
        .slice(0, 3)
        .map((x) => x.name);
    },
    // Сколько операций с высоким риском попало в такое же число самых необычных по мнению модели.
    agreement: () => {
      const high = tx.filter((t) => t.score >= 70).length;
      const top = new Set([...tx].sort((a, b) => scores[index.get(b)] - scores[index.get(a)]).slice(0, high));
      return { high, same: [...top].filter((t) => t.score >= 70).length };
    },
  };
}
