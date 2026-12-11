import type { PdfPage } from "./pdf.js";

export interface PdfChunk {
  pageNumber: number;
  chunkIndex: number;
  content: string;
}

const TARGET_CHARS = 800 * 4;
const OVERLAP_CHARS = 120 * 4;
const MIN_BOUNDARY_POSITION = TARGET_CHARS / 2;

export function chunkPdfPages(pages: PdfPage[]): PdfChunk[] {
  const chunks: PdfChunk[] = [];

  for (const page of pages) {
    const text = page.text.replace(/\r\n?/g, "\n").trim();
    if (!text) {
      continue;
    }

    let start = 0;
    let chunkIndex = 0;

    while (start < text.length) {
      const maxEnd = Math.min(start + TARGET_CHARS, text.length);
      const end =
        maxEnd === text.length
          ? text.length
          : findSplitPoint(text, start, maxEnd);
      const content = text.slice(start, end).trim();

      if (content) {
        chunks.push({
          pageNumber: page.pageNumber,
          chunkIndex,
          content,
        });
        chunkIndex++;
      }

      if (end === text.length) {
        break;
      }

      const desiredStart = Math.max(start + 1, end - OVERLAP_CHARS);
      start = findOverlapStart(text, desiredStart, end);
    }
  }

  return chunks;
}

function findSplitPoint(text: string, start: number, maxEnd: number): number {
  const boundaries: RegExp[] = [
    /\n\s*\n/g,
    /[.!?](?:["')\]]*)\s+/g,
    /\s+/g,
  ];

  for (const boundary of boundaries) {
    let splitPoint = -1;
    boundary.lastIndex = start;

    let match = boundary.exec(text);
    while (match && match.index + match[0].length <= maxEnd) {
      const candidate = match.index + match[0].length;
      if (candidate - start >= MIN_BOUNDARY_POSITION) {
        splitPoint = candidate;
      }
      match = boundary.exec(text);
    }

    if (splitPoint !== -1) {
      return splitPoint;
    }
  }

  return maxEnd;
}

function findOverlapStart(text: string, desiredStart: number, end: number): number {
  const whitespace = /\s+/g;
  whitespace.lastIndex = desiredStart;

  const match = whitespace.exec(text);
  if (match && match.index < end) {
    return match.index + match[0].length;
  }

  return desiredStart;
}
