// Простой PDF без библиотек: страницы рисуются на canvas и вкладываются в файл как картинки.
// Так русский текст выглядит одинаково на любом устройстве. Поверх картинки лежит невидимый текст,
// поэтому в отчёте работают поиск и копирование номеров счетов.
const PDF_W = 794,
  PDF_H = 1123, // A4 при 96 точках на дюйм
  PDF_M = 48,
  PDF_SCALE = 2;
const INK = "#16202a",
  MUTED = "#5b6875",
  RULE = "#d5dce3",
  SOFT_BG = "#f3f6f9";

// Шрифт из одного пустого знака: невидимому тексту не нужны рисунки букв, только место.
const BLANK_FONT =
  "AAEAAAAIAIAAAwAAY21hcAAMAEYAAAEMAAAALGdseWYAAAAAAAABPAAAAAFoZWFkXxZA4AAAAIwAAAA2aGhlYQMiAS4AAADEAAAAJGhtdHgB9AAAAAABCAAAAARsb2NhAAAAAAAAATgAAAAEbWF4cAACAAIAAADoAAAAIHBvc3QAAwAAAAABQAAAACAAAQAAAAEAAJrUvGdfDzz1AAMD6AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAAgAAAAAAAAABAAADIP84AAAB9AAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAQABAAAAAQAAAAAAAAAAAAIAAAAAAAAAAAAAAAAAAAAAAfQAAAAAAAIAAAADAAAAFAADAAEAAAAUAAQAGAAAAAIAAgAAAAD//wAA//8AAQAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";
const hex16 = (text) =>
  Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, "0")).join("");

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
    this.marks = []; // надписи страницы для невидимого текста
    this.rect(0, 0, PDF_W, PDF_H, "#fff");
    this.y = PDF_M;
  }
  finishPage() {
    if (!this.canvas) return;
    const n = this.pages.length + 1;
    this.rect(PDF_M, PDF_H - 40, PDF_W - 2 * PDF_M, 1, RULE);
    this.write(this.footer, PDF_M, PDF_H - 32, { size: 10, color: MUTED });
    this.write(`Страница ${n}`, PDF_W - PDF_M, PDF_H - 32, { size: 10, color: MUTED, align: "right" });
    this.pages.push({ url: this.canvas.toDataURL("image/jpeg", 0.92), marks: this.marks });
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
    const w = this.c.measureText(text).width;
    if (w) this.marks.push({ text: String(text), x: align === "right" ? x - w : x, y, size, w });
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
    const bytes = (base64) => Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0)),
      stream = (id, dict, body) =>
        object(id, `<< ${dict} /Length ${body.length} >>\nstream\n`, body, "\nendstream");
    push("%PDF-1.4\n");
    const count = this.pages.length,
      first = 9, // номер первой страницы: до неё идут каталог и шрифт
      kids = this.pages.map((_, i) => `${first + i * 3} 0 R`).join(" ");
    object(1, "<< /Type /Catalog /Pages 2 0 R /Lang (ru) >>");
    object(2, `<< /Type /Pages /Count ${count} /Kids [${kids}] >>`);
    object(
      3,
      "<< /Type /Font /Subtype /Type0 /BaseFont /Blank /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 8 0 R >>",
    );
    object(
      4,
      "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Blank /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 500 /FontDescriptor 5 0 R /CIDToGIDMap 7 0 R >>",
    );
    object(
      5,
      "<< /Type /FontDescriptor /FontName /Blank /Flags 4 /FontBBox [0 -200 500 800] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 6 0 R >>",
    );
    const blank = bytes(BLANK_FONT);
    stream(6, `/Length1 ${blank.length}`, blank);
    // Все 65 536 кодов ведут к одному пустому знаку: 1024 повтора по 128 нулей.
    stream(
      7,
      "/Filter /RunLengthDecode",
      Uint8Array.from({ length: 2049 }, (_, i) => (i === 2048 ? 128 : i % 2 ? 0 : 129)),
    );
    stream(
      8,
      "",
      "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Blank def /CMapType 2 def\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n1 beginbfrange <0000> <FFFF> <0000> endbfrange\nendcmap CMapName currentdict /CMap defineresource pop end end",
    );
    const k = 595 / PDF_W;
    this.pages.forEach(({ url, marks }, i) => {
      const id = first + i * 3,
        jpg = bytes(url.split(",")[1]);
      const layer = marks.map(({ text, x, y, size: px, w }) => {
        const wide = (100 * w) / (text.length * px * 0.5); // растягиваем строку до ширины на картинке
        return `/F ${(px * k).toFixed(2)} Tf ${wide.toFixed(2)} Tz 1 0 0 1 ${(x * k).toFixed(2)} ${(842 - (y + px * 0.8) * k).toFixed(2)} Tm <${hex16(text)}> Tj`;
      });
      const draw = `q 595 0 0 842 0 0 cm /P Do Q\nBT 3 Tr\n${layer.join("\n")}\nET`;
      object(
        id,
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /P ${id + 1} 0 R >> /Font << /F 3 0 R >> >> /Contents ${id + 2} 0 R >>`,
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
