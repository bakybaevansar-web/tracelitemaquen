// Где остановились средства и какой была бы оценка в момент платежа.

// Остаток: какая часть поступления с высоким риском не списана со счёта получателя до конца файла.
// Списания относим к самым ранним таким поступлениям, собственные средства клиента не учитываем,
// поэтому это нижняя граница: «не меньше». Остатка счёта в файле нет.
function markHeld(tx) {
  const waiting = new Map(); // счёт -> поступления с высоким риском, которые ещё не ушли
  for (const t of [...tx].sort((a, b) => a.time - b.time)) {
    t.held = 0;
    const queue = waiting.get(t.sender_account) || [];
    let spent = t.amount;
    while (spent > 0 && queue.length) {
      const part = Math.min(spent, queue[0].held);
      queue[0].held -= part;
      spent -= part;
      if (queue[0].held < 1) queue.shift().held = 0;
    }
    if (t.score < 70) continue;
    t.held = t.amount;
    (waiting.get(t.receiver_account) || waiting.set(t.receiver_account, []).get(t.receiver_account)).push(t);
  }
  return tx;
}
// Счета, на которых средства ещё можно застать: по убыванию остатка.
function heldAccounts(tx) {
  const m = new Map();
  for (const t of tx) {
    if (!t.held) continue;
    const a = m.get(t.receiver_account) || { account: t.receiver_account, held: 0, got: 0, last: t };
    a.held += t.held;
    a.got += t.amount;
    if (t.time > a.last.time) a.last = t;
    m.set(t.receiver_account, a);
  }
  return [...m.values()].sort((a, b) => b.held - a.held);
}
// Очередь проверки: сначала оценка, затем средства, которые ещё не ушли, затем сумма.
const byPriority = (a, b) =>
  b.score - a.score || (b.held || 0) - (a.held || 0) || b.amount - a.amount || a.time - b.time;

// Оценка в момент платежа: видны только операции, которые к этому времени уже произошли.
function momentScore(tx, t) {
  const past = tx.filter((x) => x.time <= t.time).map((x) => ({ ...x }));
  return score(past).find((x) => x.transaction_id === t.transaction_id);
}
