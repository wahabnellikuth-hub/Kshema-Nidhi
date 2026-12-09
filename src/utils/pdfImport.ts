import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { isValidIndianMobile, normalizeMobileNumber } from './formatters';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedMemberRow {
  tempId: string;
  serial_number: string;
  full_name: string;
  mobile_number: string;
  rawLine: string;
}

interface TextItemLike {
  str: string;
  transform: number[];
}

const HEADER_KEYWORDS = [
  'serial',
  'sl no',
  'sl.no',
  's.no',
  'member name',
  'full name',
  'mobile',
  'phone',
  'contact',
  'ക്രമ',
  'പേര്',
  'ഫോൺ',
];

export function parseMemberLines(lines: string[]): ParsedMemberRow[] {
  const rows: ParsedMemberRow[] = [];
  let autoCounter = 1;

  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line || line.length < 4) continue;

    const lower = line.toLowerCase();
    if (HEADER_KEYWORDS.some((kw) => lower.includes(kw)) && !/\d{10}/.test(line)) {
      continue;
    }

    // Match 10-digit Indian mobile numbers (with optional +91 / 91 / spaces / hyphens)
    const phoneMatch = line.match(/(?:\+?91[\s-]*)?([6-9]\d{4}[\s-]?\d{5})\b/);
    if (!phoneMatch) continue;

    const normalizedMobile = normalizeMobileNumber(phoneMatch[0]);
    if (!isValidIndianMobile(normalizedMobile)) continue;

    const beforePhone = line.slice(0, phoneMatch.index).trim();
    const afterPhone = line.slice((phoneMatch.index ?? 0) + phoneMatch[0].length).trim();

    let serial = '';
    let name = '';

    // Check if line starts with a serial number token (e.g. "1", "01", "12.", "M-05")
    const serialMatch = beforePhone.match(/^([A-Za-z]?-?\d{1,5}[A-Za-z]?)[.)\s:-]+(.+)$/u);
    if (serialMatch) {
      serial = serialMatch[1].trim();
      name = serialMatch[2].trim();
    } else if (beforePhone) {
      serial = String(autoCounter);
      name = beforePhone;
    } else if (afterPhone) {
      serial = String(autoCounter);
      name = afterPhone;
    }

    name = name.replace(/^[-–—|•\s]+|[-–—|•\s]+$/g, '').trim();
    if (!name) continue;

    rows.push({
      tempId: `pdf-${autoCounter}-${Math.random().toString(36).slice(2, 7)}`,
      serial_number: serial,
      full_name: name,
      mobile_number: normalizedMobile,
      rawLine: line,
    });
    autoCounter += 1;
  }

  return rows;
}

export async function extractMembersFromPdf(file: File): Promise<ParsedMemberRow[]> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const allLines: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    const lineBuckets: Array<{ y: number; items: Array<{ x: number; text: string }> }> = [];

    for (const rawItem of textContent.items) {
      const item = rawItem as TextItemLike;
      if (!item.str || !item.str.trim()) continue;
      const x = item.transform[4] ?? 0;
      const y = item.transform[5] ?? 0;

      let bucket = lineBuckets.find((b) => Math.abs(b.y - y) <= 4);
      if (!bucket) {
        bucket = { y, items: [] };
        lineBuckets.push(bucket);
      }
      bucket.items.push({ x, text: item.str });
    }

    // PDF y-coordinates increase upwards, so sort descending
    lineBuckets.sort((a, b) => b.y - a.y);

    for (const bucket of lineBuckets) {
      bucket.items.sort((a, b) => a.x - b.x);
      const joined = bucket.items.map((i) => i.text).join(' ').replace(/\s+/g, ' ').trim();
      if (joined) {
        allLines.push(joined);
      }
    }
  }

  return parseMemberLines(allLines);
}
