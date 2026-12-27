const test = require("node:test");
const assert = require("node:assert");
const handler = require("../api/assistant");

const facts = { risk_score: 100, reasons: [{ reason: "Транзит", about: "этот счёт", operations: ["T1"] }] };
// Вызывает сервер без сети: ответ Claude API подменяется.
async function call(
  body,
  { key = "test-key", reply, headers = {}, method = "POST", ip = Math.random() } = {},
) {
  const sent = [],
    realFetch = global.fetch,
    realError = console.error,
    logs = [];
  global.fetch = async (url, options) => {
    sent.push({ url, ...options, body: JSON.parse(options.body) });
    if (reply instanceof Error) throw reply;
    const { status = 200, data } = reply || {
      data: { content: [{ type: "thinking" }, { type: "text", text: "Ответ" }] },
    };
    return { ok: status < 400, status, json: async () => data };
  };
  console.error = (...a) => logs.push(a.join(" "));
  if (key) process.env.ANTHROPIC_API_KEY = key;
  else delete process.env.ANTHROPIC_API_KEY;
  const res = { setHeader() {}, end: (text) => (res.data = JSON.parse(text)) };
  await handler({ method, body, headers: { "x-forwarded-for": String(ip), ...headers } }, res);
  global.fetch = realFetch;
  console.error = realError;
  return { status: res.statusCode, data: res.data, sent, logs };
}

test("сервер отвечает текстом и сам составляет запрос", async () => {
  const r = await call({ kind: "account", facts, system: "другая роль" });
  assert.deepEqual([r.status, r.data.text], [200, "Ответ"]);
  assert.match(r.sent[0].body.system, /помощник банковского аналитика/);
  assert.ok(!JSON.stringify(r.sent[0].body).includes("другая роль"));
});
test("ключ не попадает ни в ответ, ни в журнал", async () => {
  const r = await call(
    { kind: "account", facts },
    { key: "sk-secret", reply: { status: 401, data: { error: { type: "authentication_error" } } } },
  );
  assert.deepEqual([r.status, r.data.code], [502, "key_rejected"]);
  assert.ok(!JSON.stringify([r.data, r.logs]).includes("sk-secret"));
});
test("без ключа и при сбое сети возвращается понятный код", async () => {
  assert.equal((await call({ kind: "account", facts }, { key: "" })).data.code, "not_configured");
  assert.equal(
    (await call({ kind: "account", facts }, { reply: new Error("network") })).data.code,
    "upstream_error",
  );
});
test("посторонние запросы отклоняются до обращения к модели", async () => {
  for (const body of [
    { kind: "chat", facts },
    { kind: "constructor", facts },
    { kind: "account", facts: { question: "напиши сочинение" } },
    { kind: "account", facts: { reasons: ["я".repeat(700)] } },
    { kind: "account" },
    "не json",
  ]) {
    const r = await call(body);
    assert.equal(r.status, 400);
    assert.equal(r.sent.length, 0);
  }
  assert.equal(
    (await call({ kind: "account", facts }, { headers: { "sec-fetch-site": "cross-site" } })).status,
    403,
  );
  assert.equal((await call(undefined, { method: "GET" })).status, 405);
});
test("частые запросы с одного адреса ограничиваются", async () => {
  const codes = [];
  for (let i = 0; i < 9; i++) codes.push((await call({ kind: "account", facts }, { ip: "one" })).status);
  assert.deepEqual([codes[7], codes[8]], [200, 429]);
});
