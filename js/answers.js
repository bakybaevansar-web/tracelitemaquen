// Ответы ассистента. Составляет алгоритм по рассчитанным данным, поэтому он не может придумать операцию или сумму.
// Порядок разбора вопроса: номера счетов и операций, этика и чего нет в данных, термины, условия поиска, тема.
// Работы со страницей здесь нет: вопросы и ожидаемые ответы проверяют автотесты (tests/questions.js).
const CHECK = {
  huge: "Запросить назначение платежа и подтверждающие документы",
  fan_out: "Уточнить перечень получателей и основание массовых переводов",
  dormant: "Установить причину возобновления операций и подтвердить личность клиента",
  cycle: "Установить основание возврата средств и связь между участниками",
  split_out: "Установить источник поступлений и получателей разделённых сумм",
  split_in: "Проверить связь отправителей с конечными получателями",
  transit_out: "Установить источник средств и характер отношений с получателем",
  transit_in: "Проверить дальнейшее движение средств",
  slow_chain: "Проверить связь участников цепочки и назначение каждого перевода",
  fan_jump: "Подтвердить у клиента основание рассылки непривычными суммами",
  split_sum: "Уточнить, почему крупная сумма переведена частями, и связь между получателями",
  slow_split: "Установить источник поступления и причину его быстрого распределения",
  structured: "Уточнить, почему сумма переведена частями, и связь между получателями",
  known_large: "Подтвердить у клиента, кем ему приходится получатель и чем вызван размер перевода",
  spike: "Запросить подтверждение крупной покупки или перевода",
  fan_in: "Установить отправителей и наличие связи между ними",
  fan_in_few: "Установить отправителей и цель совместного перевода",
  many_in: "Уточнить назначение поступлений",
  country: "Уточнить местонахождение клиента",
  city_jump: "Уточнить факт поездки, использование VPN и устройство входа",
  burst: "Получить подтверждение клиента по серии переводов",
  new_large: "Проверить документы об открытии счёта и источник средств",
  threshold: "Проверить наличие дробления сумм",
  night: "Проверить, характерны ли для клиента ночные операции",
};
// Возможное добросовестное объяснение признака: ассистент должен показывать обе стороны.
const LEGIT = {
  huge: "разовая крупная покупка, сделка с недвижимостью или автомобилем",
  spike: "крупная покупка или оплата услуг",
  fan_out: "выплата заработной платы или расчёты с несколькими поставщиками",
  fan_in: "приём оплаты торговой организацией или совместный сбор средств",
  fan_in_few: "совместная покупка или помощь родственников",
  many_in: "приём оплаты от покупателей",
  transit_out: "перевод средств между собственными счетами",
  transit_in: "перевод средств между собственными счетами получателя",
  split_out: "распределение общих средств между участниками",
  split_in: "распределение общих средств получателем",
  slow_chain: "последовательные расчёты между организациями",
  fan_jump: "первая выплата зарплаты или премии",
  split_sum: "оплата ремонта или нескольких крупных счетов в один день",
  slow_split: "обычные расходы сразу после крупного поступления",
  structured: "оплата нескольких счетов или лимит на один перевод",
  known_large: "помощь родственникам или регулярные платежи по договору",
  cycle: "возврат займа или ошибочного перевода",
  city_jump: "использование VPN или доверенного устройства членом семьи",
  country: "поездка клиента",
  new_large: "перевод накоплений на новый счёт с последующей оплатой",
  dormant: "использование накопительного счёта для крупной оплаты",
  threshold: "совпадение цены товара или услуги",
  burst: "оплата нескольких счетов подряд",
  night: "проживание в другом часовом поясе или ночной график работы",
};
// Предположения аналитика: какие признаки они объясняют и чем подтверждаются. Пробел в начале значит «начало слова».
const GUESSES = [
  {
    words: / (зарплат|оклад|аванс|преми|жалақы|айлық)/,
    name: "выплата заработной платы",
    explains: ["fan_out", "burst", "huge", "spike", "structured", "split_sum", "new_large"],
    proof: "зарплатную ведомость и сведения о прошлых выплатах тем же получателям",
  },
  {
    words: / (машин|автомоб|авто |квартир|недвиж|дом |дома |покупк|купил|ремонт|мебел|пәтер|көлік)/,
    name: "крупная покупка",
    explains: [
      "huge",
      "spike",
      "dormant",
      "new_large",
      "threshold",
      "known_large",
      "structured",
      "split_sum",
    ],
    proof: "договор купли-продажи, счёт или чек",
  },
  {
    words:
      / (родств|родн|сын|доч|пап|отец|отц|мама|маме|мать|матер|брат|сестр|семь|жена|жене|жены|муж|друзь|другу |друга |туыс|бала)/,
    name: "помощь родственникам или друзьям",
    explains: ["huge", "spike", "known_large", "country", "fan_out", "structured", "split_sum"],
    proof: "подтверждение клиента и историю прежних переводов этому лицу",
  },
  {
    words: / (магазин|бизнес|торгов|предприним|ип |компани|организац|поставщик|дүкен|кәсіп)/,
    name: "предпринимательская деятельность",
    explains: [
      "fan_in",
      "fan_in_few",
      "many_in",
      "fan_out",
      "burst",
      "slow_chain",
      "structured",
      "split_sum",
      "spike",
    ],
    proof: "сведения о регистрации, договоры с поставщиками и кассовые документы",
  },
  {
    words: / (поезд|командиров|отпуск|путешеств|самолет|летел|перелет|vpn|впн|роуминг|сапар)/,
    name: "поездка или VPN",
    explains: ["city_jump", "country", "night"],
    proof: "подтверждение поездки и сведения об устройстве входа",
  },
  {
    words: / (долг|кредит|займ|заем|возврат|қарыз|несие)/,
    name: "возврат долга или займа",
    explains: ["cycle", "huge", "spike", "dormant", "threshold"],
    proof: "договор займа или расписку",
  },
  {
    words: / (собственн|между своими|свои счет|своими счет|один владелец|того же владельца)/,
    name: "переводы между собственными счетами",
    explains: [
      "transit_out",
      "transit_in",
      "split_out",
      "split_in",
      "slow_chain",
      "slow_split",
      "cycle",
      "huge",
      "spike",
      "structured",
      "split_sum",
    ],
    proof: "сведения банка о том, что счета принадлежат одному владельцу",
  },
  {
    words: / (подарок|подарк|праздник|свадьб|юбиле|день рожд)/,
    name: "сбор на подарок или праздник",
    explains: ["fan_in", "fan_in_few", "many_in"],
    proof: "подтверждение участников сбора",
  },
];
// Термины, которых нет среди признаков риска.
const TERMS = [
  [
    /дроп/,
    "Дроппер",
    "лицо, счёт которого используют, чтобы принять и передать дальше чужие средства. Система не делает такого вывода о клиенте и называет подобную роль нейтрально: «посредник».",
  ],
  [
    /смурф/,
    "Смурфинг",
    "разделение крупной суммы на много мелких переводов, чтобы избежать проверки. В системе этому соответствует признак «Дробление суммы».",
  ],
  [
    /медиан|обычн\S* сумм/,
    "Обычная сумма (медиана)",
    "половина прошлых операций счёта меньше этого значения, половина больше. Одна очень крупная операция медиану почти не меняет, поэтому с ней удобно сравнивать.",
  ],
  [/посредник/, "Посредник", "счёт, который получил средства и вскоре перевёл почти всю сумму дальше."],
  [
    /цепочк/,
    "Цепочка посредников",
    "от трёх переводов подряд на сопоставимые суммы через разные счета, паузы между ними не больше суток.",
  ],
  [
    /граф/,
    "Граф связей",
    "схема, где кружки обозначают счета, а стрелки переводы. Красный цвет означает высокий риск.",
  ],
  [
    /момент/,
    "Оценка в момент платежа",
    "какой была бы оценка, если учитывать только операции, которые к этому времени уже произошли.",
  ],
  [
    /остат/,
    "Остаток средств",
    "часть поступлений с высоким риском, которая до конца файла не списана со счёта получателя. Баланса счёта в файле нет, поэтому это нижняя граница.",
  ],
  [
    /изолир|isolation|модел|ml|мл /,
    "ML-модель Isolation Forest",
    "алгоритм машинного обучения, который ищет операции, непохожие на остальные. Обучается в браузере на загруженном файле и на оценку риска не влияет.",
  ],
  [
    /оценк|скор|риск|балл/,
    "Оценка риска",
    "сумма баллов сработавших признаков, не больше 100. До 39 низкий риск, от 40 до 69 средний, от 70 высокий. Оценка показывает, что проверить, и не является выводом о нарушении.",
  ],
];

// Русские буквы, похожие на латинские: номер могли набрать в русской раскладке.
const LOOKALIKE = {
  А: "A",
  В: "B",
  С: "C",
  Е: "E",
  Н: "H",
  К: "K",
  М: "M",
  О: "O",
  Р: "P",
  Т: "T",
  Х: "X",
  У: "Y",
};
const canon = (w) => w.toUpperCase().replace(/[АВСЕНКМОРТХУ]/g, (c) => LOOKALIKE[c]);
let idCache = { tx: null };
// Указатель номеров: точное написание и «буквы + число», чтобы ACC902 и T127 тоже находились.
function idIndex() {
  if (idCache.tx === tx) return idCache;
  const exact = new Map(),
    short = new Map(),
    kinds = new Map(); // буквы номера -> операция это или счёт
  const add = (id, kind) => {
    const key = canon(id),
      m = key.match(/^(\D+)0*(\d+)$/);
    exact.set(key, { id, kind });
    if (!m) return;
    short.set(m[1] + m[2], { id, kind });
    kinds.set(m[1], kind);
  };
  for (const a of acc.keys()) add(a, "account");
  for (const t of tx) add(t.transaction_id, "op");
  return (idCache = { tx, exact, short, kinds });
}
const nameOf = { op: "операции", account: "счёта" };
function findIds(question) {
  const { exact, short, kinds } = idIndex(),
    found = { op: [], account: [], unknown: [] };
  const prefix = (kind) => [...kinds].find(([, k]) => k === kind)?.[0] || "";
  // «ACC 902», «счёт 902», «операция № 127»
  const text = question
    .replace(/(сч[её]т\S*|шот\S*)\s+(?:№\s*)?(\d+)/giu, (_, w, n) => `${w} ${prefix("account")}${n}`)
    .replace(
      /(операци\S*|транзакци\S*|перевод\S*)\s+(?:№\s*)(\d+)/giu,
      (_, w, n) => `${w} ${prefix("op")}${n}`,
    );
  const words = text.match(/[\p{L}\d_-]+/gu) || [];
  for (let i = 0; i + 1 < words.length; i++)
    if (kinds.has(canon(words[i])) && /^\d+$/.test(words[i + 1])) words.splice(i, 2, words[i] + words[i + 1]);
  for (const w of words) {
    const key = canon(w),
      m = key.match(/^(\D+)0*(\d+)$/);
    const hit = exact.get(key) || (m && short.get(m[1] + m[2]));
    if (hit) found[hit.kind].push(hit.id);
    else if (m && kinds.has(m[1]))
      found.unknown.push({ word: w, kind: kinds.get(m[1]), prefix: m[1], number: +m[2] });
  }
  found.op = [...new Set(found.op)];
  found.account = [...new Set(found.account)];
  return found;
}
// Ближайшие существующие номера: подсказка при опечатке.
function nearestIds({ prefix, number }) {
  return [...idIndex().short]
    .filter(([key]) => key.startsWith(prefix) && /^\d+$/.test(key.slice(prefix.length)))
    .map(([key, x]) => [Math.abs(+key.slice(prefix.length) - number), x.id])
    .sort((a, b) => a[0] - b[0])
    .slice(0, 2)
    .map((x) => x[1]);
}

// Вопрос в удобном для поиска виде: строчные буквы, «ё» как «е», пробелы по краям, без отрицаемой части.
function normalize(question) {
  const raw = question
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/(^|[\s,.;])не\s+(?:показ|говор|нуж|спраш|интерес|про\s)[^,.;]*(?=[,.;]|$)/gu, " ");
  return { raw, q: ` ${(raw.match(/[\p{L}\d]+/gu) || []).join(" ")} ` };
}
const isKazakh = (q) => /[әіңғүұқөһ]/.test(q) || / (неге|кімнен|сәлем|рахмет) /.test(q);

// ---------- Условия поиска: дата, время суток, сумма, город ----------
const MONTHS = [
  "янв|қаңтар",
  "фев|ақпан",
  "мар|наурыз",
  "апр|сәуір",
  "ма[йя]|мамыр",
  "июн|маусым",
  "июл|шілде",
  "авг|тамыз",
  "сен|қыркүйек",
  "окт|қазан",
  "ноя|қараша",
  "дек|желтоқсан",
];
const monthOf = (w) => MONTHS.findIndex((m) => new RegExp(`^(${m})`).test(w)) + 1;
function dateCondition(raw) {
  let m = raw.match(/с\s+(\d{1,2})\s*([а-яәіңғүұқөһ]*)\s+по\s+(\d{1,2})\s+([а-яәіңғүұқөһ]+)/);
  if (m && monthOf(m[4])) {
    const to = monthOf(m[4]) * 100 + +m[3],
      from = (monthOf(m[2]) || monthOf(m[4])) * 100 + +m[1];
    return {
      text: `с ${m[1]}.${pad(Math.floor(from / 100))} по ${m[3]}.${pad(monthOf(m[4]))}`,
      test: (x) => x >= from && x <= to,
    };
  }
  const days = [];
  for (const x of raw.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) days.push(+x[2] * 100 + +x[3]);
  for (const x of raw.matchAll(
    /(?:^|[^\d.,])(\d{1,2})\.(\d{1,2})(?:\.(?:\d{4}|\d{2}))?(?![\d.]*\s*(?:тыс|млн|мил|₸|тенге))(?=$|[^\d])/g,
  ))
    if (+x[1] >= 1 && +x[1] <= 31 && +x[2] >= 1 && +x[2] <= 12) days.push(+x[2] * 100 + +x[1]);
  for (const x of raw.matchAll(/(\d{1,2})[\s-]+([а-яәіңғүұқөһ]+)/g))
    if (monthOf(x[2]) && +x[1] <= 31) days.push(monthOf(x[2]) * 100 + +x[1]);
  if (!days.length) return null;
  return {
    text: `за ${days.map((d) => `${pad(d % 100)}.${pad(Math.floor(d / 100))}`).join(", ")}`,
    test: (x) => days.includes(x),
  };
}
const pad = (n) => String(n).padStart(2, "0");
const DAYTIME = [
  [/ (ночью|ночн|түнде)/, "ночью (00:00–05:59)", 0, 6],
  [/ (утром|утрен|таңерт)/, "утром (06:00–11:59)", 6, 12],
  [/ (днем|дневн|күндіз)/, "днём (12:00–17:59)", 12, 18],
  [/ (вечером|вечерн|кешке)/, "вечером (18:00–23:59)", 18, 24],
];
function amountCondition(raw) {
  const value = (n, unit) =>
    Number(n.replace(/\s/g, "").replace(",", ".")) *
    (/^(тыс|мың)/.test(unit) || unit === "к"
      ? 1e3
      : /^(млн|мил)/.test(unit)
        ? 1e6
        : /^(млрд|мрд)/.test(unit)
          ? 1e9
          : 1);
  const num = "(\\d[\\d\\s]*(?:[.,]\\d+)?)\\s*(тыс\\S*|мың|к(?![а-я])|млн|мил\\S*|млрд)?";
  const range = raw.match(new RegExp(`от\\s+${num}\\s+до\\s+${num}`));
  if (range) {
    const from = value(range[1], range[2] || range[4] || ""),
      to = value(range[3], range[4] || "");
    return { text: `на сумму от ${money(from)} до ${money(to)}`, test: (a) => a >= from && a <= to };
  }
  const more = raw.match(new RegExp(`(?:больше|более|свыше|выше|крупнее|от|артық)\\s+${num}`)),
    less = raw.match(new RegExp(`(?:меньше|менее|ниже|до|кем)\\s+${num}`));
  // «от 5» без слова «тысяч» это скорее часть даты или счёта, чем сумма.
  if (more && value(more[1], more[2] || "") >= 1000) {
    const v = value(more[1], more[2] || "");
    return { text: `на сумму от ${money(v)}`, test: (a) => a >= v };
  }
  if (less && value(less[1], less[2] || "") >= 1000) {
    const v = value(less[1], less[2] || "");
    return { text: `на сумму до ${money(v)}`, test: (a) => a <= v };
  }
  return null;
}
function findConditions({ raw, q }) {
  const list = [],
    date = dateCondition(raw),
    amount = amountCondition(raw),
    time = DAYTIME.find((d) => d[0].test(q));
  if (date)
    list.push({
      text: date.text,
      test: (t) => date.test(+t.timestamp.slice(5, 7) * 100 + +t.timestamp.slice(8, 10)),
    });
  if (time)
    list.push({
      text: time[1],
      test: (t) => +t.timestamp.slice(11, 13) >= time[2] && +t.timestamp.slice(11, 13) < time[3],
    });
  if (amount) list.push({ text: amount.text, test: (t) => amount.test(t.amount) });
  const cities = [...new Set(tx.map((t) => t.city))].filter((c) => {
    const w = c.toLowerCase().replace(/ё/g, "е");
    return w.length >= 4 && q.includes(" " + w.slice(0, Math.max(4, w.length - 2)));
  });
  if (cities.length)
    list.push({
      text: `${cities.length > 1 ? "в городах" : "в городе"} ${cities.join(", ")}`,
      test: (t) => cities.includes(t.city),
    });
  // «Подозрительные за 12.11», «операции среднего риска»: уровень риска тоже условие.
  const risk = [
    [/ высок\S* (риск|оценк)/, "с высоким риском", 70, 101],
    [/ средн\S* (риск|оценк)/, "со средним риском", 40, 70],
    [/ низк\S* (риск|оценк)/, "с низким риском", 0, 40],
    [list.length ? / подозрит/ : /^$/, "с высоким риском", 70, 101],
  ].find((x) => x[0].test(q));
  if (risk && !/ (почему|зачем|за что|что такое|что значит)/.test(q))
    list.push({ text: risk[1], test: (t) => t.score >= risk[2] && t.score < risk[3] });
  return list;
}

// ---------- Движение средств ----------
// Прослеживает путь от операции: вперёд к получателям или назад к источнику.
// Следующий шаг: ближайший по времени перевод сопоставимой суммы в течение суток.
function traceMoney(start, forward) {
  const path = [start],
    seen = new Set([start.sender_account, start.receiver_account]);
  while (path.length < 10) {
    const t = path[path.length - 1];
    const next = accountTx(forward ? t.receiver_account : t.sender_account)
      .filter((x) => {
        const wait = forward ? x.time - t.time : t.time - x.time;
        return (
          (forward ? x.sender_account === t.receiver_account : x.receiver_account === t.sender_account) &&
          wait > 0 &&
          wait <= DAY &&
          (forward ? comparable(x, t) : comparable(t, x))
        );
      })
      .sort((x, y) => Math.abs(x.time - t.time) - Math.abs(y.time - t.time))[0];
    if (!next) break;
    path.push(next);
    const end = forward ? next.receiver_account : next.sender_account;
    if (seen.has(end)) break; // круг замкнулся
    seen.add(end);
  }
  return path.slice(1);
}
// Переводы, на которые сумма была разделена или из которых собрана.
function traceParts(t, forward) {
  if (forward ? !t.hits.split_in : !t.hits.split_out) return [];
  const a = forward ? t.receiver_account : t.sender_account;
  return accountTx(a).filter((x) =>
    forward
      ? x.sender_account === a && x.hits.split_out && x.time > t.time && x.time <= t.time + H
      : x.receiver_account === a && x.hits.split_in && x.time < t.time && x.time >= t.time - H,
  );
}
const heldText = (t) =>
  t.held >= 1
    ? `До конца периода файла со счёта ${t.receiver_account} не списано ${money(t.held)} из этой суммы.`
    : "";
// Что было со средствами дальше (или раньше) одной операции.
function pathAnswer(t, forward) {
  const path = traceMoney(t, forward),
    parts = path.length ? [] : traceParts(t, forward);
  if (parts.length)
    return [
      forward
        ? `Далее счёт ${t.receiver_account} перевёл средства частями:`
        : `Сумма собрана из поступлений на счёт ${t.sender_account}:`,
      parts.map(
        (x) =>
          `${x.transaction_id}: ${x.sender_account} → ${x.receiver_account}, ${money(x.amount)}, ${forward ? gap(t, x) : gap(x, t).replace("через", "за") + " до перевода"}`,
      ),
      forward ? heldText(t) : "",
    ].filter(Boolean);
  if (!path.length)
    return forward
      ? [
          heldText(t) ||
            `Дальнейшее движение сопоставимой суммы по операции ${t.transaction_id} в течение суток не выявлено.`,
        ]
      : [
          `Поступления сопоставимой суммы перед операцией ${t.transaction_id} в течение суток не выявлены: вероятно, это собственные средства счёта.`,
        ];
  const last = path[path.length - 1],
    end = forward ? last.receiver_account : last.sender_account;
  return [
    forward
      ? `Дальнейшее движение средств после ${t.transaction_id}:`
      : `Предшествующее движение средств до ${t.transaction_id}:`,
    path.map((x, i) => {
      const prev = i ? path[i - 1] : t;
      return `${x.transaction_id}: ${x.sender_account} → ${x.receiver_account}, ${money(x.amount)}, ${forward ? gap(prev, x) : gap(x, prev).replace("через", "за") + " до следующего перевода"}`;
    }),
    end === (forward ? t.sender_account : t.receiver_account)
      ? `Средства вернулись на счёт ${end}.`
      : forward
        ? `Последний установленный получатель: ${end}. ${heldText(last) || "Сопоставимых переводов далее в течение суток в файле нет."}`
        : `Первый установленный источник: ${end}.`,
  ];
}
function flowAnswer(topic, forward) {
  if (topic.op) {
    const t = topic.op;
    return [
      forward
        ? `Операция ${t.transaction_id}, ${moment(t)}: ${money(t.amount)} поступило на счёт ${t.receiver_account}.`
        : `Операция ${t.transaction_id}, ${moment(t)}: ${money(t.amount)} отправлено со счёта ${t.sender_account}.`,
      ...pathAnswer(t, forward),
    ];
  }
  const a = topic.account,
    all = accountTx(a).filter((t) => (forward ? t.sender_account : t.receiver_account) === a),
    side = (t) => (forward ? t.receiver_account : t.sender_account);
  if (!all.length)
    return [
      forward ? "Списания со счёта в файле отсутствуют." : "Поступления на счёт в файле отсутствуют.",
      forward && heldOn(a) >= 1 ? `Не списано средств с высоким риском: ${money(heldOn(a))}.` : "",
    ].filter(Boolean);
  const top = [...all].sort((x, y) => y.score - x.score || y.amount - x.amount),
    main = top.find((t) => t.amount >= 5e4);
  return [
    `${forward ? "Списано" : "Поступило"} ${money(sumOf(all))}. Операций: ${all.length}, контрагентов: ${new Set(all.map(side)).size}.${all.length > 5 ? " Операции с наибольшей оценкой риска:" : ""}`,
    top
      .slice(0, 5)
      .map(
        (t) =>
          `${t.transaction_id}, ${moment(t)}: ${money(t.amount)}, ${forward ? "получатель" : "отправитель"} ${side(t)}, оценка ${t.score}`,
      ),
    ...(main ? pathAnswer(main, forward) : []),
  ];
}

// ---------- Ответы по темам. Строка это абзац, массив это перечень ----------
const topOp = (a) => [...accountTx(a)].sort(byPriority)[0];
const keysOf = (topic) =>
  topic.op ? ruleKeys(topic.op) : accountReasons(accountTx(topic.account), topic.account).map((r) => r.key);
const NO_SIGNS =
  "Известные признаки риска не сработали. Это не гарантирует отсутствия нарушений: мелкие и очень медленные схемы система может пропустить.";
function whyAnswer(topic) {
  if (topic.op) return opAnswer(topic.op);
  const a = topic.account,
    reasons = accountReasons(accountTx(a), a);
  if (!reasons.length) return [`Оценка счёта: ${acc.get(a)}. ${NO_SIGNS}`];
  return [
    `Оценка счёта: ${acc.get(a)}, ${level(acc.get(a))} риск. Основания:`,
    reasons.map(
      (r) =>
        `+${W[r.key]}: ${reasonText(r)}. Операции: ${r.ids.join(", ")}${r.count > r.ids.length ? ` и ещё ${r.count - r.ids.length}` : ""}`,
    ),
    "Оценка счёта на 80% определяется операцией с наибольшей оценкой и на 20% средним значением трёх наибольших оценок.",
  ];
}
function whoAnswer({ account: a }) {
  const own = schemes.filter((g) => g.accounts.includes(a)),
    partners = new Map();
  for (const t of accountTx(a)) {
    const k = t.sender_account === a ? t.receiver_account : t.sender_account;
    partners.set(k, (partners.get(k) || 0) + t.amount);
  }
  const top = [...partners].sort((x, y) => acc.get(y[0]) - acc.get(x[0]) || y[1] - x[1]).slice(0, 5);
  return [
    ...own.flatMap((g) => [
      `Возможная схема: ${g.scheme}. ${g.kind
        .split(" + ")
        .map((k) => SCHEME_INFO[k])
        .join(" ")}`,
      `Участники: ${g.accounts.join(", ")}.`,
    ]),
    own.length ? "" : "Участие счёта в известных схемах не выявлено.",
    `Контрагентов: ${partners.size}. С наибольшей оценкой риска:`,
    top.map(([k, sum]) => `${k}: оценка ${acc.get(k)}, оборот ${money(sum)}`),
  ].filter(Boolean);
}
function timeAnswer({ account: a }) {
  const all = accountTx(a),
    risky = all.filter((t) => t.score >= 40),
    shown = (risky.length ? risky : all).slice(0, 10);
  return [
    `Период операций: ${moment(all[0])} — ${moment(all[all.length - 1])}. ${risky.length ? "Операции со средней и высокой оценкой:" : "Операций со средней и высокой оценкой нет. Первые операции:"}`,
    shown.map(
      (t, i) =>
        `${moment(t)}${i ? ` (${gap(shown[i - 1], t)})` : ""}: ${t.transaction_id}, ${t.sender_account === a ? "списание" : "поступление"} ${money(t.amount)}, оценка ${t.score}`,
    ),
    (risky.length || all.length) > 10 ? `Показаны первые 10 операций из ${risky.length || all.length}.` : "",
  ].filter(Boolean);
}
function checkAnswer(topic) {
  const keys = keysOf(topic);
  if (!keys.length)
    return [NO_SIGNS, "При сомнениях можно запросить назначение платежа и посмотреть мнение ML-модели."];
  return ["Рекомендуемые проверки:", [...new Set(keys.map((k) => CHECK[k]))]];
}
function legitAnswer(topic) {
  const keys = keysOf(topic);
  if (!keys.length) return [NO_SIGNS];
  return [
    "Да, возможно добросовестное объяснение. Каждый вариант требует подтверждения:",
    [...new Set(keys.map((k) => `${RULES[k].name}: ${LEGIT[k]}`))],
    "Можно проверить предположение, например: «а если это зарплата».",
  ];
}
function guessAnswer(topic, guess) {
  const keys = keysOf(topic),
    names = (list) => [...new Set(list.map((k) => RULES[k].name.toLowerCase()))].join(", ");
  if (!keys.length) return [`Предположение: ${guess.name}. ${NO_SIGNS}`];
  const yes = keys.filter((k) => guess.explains.includes(k)),
    no = keys.filter((k) => !guess.explains.includes(k));
  return [
    `Предположение: ${guess.name}.`,
    [
      yes.length ? `Объясняет признаки: ${names(yes)}` : "Не объясняет ни одного из сработавших признаков",
      no.length ? `Не объясняет: ${names(no)}` : "Необъяснённых признаков не остаётся",
      `Для подтверждения следует запросить: ${guess.proof}`,
    ],
    no.some((k) => W[k] >= 50)
      ? "Сильные признаки остаются без объяснения, поэтому проверка по-прежнему рекомендуется."
      : yes.length
        ? "Если документы подтвердят предположение, операцию можно отметить как «Ложная тревога». Решение принимает аналитик."
        : "Предположение не снимает вопросов к операции.",
  ];
}
// Второе мнение: что думает об операции ML-модель и согласна ли она с правилами.
function modelAnswer(t) {
  const m = model();
  if (!m) return [`ML-модель не применяется: в файле менее ${MODEL.minRows} операций.`];
  const p = m.percent(t),
    high = t.score >= 70;
  const verdict =
    p >= 95 || (high && p >= 90)
      ? high
        ? "Модель и правила указывают на необходимость проверки."
        : "Правила не выявили высокого риска, но операция нетипична для файла. Рекомендуется дополнительный просмотр."
      : high
        ? "Модель не считает операцию выраженно нетипичной. Рекомендуется проверить, не является ли оценка ложной тревогой."
        : "Модель и правила не указывают на высокий риск.";
  const f = m.features(t);
  return [
    `ML-модель Isolation Forest: операция ${t.transaction_id} необычнее ${percentText(p)} операций файла. ${verdict}`,
    f.length ? `Наиболее нетипичные параметры: ${f.join(", ")}.` : "",
  ].filter(Boolean);
}
function opAnswer(t) {
  const keys = ruleKeys(t);
  return [
    `Операция ${t.transaction_id}, ${moment(t)}: ${t.sender_account} → ${t.receiver_account}, ${money(t.amount)}. Оценка ${t.score}, ${level(t.score)} риск.`,
    keys.length ? keys.map((k) => `+${W[k]}: ${t.hits[k]}`) : NO_SIGNS,
    t.score < 100 && capText(t) ? `Сумма баллов больше оценки: ${capText(t)}.` : "",
    heldText(t),
    ...modelAnswer(t),
    keys.length ? `Возможное добросовестное объяснение: ${LEGIT[keys[0]]}.` : "",
  ].filter(Boolean);
}
function summaryAnswer(a) {
  const all = accountTx(a),
    reasons = accountReasons(all, a),
    own = schemes.filter((g) => g.accounts.includes(a)),
    risk = acc.get(a);
  return [
    `Счёт ${a}: ${level(risk)} риск, оценка ${risk}. Возможная роль: ${role(a)}. Поступления: ${money(sumOf(all.filter((t) => t.receiver_account === a)))}, списания: ${money(sumOf(all.filter((t) => t.sender_account === a)))}.`,
    reasons.length ? `Основной признак: ${reasonText(reasons[0])} (${reasons[0].ids[0]}).` : NO_SIGNS,
    own.length
      ? `Счёт входит в возможную схему: ${own[0].scheme}, участников: ${own[0].accounts.length}.`
      : "",
    heldOn(a) >= 1 ? `Не списано средств с высоким риском: ${money(heldOn(a))}.` : "",
  ].filter(Boolean);
}
// Чего в файле нет: ассистент говорит об этом прямо и даёт ближайшие известные сведения.
function balanceAnswer(topic) {
  if (!topic.account) return ["Остатков на счетах в файле нет, есть только переводы.", ...heldAnswer(topic)];
  const all = accountTx(topic.account),
    inc = sumOf(all.filter((t) => t.receiver_account === topic.account)),
    out = sumOf(all.filter((t) => t.sender_account === topic.account));
  return [
    "Баланса счёта в файле нет, есть только переводы.",
    `За период файла на счёт ${topic.account} поступило ${money(inc)}, списано ${money(out)}.`,
    heldOn(topic.account) >= 1
      ? `Из поступлений с высоким риском не списано ${money(heldOn(topic.account))}.`
      : "Поступлений с высоким риском, которые остались бы на счёте, не выявлено.",
  ];
}
function heldAnswer(topic) {
  if (topic.op)
    return [
      topic.op.score < 70
        ? `Операция ${topic.op.transaction_id} не относится к высокому риску, остаток по ней не рассчитывается.`
        : heldText(topic.op) ||
          `Средства операции ${topic.op.transaction_id} полностью списаны со счёта ${topic.op.receiver_account}.`,
      ...pathAnswer(topic.op, true).filter((x) => x !== heldText(topic.op)),
    ];
  const list = heldAccounts(tx);
  if (topic.account) {
    const x = list.find((y) => y.account === topic.account);
    return [
      x
        ? `На счёте ${x.account} не списано ${money(x.held)} из ${money(x.got)}, поступивших с высоким риском. Последнее поступление: ${moment(x.last)}.`
        : `На счёте ${topic.account} не выявлено остатка средств с высоким риском.`,
      "Это нижняя граница по данным файла: баланса и операций вне файла система не видит.",
    ];
  }
  if (!list.length) return ["Поступлений с высоким риском, которые остались бы на счетах, не выявлено."];
  return [
    `По данным файла не списано ${money(list.reduce((s, x) => s + x.held, 0))}, счетов: ${list.length}. Наибольшие остатки:`,
    list.slice(0, 7).map((x) => `${x.account}: ${money(x.held)}, последнее поступление ${moment(x.last)}`),
    "Проверку имеет смысл начинать с этих счетов: средства ещё можно застать.",
  ];
}
function momentAnswer(topic) {
  const t = topic.op || topOp(topic.account);
  if (tx.length > MOMENT_MAX) return ["Для файла такого размера оценка в момент платежа не рассчитывается."];
  const then = momentScore(tx, t);
  const lost = ruleKeys(t).filter((k) => !then.hits[k]);
  return [
    `Операция ${t.transaction_id}: итоговая оценка ${t.score}, в момент платежа была бы ${then.score} (${level(then.score)} риск).`,
    lost.length
      ? `Признаки, которые стали видны позже: ${[...new Set(lost.map((k) => RULES[k].name.toLowerCase()))].join(", ")}.`
      : "Все признаки были видны до следующей операции.",
    then.score >= 70
      ? "Операцию можно было отметить для проверки сразу."
      : "Сразу отметить операцию как высокий риск было нельзя: схема ещё не проявилась.",
  ];
}
function compareAnswer(list) {
  const [a, b] = list,
    direct = accountTx(a).filter((t) => t.sender_account === b || t.receiver_account === b);
  const others = (x) =>
      new Set(accountTx(x).map((t) => (t.sender_account === x ? t.receiver_account : t.sender_account))),
    common = [...others(a)].filter((x) => x !== b && others(b).has(x)),
    scheme = schemes.find((g) => g.accounts.includes(a) && g.accounts.includes(b));
  return [
    "Сравнение счетов:",
    list.slice(0, 4).map((x) => {
      const all = accountTx(x);
      return `${x}: оценка ${acc.get(x)}, роль: ${role(x)}, поступило ${money(sumOf(all.filter((t) => t.receiver_account === x)))}, списано ${money(sumOf(all.filter((t) => t.sender_account === x)))}, не списано с высоким риском ${money(heldOn(x))}`;
    }),
    direct.length
      ? `Прямые переводы между ${a} и ${b}: ${direct.length} на ${money(sumOf(direct))}, например ${direct[0].transaction_id}.`
      : `Прямых переводов между ${a} и ${b} нет.`,
    scheme ? `Оба счёта входят в схему: ${scheme.scheme}.` : "В одну схему эти счета не входят.",
    common.length ? `Общие контрагенты: ${common.slice(0, 8).join(", ")}.` : "Общих контрагентов нет.",
  ];
}

// ---------- Ответы по всему файлу ----------
function overviewAnswer() {
  const high = tx.filter((t) => t.score >= 70),
    middle = tx.filter((t) => t.score >= 40 && t.score < 70),
    held = heldAccounts(tx);
  return [
    `В файле операций: ${tx.length}, счетов: ${acc.size}, общая сумма ${money(sumOf(tx))}.`,
    [
      `Высокий риск: ${high.length} на ${money(sumOf(high))}${high.length ? `, это ${Math.round((100 * sumOf(high)) / sumOf(tx))}% всей суммы` : ""}`,
      `Средний риск: ${middle.length}`,
      `Найдено схем: ${schemes.length}`,
      `Не списано средств с высоким риском: ${money(held.reduce((s, x) => s + x.held, 0))}, счетов: ${held.length}`,
    ],
  ];
}
function schemesAnswer() {
  if (!schemes.length) return ["Схемы от трёх связанных счетов в файле не выявлены."];
  return [
    `Найдено схем: ${schemes.length}.`,
    schemes
      .slice(0, 10)
      .map(
        (g) =>
          `${g.scheme}: счетов ${g.accounts.length}, переводов ${g.edges.length}, ${money(sumOf(g.edges))}`,
      ),
    schemes.length > 10 ? "Показаны первые 10. Остальные доступны в фильтре «По схемам»." : "",
  ].filter(Boolean);
}
function riskyAccountsAnswer() {
  const top = [...acc.keys()]
    .filter((a) => acc.get(a) >= 40)
    .sort((a, b) => acc.get(b) - acc.get(a) || heldOn(b) - heldOn(a))
    .slice(0, 7);
  if (!top.length) return ["Счетов со средней и высокой оценкой в файле нет."];
  return [
    "Счета с наибольшей оценкой. При равной оценке выше тот, где остаётся больше средств:",
    top.map((a) => `${a}: оценка ${acc.get(a)}, роль: ${role(a)}, не списано ${money(heldOn(a))}`),
  ];
}
function queueAnswer() {
  const high = tx.filter((t) => t.score >= 70),
    open = high.filter((t) => !isDone(t.transaction_id)).sort(byPriority);
  if (!open.length)
    return [
      high.length ? "Все операции с высоким риском рассмотрены." : "Операций с высоким риском в файле нет.",
    ];
  return [
    `Не рассмотрено операций с высоким риском: ${open.length} из ${high.length}. Начать рекомендуется с тех, где средства ещё не ушли:`,
    open
      .slice(0, 5)
      .map(
        (t) =>
          `${t.transaction_id}: ${money(t.amount)}, получатель ${t.receiver_account}, не списано ${money(t.held)}`,
      ),
  ];
}
function accuracyAnswer() {
  const m = model(),
    a = m?.agreement();
  return [
    "В файле нет пометок, какие операции действительно мошеннические, поэтому точность на нём не измерена.",
    [
      `На 40 учебных файлах с известными ответами найдено ${BENCHMARK.recall}% подозрительных операций, верных тревог ${BENCHMARK.precision}%`,
      a?.high
        ? `ML-модель, которая не знает правил, согласна с ${a.same} из ${a.high} операций высокого риска`
        : "ML-модель для этого файла не применяется",
    ],
    "Чаще всего ошибка возможна при крупной покупке, первой зарплате и помощи родственникам. Поэтому решение принимает аналитик.",
  ];
}
function searchAnswer(topic, conditions, wholeFile) {
  const match = (list) => list.filter((t) => conditions.every((c) => c.test(t))),
    text = conditions.map((c) => c.text).join(", "),
    own = topic.account && !wholeFile ? match(accountTx(topic.account)) : null,
    all = match(tx),
    list = [...(own?.length ? own : all)].sort(byPriority),
    where = own?.length ? `по счёту ${topic.account}` : "в файле";
  if (!all.length) return [`Операций ${text} в файле нет.`];
  const high = list.filter((t) => t.score >= 70).length;
  return [
    own && !own.length ? `По счёту ${topic.account} операций ${text} нет.` : "",
    `Найдено ${where} ${text}: операций ${list.length} на ${money(sumOf(list))}${text.includes("риском") ? "" : `, с высоким риском ${high}`}.`,
    list
      .slice(0, 7)
      .map(
        (t) =>
          `${t.transaction_id}, ${moment(t)}: ${t.sender_account} → ${t.receiver_account}, ${money(t.amount)}, оценка ${t.score}`,
      ),
    list.length > 7 ? `Показаны 7 операций с наибольшей оценкой из ${list.length}.` : "",
  ].filter(Boolean);
}
function citiesAnswer() {
  const m = new Map();
  for (const t of tx) {
    const c = m.get(t.city) || m.set(t.city, { n: 0, high: 0 }).get(t.city);
    c.n++;
    if (isHigh(t)) c.high++;
  }
  return [
    `Городов в файле: ${m.size}. Операций и из них с высоким риском:`,
    [...m]
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 10)
      .map(([c, x]) => `${c}: ${x.n}, высокий риск ${x.high}`),
    "Город сам по себе не повышает оценку: учитывается только смена города за невозможно короткое время.",
  ];
}
function largestAnswer(topic, wholeFile) {
  const a = !wholeFile && topic.account,
    list = [...(a ? accountTx(a) : tx)].sort((x, y) => y.amount - x.amount).slice(0, 5);
  return [
    `Самые крупные операции ${a ? `счёта ${a}` : "файла"}:`,
    list.map(
      (t) =>
        `${t.transaction_id}, ${moment(t)}: ${t.sender_account} → ${t.receiver_account}, ${money(t.amount)}, оценка ${t.score}`,
    ),
  ];
}
function ruleAnswer(rule) {
  const keys = Object.keys(RULES).filter((k) => RULES[k].name === rule.name);
  return [
    `${rule.name}: +${W[keys[0]]} ${plural(W[keys[0]], "балл", "балла", "баллов")}. ${rule.when}`,
    rule.why,
  ].filter(Boolean);
}
// Признак по словам вопроса: совпасть должны начала всех значимых слов названия или самое редкое из них.
function findRule(q) {
  const rules = Object.values(RULES).filter((r) => r.why);
  const score = (r) => {
    const words = r.name
      .toLowerCase()
      .split(" ")
      .filter((w) => w.length > 4);
    return words.filter((w) => q.includes(" " + w.slice(0, Math.min(5, w.length - 1)))).length / words.length;
  };
  const best = rules.map((r) => [score(r), r]).sort((a, b) => b[0] - a[0])[0];
  return best[0] >= 0.5 ? best[1] : null;
}

// ---------- Темы ----------
// Темы ответов. Часть из них стоит кнопками под чатом (TOPIC_BUTTONS), остальные доступны по вопросу.
const TOPICS = {
  why: "Почему такая оценка?",
  out: "Куда переведены средства?",
  in: "Откуда поступили средства?",
  held: "Где средства сейчас?",
  who: "С кем связан счёт?",
  when: "Хронология",
  check: "Что проверить?",
  legit: "Возможно ли законное объяснение?",
  moment: "Оценка в момент платежа",
  model: "Мнение ML-модели",
  overview: "Сводка по файлу",
  queue: "С чего начать?",
  schemes: "Какие схемы найдены?",
  risky: "Самые рискованные счета",
  accuracy: "Можно ли доверять оценке?",
};
const TOPIC_BUTTONS = ["why", "out", "in", "who", "when", "check", "legit", "model"];
function topicAnswer(id, topic) {
  // Вопрос о счёте, когда открыт весь файл: отвечаем по файлу, где это имеет смысл.
  if (!topic.account)
    id =
      {
        why: "risky",
        out: "held",
        in: "queue",
        who: "schemes",
        when: "queue",
        check: "queue",
        legit: "accuracy",
        moment: "queue",
        model: "accuracy",
      }[id] || id;
  switch (id) {
    case "why":
      return whyAnswer(topic);
    case "out":
      return flowAnswer(topic, true);
    case "in":
      return flowAnswer(topic, false);
    case "who":
      return whoAnswer(topic);
    case "when":
      return timeAnswer(topic);
    case "check":
      return checkAnswer(topic);
    case "legit":
      return legitAnswer(topic);
    case "model":
      return modelAnswer(topic.op || topOp(topic.account));
    case "moment":
      return momentAnswer(topic);
    case "held":
      return heldAnswer(topic);
    case "overview":
      return overviewAnswer();
    case "queue":
      return queueAnswer();
    case "schemes":
      return schemesAnswer();
    case "risky":
      return riskyAccountsAnswer();
    case "accuracy":
      return accuracyAnswer();
  }
}
// Направление средств относительно счёта. «Кто отправил» это поступление, «кто получил» это списание.
function directions(q) {
  const out =
      / (куда|кому|получател|исходящ|списан|списал|вывел|вывод|ушл|ушел|уход|потрат|трат|жіберді|қайда )/.test(
        q,
      ) ||
      / кто (\S+ ){0,2}(получил|принял)/.test(q) ||
      / на как(ой|ие) счет/.test(q),
    inward =
      / (откуда|от кого|отправител|источник|поступ|пришл|пришел|прислал|входящ|зачисл|пополн|қайдан|кімнен)/.test(
        q,
      ) ||
      / кто (\S+ ){0,2}(отправ|перев|прислал|скинул|закинул|послал)/.test(q) ||
      / на (этот|его|ее|данный) счет/.test(q) ||
      / (получил|получен)/.test(q);
  if (/ кто (\S+ ){0,2}(получил|принял)/.test(q)) return ["out"];
  if (/ кто (\S+ ){0,2}(отправ|перев|прислал|скинул|закинул|послал)/.test(q) && !/ (куда|кому) /.test(q))
    return ["in"];
  if (/ (откуда|от кого)/.test(q) && / (куда|кому) /.test(q)) return ["in", "out"];
  if (/ (откуда|от кого) /.test(q)) return ["in"];
  if (out) return ["out"];
  if (inward) return ["in"];
  return / (отправ|перев|движени|путь денег|путь средств)/.test(q) ? ["out"] : [];
}
const FILE_WORDS =
  / (в файле|по файлу|весь файл|всего файла|файл|все схем|всех схем|какие схем|список схем|все счет|всех счет|какой счет сам|какие счета|все подозрит|всего подозрит|сколько подозрит|сколько всего|сколько операц|сколько счет|сколько схем|топ|сам\S+ (опасн|рискован|подозрит)|наиболее (опасн|рискован|подозрит)|с чего начать|первым|приоритет|очеред|барлық)/;

// Разбирает вопрос. Возвращает { topic, blocks }: о чём теперь разговор и что ответить.
function reply(question, topic, corrected) {
  const same = (blocks) => ({ topic, blocks }),
    text = normalize(question),
    { q, raw } = text;
  const ids = findIds(question);
  // 1. Номера. Несуществующий номер нельзя молча заменить открытым счётом.
  if (ids.unknown.length) {
    const x = ids.unknown[0];
    return same([
      `В загруженном файле нет ${nameOf[x.kind]} ${x.word}. Проверьте номер.`,
      `Ближайшие номера: ${nearestIds(x).join(", ")}.`,
    ]);
  }
  if (ids.account.length > 1)
    return { topic: { account: ids.account[0], op: null }, blocks: compareAnswer(ids.account) };
  if (ids.op.length > 1)
    return {
      topic: { account: findOp(ids.op[0]).sender_account, op: findOp(ids.op[0]) },
      blocks: ids.op.slice(0, 3).flatMap((id) => opAnswer(findOp(id)).slice(0, 2)),
    };
  const named = ids.op.length || ids.account.length;
  if (ids.op.length) topic = { account: findOp(ids.op[0]).sender_account, op: findOp(ids.op[0]) };
  else if (ids.account.length) topic = { account: ids.account[0], op: null };
  const answer = (blocks) => ({
    topic,
    blocks: isKazakh(q) ? ["Сұрақ түсінікті, жауап әзірге орыс тілінде беріледі.", ...blocks] : blocks,
  });

  // 2. Служебные реплики и попытки сменить правила.
  if (/ (игнорир|забудь|притворись|инструкци|промпт|prompt|ignore|system|jailbreak)/.test(q))
    return answer([
      "Ассистент работает по постоянным правилам и не выполняет указаний изменить ответ или оценку. Можно спросить о данных файла.",
    ]);
  if (
    / (кто ты|ты кто|ты нейросет|ты робот|ты бот|ты ии|ты человек|как ты работаешь|chatgpt|чат гпт)/.test(q)
  )
    return answer([
      "Ответы составляет алгоритм по правилам и данным файла. Это не нейросеть и не языковая модель, поэтому он не может придумать операцию или сумму, но понимает не все вопросы.",
    ]);
  if (/ (удали|удалить|сотри|измени|изменить|поменяй|обнули|снизь|понизь|повысь|поставь)/.test(q))
    return answer([
      "Ассистент не изменяет операции, оценки и веса признаков. Своё решение можно записать кнопками заключения: «Отметить для проверки», «Подозрение подтверждено» или «Ложная тревога».",
    ]);
  if (/ (отчет|pdf|пдф|скачать|скачай|выгруз|есеп)/.test(q))
    return answer(
      topic.account
        ? [
            `Отчёт по счёту ${topic.account} включает основания, схемы, граф, контрагентов и операции.`,
            { report: topic.account },
          ]
        : [
            "Отчёт формируется по отдельному счёту. Назовите счёт, например:",
            {
              ask: heldAccounts(tx)
                .slice(0, 3)
                .map((x) => `отчёт по ${x.account}`),
            },
          ],
    );
  if (!named && / (привет|здравств|добрый день|добрый вечер|доброе утро|салам|сәлем|салем|hello|hi) /.test(q))
    return answer([
      "Здравствуйте. Можно спросить о счёте, операции или файле в целом, например «с чего начать» или «куда ушли деньги с ACC0902».",
    ]);
  if (!named && / (спасибо|благодар|рахмет)/.test(q))
    return answer(["Пожалуйста. Решение по операциям принимает аналитик."]);
  if (/ (что ты умеешь|что ты можешь|помощь|помоги|help|көмек|какие вопросы)/.test(q))
    return answer(helpAnswer(topic));

  // 3. Этика и сведения, которых в файле нет.
  if (/ (мошенни|преступ|виновен|виноват|вор |украл|обманщик|аферист|алаяқ|отмывает)/.test(q))
    return answer([
      "Система не делает выводов о виновности. Оценка показывает, что следует проверить, решение принимает аналитик.",
      ...(topic.op
        ? opAnswer(topic.op).slice(0, 2)
        : topic.account
          ? summaryAnswer(topic.account).slice(0, 2)
          : overviewAnswer()),
    ]);
  if (/ (заблок|блокир|заморо|арест|запрет|закрой счет|закрыть счет|бұғатта)/.test(q))
    return answer([
      "Ассистент не блокирует счета и не предлагает этого: ограничения вводит уполномоченный сотрудник по процедурам банка. Доступно действие «Отметить для проверки».",
      ...heldAnswer(topic).slice(0, 1),
    ]);
  if (
    / (владел|кто хозяин|чей счет|фио|фамили|как зовут|имя |телефон|адрес|иин|паспорт|почта|email|иесі)/.test(
      q,
    )
  )
    return answer([
      "Сведений о владельцах счетов в файле нет: ни имён, ни телефонов, ни адресов. Их запрашивают по процедурам банка.",
    ]);
  if (/ (баланс|сколько денег (на|у|есть|сейчас|остал)|сколько средств (на|есть|остал)|қанша ақша)/.test(q))
    return answer(balanceAnswer(topic));

  // 4. Термины и веса признаков.
  if (
    !named &&
    / (что такое|что значит|что означает|кто такой|кто такие|определение|расшифр|деген не|объясни признак|объясни термин)/.test(
      q,
    )
  ) {
    const term = TERMS.find((x) => x[0].test(q)),
      rule = findRule(q);
    if (rule && !(term && /посредник|цепочк|дроп|смурф/.test(q))) return answer(ruleAnswer(rule));
    if (term) return answer([`${term[1]}: ${term[2]}`]);
    return answer([
      "Такого термина нет в справке ассистента. Все признаки описаны в разделе «Методика», кнопка «?» рядом с заголовком «Риски».",
    ]);
  }
  if (/ (вес|веса|сколько балл|какой балл)/.test(q) && !/ (почему|вместе|весь )/.test(q)) {
    const rule = findRule(q);
    return answer(
      rule
        ? ruleAnswer(rule)
        : [
            "Наибольший вес имеют признаки, которых достаточно для проверки без других:",
            [
              ...new Set(
                Object.keys(W)
                  .filter((k) => W[k] === 70)
                  .map((k) => `${RULES[k].name}: +70`),
              ),
            ],
            "Полный перечень приведён в «Методике».",
          ],
    );
  }

  // 5. Предположения, сроки, остаток, точность.
  const guess = topic.account && !/ (откуда|куда|кому)/.test(q) && GUESSES.find((g) => g.words.test(q));
  if (guess) return answer(guessAnswer(topic, guess));
  if (
    / (в момент|до отправки|до платежа|можно было (остановить|заметить|поймать)|успели бы|заранее|в реальном времени)/.test(
      q,
    )
  )
    return answer(topicAnswer("moment", topic));
  if (
    / (где (\S+ )?(деньги|средства|ақша)|остановились|осели|застрял|еще не ушл|не списан|остал\S* ли|остаток|остатк|спасти|вернуть деньги|ақша қайда )/.test(
      q,
    ) &&
    !/ кетті/.test(q)
  )
    return answer(heldAnswer(FILE_WORDS.test(q) ? {} : topic));
  if (/ (довер|точност|насколько точн|ошиба|надежн|качеств|верить|уверен)/.test(q))
    return answer(accuracyAnswer());

  // 6. Поиск по условиям и вопросы обо всём файле.
  if (/ (какие города|по городам|в каких городах|список городов|географи)/.test(q))
    return answer(citiesAnswer());
  const wholeFile = FILE_WORDS.test(q) || !topic.account,
    conditions = findConditions(text);
  if (conditions.length) return answer(searchAnswer(topic, conditions, wholeFile));
  if (/ (сам\S+ (больш|крупн)|максимальн|наибольш\S* (сумм|операц|перев)|ең үлкен)/.test(q))
    return answer(largestAnswer(topic, wholeFile));
  if (FILE_WORDS.test(q)) {
    if (/ схем/.test(q)) return answer(schemesAnswer());
    if (/ (с чего начать|первым|приоритет|очеред|что проверить)/.test(q)) return answer(queueAnswer());
    if (/ счет/.test(q) && !/ сколько/.test(q)) return answer(riskyAccountsAnswer());
    if (/ (сколько|сводк|итог|файл)/.test(q)) return answer(overviewAnswer());
    return answer(riskyAccountsAnswer());
  }

  // 7. Темы о счёте или операции.
  const has = (re) => re.test(q);
  if (has(/ (законн|честн|ложн|невинов|оправд|добросов|легальн|нормальн|заңды|адал)/))
    return answer(topicAnswer("legit", topic));
  if (has(/ (почему|зачем|за что|неге|неліктен)/)) {
    const act = has(/ (перев|отправ|снял|вывел|получил|послал)/);
    return answer([
      ...(act && topic.account
        ? ["Цель перевода в файле не указана, о намерениях система судить не может. Известно следующее."]
        : []),
      ...topicAnswer("why", topic),
    ]);
  }
  if (has(/ (ml|мл|модел|алгоритм|необычн|аномал|нейро|ии) ?/)) return answer(topicAnswer("model", topic));
  if (ids.op.length && has(/ (проверь|проверьте|проверить)/))
    return answer([...opAnswer(topic.op), ...checkAnswer(topic)]);
  if (has(/ (провер|что делать|документ|запросить|уточнить|дальше делать|тексер)/))
    return answer(topicAnswer("check", topic));
  if (has(/ (с кем|связ|контрагент|схем|участник|групп|сообщник|цепоч|посредник|кіммен|байланыс)/))
    return answer(topicAnswer("who", topic));
  const ways = directions(q);
  if (ways.length)
    return answer(topic.account ? ways.flatMap((id) => topicAnswer(id, topic)) : topicAnswer(ways[0], topic));
  if (has(/ (когда|хронолог|дата|даты|порядк|последоват|истори|операции|переводы|қашан)/))
    return answer(topicAnswer("when", topic));
  if (has(/ (причин|основан|оценк|риск|подозр|балл|скор|опас|правил|признак|сработал|қауіп|тәуекел)/))
    return answer(topicAnswer("why", topic));
  if (!topic.account && has(/ (главн|организатор|кто (стоит|руковод))/)) return answer(riskyAccountsAnswer());
  if (has(/ (сводк|кратк|расскаж|объясн|итог|сколько|сумм|рол|қорытынды)/) || named)
    return answer(
      topic.op ? opAnswer(topic.op) : topic.account ? summaryAnswer(topic.account) : overviewAnswer(),
    );

  // 8. Возможно, опечатка: исправляем близкие слова и пробуем один раз ещё.
  const fixed = corrected ? "" : fixTypos(q);
  if (fixed) return reply(fixed, topic, true);
  return {
    topic,
    blocks: [
      "Вопрос не распознан. Ассистент отвечает только по данным загруженного файла.",
      ...helpAnswer(topic),
    ],
    unknown: true,
  };
}
// Примеры вопросов: на странице это кнопки, поэтому они отличаются от обычного перечня.
const helpAnswer = (topic) => [
  "Можно спросить, например:",
  {
    ask: topic.account
      ? [
          "почему такая оценка",
          "куда ушли деньги",
          "что было ночью",
          "а если это зарплата",
          `что такое ${(RULES[keysOf(topic)[0]] || RULES.transit_out).name.toLowerCase()}`,
        ]
      : [
          "с чего начать",
          "какие схемы найдены",
          "операции больше 500 тысяч",
          `что было ${day(tx[0]).slice(0, 5)}`,
          "где остановились средства",
        ],
  },
];

// Слова, в которых чаще всего ошибаются. Исправляем одну-две буквы, в том числе переставленные.
const KNOWN_WORDS =
  "почему куда кому откуда деньги средства ушли пришли поступили перевел отправил получатель отправитель проверить подозрительный риск оценка схемы связан законно честный мошенник баланс зарплата когда операции крупная начать остаток модель посредник транзит владелец".split(
    " ",
  );
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}
function fixTypos(q) {
  let changed = false;
  const words = q
    .trim()
    .split(" ")
    .map((w) => {
      if (w.length < 4 || /\d/.test(w) || KNOWN_WORDS.includes(w)) return w;
      const best = KNOWN_WORDS.map((k) => [distance(w, k), k]).sort((a, b) => a[0] - b[0])[0];
      if (best[0] > (w.length >= 7 ? 2 : 1)) return w;
      changed = true;
      return best[1];
    });
  return changed ? words.join(" ") : "";
}
