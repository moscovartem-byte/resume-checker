export function createReportPdf(text: string): Blob {
  const canvas = document.createElement('canvas');
  canvas.width = 1190;
  canvas.height = 1684;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const margin = 84;
  const lineHeight = 37;
  const maxWidth = canvas.width - 2 * margin;
  const images: Uint8Array<ArrayBuffer>[] = [];
  let y = margin;

  function clearPage() {
    ctx!.fillStyle = '#fff';
    ctx!.fillRect(0, 0, canvas.width, canvas.height);
    ctx!.fillStyle = '#172529';
    ctx!.font = '26px Arial, sans-serif';
    ctx!.textBaseline = 'top';
    y = margin;
  }

  function savePage() {
    const encoded = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
    if (!encoded) throw new Error('Не удалось создать страницу PDF.');
    const data = atob(encoded);
    images.push(Uint8Array.from(data, char => char.charCodeAt(0)));
  }

  function drawLine(line: string) {
    if (y + lineHeight > canvas.height - margin) {
      savePage();
      clearPage();
    }
    ctx!.fillText(line, margin, y);
    y += lineHeight;
  }

  clearPage();
  for (const paragraph of text.trimEnd().split('\n')) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/u)) {
      const joined = line ? line + ' ' + word : word;
      if (ctx.measureText(joined).width <= maxWidth) {
        line = joined;
        continue;
      }
      if (line) drawLine(line);
      line = '';
      for (const character of word) {
        if (ctx.measureText(line + character).width > maxWidth) {
          drawLine(line);
          line = '';
        }
        line += character;
      }
    }
    drawLine(line);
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
