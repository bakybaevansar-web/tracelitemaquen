// Окно журнала: записи, проверка целостности и подсказки по весам признаков.
function journalHtml() {
  const broken = brokenRecord(),
    rules = ruleFeedback();
  return `<h3>Журнал действий</h3>
<p><label>Сотрудник: <input id="who" maxlength="40" value="${esc(who)}" autocomplete="off"></label></p>
<p class="hint">Имя указывается в новых записях. Не используйте настоящие имена: проект учебный.</p>
${
  journal.length
    ? `<p class="${broken ? "bad" : "good"}" role="status">${broken ? `Журнал изменён: запись ${broken} не сходится с контрольной суммой.` : `Записей: ${journal.length}. Контрольные суммы сходятся, журнал не изменялся.`}</p>
<div class="s"><table class="plain"><tr><th scope="col">№<th scope="col">Время<th scope="col">Сотрудник<th scope="col">Операция<th scope="col">Действие<th scope="col">Сумма записи</tr>${[
        ...journal,
      ]
        .reverse()
        .slice(0, 200)
        .map(
          (r) =>
            `<tr${broken && r.n >= broken ? ' class="bad"' : ""}><td>${r.n}<td>${new Date(r.at).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}<td>${esc(r.who)}<td><button class="acc" data-open="${esc(r.op)}">${esc(r.op)}</button><td>${ACTIONS[r.action]}${r.note ? `<br><small>${esc(r.note)}</small>` : ""}<td><code title="${r.hash}">${r.hash.slice(0, 10)}…</code></tr>`,
        )
        .join("")}</table></div>
<div class="bar"><button data-journal-csv>Скачать журнал</button></div>`
    : "<p>Записей пока нет. Они появятся, когда вы отметите операцию или напишете комментарий.</p>"
}
${
  rules.length
    ? `<h3>Чему учат заключения</h3>
<p>Как часто аналитик не соглашался с признаком. Веса автоматически не меняются: предложение нужно обсудить и проверить.</p>
<div class="s"><table class="plain"><tr><th scope="col">Признак<th scope="col">Подтверждено<th scope="col">Ложная тревога<th scope="col">Предложение</tr>${rules
        .map(
          (r) =>
            `<tr><td>${r.name}, +${r.weight}<td>${r.confirmed}<td>${r.false}<td>${r.advice ? `Снизить вес до ${r.advice.weight}: высокий риск ${r.advice.before} → ${r.advice.after}` : r.all < 3 ? "Мало заключений" : "Оставить вес"}</tr>`,
        )
        .join("")}</table></div>`
    : ""
}`;
}
function showJournal() {
  $("ji").innerHTML = journalHtml();
  if (!$("jd").open) $("jd").showModal();
}
document.addEventListener("click", (e) => {
  if (e.target.closest?.("[data-journal]")) showJournal();
  if (e.target.closest?.("[data-journal-csv]")) saveFile("journal.csv", journalCsv()).catch(() => {});
});
document.addEventListener("change", (e) => {
  if (e.target.id !== "who") return;
  who = e.target.value.trim().slice(0, 40) || "Аналитик 1";
  try {
    localStorage.setItem(WHO_KEY, who);
  } catch {
    // имя действует до закрытия страницы
  }
  document.querySelectorAll("[data-review]").forEach((form) => showReview(form.dataset.review));
});
