import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import regularUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url';
import boldUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url';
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

type Line = { text: string; x: number; font: PDFFont; size: number; color: string; height: number };
const pageHeight = 1684;
const scale = 0.5;

function colorValue(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return rgb((value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

async function loadFont(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Не удалось загрузить шрифт отчёта.');
  return response.arrayBuffer();
}

export async function createReportPdf(report: Report): Promise<Blob> {
  const [regular, bold] = await Promise.all([loadFont(regularUrl), loadFont(boldUrl)]);
  const pdf = await renderReportPdf(report, regular, bold);
  return new Blob([pdf], { type: 'application/pdf' });
}

export async function renderReportPdf(report: Report, regular: ArrayBuffer, bold: ArrayBuffer) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [normalFont, boldFont] = await Promise.all([
    pdf.embedFont(regular, { subset: true }),
    pdf.embedFont(bold, { subset: true }),
  ]);
  const supported = new Set(normalFont.getCharacterSet());
  let page: PDFPage = pdf.addPage([595, 842]);

  const margin = 62;
  const width = 1190 - 2 * margin;
  const bottom = pageHeight - 70;
  const top = 86;
  let y = top;

  function textLine(text: string, x: number, top: number, font: PDFFont, size: number, color: string) {
    page.drawText(text, {
      x: x * scale, y: (pageHeight - top - size) * scale,
      font, size: size * scale, color: colorValue(color),
    });
  }

  function writePageHeader() {
    textLine('Резюме под вакансию', margin, 34, normalFont, 18, muted);
    textLine('Стр. ' + pdf.getPageCount(), margin + width - 94, 34, normalFont, 18, muted);
    y = top;
  }

  function startPage() {
    page = pdf.addPage([595, 842]);
    writePageHeader();
  }

  function lines(value: string, x: number, size: number, color: string, bold = false): Line[] {
    const font = bold ? boldFont : normalFont;
    const measure = (text: string) => font.widthOfTextAtSize(text, size);
    const result: Line[] = [];
    const limit = width - x - 40;
    let text = '';
    function finish() {
      if (text) result.push({ text, x, font, size, color, height: size + 11 });
      text = '';
    }
    for (const rawWord of value.trim().split(/\s+/)) {
      const word = Array.from(rawWord, char => supported.has(char.codePointAt(0)!) ? char : '�').join('');
      if (measure(text + ' ' + word) > limit) finish();
      if (text) text += ' ';
      if (measure(word) <= limit) {
        text += word;
      } else {
        for (const character of word) {
          if (measure(text + character) > limit) finish();
          text += character;
        }
      }
    }
    finish();
    return result;
  }

  function frame(x: number, start: number, height: number) {
    page.drawRectangle({
      x: (margin + x) * scale, y: (pageHeight - start - height) * scale,
      width: (width - 2 * x) * scale, height: height * scale,
      borderColor: colorValue(border), borderWidth: 0.75,
    });
  }

  function draw(row: Line) {
    textLine(row.text, margin + row.x, y, row.font, row.size, row.color);
    y += row.height;
  }

  const heightOf = (rows: Line[]) => rows.reduce((sum, row) => sum + row.height, 0);

  writePageHeader();
  for (const row of lines(report.title, 0, 32, ink, true)) draw(row);
  y += 16;
  for (const [index, item] of report.requirements.entries()) {
    const heading = lines(item.requirement, 17, 25, ink, true);
    const advice = lines(item.advice, 55, 21, ink);
    const divider = { text: '', x: 0, font: normalFont, size: 0, color: border, height: 20 };
    const summary = [
      ...heading,
      ...lines(item.status, 24, 19, colors[item.status]),
      ...advice,
      divider,
    ];
    function evidence(detail: Pick<typeof item, 'quote' | 'explanation'>) {
      return [
        ...(detail.quote ? [
          ...lines('Из вашего резюме', 54, 19, green, true),
          ...lines('«' + detail.quote + '»', 78, 21, ink),
        ] : []),
        ...lines(detail.explanation, 32, 20, muted),
      ];
    }
    const inlineStatuses = new Map<Line, RequirementStatus>();
    function partHeading(part: NonNullable<typeof item.parts>[number]) {
      const title = lines(part.requirement, 32, 23, ink, true);
      if (title.length === 1 && boldFont.widthOfTextAtSize(title[0]!.text, 23) < width - 300) {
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
    if (bottom - y < required && (fullHeight <= capacity || y > top + 240)) startPage();
    let start = y;
    y += 16;
    function continueCard() {
      frame(0, start, y - start);
      startPage();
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
          textLine('↗', margin + 18, y, boldFont, 23, '#ce4629');
        }
        const status = inlineStatuses.get(row);
        if (status) {
          const statusX = margin + width - 33 - normalFont.widthOfTextAtSize(status, 18);
          textLine(status, statusX, y + 3, normalFont, 18, colors[status]);
        }
        if (row === divider) {
          const lineY = (pageHeight - y - 4) * scale;
          page.drawLine({
            start: { x: (margin + 16) * scale, y: lineY },
            end: { x: (margin + width - 16) * scale, y: lineY },
            color: colorValue(border), thickness: 0.75,
          });
          y += row.height;
        } else draw(row);
      }
      if (part) frame(14, partTop, y - partTop + 6);
      y += 16;
    }
    frame(0, start, y - start);
    y += 16;
  }
  const bytes = await pdf.save();
  return new Uint8Array(bytes);
}
