// Скор счетов и поиск цепочек посредников.
function accounts(tx) {
  const m = new Map();
  for (const t of tx)
    for (const a of [t.sender_account, t.receiver_account]) (m.get(a) || m.set(a, []).get(a)).push(t);
  return new Map(
    [...m]
      .map(([a, g]) => {
        const top = g.sort((x, y) => y.score - x.score).slice(0, 3);
        return [
          a,
          Math.floor(0.8 * top[0].score + (0.2 * top.reduce((s, t) => s + t.score, 0)) / top.length + 0.5),
        ];
      })
      .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])),
  );
}
// Эти признаки описывают получателя, остальные описывают отправителя; круг касается обоих.
const ABOUT_RECEIVER = new Set(["fan_in", "many_in", "transit_in", "split_in"]);
// До трёх главных причин риска счёта с примером операции.
// own: признак описывает сам счёт, иначе это поведение второй стороны перевода.
function accountReasons(tx, a) {
  const found = new Map();
  for (const t of tx) {
    const sent = t.sender_account === a;
    if (!sent && t.receiver_account !== a) continue;
    for (const key of Object.keys(t.hits)) {
      const own = key === "cycle" || sent !== ABOUT_RECEIVER.has(key);
      const r = found.get(key);
      if (!r || (own && !r.own)) found.set(key, { key, own, list: [t] });
      else if (own === r.own) r.list.push(t);
    }
  }
  // Вход и выход одного транзита это один факт: оставляем выход.
  for (const [i, o] of [
    ["transit_in", "transit_out"],
    ["split_in", "split_out"],
  ])
    if (found.get(o)?.own && found.get(i)?.own) found.delete(i);
  return [...found.values()]
    .sort((x, y) => W[y.key] - W[x.key] || y.own - x.own)
    .slice(0, 3)
    .map(({ key, own, list }) => {
      const t = list.reduce((x, y) => (y.score > x.score ? y : x));
      const sent = t.sender_account === a;
      return {
        key,
        own,
        text: t.hits[key],
        example: t,
        sent,
        other: sent ? t.receiver_account : t.sender_account,
        count: list.length,
      };
    });
}
function chains(tx) {
  const s = tx.filter((t) => t.amount >= 5e4).sort((a, b) => a.time - b.time),
    by = group(s, "sender_account"),
    next = new Map(),
    prev = new Set();
  for (const a of s) {
    const c = (by.get(a.receiver_account) || []).find(
      (c) =>
        c.time > a.time && c.time <= a.time + H && c.amount >= 0.8 * a.amount && c.amount <= 1.05 * a.amount,
    );
    if (c) {
      next.set(a, c);
      prev.add(c);
    }
  }
  const res = [];
  for (const a of next.keys())
    if (!prev.has(a)) {
      const p = [a];
      while (next.has(p[p.length - 1])) p.push(next.get(p[p.length - 1]));
      if (p.length >= 3) res.push(p);
    }
  return res;
}
