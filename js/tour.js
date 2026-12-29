// Инструкция: короткий тур по странице. Открывается только кнопкой, данные и заключения не меняет.
// Тур показан поверх страницы, поэтому случайное нажатие ничего не изменит. В конце всё возвращается как было.
const tourBox = $("tour"),
  tourHole = $("tourHole"),
  tourCard = $("tourCard"),
  tourTap = $("tourTap");
let tourAt = 0, // номер шага
  tourSaved = null, // состояние страницы до тура; null: тур закрыт
  tourUndo = null, // что убрать при уходе с шага
  tourRun = 0, // меняется на каждом шаге: отложенные действия прошлого шага не выполняются
  tourRect = null, // где сейчас рамка
  tourPath = { list: [], at: 0 }; // счета, по которым идёт граф

const tourLater = (ms, f) => {
  const run = tourRun;
  setTimeout(() => run === tourRun && tourSaved && f(), calm.matches ? 0 : ms);
};
const tourRow = () => $("tb").querySelector("tr[data-row]");
const tourCircle = (a) => $("g").querySelector(`circle[data-n="${CSS.escape(a)}"]`);
// Показывает суммы счёта так же, как при наведении, и удерживает их.
function tourSums(a) {
  const node = tourCircle(a);
  if (!node || moving) return;
  pinned = null;
  focusOn(node.ownerSVGElement, node);
  pinned = focused;
}
// По каким счетам пойдёт граф: цепочка посредников, а без неё счёт с наибольшим риском и его контрагенты.
function tourAccounts() {
  if (ch.length)
    return ch[0]
      .slice(1)
      .map((t) => t.sender_account)
      .concat(ch[0].at(-1).receiver_account);
  const first = [...acc.keys()][0],
    list = [first];
  while (list.length < 4) {
    const next = accountTx(list.at(-1))
      .flatMap((t) => [t.receiver_account, t.sender_account])
      .find((a) => !list.includes(a));
    if (!next) break;
    list.push(next);
  }
  return list;
}
// Граф сам показывает двойное нажатие: кружок мигает дважды, затем открывается граф этого счёта.
function tourNext() {
  const { list } = tourPath,
    next = (tourPath.at + 1) % list.length,
    a = list[next],
    go = $("tourMore");
  if (moving || list.length < 2) return;
  go.disabled = true;
  pinned = null;
  clearFocus();
  const node = tourCircle(a),
    r = node?.getBoundingClientRect();
  if (r && !calm.matches) {
    Object.assign(tourTap.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px` });
    tourTap.hidden = false;
  }
  tourLater(950, () => {
    tourTap.hidden = true;
    tourPath.at = next;
    goToAccount(a, node?.ownerSVGElement);
    $("tourNow").textContent = `Открыт граф счёта ${a}, шаг ${next + 1} из ${list.length}.`;
    tourLater(900, () => {
      tourScroll();
      tourSums(a);
      go.textContent = next === list.length - 1 ? "Показать с начала" : "Следующий счёт";
      go.disabled = false;
    });
  });
}
const tourWindow = (id) => () => $(id).close();
const TOUR = [
  {
    title: "Загрузка файла",
    target: () => [document.querySelector("main .bar")],
    text: () =>
      `<p>Загрузите CSV с операциями. Сейчас открыт файл, в котором операций: ${tx.length.toLocaleString("ru-RU")}.</p><p>Файл обрабатывается в браузере и никуда не отправляется.</p>`,
  },
  {
    title: "Итог по файлу",
    target: () => [$("sum")],
    text: () =>
      `<p>Приоритетной проверки требуют операции с высоким риском: <b>${tx.filter(isHigh).length}</b>.</p><p>Нажатие на карточку риска оставит в таблице только эти операции.</p>`,
  },
  {
    title: "Таблица операций",
    target: () => [$("tb").parentElement],
    text: () =>
      `<ul><li><b>ID</b>: номер операции. <b>Нажмите на него дважды</b>, и откроется граф связей, а если операция входит в цепочку, то и весь путь денег</li><li><b>Отправитель → получатель</b>: кто и кому перевёл средства</li><li><b>Схема</b>: группа связанных счетов. Нажатие на метку открывает её граф</li><li><b>Риск</b>: от 0 до 100. С 70 баллов риск высокий, с 40 средний</li></ul>`,
  },
  {
    title: "Почему такая оценка",
    before() {
      const row = tourRow();
      $("tb").parentElement.scrollTop = 0;
      if (!row?.nextElementSibling.hidden) return;
      toggle(row);
      return () => row.isConnected && !row.nextElementSibling.hidden && toggle(row);
    },
    target: () => [tourRow(), tourRow()?.nextElementSibling],
    text: () =>
      `<p>Нажмите на операцию, и откроются причины оценки: признаки и баллы за каждый.</p><p>Здесь же аналитик отмечает операцию для проверки и пишет комментарий.</p>`,
  },
  {
    title: "Все признаки риска",
    before() {
      document.querySelector("[data-help]").click();
      return tourWindow("hd");
    },
    target: () => [$("hd")],
    text: () =>
      `<p>Кнопка «?» рядом с заголовком «Риски» открывает полный список признаков: сколько баллов даёт каждый и когда он срабатывает.</p>`,
  },
  {
    title: "Граф связей",
    side: true,
    before() {
      tourPath = { list: tourAccounts(), at: 0 };
      const [a] = tourPath.list;
      $("ac").value = a;
      $("st").value = "1";
      graphView();
      $("gm").textContent = "";
      tourLater(1500, () => tourSums(a));
    },
    target: () => [$("g")],
    text: () =>
      `<ul><li><b>Кружок</b>: счёт, крупный кружок: выбранный счёт</li><li><b>Стрелка</b>: перевод, направление сверху вниз</li><li><b>Красный цвет</b>: высокий риск</li>${ch.length ? "<li><b>Синие стрелки</b>: цепочка посредников</li>" : ""}</ul><p>Наведите на счёт, и появятся суммы. Одно нажатие откроет профиль счёта.</p>`,
  },
  {
    title: "Как пройти по следу денег",
    side: true,
    before() {
      const a = tourPath.list[0];
      tourPath.at = 0;
      if ($("ac").value !== a) {
        $("ac").value = a;
        graphView();
      }
      tourLater(900, tourNext);
    },
    target: () => [$("g")],
    text: () =>
      `<p><b>Нажмите на счёт дважды</b>, и граф перейдёт к нему. Так можно идти дальше, от счёта к счёту.</p><p id="tourNow" role="status">Открыт граф счёта ${esc(tourPath.list[0])}, шаг 1 из ${tourPath.list.length}.</p><p><button id="tourMore">Следующий счёт</button></p>${ch.length ? "<p>Весь путь по шагам показан ниже, в разделе «Цепочки посредников».</p>" : ""}`,
  },
  {
    title: "Ассистент",
    before() {
      openAssistant({ account: tourPath.list[0] || $("ac").value, op: null });
      tourLater(900, () => ask("куда ушли деньги"));
      return tourWindow("dg");
    },
    target: () => [$("dg")],
    text: () =>
      `<p>Кнопка «Спросить ассистента» есть у каждой операции и счёта. Выберите готовый вопрос или напишите свой: «с чего начать», «а если это зарплата».</p><p>Рядом кнопка «Скачать отчёт по счёту» в PDF или CSV. Решение всегда принимает аналитик.</p>`,
  },
];

// Общая рамка вокруг нужных элементов, в пределах экрана.
function tourTarget() {
  const r = TOUR[tourAt]
    .target()
    .filter(Boolean)
    .map((x) => x.getBoundingClientRect());
  if (!r.length) return null;
  const left = Math.min(...r.map((x) => x.left)),
    top = Math.min(...r.map((x) => x.top)),
    right = Math.max(...r.map((x) => x.right)),
    // Раскрытая операция может быть выше видимой части таблицы: рамка не выходит за неё.
    list = $("tb").parentElement.getBoundingClientRect(),
    bottom = Math.min(
      Math.max(...r.map((x) => x.bottom)),
      TOUR[tourAt].target()[0] === tourRow() ? list.bottom : Infinity,
    );
  return { left, top, right, bottom };
}
function tourScroll() {
  const r = tourTarget(),
    first = TOUR[tourAt].target()[0];
  if (!r || first.tagName === "DIALOG") return;
  const height = r.bottom - r.top,
    need = height + (TOUR[tourAt].side && innerWidth > 900 ? 0 : tourCard.offsetHeight + 28);
  const top = need + 40 < innerHeight ? (innerHeight - need) / 2 : 20;
  scrollBy({ top: r.top - top, ...smooth() });
}
// Рамка и подсказка следуют за элементом, даже если страница ещё прокручивается или размер окна изменился.
function tourFollow() {
  if (!tourSaved) return;
  requestAnimationFrame(tourFollow);
  const r = tourTarget();
  if (!r) return;
  const pad = 8,
    want = [
      Math.max(4, r.left - pad),
      Math.max(4, r.top - pad),
      Math.min(innerWidth - 4, r.right + pad),
      Math.min(innerHeight - 4, r.bottom + pad),
    ];
  tourRect = tourRect && !calm.matches ? tourRect.map((v, i) => v + (want[i] - v) * 0.22) : want;
  const [x, y, u, v] = tourRect;
  Object.assign(tourHole.style, {
    left: `${x}px`,
    top: `${y}px`,
    width: `${Math.max(0, u - x)}px`,
    height: `${Math.max(0, v - y)}px`,
  });
  // Место подсказки: под рамкой, над ней, сбоку, а если тесно, внизу экрана поверх края рамки.
  const w = tourCard.offsetWidth,
    h = tourCard.offsetHeight,
    gap = 12,
    keep = (value, max) => Math.max(gap, Math.min(value, max));
  let left = innerWidth > 900 ? gap : keep(x, innerWidth - w - gap),
    top = innerHeight - h - gap;
  if (TOUR[tourAt].side && innerWidth > 900) {
    left = keep(u - w - gap, innerWidth - w - gap);
    top = keep(v - h - gap, innerHeight - h - gap);
  } else if (v + gap + h + gap <= innerHeight) [left, top] = [keep(x, innerWidth - w - gap), v + gap];
  else if (y - gap - h >= gap) [left, top] = [keep(x, innerWidth - w - gap), y - gap - h];
  else if (u + gap + w + gap <= innerWidth) [left, top] = [u + gap, keep(y, innerHeight - h - gap)];
  tourCard.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

function tourShow(n) {
  tourUndo?.();
  tourUndo = null;
  tourRun++;
  tourTap.hidden = true;
  pinned = null;
  clearFocus();
  tourAt = n;
  const step = TOUR[n];
  tourUndo = step.before?.() || null;
  $("tourCount").textContent = `Шаг ${n + 1} из ${TOUR.length}`;
  $("tourTitle").textContent = step.title;
  $("tourText").innerHTML = step.text();
  $("tourBack").hidden = n === 0;
  $("tourGo").textContent = n === TOUR.length - 1 ? "Готово" : "Далее";
  if ($("tourMore")) $("tourMore").onclick = tourNext;
  // Окно методики или ассистента открылось позже, поэтому тур открываем заново, чтобы он был сверху.
  if (tourBox.open) tourBox.close();
  tourBox.showModal();
  $("tourGo").focus({ preventScroll: true });
  tourScroll();
}
function tourStart() {
  if (!tx.length) openDemo(); // показывать разделы можно только на данных
  tourSaved = {
    filter: ["lv", "sc", "so", "q"].map((id) => $(id).value),
    graph: ["ac", "st", "gs"].map((id) => $(id).value),
    chain: $("ch").value,
    message: $("gm").innerHTML,
    focus: [...hl].find((t) => !ch.some((c) => c.includes(t))),
    trail: [...trail],
    scroll: scrollY,
    list: $("tb").parentElement.scrollTop,
    changed: false,
    limit,
    open: [...$("tb").querySelectorAll('tr[aria-expanded="true"]')].map((r) => r.dataset.row),
  };
  // Тур начинается с полной таблицы. Если фильтров не было, таблицу не трогаем.
  if (tourSaved.filter.join() !== ",,score,") {
    tourSaved.changed = true;
    setFilter("");
    $("so").value = "score";
    $("q").value = "";
    risks();
  }
  tourRect = null;
  tourShow(0);
  tourFollow();
}
function tourEnd() {
  if (!tourSaved || tourBox.open) return; // тур переоткрыт для следующего шага
  const s = tourSaved;
  tourUndo?.();
  tourUndo = tourSaved = null;
  tourRun++;
  pinned = null;
  clearFocus();
  if (s.changed) {
    setFilter(s.filter[0], s.filter[1]);
    $("so").value = s.filter[2];
    $("q").value = s.filter[3];
    risks();
    limit = s.limit;
    table($("tb"), found.slice(0, limit));
    for (const id of s.open) toggle($("tb").querySelector(`tr[data-row="${CSS.escape(id)}"]`));
  }
  [$("ac").value, $("st").value, $("gs").value] = s.graph;
  $("ch").value = s.chain;
  graphView(s.focus);
  $("gm").innerHTML = s.message;
  trail = s.trail;
  $("tb").parentElement.scrollTop = s.list;
  $("tourOpen").focus({ preventScroll: true });
  scrollTo({ top: s.scroll, behavior: "instant" });
}
$("tourOpen").onclick = tourStart;
tourBox.addEventListener("close", tourEnd);
$("tourBack").onclick = () => tourShow(tourAt - 1);
$("tourGo").onclick = () => (tourAt < TOUR.length - 1 ? tourShow(tourAt + 1) : tourBox.close());
tourBox.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight" && tourAt < TOUR.length - 1) tourShow(tourAt + 1);
  if (e.key === "ArrowLeft" && tourAt > 0) tourShow(tourAt - 1);
});
