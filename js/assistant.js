// Справка по операции: сначала по правилам, затем черновик от ИИ, если он доступен.
const CHECK = {
  huge: "назначение платежа и подтверждающие документы",
  fan_out: "получателей и основание массовых переводов",
  dormant: "кто снова начал пользоваться счётом",
  cycle: "зачем деньги вернулись и связаны ли участники",
  split_out: "откуда поступили деньги и кому пересланы частями",
  split_in: "связь отправителей и дальнейших получателей",
  transit_out: "источник денег и связь с получателем",
  transit_in: "куда и зачем деньги ушли дальше",
  spike: "подтверждение крупной покупки или перевода",
  fan_in: "кто отправители и есть ли у них связь",
  many_in: "назначение поступлений (бизнес, сбор средств)",
  country: "находится ли клиент за границей",
  city_jump: "поездку, VPN и устройство входа",
  burst: "подтверждал ли клиент серию переводов",
  new_large: "документы при открытии счёта и источник средств",
  threshold: "не дробится ли сумма",
  night: "обычно ли клиент проводит операции ночью",
};
const ai = window.claude?.use?.("sample")?.catch(() => null);
let ask = 0;
document.addEventListener("click", async (e) => {
  const id = e.target.dataset?.id;
  if (!id) return;
  const t = tx.find((x) => x.transaction_id === id),
    me = ++ask;
  const rules =
    "Причины: " +
    t.why +
    "\n\nЧто проверить: " +
    (Object.keys(t.hits)
      .map((k) => CHECK[k])
      .join("; ") || "дополнительная проверка по правилам не требуется") +
    ".";
  const show = (title, text) => {
    if (me === ask) {
      $("dh").textContent = title;
      $("dt").textContent = text;
    }
  };
  const head = `${id}, риск ${t.score}`,
    both = (note) => show(head, rules + "\n\n" + note);
  both("ИИ-ответ: подключаюсь…");
  $("dg").showModal();
  const s = await Promise.race([ai, new Promise((r) => setTimeout(r, 8000))]);
  if (!s)
    return both(
      "ИИ здесь недоступен: выше справка по правилам. ИИ работает только на странице TRACE Lite, открытой по ссылке в Claude.",
    );
  both("ИИ-ответ: готовлю, это может занять несколько секунд…");
  try {
    const r = await s(
      `Ты помощник банковского аналитика. Напиши по-русски краткую справку (до 80 слов, без разметки): почему операция получила такую оценку, какое возможно законное объяснение и что проверить. Не обвиняй и не предлагай ограничений. Данные: ${JSON.stringify({ amount_kzt: t.amount, time: t.timestamp, channel: t.channel, account_age_days: t.age, risk_score: t.score, reasons: t.why })}`,
      { modelTier: "default" },
    );
    both("ИИ-справка (черновик):\n" + r.text);
  } catch (err) {
    both(`ИИ не ответил (код: ${err?.code || "неизвестен"}). Выше справка по правилам.`);
  }
});
