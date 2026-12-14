import type { Report, RequirementStatus } from './model';

const ink = '#192922';
const green = '#006451';
const muted = '#53645f';
const border = '#cedbd6';
const colors: Record<RequirementStatus, string> = {
  'Подтверждено': green,
  'Частично подтверждено': '#875100',
  'Не отражено': '#b13521',
};

type Line = { text: string; x: number; font: string; color: string; height: number };

export function createReportPdf(report: Report): Blob {
  const pdf = renderPdf(report, 0.85);
  return pdf.size > 3_000_000 ? renderPdf(report, 0.62) : pdf;
}

function renderPdf(report: Report, quality: number): Blob {
  const canvas = document.createElement('canvas');
  canvas.width = 1190;
  canvas.height = 1684;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  const ctx = context;
  const images: Uint8Array<ArrayBuffer>[] = [];
  const margin = 62;
  const width = canvas.width - 2 * margin;
  const bottom = canvas.height - 70;
  const top = 86;
  let y = top;

  function startPage() {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'top';
    ctx.font = '18px Arial, sans-serif';
    ctx.fillStyle = muted;
    ctx.fillText('Резюме под вакансию', margin, 34);
    ctx.fillText('Стр. ' + (images.length + 1), margin + width - 94, 34);
    y = top;
  }

  function savePage() {
    const data = atob(canvas.toDataURL('image/jpeg', quality).split(',')[1]);
    images.push(Uint8Array.from(data, char => char.charCodeAt(0)));
  }

  function lines(value: string, x: number, size: number, color: string, bold = false): Line[] {
    const font = (bold ? 'bold ' : '') + size + 'px Arial, sans-serif';
    ctx.font = font;
    const result: Line[] = [];
    const limit = width - x - 40;
    let text = '';
    function finish() {
      if (text) result.push({ text, x, font, color, height: size + 11 });
      text = '';
    }
    for (const word of value.trim().split(/\s+/)) {
      if (ctx.measureText(text + ' ' + word).width > limit) finish();
      if (text) text += ' ';
      if (ctx.measureText(word).width <= limit) {
        text += word;
      } else {
        for (const character of word) {
          if (ctx.measureText(text + character).width > limit) finish();
          text += character;
        }
      }
    }
    finish();
    return result;
  }

  function frame(x: number, start: number, height: number) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(margin + x, start, width - 2 * x, height, 10);
    ctx.stroke();
  }

  function draw(row: Line) {
    ctx.fillStyle = row.color;
    ctx.font = row.font;
    ctx.fillText(row.text, margin + row.x, y);
    y += row.height;
  }

  const heightOf = (rows: Line[]) => rows.reduce((sum, row) => sum + row.height, 0);
  function nextPage() {
    savePage();
    startPage();
  }

  startPage();
  for (const row of lines(report.title, 0, 32, ink, true)) draw(row);
  y += 16;
  for (const [index, item] of report.requirements.entries()) {
    const heading = lines(item.requirement, 17, 25, ink, true);
    const advice = lines(item.advice, 55, 21, ink);
    const divider = { text: '', x: 0, font: '', color: border, height: 20 };
    const summary = [
      ...heading,
      ...lines(item.status, 24, 19, colors[item.status]),
      ...advice,
      divider,
    ];
    function evidence(detail: Pick<typeof item, 'quote' | 'explanation'>) {
      return [
        ...(detail.quote ? [
          ...lines('❝  Из вашего резюме', 54, 19, green, true),
          ...lines('«' + detail.quote + '»', 78, 21, ink),
        ] : []),
        ...lines(detail.explanation, 32, 20, muted),
      ];
    }
    const inlineStatuses = new Map<Line, RequirementStatus>();
    function partHeading(part: NonNullable<typeof item.parts>[number]) {
      const title = lines(part.requirement, 32, 23, ink, true);
      if (title.length === 1 && ctx.measureText(title[0]!.text).width < width - 300) {
        inlineStatuses.set(title[0]!, part.status);
        return title;
      }
      return [...title, ...lines(part.status, 32, 18, colors[part.status])];
    }
    const blocks = [
      [...summary, ...evidence(item)],
      ...(item.parts ?? []).map(part => [
        ...partHeading(part),
        ...evidence(part),
      ]),
    ];
    const fullHeight = blocks.reduce((sum, rows) => sum + heightOf(rows) + 30, 26);
    const capacity = bottom - top;
    const firstBlock = Math.min(heightOf(blocks[0]!) + 40, capacity);
    const required = fullHeight <= capacity ? fullHeight : firstBlock;
    if (bottom - y < required && (fullHeight <= capacity || y > top + 240)) nextPage();
    let start = y;
    y += 16;
    function continueCard() {
      frame(0, start, y - start);
      nextPage();
      start = y;
      y += 16;
      draw(lines('Требование ' + (index + 1) + ' · продолжение', 17, 18, muted)[0]!);
    }
    for (const [part, rows] of blocks.entries()) {
      // Keep each subcard together whenever it fits on a fresh page.
      if (part && heightOf(rows) + 96 <= capacity && y + heightOf(rows) + 40 > bottom) continueCard();
      let partTop = y;
      if (part) y += 14;
      for (const [position, row] of rows.entries()) {
        if (y + row.height + 24 > bottom) {
          if (part && position > 0) frame(14, partTop, y - partTop + 4);
          y += 10;
          continueCard();
          partTop = y;
          if (part) y += 14;
        }
        if (row === advice[0]) {
          ctx.strokeStyle = '#ce4629';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(margin + 20, y + 19);
          ctx.lineTo(margin + 34, y + 5);
          ctx.lineTo(margin + 20, y + 5);
          ctx.moveTo(margin + 34, y + 5);
          ctx.lineTo(margin + 34, y + 19);
          ctx.stroke();
        }
        const status = inlineStatuses.get(row);
        if (status) {
          ctx.font = '18px Arial, sans-serif';
          ctx.fillStyle = colors[status];
          ctx.fillText(status, margin + width - 33 - ctx.measureText(status).width, y + 3);
        }
        if (row === divider) {
          ctx.fillStyle = border;
          ctx.fillRect(margin + 16, y + 4, width - 32, 2);
          y += row.height;
        } else draw(row);
      }
      if (part) frame(14, partTop, y - partTop + 6);
      y += 16;
    }
    frame(0, start, y - start);
    y += 16;
  }
  savePage();

  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const offsets = [0];
  let length = 0;
  function append(value: string | Uint8Array<ArrayBuffer>) {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    parts.push(bytes);
    length += bytes.byteLength;
  }
  function object(id: number, body: string, stream?: Uint8Array<ArrayBuffer>) {
    offsets[id] = length;
    append(`${id} 0 obj\n${body}\n`);
    if (stream) {
      append('stream\n');
      append(stream);
      append('\nendstream\n');
    }
    append('endobj\n');
  }

  append('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const pageRefs = images.map((_, index) => `${3 + index * 3} 0 R`).join(' ');
  object(2, `<< /Type /Pages /Count ${images.length} /Kids [${pageRefs}] >>`);
  const paint = encoder.encode('q 595 0 0 842 0 0 cm /PageImage Do Q');
  images.forEach((jpeg, index) => {
    const id = 3 + index * 3;
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /PageImage ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    object(id + 1, `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.byteLength} >>`, jpeg);
    object(id + 2, `<< /Length ${paint.byteLength} >>`, paint);
  });
  const xref = length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) append(`${String(offset).padStart(10, '0')} 00000 n \n`);
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
