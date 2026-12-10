import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Generates a real multi-page PDF with repeated headers/footers, factual prose,
 * and a multi-column table so pdfjs-dist extraction, page boundary preservation,
 * header/footer stripping, and table chunking are tested end-to-end.
 */
export async function createMultiPageTestPdf(options: {
  pages: Array<{
    heading: string;
    bodyLines: string[];
    tableRows?: string[][];
  }>;
  repeatedHeader?: string;
  repeatedFooter?: string;
}): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  for (let pIdx = 0; pIdx < options.pages.length; pIdx++) {
    const spec = options.pages[pIdx];
    const page = pdfDoc.addPage([612, 792]);
    let y = 760;

    if (options.repeatedHeader) {
      page.drawText(options.repeatedHeader, {
        x: 50,
        y,
        size: 9,
        font,
        color: rgb(0.4, 0.4, 0.4),
      });
      y -= 28;
    }

    page.drawText(spec.heading, {
      x: 50,
      y,
      size: 14,
      font: boldFont,
      color: rgb(0, 0, 0),
    });
    y -= 22;

    for (const line of spec.bodyLines) {
      page.drawText(line, {
        x: 50,
        y,
        size: 11,
        font,
        color: rgb(0, 0, 0),
      });
      y -= 16;
    }

    if (spec.tableRows && spec.tableRows.length > 0) {
      y -= 12;
      for (let r = 0; r < spec.tableRows.length; r++) {
        const row = spec.tableRows[r];
        for (let c = 0; c < row.length; c++) {
          page.drawText(row[c], {
            x: 50 + c * 150,
            y,
            size: 10,
            font: r === 0 ? boldFont : font,
            color: rgb(0, 0, 0),
          });
        }
        y -= 16;
      }
    }

    if (options.repeatedFooter) {
      page.drawText(`${options.repeatedFooter} ${pIdx + 1}`, {
        x: 50,
        y: 32,
        size: 9,
        font,
        color: rgb(0.4, 0.4, 0.4),
      });
    }
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

/**
 * Generates a blank PDF with zero text (simulates an empty / scanned image-only PDF).
 */
export async function createEmptyTextPdf(): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.addPage([612, 792]);
  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

/**
 * Generates a minimal valid DOCX archive containing paragraphs and a table.
 */
export async function createSyntheticDocx(options: {
  title: string;
  paragraphs: string[];
  table?: string[][];
}): Promise<Buffer> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  const escapeXml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const paraXml = [
    `<w:p><w:r><w:t>${escapeXml(options.title)}</w:t></w:r></w:p>`,
    ...options.paragraphs.map(
      (p) => `<w:p><w:r><w:t>${escapeXml(p)}</w:t></w:r></w:p>`
    ),
  ].join('');

  const tableXml = options.table
    ? `<w:tbl>${options.table
        .map(
          (row) =>
            `<w:tr>${row
              .map(
                (cell) =>
                  `<w:tc><w:p><w:r><w:t>${escapeXml(cell)}</w:t></w:r></w:p></w:tc>`
              )
              .join('')}</w:tr>`
        )
        .join('')}</w:tbl>`
    : '';

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paraXml}
    ${tableXml}
  </w:body>
</w:document>`
  );

  return zip.generateAsync({ type: 'nodebuffer' });
}
