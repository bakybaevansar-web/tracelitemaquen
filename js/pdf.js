// Простой PDF без библиотек: страницы рисуются на canvas и вкладываются в файл как картинки.
// Так русский текст выглядит одинаково на любом устройстве и не нужно подключать шрифты.
const PDF_W = 794,
  PDF_H = 1123, // A4 при 96 точках на дюйм
  PDF_M = 48,
  PDF_SCALE = 2;
const INK = "#16202a",
  MUTED = "#5b6875",
  RULE = "#d5dce3",
  SOFT_BG = "#f3f6f9";

class PdfDoc {
  constructor(footer) {
    this.footer = footer;
    this.pages = [];
    this.newPage();
  }
  newPage() {
    this.finishPage();
    this.canvas = document.createElement("canvas");
    this.canvas.width = PDF_W * PDF_SCALE;
    this.canvas.height = PDF_H * PDF_SCALE;
    this.c = this.canvas.getContext("2d");
    this.c.scale(PDF_SCALE, PDF_SCALE);
    this.c.textBaseline = "top";
    this.rect(0, 0, PDF_W, PDF_H, "#fff");
    this.y = PDF_M;
  }
  finishPage() {
    if (!this.canvas) return;
    const n = this.pages.length + 1;
    this.rect(PDF_M, PDF_H - 40, PDF_W - 2 * PDF_M, 1, RULE);
    this.write(this.footer, PDF_M, PDF_H - 32, { size: 10, color: MUTED });
    this.write(`Страница ${n}`, PDF_W - PDF_M, PDF_H - 32, { size: 10, color: MUTED, align: "right" });
    this.pages.push(this.canvas.toDataURL("image/jpeg", 0.92));
    this.canvas = null;
  }
  // Начинает новую страницу, если блок высотой h не помещается.
  need(h) {
    if (this.y + h <= PDF_H - 56) return false;
    this.newPage();
    return true;
  }
  rect(x, y, w, h, color) {
    this.c.fillStyle = color;
    this.c.fillRect(x, y, w, h);
  }
  font(size, bold) {
    this.c.font = `${bold ? 700 : 400} ${size}px "PT Sans", system-ui, sans-serif`;
  }
  write(text, x, y, { size = 12, bold = false, color = INK, align = "left" } = {}) {
    this.font(size, bold);
    this.c.fillStyle = color;
    this.c.textAlign = align;
    this.c.fillText(text, x, y);
  }
  // Разбивает текст на строки по ширине; слишком длинное слово режется по буквам.
  lines(text, width, size = 12, bold = false) {
    this.font(size, bold);
    const out = [];
    let line = "";
    for (let word of String(text).split(/\s+/)) {
      const next = line ? line + " " + word : word;
      if (this.c.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      while (this.c.measureText(word).width > width) {
        let n = word.length - 1;
        while (n > 1 && this.c.measureText(word.slice(0, n)).width > width) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    if (line) out.push(line);
    return out;
  }
  text(text, { size = 12, bold, color, x = PDF_M, width = PDF_W - PDF_M - x, gap = 6 } = {}) {
    for (const line of this.lines(text, width, size, bold)) {
      this.need(size * 1.45);
      this.write(line, x, this.y, { size, bold, color });
      this.y += size * 1.45;
    }
    this.y += gap;
  }
  heading(text, keep = 60) {
    this.need(40 + keep);
    this.y += 12;
    this.write(text, PDF_M, this.y, { size: 17, bold: true });
    this.y += 26;
    this.rect(PDF_M, this.y - 3, PDF_W - 2 * PDF_M, 1, RULE);
    this.y += 7;
  }
  // columns: [{ title, width, align }]; ячейка: строка или { text, color, bold }.
  table(columns, rows) {
    const size = 10.5,
      lh = 15,
      total = PDF_W - 2 * PDF_M;
    const row = (cells, header) => {
      const parts = cells.map((cell, i) => {
        const v = typeof cell === "object" ? cell : { text: cell };
        const bold = header || v.bold;
        return { ...v, bold, lines: this.lines(v.text ?? "", columns[i].width - 10, size, bold) };
      });
      const h = Math.max(1, ...parts.map((p) => p.lines.length)) * lh + 8;
      if (this.need(h) && !header) head();
      if (header) this.rect(PDF_M, this.y, total, h, SOFT_BG);
      let x = PDF_M;
      parts.forEach((p, i) => {
        const { width, align = "left" } = columns[i];
        p.lines.forEach((line, k) =>
          this.write(line, align === "right" ? x + width - 5 : x + 5, this.y + 5 + k * lh, {
            size,
            bold: p.bold,
            color: p.color,
            align,
          }),
        );
        x += width;
      });
      this.y += h;
      this.rect(PDF_M, this.y - 1, total, 1, RULE);
    };
    const head = () =>
      row(
        columns.map((c) => c.title),
        true,
      );
    head();
    rows.forEach((r) => row(r, false));
    this.y += 10;
  }
  // Собирает файл PDF: каждая страница это одна картинка JPEG на лист A4.
  blob() {
    this.finishPage();
    const enc = new TextEncoder(),
      chunks = [],
      offsets = [];
    let size = 0;
    const push = (v) => {
      const b = typeof v === "string" ? enc.encode(v) : v;
      chunks.push(b);
      size += b.length;
    };
    const object = (id, ...body) => {
      offsets[id] = size;
      push(`${id} 0 obj\n`);
      body.forEach(push);
      push("\nendobj\n");
    };
    push("%PDF-1.4\n");
    const count = this.pages.length,
      kids = this.pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(2, `<< /Type /Pages /Count ${count} /Kids [${kids}] >>`);
    this.pages.forEach((url, i) => {
      const id = 3 + i * 3,
        jpg = Uint8Array.from(atob(url.split(",")[1]), (ch) => ch.charCodeAt(0)),
        draw = "q 595 0 0 842 0 0 cm /P Do Q";
      object(
        id,
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /P ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`,
      );
      object(
        id + 1,
        `<< /Type /XObject /Subtype /Image /Width ${PDF_W * PDF_SCALE} /Height ${PDF_H * PDF_SCALE} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`,
        jpg,
        "\nendstream",
      );
      object(id + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    });
    const start = size,
      n = offsets.length;
    push(`xref\n0 ${n}\n0000000000 65535 f \n`);
    for (let i = 1; i < n; i++) push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
    push(`trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    return new Blob(chunks, { type: "application/pdf" });
  }
}
