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
