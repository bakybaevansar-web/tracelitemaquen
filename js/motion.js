// Движение интерфейса. Тем, кто отключил анимацию в системе, сразу показываем готовый результат.
const calm = matchMedia("(prefers-reduced-motion: reduce)");
// Числа в карточках плавно набегают до своего значения; в конце всегда стоит исходный текст.
function countUp(root) {
  if (calm.matches || document.hidden) return;
  for (const el of root.querySelectorAll("b.num")) {
    const text = el.textContent,
      end = Number(text.replace(/\D/g, ""));
    if (!end) continue;
    const tail = text.includes("₸") ? " ₸" : "",
      begin = performance.now();
    const step = (now) => {
      const k = Math.min(1, Math.max(0, (now - begin) / 700));
      el.textContent = k < 1 ? Math.round(end * (1 - (1 - k) ** 3)).toLocaleString("ru-RU") + tail : text;
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
