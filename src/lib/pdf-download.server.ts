const maxPdfBytes = 3_000_000;
const maxRequestBytes = maxPdfBytes + 4096;
const pdfHeader = [0x25, 0x50, 0x44, 0x46, 0x2d];

export async function downloadReportPdf(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  }
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return new Response(null, { status: 403 });
  }
  const contentType = request.headers.get('content-type');
  if (!contentType?.startsWith('multipart/form-data;')) {
    return new Response(null, { status: 415 });
  }

  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  const chunks: BlobPart[] = [];
  let received = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxRequestBytes) {
        void reader.cancel().catch(() => {});
        return new Response(null, { status: 413 });
      }
      chunks.push(new Uint8Array(value));
    }

    const form = await new Response(new Blob(chunks), {
      headers: { 'Content-Type': contentType },
    }).formData();
    const pdf = form.get('pdf');
    if (!pdf || typeof pdf === 'string' || pdf.type !== 'application/pdf') {
      return new Response(null, { status: 400 });
    }
    if (pdf.size > maxPdfBytes) return new Response(null, { status: 413 });

    const header = new Uint8Array(await pdf.slice(0, pdfHeader.length).arrayBuffer());
    if (!pdfHeader.every((byte, index) => header[index] === byte)) {
      return new Response(null, { status: 400 });
    }

    return new Response(pdf, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="resume-checker-report.pdf"',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response(null, { status: 400 });
  } finally {
    reader.releaseLock();
  }
}
