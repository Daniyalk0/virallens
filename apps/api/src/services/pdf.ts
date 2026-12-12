import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export interface PdfPage {
  pageNumber: number;
  text: string;
}

export async function extractPdfPages(buffer: Buffer): Promise<PdfPage[]> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("PDF buffer must not be empty");
  }

  const loadingTask = getDocument({ data: new Uint8Array(buffer) });

  try {
    let pdfDocument;
    try {
      pdfDocument = await loadingTask.promise;
    } catch (cause) {
      throw new Error("Invalid or corrupted PDF file.", { cause });
    }

    if (pdfDocument.numPages === 0) {
      throw new Error("PDF contains no pages.");
    }

    const pages: PdfPage[] = [];

    for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber++) {
      try {
        const page = await pdfDocument.getPage(pageNumber);
        const content = await page.getTextContent();
        const text = content.items
          .map((item) => {
            if (!("str" in item)) {
              return "";
            }

            return item.str + (item.hasEOL ? "\n" : " ");
          })
          .join("")
          .replace(/\u0000/g, "")
          .trim();

        pages.push({ pageNumber, text });
      } catch (cause) {
        throw new Error(`Failed to extract text from PDF page ${pageNumber}.`, {
          cause,
        });
      }
    }

    return pages;
  } finally {
    await loadingTask.destroy();
  }
}
