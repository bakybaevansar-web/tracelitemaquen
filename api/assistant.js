// Сервер-посредник между страницей и Claude API. Ключ хранится только здесь, в переменной ANTHROPIC_API_KEY.
// Страница присылает рассчитанные признаки, а текст запроса составляет сервер: задать модели посторонний вопрос нельзя.
const { AI_RULES, AI_TASKS, aiMessage } = require("../js/prompt.js");

const MAX_BODY = 16000; // символов
const PER_MINUTE = 8; // запросов с одного адреса
const PER_DAY = 400; // запросов на один экземпляр сервера
const TIMEOUT = 25000;
// Только поля, которые посылает страница (см. accountFacts и справку по операции в js/assistant.js).
const FIELDS = new Set(
  (
    "id amount_kzt time channel account_age_days risk_score reasons level role incoming outgoing count total_kzt " +
    "schemes kind accounts steps from to reason about operations type counterparty"
  ).split(" "),
);

// Проверяет данные: известные поля, короткие строки, небольшие списки.
function valid(v, depth = 0) {
  if (v === null || typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string") return v.length <= 600;
  if (typeof v !== "object" || depth > 5) return false;
  if (Array.isArray(v)) return v.length <= 20 && v.every((x) => valid(x, depth + 1));
  return Object.entries(v).every(([k, x]) => FIELDS.has(k) && valid(x, depth + 1));
}

// Ограничение частоты в памяти сервера. Главная защита от лишних трат: предоплата и лимит в Claude Console.
const visits = new Map();
let day = "",
  today = 0;
function allowed(ip, now = Date.now()) {
  const date = new Date(now).toISOString().slice(0, 10);
  if (date !== day) {
    day = date;
    today = 0;
    visits.clear();
  }
  const recent = (visits.get(ip) || []).filter((t) => t > now - 60000);
  if (recent.length >= PER_MINUTE || today >= PER_DAY) return false;
  visits.set(ip, [...recent, now]);
  today++;
  return true;
}

function readBody(req) {
  if (req.body !== undefined)
    return Promise.resolve(typeof req.body === "string" ? req.body : JSON.stringify(req.body));
  return new Promise((resolve, reject) => {
    let text = "";
    req.on("data", (part) => {
      text += part;
      if (text.length > MAX_BODY) reject(new Error("too large"));
    });
    req.on("end", () => resolve(text));
    req.on("error", reject);
  });
}

// Запросы принимаем только со своей страницы.
function sameSite(req) {
  const site = req.headers["sec-fetch-site"],
    origin = req.headers.origin;
  if (site) return site === "same-origin";
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

module.exports = async function handler(req, res) {
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(data));
  };
  if (req.method !== "POST") return send(405, { code: "bad_request" });
  if (!sameSite(req)) return send(403, { code: "bad_request" });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return send(503, { code: "not_configured" });

  let body;
  try {
    const text = await readBody(req);
    if (text.length > MAX_BODY) throw new Error("too large");
    body = JSON.parse(text);
  } catch {
    return send(400, { code: "bad_request" });
  }
  const { kind, facts } = body || {};
  if (
    !Object.hasOwn(AI_TASKS, kind) ||
    !facts ||
    typeof facts !== "object" ||
    Array.isArray(facts) ||
    !valid(facts)
  )
    return send(400, { code: "bad_request" });

  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "")
    .split(",")[0]
    .trim();
  if (!allowed(ip)) return send(429, { code: "rate_limited" });

  try {
    const answer = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: process.env.CLAUDE_MODEL || "claude-haiku-5-5",
        max_tokens: 3000, // с запасом: размышления модели тоже входят в этот предел
        output_config: { effort: "low" },
        system: AI_RULES,
        messages: [{ role: "user", content: aiMessage(kind, facts) }],
      }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const data = await answer.json().catch(() => ({}));
    if (!answer.ok) {
      // В журнал сервера пишем только тип ошибки: без ключа и без данных.
      console.error("Claude API:", answer.status, data?.error?.type || "unknown");
      if (answer.status === 429) return send(429, { code: "rate_limited" });
      return send(502, { code: [401, 403].includes(answer.status) ? "key_rejected" : "upstream_error" });
    }
    const text = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (data.stop_reason === "refusal" || !text) return send(502, { code: "refused" });
    return send(200, { text, truncated: data.stop_reason === "max_tokens" });
  } catch (err) {
    console.error("Claude API:", err?.name || "error");
    return send(502, { code: "upstream_error" });
  }
};
module.exports.valid = valid;
