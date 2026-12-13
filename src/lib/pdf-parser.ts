import { NameMatcher, type MatchCandidate } from "./name-matcher";
import type { RegionId, RegionPreset } from "./types";

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
}

export interface ParsedAttendanceEntry {
  rawName: string;
  dateStr: string; // e.g. "02-Dec-2026"
  dateIso: string; // e.g. "2026-12-02"
  time24: string; // e.g. "07:29"
  rawDateTime: string;
  page: number;
}

export interface PdfExtractionResult {
  fileName: string;
  totalPages: number;
  detectedFormTitle: string | null;
  detectedRegion: RegionId | null;
  printTimestamp: string | null;
  entries: ParsedAttendanceEntry[];
  dates: Array<{ dateStr: string; dateIso: string; count: number }>;
}

export interface RecapRow {
  index: number;
  name: string;
  masuk: string;
  pulang: string;
  allTimes: string[];
  status: "ok" | "single_scan" | "empty" | "short_span";
  matchedVia: ("exact" | "alias" | "normalized") | null;
}

export interface UnmatchedGroup {
  rawName: string;
  times: string[];
  masuk: string;
  pulang: string;
  suggestions: MatchCandidate[];
}

export interface DailyRecap {
  dateStr: string;
  dateIso: string;
  rows: RecapRow[];
  unmatched: UnmatchedGroup[];
  stats: {
    totalMaster: number;
    presentBoth: number;
    singleScan: number;
    empty: number;
    unmatchedCount: number;
  };
}

const MONTHS: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

const DATE_TIME_REGEX =
  /(\d{1,2}-[A-Za-z]{3}-\d{4})\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)/i;

const DATE_ONLY_REGEX = /^\d{1,2}-[A-Za-z]{3}-\d{4}$/;
const TIME_ONLY_REGEX = /^\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?$/i;

export function parseDateTimeParts(
  dateStr: string,
  timeStr: string
): { dateStr: string; dateIso: string; time24: string } | null {
  const dm = dateStr.trim().match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (!dm) return null;
  const day = dm[1].padStart(2, "0");
  const monKey = dm[2].toLowerCase();
  const monthNum = MONTHS[monKey];
  if (!monthNum) return null;
  const monTitle = dm[2].charAt(0).toUpperCase() + dm[2].slice(1).toLowerCase();
  const year = dm[3];

  const tm = timeStr
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AP]M))?$/i);
  if (!tm) return null;

  let hour = parseInt(tm[1], 10);
  const minute = parseInt(tm[2], 10);
  const ampm = tm[4]?.toUpperCase();

  if (ampm === "AM") {
    if (hour === 12) hour = 0;
  } else if (ampm === "PM") {
    if (hour < 12) hour += 12;
  }

  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  return {
    dateStr: `${day}-${monTitle}-${year}`,
    dateIso: `${year}-${monthNum}-${day}`,
    time24: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

function detectRegionFromText(text: string): RegionId | null {
  const upper = text.toUpperCase();
  if (upper.includes("GROBOGAN")) return "grobogan";
  if (upper.includes("JATENG")) return "jateng";
  return null;
}

/**
 * Parses Zoho Forms attendance PDF pages using coordinate-anchored table extraction.
 * Works identically for both KPU Jateng (12h AM/PM) and KPU Grobogan (24h HH:MM:SS).
 */
export function parseZohoPdfPages(
  pagesItems: PdfTextItem[][],
  fileName: string
): PdfExtractionResult {
  let col1MaxX = 175;
  let col2MinX = 170;
  let col2MaxX = 310;
  let detectedFormTitle: string | null = null;
  let detectedRegion: RegionId | null = null;
  let printTimestamp: string | null = null;

  const entries: ParsedAttendanceEntry[] = [];

  for (let pIdx = 0; pIdx < pagesItems.length; pIdx++) {
    const rawItems = pagesItems[pIdx].filter((it) => it.str && it.str.trim().length > 0);
    if (rawItems.length === 0) continue;

    // Find table header row ("Nama" + "Added Time" / "Date-Time") first so page size/orientation is dynamic
    let headerY = Number.POSITIVE_INFINITY;
    const namaHeader = rawItems.find(
      (it) => it.str.trim().toLowerCase() === "nama" && it.x < 180
    );
    if (namaHeader) {
      const sameRowHeaders = rawItems.filter(
        (it) => Math.abs(it.y - namaHeader.y) <= 6
      );
      const timeHeader = sameRowHeaders.find((it) =>
        /^(added time|date-time|date time)$/i.test(it.str.trim())
      );
      if (timeHeader) {
        headerY = namaHeader.y;
        col1MaxX = Math.max(namaHeader.x + 20, timeHeader.x - 10);
        col2MinX = timeHeader.x - 15;
        const nextColHeader = sameRowHeaders
          .filter((it) => it.x > timeHeader.x + 25)
          .sort((a, b) => a.x - b.x)[0];
        if (nextColHeader) {
          col2MaxX = nextColHeader.x - 10;
        }
      }
    }

    const maxPageY = rawItems.reduce((acc, it) => Math.max(acc, it.y), 0);
    const isBrowserPrintMargin = (it: PdfTextItem) =>
      it.y >= maxPageY - 12 &&
      (/zoho forms/i.test(it.str) ||
        /^https?:\/\//i.test(it.str.trim()) ||
        /\d{1,2}\/\d{1,2}\/\d{2,4},\s*\d{1,2}:\d{2}/i.test(it.str));

    // Grab print timestamp near top margin
    if (!printTimestamp) {
      const printItem = rawItems.find(
        (it) =>
          it.y >= maxPageY - 25 &&
          it.x < 280 &&
          /\d{1,2}\/\d{1,2}\/\d{2,4}/.test(it.str)
      );
      if (printItem) printTimestamp = printItem.str.trim();
    }

    // Inspect top metadata on page 1 (items above table header, excluding browser print margin)
    if (pIdx === 0) {
      const topBoundary = Number.isFinite(headerY) ? headerY + 4 : maxPageY - 100;
      const topText = rawItems
        .filter((it) => it.y > topBoundary && !isBrowserPrintMargin(it))
        .map((it) => it.str.trim())
        .join(" ");
      detectedRegion = detectRegionFromText(topText);
      const formMatch = topText.match(/Form:\s*(ABSEN[^\n]*?)(?:\s+Nama|$)/i);
      if (formMatch) {
        detectedFormTitle = formMatch[1].trim();
      } else if (topText.includes("LAPORAN ABSEN GROBOGAN")) {
        detectedFormTitle = "ABSENSI KPU GROBOGAN";
      } else if (topText.includes("LAPORAN ABSEN")) {
        detectedFormTitle = "ABSEN KPU JATENG";
      }
    }

    // Filter items strictly inside the table body on this page
    const bodyItems = rawItems.filter(
      (it) =>
        (Number.isFinite(headerY) ? it.y < headerY - 6 : true) &&
        !isBrowserPrintMargin(it)
    );

    // Collect timestamp anchors in column 2
    const col2Items = bodyItems
      .filter((it) => it.x >= col2MinX && it.x <= col2MaxX)
      .sort((a, b) => b.y - a.y || a.x - b.x);

    interface Anchor {
      y: number;
      dateStr: string;
      dateIso: string;
      time24: string;
      rawDateTime: string;
    }

    const anchors: Anchor[] = [];
    for (let i = 0; i < col2Items.length; i++) {
      const item = col2Items[i];
      const text = item.str.trim();
      const m = text.match(DATE_TIME_REGEX);
      if (m) {
        const parsed = parseDateTimeParts(m[1], m[2]);
        if (parsed) {
          anchors.push({
            y: item.y,
            ...parsed,
            rawDateTime: text,
          });
        }
      } else if (DATE_ONLY_REGEX.test(text) && i + 1 < col2Items.length) {
        const nextText = col2Items[i + 1].str.trim();
        if (
          TIME_ONLY_REGEX.test(nextText) &&
          item.y - col2Items[i + 1].y <= 18
        ) {
          const parsed = parseDateTimeParts(text, nextText);
          if (parsed) {
            anchors.push({
              y: item.y,
              ...parsed,
              rawDateTime: `${text} ${nextText}`,
            });
            i++;
          }
        }
      }
    }

    anchors.sort((a, b) => b.y - a.y);

    const col1Items = bodyItems
      .filter((it) => it.x < col1MaxX)
      .sort((a, b) => b.y - a.y || a.x - b.x);

    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors[i];
      const nextAnchor = anchors[i + 1];
      const topLimitY = anchor.y + 4.5;
      const bottomLimitY = nextAnchor ? nextAnchor.y + 4.5 : -Infinity;

      const nameParts = col1Items
        .filter((it) => it.y <= topLimitY && it.y > bottomLimitY)
        .map((it) => it.str.trim())
        .filter(Boolean);

      const rawName = nameParts.join(" ").replace(/\s+/g, " ").trim();
      if (!rawName) continue;

      entries.push({
        rawName,
        dateStr: anchor.dateStr,
        dateIso: anchor.dateIso,
        time24: anchor.time24,
        rawDateTime: anchor.rawDateTime,
        page: pIdx + 1,
      });
    }
  }

  // Fallback region detection using entry count / timestamp style if header text wasn't explicit
  if (!detectedRegion && entries.length > 0) {
    const hasAmPm = entries.some((e) => /[AP]M/i.test(e.rawDateTime));
    detectedRegion = hasAmPm ? "jateng" : "grobogan";
  }

  const dateCountMap = new Map<string, { dateStr: string; dateIso: string; count: number }>();
  for (const e of entries) {
    const existing = dateCountMap.get(e.dateStr);
    if (existing) {
      existing.count++;
    } else {
      dateCountMap.set(e.dateStr, {
        dateStr: e.dateStr,
        dateIso: e.dateIso,
        count: 1,
      });
    }
  }

  const dates = Array.from(dateCountMap.values()).sort((a, b) =>
    a.dateIso.localeCompare(b.dateIso)
  );

  return {
    fileName,
    totalPages: pagesItems.length,
    detectedFormTitle,
    detectedRegion,
    printTimestamp,
    entries,
    dates,
  };
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function buildDailyRecap(
  extraction: PdfExtractionResult,
  dateStr: string,
  preset: RegionPreset
): DailyRecap {
  const matcher = new NameMatcher(preset.masterOrder, preset.aliases);
  const grouped = new Map<
    string,
    { times: string[]; via: "exact" | "alias" | "normalized" }
  >();
  const unmatchedMap = new Map<
    string,
    { rawName: string; times: string[]; suggestions: MatchCandidate[] }
  >();

  const dayEntries = extraction.entries.filter((e) => e.dateStr === dateStr);
  const dateIso = dayEntries[0]?.dateIso ?? "";

  for (const entry of dayEntries) {
    const res = matcher.match(entry.rawName);
    if (res.matchedName) {
      const bucket = grouped.get(res.matchedName);
      if (bucket) {
        bucket.times.push(entry.time24);
      } else {
        grouped.set(res.matchedName, {
          times: [entry.time24],
          via: res.method === "unmatched" ? "normalized" : res.method,
        });
      }
    } else {
      const key = res.rawCleaned.toUpperCase();
      const bucket = unmatchedMap.get(key);
      if (bucket) {
        bucket.times.push(entry.time24);
      } else {
        unmatchedMap.set(key, {
          rawName: res.rawCleaned,
          times: [entry.time24],
          suggestions: res.suggestions,
        });
      }
    }
  }

  let presentBoth = 0;
  let singleScan = 0;
  let empty = 0;

  const rows: RecapRow[] = preset.masterOrder.map((name, idx) => {
    const bucket = grouped.get(name);
    if (!bucket || bucket.times.length === 0) {
      empty++;
      return {
        index: idx + 1,
        name,
        masuk: "",
        pulang: "",
        allTimes: [],
        status: "empty",
        matchedVia: null,
      };
    }

    const times = [...bucket.times].sort();
    if (times.length === 1) {
      singleScan++;
      return {
        index: idx + 1,
        name,
        masuk: times[0],
        pulang: "",
        allTimes: times,
        status: "single_scan",
        matchedVia: bucket.via,
      };
    }

    const masuk = times[0];
    const pulang = times[times.length - 1];
    const span = toMinutes(pulang) - toMinutes(masuk);
    const isShortSpan = span < 30;
    presentBoth++;

    return {
      index: idx + 1,
      name,
      masuk,
      pulang,
      allTimes: times,
      status: isShortSpan ? "short_span" : "ok",
      matchedVia: bucket.via,
    };
  });

  const unmatched: UnmatchedGroup[] = Array.from(unmatchedMap.values())
    .map((u) => {
      const ts = [...u.times].sort();
      return {
        rawName: u.rawName,
        times: ts,
        masuk: ts[0] ?? "",
        pulang: ts.length > 1 ? ts[ts.length - 1] : "",
        suggestions: u.suggestions,
      };
    })
    .sort((a, b) => a.rawName.localeCompare(b.rawName));

  return {
    dateStr,
    dateIso,
    rows,
    unmatched,
    stats: {
      totalMaster: preset.masterOrder.length,
      presentBoth,
      singleScan,
      empty,
      unmatchedCount: unmatched.length,
    },
  };
}

/**
 * Browser-side PDF loader using pdfjs-dist with local worker (/pdf.worker.min.mjs).
 */
export async function extractPdfInBrowser(file: File): Promise<PdfExtractionResult> {
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined") {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }

  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
  }).promise;

  const pagesItems: PdfTextItem[][] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items: PdfTextItem[] = [];
    for (const raw of content.items) {
      if ("str" in raw && "transform" in raw) {
        items.push({
          str: raw.str,
          x: raw.transform[4],
          y: raw.transform[5],
        });
      }
    }
    pagesItems.push(items);
  }

  return parseZohoPdfPages(pagesItems, file.name);
}
