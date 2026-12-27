// Заключения аналитика: статус и комментарий по операции. Хранятся в этом браузере отдельно для каждого файла.
// На расчётную оценку и results.csv не влияют: решение человека и оценка системы видны рядом.
const STORE = "trace-lite:",
  MAX_FILES = 10,
  MAX_NOTE = 500;
let storeKey = "",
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
  journal = [];
  storeKey = STORE + fingerprint(text);
  const ids = new Set(tx.map((t) => t.transaction_id));
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey));
    for (const [id, r] of saved?.items || [])
      if (ids.has(id) && (r.status === "" || STATUSES[r.status]))
        reviews.set(id, {
          status: r.status,
          note: String(r.note || "").slice(0, MAX_NOTE),
          who: String(r.who || ""),
          second: String(r.second || ""),
          at: Number(r.at) || 0,
        });
    if (Array.isArray(saved?.journal))
      journal = saved.journal
        .filter((r) => r && r.action in ACTIONS)
        .map((r) => ({
          ...r,
          who: String(r.who),
          op: String(r.op),
          note: String(r.note || ""),
          hash: String(r.hash),
        }));
  } catch {
    // хранилище недоступно или запись испорчена: начинаем с пустого списка
  }
}
function saveReviews() {
  try {
    if (reviews.size || journal.length)
      localStorage.setItem(storeKey, JSON.stringify({ at: Date.now(), items: [...reviews], journal }));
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
// change: новый статус, комментарий или подтверждение второго сотрудника.
function setReview(id, change) {
  const old = reviews.get(id) || { status: "", note: "", who: "", second: "" },
    next = { ...old, ...change, at: Date.now() };
  if ("status" in change) {
    next.who = who;
    next.second = ""; // после смены заключения подтверждать нужно заново
    addRecord(id, change.status);
  }
  if ("second" in change) addRecord(id, "second");
  if (next.status || next.note) reviews.set(id, next);
  else reviews.delete(id);
  saveReviews();
  showReview(id);
}

const storeHint = () =>
  storeWorks
    ? "Сохраняется в этом браузере. Расчётная оценка риска не меняется."
    : "Браузер не разрешил сохранение: заключение действует до закрытия страницы.";
// Подтверждённое подозрение проверяет второй сотрудник: так ошибка одного человека не станет решением банка.
function secondHtml(id) {
  const r = reviews.get(id);
  if (r?.status !== "confirmed") return "";
  if (r.second) return `<span class="good">Подтвердил второй сотрудник: ${esc(r.second)}</span>`;
  const same = r.who === who;
  return `<span>Заключение: ${esc(r.who || "не указано")}. Требуется подтверждение второго сотрудника.</span> <button data-second${same ? " disabled" : ""}>Подтвердить</button>${same ? ' <button class="acc" data-journal>Сменить сотрудника</button>' : ""}`;
}
function reviewForm(id) {
  const buttons = Object.entries(STATUSES)
    .map(
      ([key, s]) =>
        `<button data-status="${key}" aria-pressed="${statusOf(id) === key}" style="--st:${s.color}">${s.action}</button>`,
    )
    .join(" ");
  return `<div class="review" data-review="${esc(id)}"><b>Заключение аналитика</b><div class="bar" role="group" aria-label="Заключение аналитика">${buttons}</div><p class="second">${secondHtml(id)}</p><textarea rows="2" maxlength="${MAX_NOTE}" aria-label="Комментарий аналитика" placeholder="Комментарий: что проверено и на чём основано заключение">${esc(noteOf(id))}</textarea><p class="hint" role="status">${storeHint()}</p></div>`;
}
// Обновляет все места, где показана операция: она бывает и в таблице операций, и в таблице цепочки.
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
    form.querySelector(".second").innerHTML = secondHtml(id);
    const note = form.querySelector("textarea");
    if (note !== document.activeElement) note.value = noteOf(id);
    form.querySelector(".hint").textContent = storeHint();
  });
  showProgress();
  renderFirst();
  refreshCheckOptions();
}
document.addEventListener("click", (e) => {
  const second = e.target.closest?.("[data-second]"),
    b = e.target.closest?.("[data-status]");
  if (second) return setReview(second.closest("[data-review]").dataset.review, { second: who });
  if (!b) return;
  const id = b.closest("[data-review]").dataset.review,
    key = b.dataset.status;
  setReview(id, { status: statusOf(id) === key ? "" : key }); // повторное нажатие снимает заключение
});
document.addEventListener("input", (e) => {
  const form = e.target.closest?.("[data-review]");
  if (form) setReview(form.dataset.review, { note: e.target.value });
});
// В журнал попадает готовый комментарий, а не каждая набранная буква.
document.addEventListener("change", (e) => {
  const form = e.target.closest?.("[data-review]");
  if (!form) return;
  addRecord(form.dataset.review, "note", noteOf(form.dataset.review));
  saveReviews();
});
