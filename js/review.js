// Заключения аналитика: статус и комментарий по операции. Хранятся в этом браузере отдельно для каждого файла.
// На расчётную оценку и results.csv не влияют: решение человека и оценка системы видны рядом.
const STATUSES = {
  check: { action: "Отметить для проверки", label: "На проверке", color: "#ffd23f" },
  confirmed: { action: "Подозрение подтверждено", label: "Подтверждено", color: "#ff5c5c" },
  false: { action: "Ложная тревога", label: "Ложная тревога", color: "#4bb58a" },
};
const STORE = "trace-lite:",
  MAX_FILES = 10,
  MAX_NOTE = 500;
let reviews = new Map(),
  storeKey = "",
  storeWorks = true;

// Короткий отпечаток файла: по нему находим сохранённые заключения, сам файл не храним.
function fingerprint(text) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + text.length.toString(36);
}
function loadReviews(text) {
  reviews = new Map();
  storeKey = STORE + fingerprint(text);
  const ids = new Set(tx.map((t) => t.transaction_id));
  try {
    for (const [id, r] of JSON.parse(localStorage.getItem(storeKey))?.items || [])
      if (ids.has(id) && (r.status === "" || STATUSES[r.status]))
        reviews.set(id, {
          status: r.status,
          note: String(r.note || "").slice(0, MAX_NOTE),
          at: Number(r.at) || 0,
        });
  } catch {
    // хранилище недоступно или запись испорчена: начинаем с пустого списка
  }
}
function saveReviews() {
  try {
    if (reviews.size) localStorage.setItem(storeKey, JSON.stringify({ at: Date.now(), items: [...reviews] }));
    else localStorage.removeItem(storeKey);
    // Храним заключения только по последним файлам.
    const old = Object.keys(localStorage)
      .filter((k) => k.startsWith(STORE))
      .map((k) => [k, JSON.parse(localStorage.getItem(k))?.at || 0])
      .sort((x, y) => y[1] - x[1])
      .slice(MAX_FILES);
    for (const [k] of old) localStorage.removeItem(k);
    storeWorks = true;
  } catch {
    storeWorks = false;
  }
}
const statusOf = (id) => reviews.get(id)?.status || "";
const statusLabel = (id) => STATUSES[statusOf(id)]?.label || "";
const noteOf = (id) => reviews.get(id)?.note || "";
// Рассмотренной считаем операцию с итоговым заключением, а не просто отмеченную.
const isDone = (id) => ["confirmed", "false"].includes(statusOf(id));

function setReview(id, change) {
  const next = { status: statusOf(id), note: noteOf(id), ...change, at: Date.now() };
  if (next.status || next.note) reviews.set(id, next);
  else reviews.delete(id);
  saveReviews();
  showReview(id);
}

const storeHint = () =>
  storeWorks
    ? "Сохраняется в этом браузере. Расчётная оценка риска не меняется."
    : "Браузер не разрешил сохранение: заключение действует до закрытия страницы.";
function reviewForm(id) {
  const buttons = Object.entries(STATUSES)
    .map(
      ([key, s]) =>
        `<button data-status="${key}" aria-pressed="${statusOf(id) === key}" style="--st:${s.color}">${s.action}</button>`,
    )
    .join(" ");
  return `<div class="review" data-review="${esc(id)}"><b>Заключение аналитика</b><div class="bar" role="group" aria-label="Заключение аналитика">${buttons}</div><textarea rows="2" maxlength="${MAX_NOTE}" aria-label="Комментарий аналитика" placeholder="Комментарий: что проверено и на чём основано заключение">${esc(noteOf(id))}</textarea><p class="hint" role="status">${storeHint()}</p></div>`;
}
// Обновляет все места, где показана операция: она бывает и в таблице рисков, и в таблице цепочки.
function showReview(id) {
  const safe = CSS.escape(id),
    status = statusOf(id);
  document.querySelectorAll(`tr[data-row="${safe}"]`).forEach((row) => {
    row.classList.toggle("mk", !!status);
    row.style.setProperty("--stamp", STATUSES[status]?.color || "");
    row.cells[0].dataset.mark = statusLabel(id);
  });
  document.querySelectorAll(`[data-review="${safe}"]`).forEach((form) => {
    form
      .querySelectorAll("[data-status]")
      .forEach((b) => b.setAttribute("aria-pressed", b.dataset.status === status));
    const note = form.querySelector("textarea");
    if (note !== document.activeElement) note.value = noteOf(id);
    form.querySelector(".hint").textContent = storeHint();
  });
  showProgress();
  refreshCheckOptions();
}
function showProgress() {
  const high = tx.filter((t) => t.score >= 70),
    done = high.filter((t) => isDone(t.transaction_id)).length;
  $("done").textContent = `Рассмотрено: ${done} из ${high.length}`;
  $("bar").style.width = high.length ? `${(100 * done) / high.length}%` : "0";
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("[data-status]");
  if (!b) return;
  const id = b.closest("[data-review]").dataset.review,
    key = b.dataset.status;
  setReview(id, { status: statusOf(id) === key ? "" : key }); // повторное нажатие снимает заключение
});
document.addEventListener("input", (e) => {
  const form = e.target.closest?.("[data-review]");
  if (form) setReview(form.dataset.review, { note: e.target.value });
});
