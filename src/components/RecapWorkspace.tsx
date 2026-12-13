"use client";

import Image from "next/image";
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  UploadCloud,
  FileText,
  Sparkles,
  Settings2,
  Users,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowLeftRight,
  Search,
  PlusCircle,
  Loader2,
  Trash2,
  Lock,
} from "lucide-react";
import type { RegionId, RegionPreset } from "@/lib/types";
import {
  buildDailyRecap,
  extractPdfInBrowser,
  parseDateTimeParts,
  type DailyRecap,
  type PdfExtractionResult,
  type RecapRow,
} from "@/lib/pdf-parser";
import { exportRecapsToExcel } from "@/lib/excel-export";
import {
  matchUnmatchedNamesWithGemini,
  ocrScannedPdfWithGemini,
  type AiMatchSuggestion,
} from "@/lib/gemini-assist";
import { CopyBlocksPanel } from "./CopyBlocksPanel";
import { MasterManagerModal } from "./MasterManagerModal";
import { AiSettingsModal } from "./AiSettingsModal";

const STORAGE_PRESETS_KEY = "rekap_absen_kpu_presets_v1";
const STORAGE_AI_KEY = "rekap_absen_kpu_ai_v1";
const STORAGE_EVENT = "rekap_absen_storage_update";

function subscribeStorage(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(STORAGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(STORAGE_EVENT, callback);
  };
}

function readLocalStorageRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

type RowFilter = "all" | "anomaly" | "empty";

interface RecapWorkspaceProps {
  defaultPresets: Record<RegionId, RegionPreset>;
  onLogout?: () => void;
}

export function RecapWorkspace({ defaultPresets, onLogout }: RecapWorkspaceProps) {
  const presetsRaw = useSyncExternalStore(
    subscribeStorage,
    () => readLocalStorageRaw(STORAGE_PRESETS_KEY),
    () => null
  );
  const aiRaw = useSyncExternalStore(
    subscribeStorage,
    () => readLocalStorageRaw(STORAGE_AI_KEY),
    () => null
  );

  const presets: Record<RegionId, RegionPreset> = useMemo(() => {
    if (!presetsRaw) return defaultPresets;
    try {
      return { ...defaultPresets, ...JSON.parse(presetsRaw) };
    } catch {
      return defaultPresets;
    }
  }, [presetsRaw, defaultPresets]);

  const { aiApiKey, aiModel } = useMemo(() => {
    if (!aiRaw) return { aiApiKey: "", aiModel: "gemini-3.8-flash" };
    try {
      const parsed = JSON.parse(aiRaw);
      return {
        aiApiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
        aiModel:
          typeof parsed.model === "string" ? parsed.model : "gemini-3.8-flash",
      };
    } catch {
      return { aiApiKey: "", aiModel: "gemini-3.8-flash" };
    }
  }, [aiRaw]);

  const [activeRegion, setActiveRegion] = useState<RegionId>("jateng");
  const [extraction, setExtraction] = useState<PdfExtractionResult | null>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [rowOverrides, setRowOverrides] = useState<
    Record<string, { masuk: string; pulang: string }>
  >({});

  const [searchQuery, setSearchQuery] = useState("");
  const [rowFilter, setRowFilter] = useState<RowFilter>("all");

  const [showMasterModal, setShowMasterModal] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<
    Record<string, AiMatchSuggestion>
  >({});
  const [ocrProgress, setOcrProgress] = useState<string | null>(null);
  const [aliasSelections, setAliasSelections] = useState<Record<string, string>>(
    {}
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  const savePresets = useCallback((next: Record<RegionId, RegionPreset>) => {
    try {
      localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(STORAGE_EVENT));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const saveAiConfig = useCallback((key: string, model: string) => {
    try {
      localStorage.setItem(STORAGE_AI_KEY, JSON.stringify({ apiKey: key, model }));
      window.dispatchEvent(new Event(STORAGE_EVENT));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const activePreset = presets[activeRegion];

  const handleFile = useCallback(async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setParseError("Mohon pilih file PDF hasil export Zoho Forms (.pdf).");
      return;
    }
    setIsParsing(true);
    setParseError(null);
    setAiSuggestions({});
    setRowOverrides({});
    setLastFile(file);

    try {
      const res = await extractPdfInBrowser(file);
      setExtraction(res);
      if (res.detectedRegion) {
        setActiveRegion(res.detectedRegion);
      }
      if (res.dates.length > 0) {
        setSelectedDate(res.dates[res.dates.length - 1].dateStr);
      } else {
        setSelectedDate("");
      }
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Gagal membaca PDF: ${err.message}`
          : "Terjadi kesalahan saat membaca file PDF."
      );
    } finally {
      setIsParsing(false);
    }
  }, []);

  const handleRunOcr = async () => {
    if (!lastFile) return;
    if (!aiApiKey.trim()) {
      setShowAiModal(true);
      return;
    }
    setAiLoading(true);
    setParseError(null);
    setOcrProgress("Menyiapkan halaman PDF...");
    try {
      const rawRows = await ocrScannedPdfWithGemini({
        apiKey: aiApiKey,
        model: aiModel,
        file: lastFile,
        onProgress: (p, total) =>
          setOcrProgress(`Membaca halaman ${p} dari ${total} dengan Gemini AI...`),
      });

      const entries = rawRows
        .map((r) => {
          const parsed = parseDateTimeParts(r.dateStr, r.time24);
          if (!parsed) return null;
          return {
            rawName: r.rawName,
            dateStr: parsed.dateStr,
            dateIso: parsed.dateIso,
            time24: parsed.time24,
            rawDateTime: `${r.dateStr} ${r.time24}`,
            page: 1,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const dateMap = new Map<
        string,
        { dateStr: string; dateIso: string; count: number }
      >();
      for (const e of entries) {
        const cur = dateMap.get(e.dateStr);
        if (cur) cur.count++;
        else
          dateMap.set(e.dateStr, {
            dateStr: e.dateStr,
            dateIso: e.dateIso,
            count: 1,
          });
      }
      const dates = Array.from(dateMap.values()).sort((a, b) =>
        a.dateIso.localeCompare(b.dateIso)
      );

      setExtraction((prev) => ({
        fileName: lastFile.name,
        totalPages: prev?.totalPages ?? 1,
        detectedFormTitle: prev?.detectedFormTitle ?? "PDF Scan (AI OCR)",
        detectedRegion: prev?.detectedRegion ?? activeRegion,
        printTimestamp: prev?.printTimestamp ?? null,
        entries,
        dates,
      }));
      if (dates.length > 0) {
        setSelectedDate(dates[dates.length - 1].dateStr);
      }
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Gagal menjalankan AI OCR."
      );
    } finally {
      setAiLoading(false);
      setOcrProgress(null);
    }
  };

  const baseRecap: DailyRecap | null = useMemo(() => {
    if (!extraction || !selectedDate) return null;
    return buildDailyRecap(extraction, selectedDate, activePreset);
  }, [extraction, selectedDate, activePreset]);

  const effectiveRecap: DailyRecap | null = useMemo(() => {
    if (!baseRecap) return null;
    const rows: RecapRow[] = baseRecap.rows.map((r) => {
      const key = `${activeRegion}:${selectedDate}:${r.index}`;
      const ov = rowOverrides[key];
      if (!ov) return r;
      const hasMasuk = ov.masuk.trim() !== "";
      const hasPulang = ov.pulang.trim() !== "";
      const status: RecapRow["status"] =
        !hasMasuk && !hasPulang
          ? "empty"
          : hasMasuk && hasPulang
          ? "ok"
          : "single_scan";
      return {
        ...r,
        masuk: ov.masuk,
        pulang: ov.pulang,
        status,
      };
    });

    return {
      ...baseRecap,
      rows,
    };
  }, [baseRecap, rowOverrides, activeRegion, selectedDate]);

  const filteredRows = useMemo(() => {
    if (!effectiveRecap) return [];
    const q = searchQuery.trim().toLowerCase();
    return effectiveRecap.rows.filter((r) => {
      if (q && !r.name.toLowerCase().includes(q)) return false;
      if (rowFilter === "anomaly") {
        return r.status === "single_scan" || r.status === "short_span";
      }
      if (rowFilter === "empty") {
        return r.status === "empty";
      }
      return true;
    });
  }, [effectiveRecap, searchQuery, rowFilter]);

  const handleSwapRow = (row: RecapRow) => {
    const key = `${activeRegion}:${selectedDate}:${row.index}`;
    setRowOverrides((prev) => ({
      ...prev,
      [key]: { masuk: row.pulang, pulang: row.masuk },
    }));
  };

  const handleEditCell = (
    row: RecapRow,
    field: "masuk" | "pulang",
    value: string
  ) => {
    const key = `${activeRegion}:${selectedDate}:${row.index}`;
    setRowOverrides((prev) => ({
      ...prev,
      [key]: {
        masuk: field === "masuk" ? value : row.masuk,
        pulang: field === "pulang" ? value : row.pulang,
      },
    }));
  };

  const handleAddAlias = (rawName: string, targetName: string) => {
    if (!targetName) return;
    const key = rawName.trim().toUpperCase();
    const updated: RegionPreset = {
      ...activePreset,
      aliases: {
        ...activePreset.aliases,
        [key]: targetName,
      },
    };
    savePresets({
      ...presets,
      [activeRegion]: updated,
    });
  };

  const handleAiMatchUnmatched = async () => {
    if (!effectiveRecap || effectiveRecap.unmatched.length === 0) return;
    if (!aiApiKey.trim()) {
      setShowAiModal(true);
      return;
    }
    setAiLoading(true);
    setParseError(null);
    try {
      const results = await matchUnmatchedNamesWithGemini({
        apiKey: aiApiKey,
        model: aiModel,
        unmatchedNames: effectiveRecap.unmatched.map((u) => u.rawName),
        masterOrder: activePreset.masterOrder,
      });
      const map: Record<string, AiMatchSuggestion> = {};
      const sel: Record<string, string> = { ...aliasSelections };
      for (const item of results) {
        map[item.rawName.toUpperCase()] = item;
        if (item.matchedMasterName) {
          sel[item.rawName] = item.matchedMasterName;
        }
      }
      setAiSuggestions(map);
      setAliasSelections(sel);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Gagal memanggil Gemini AI."
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleExportExcel = async () => {
    if (!extraction || !effectiveRecap) return;
    setIsExporting(true);
    try {
      const allRecaps = extraction.dates.map((d) => {
        if (d.dateStr === selectedDate) return effectiveRecap;
        return buildDailyRecap(extraction, d.dateStr, activePreset);
      });
      const baseName = `REKAP_${activeRegion.toUpperCase()}_${selectedDate}`;
      await exportRecapsToExcel(allRecaps, activePreset.name, baseName);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden pb-16 text-white">
      {/* Fixed Scenic Atmospheric Backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#1b0507]">
        <Image
          src="/images/kpu-bg.jpg"
          alt="Latar Belakang KPU Jawa Tengah"
          fill
          priority
          sizes="100vw"
          className="object-cover object-center opacity-55 scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#2b060a]/75 via-[#1f0508]/65 to-[#120305]/90" />
        {/* Ambient liquid glow orbs behind glass */}
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-amber-500/20 blur-[120px]" />
        <div className="absolute -right-24 top-1/3 h-[28rem] w-[28rem] rounded-full bg-rose-600/25 blur-[130px]" />
        <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-amber-600/15 blur-[120px]" />
      </div>

      {/* Frosted Liquid Glass Navbar */}
      <header className="liquid-glass-nav sticky top-0 z-30">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3.5">
            <Image
              src="/images/kpu-logo-horizontal.png"
              alt="Logo KPU Provinsi Jawa Tengah"
              width={185}
              height={46}
              priority
              className="h-10 w-auto object-contain drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]"
            />
            <div className="hidden h-7 w-px bg-white/20 sm:block" />
            <div className="hidden sm:block">
              <h1 className="text-sm font-bold tracking-tight text-white">
                Rekap Absen Digital
              </h1>
              <p className="text-[11px] text-amber-200/80">
                Jateng (73) &amp; Grobogan (30) • Zoho Forms PDF
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Region Switcher */}
            <div className="liquid-pill inline-flex rounded-2xl p-1">
              {(["jateng", "grobogan", "grobogan_nov"] as RegionId[]).map(
                (rid) => (
                  <button
                    key={rid}
                    type="button"
                    onClick={() => setActiveRegion(rid)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      activeRegion === rid
                        ? "bg-gradient-to-b from-amber-400/90 to-amber-500/85 text-slate-950 shadow-[0_2px_12px_rgba(251,191,36,0.35)]"
                        : "text-white/75 hover:text-white"
                    }`}
                  >
                    {presets[rid].shortLabel}
                  </button>
                )
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowMasterModal(true)}
              className="liquid-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold text-white/90 transition hover:bg-white/20 cursor-pointer"
            >
              <Users className="h-3.5 w-3.5 text-amber-300" />
              Master &amp; Alias
            </button>

            <button
              type="button"
              onClick={() => setShowAiModal(true)}
              className={`inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-2 text-xs font-semibold backdrop-blur-md transition cursor-pointer ${
                aiApiKey
                  ? "border-amber-300/45 bg-amber-400/20 text-amber-100 hover:bg-amber-400/30"
                  : "border-white/20 bg-white/10 text-white/85 hover:bg-white/20"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              {aiApiKey ? "AI Aktif" : "AI (Opsional)"}
            </button>

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                title="Kunci layar & akhiri sesi"
                className="liquid-pill inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 hover:text-white cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" />
                Kunci
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto mt-6 max-w-7xl space-y-6 px-4 sm:px-6">
        {/* Upload Glass Hero Card */}
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleFile(file);
          }}
          className={`liquid-glass relative overflow-hidden rounded-3xl p-6 sm:p-7 transition ${
            isDragging ? "ring-2 ring-amber-300/80 bg-white/20" : ""
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = "";
            }}
          />

          <div className="flex flex-col items-center justify-between gap-6 md:flex-row">
            {/* Circular KPU Jateng Emblem + Title */}
            <div className="flex flex-col items-center gap-4 text-center md:flex-row md:text-left">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border-2 border-amber-300/60 shadow-[0_0_28px_rgba(251,191,36,0.28)]">
                <Image
                  src="/images/kpu-emblem.jpg"
                  alt="Emblem KPU Provinsi Jawa Tengah"
                  fill
                  sizes="80px"
                  className="object-cover"
                />
              </div>

              <div className="max-w-xl">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/15 px-3 py-0.5 text-[11px] font-semibold text-amber-200">
                  <Sparkles className="h-3 w-3" /> Liquid Glass Workspace •{" "}
                  {activePreset.shortLabel}
                </span>
                <h2 className="mt-2 text-lg font-bold tracking-tight text-white sm:text-xl">
                  {ocrProgress
                    ? ocrProgress
                    : isParsing
                    ? "Membaca & mengekstrak tabel PDF..."
                    : "Upload PDF Laporan Absensi Zoho Forms"}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-white/75">
                  Tarik file PDF <strong>KPU Jateng (73 pegawai)</strong> atau{" "}
                  <strong>KPU Grobogan (30 pegawai)</strong> ke area ini. Jam otomatis dikonversi ke format 24-jam dan disusun berurutan siap salin ke Google Sheets.
                </p>
              </div>
            </div>

            {/* Upload Actions */}
            <div className="flex shrink-0 flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isParsing || aiLoading}
                className="inline-flex items-center gap-2 rounded-2xl border border-amber-200/50 bg-gradient-to-b from-amber-300 to-amber-500 px-5 py-3 text-xs font-bold text-slate-950 shadow-[0_8px_24px_rgba(245,158,11,0.35)] transition hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                {isParsing || aiLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UploadCloud className="h-4 w-4" />
                )}
                {extraction ? "Ganti File PDF" : "Pilih File PDF"}
              </button>

              {extraction && (
                <button
                  type="button"
                  onClick={() => {
                    setExtraction(null);
                    setLastFile(null);
                    setSelectedDate("");
                    setRowOverrides({});
                  }}
                  className="liquid-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-3 text-xs font-semibold text-white/85 transition hover:bg-white/20 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-300" /> Reset
                </button>
              )}
            </div>
          </div>

          {parseError && (
            <div className="mt-4 rounded-2xl border border-rose-300/35 bg-rose-500/20 px-4 py-2.5 text-xs font-medium text-rose-100">
              {parseError}
            </div>
          )}
        </section>

        {/* Extracted Metadata & Date Tabs */}
        {extraction && (
          <section className="liquid-glass rounded-3xl p-4 sm:px-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2 text-xs text-white/75">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1 font-semibold text-white">
                  <FileText className="h-3.5 w-3.5 text-amber-300" />
                  {extraction.fileName}
                </span>
                <span>{extraction.totalPages} halaman</span>
                <span className="text-white/30">•</span>
                <span>{extraction.entries.length} baris absen terbaca</span>
                {extraction.detectedFormTitle && (
                  <>
                    <span className="text-white/30">•</span>
                    <span className="font-semibold text-amber-300">
                      {extraction.detectedFormTitle}
                    </span>
                  </>
                )}
                {extraction.printTimestamp && (
                  <>
                    <span className="text-white/30">•</span>
                    <span className="text-white/60">
                      Cetak PDF: {extraction.printTimestamp}
                    </span>
                  </>
                )}
              </div>

              {extraction.dates.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-medium text-white/60">
                    Tanggal:
                  </span>
                  {extraction.dates.map((d) => (
                    <button
                      key={d.dateStr}
                      type="button"
                      onClick={() => setSelectedDate(d.dateStr)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        selectedDate === d.dateStr
                          ? "border-amber-300/50 bg-amber-400/25 text-amber-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]"
                          : "border-white/15 bg-white/10 text-white/75 hover:bg-white/20 hover:text-white"
                      }`}
                    >
                      {d.dateStr} ({d.count} log)
                    </button>
                  ))}
                </div>
              )}
            </div>

            {extraction.entries.length === 0 && (
              <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-300/35 bg-amber-500/15 p-4 sm:flex-row sm:items-center">
                <div className="text-xs text-amber-100">
                  <strong>Tidak ada teks tabel yang terbaca dari PDF ini.</strong>{" "}
                  Kemungkinan PDF berupa hasil scan gambar. Anda bisa menggunakan mode{" "}
                  <strong>AI OCR (Gemini)</strong> untuk membacanya.
                </div>
                <button
                  type="button"
                  onClick={handleRunOcr}
                  disabled={aiLoading}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300/45 bg-amber-500/30 px-4 py-2 text-xs font-semibold text-amber-50 hover:bg-amber-500/45 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {aiApiKey ? "Jalankan AI OCR" : "Isi API Key & OCR"}
                </button>
              </div>
            )}
          </section>
        )}

        {/* Copy Blocks & Export Excel */}
        {effectiveRecap && (
          <CopyBlocksPanel
            rows={effectiveRecap.rows}
            dateStr={effectiveRecap.dateStr}
            regionLabel={activePreset.shortLabel}
            onExportExcel={handleExportExcel}
            isExporting={isExporting}
          />
        )}

        {/* Unmatched Names Alert Panel */}
        {effectiveRecap && effectiveRecap.unmatched.length > 0 && (
          <section className="liquid-glass rounded-3xl border-rose-300/30 p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-rose-100">
                  <AlertTriangle className="h-4 w-4 text-rose-300" />
                  {effectiveRecap.unmatched.length} Nama Tidak Ada di Master List{" "}
                  {activePreset.shortLabel}
                </h3>
                <p className="mt-0.5 text-xs text-white/70">
                  Nama berikut tetap dipisahkan agar tidak menggeser urutan{" "}
                  {activePreset.masterOrder.length} baris utama. Jika sebenarnya orang yang sama (typo), jadikan alias agar otomatis cocok.
                </p>
              </div>

              <button
                type="button"
                onClick={handleAiMatchUnmatched}
                disabled={aiLoading}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-500/25 px-3.5 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/40 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {aiLoading
                  ? "Mencocokkan..."
                  : aiApiKey
                  ? "Cocokkan dengan AI"
                  : "AI Match (Set API Key)"}
              </button>
            </div>

            <div className="mt-3.5 space-y-2.5">
              {effectiveRecap.unmatched.map((u) => {
                const aiSug = aiSuggestions[u.rawName.toUpperCase()];
                const defaultTarget =
                  aliasSelections[u.rawName] ??
                  aiSug?.matchedMasterName ??
                  u.suggestions[0]?.targetName ??
                  "";

                return (
                  <div
                    key={u.rawName}
                    className="liquid-glass-dark flex flex-col gap-2.5 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">
                          {u.rawName}
                        </span>
                        <span className="rounded-lg border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-xs text-amber-200">
                          Masuk: {u.masuk || "-"} | Pulang: {u.pulang || "-"}
                        </span>
                      </div>
                      {aiSug ? (
                        <p className="mt-1 text-xs text-amber-200">
                          <strong>Saran Gemini ({aiSug.confidence}):</strong>{" "}
                          {aiSug.matchedMasterName ?? "Memang di luar daftar"} —{" "}
                          {aiSug.reason}
                        </p>
                      ) : u.suggestions[0] ? (
                        <p className="mt-1 text-xs text-white/65">
                          Kemiripan terdekat: {u.suggestions[0].targetName} (
                          {Math.round(u.suggestions[0].score * 100)}%)
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-white/60">
                          Kemungkinan pegawai di luar daftar utama (tetap aman, tidak masuk blok salin).
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={defaultTarget}
                        onChange={(e) =>
                          setAliasSelections((prev) => ({
                            ...prev,
                            [u.rawName]: e.target.value,
                          }))
                        }
                        className="max-w-xs rounded-xl border border-white/20 bg-[#2a0a0d] px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="" className="bg-[#23070a]">
                          -- Pilih Master Pegawai --
                        </option>
                        {activePreset.masterOrder.map((n) => (
                          <option key={n} value={n} className="bg-[#23070a]">
                            {n}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!defaultTarget}
                        onClick={() => handleAddAlias(u.rawName, defaultTarget)}
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-300/40 bg-amber-500/30 px-3 py-1.5 text-xs font-semibold text-amber-50 hover:bg-amber-500/45 disabled:opacity-40 cursor-pointer"
                      >
                        <PlusCircle className="h-3.5 w-3.5" /> Jadikan Alias
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Verification Table */}
        {effectiveRecap && (
          <section className="liquid-glass overflow-hidden rounded-3xl">
            <div className="flex flex-col gap-3 border-b border-white/15 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white">
                  Total: {effectiveRecap.stats.totalMaster}
                </span>
                <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-300/30 bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-100">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />{" "}
                  Lengkap: {effectiveRecap.stats.presentBoth}
                </span>
                <span className="inline-flex items-center gap-1 rounded-xl border border-amber-300/35 bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-100">
                  <Clock className="h-3.5 w-3.5 text-amber-300" /> 1x Absen:{" "}
                  {effectiveRecap.stats.singleScan}
                </span>
                <span className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-black/25 px-2.5 py-1 text-xs font-semibold text-white/70">
                  Kosong: {effectiveRecap.stats.empty}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="liquid-pill inline-flex rounded-xl p-0.5 text-xs">
                  {(
                    [
                      ["all", "Semua"],
                      ["anomaly", "Anomali"],
                      ["empty", "Kosong"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setRowFilter(id)}
                      className={`rounded-lg px-2.5 py-1 font-medium transition cursor-pointer ${
                        rowFilter === id
                          ? "bg-white/20 text-white shadow-xs"
                          : "text-white/65 hover:text-white"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-white/45" />
                  <input
                    type="text"
                    placeholder="Cari nama..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-44 rounded-xl border border-white/20 bg-black/30 py-1.5 pl-8 pr-3 text-xs text-white placeholder-white/40 focus:border-amber-300/50 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="glass-scroll overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/15 bg-black/30 text-white/75">
                  <tr>
                    <th className="w-12 px-4 py-3 text-center font-semibold">
                      No
                    </th>
                    <th className="px-4 py-3 font-semibold">
                      Nama Pegawai (Master)
                    </th>
                    <th className="w-32 px-4 py-3 text-center font-semibold">
                      Jam Berangkat
                    </th>
                    <th className="w-32 px-4 py-3 text-center font-semibold">
                      Jam Pulang
                    </th>
                    <th className="w-16 px-2 py-3 text-center font-semibold">
                      Tukar
                    </th>
                    <th className="px-4 py-3 font-semibold">
                      Status &amp; Log Scan
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {filteredRows.map((row) => {
                    const rowBg =
                      row.status === "single_scan" || row.status === "short_span"
                        ? "bg-amber-500/12"
                        : row.status === "empty"
                        ? "bg-black/25 text-white/45"
                        : "bg-transparent";
                    return (
                      <tr
                        key={row.index}
                        className={`${rowBg} transition hover:bg-white/10`}
                      >
                        <td className="px-4 py-2.5 text-center font-mono text-white/50">
                          {row.index}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-white">
                          {row.name}
                        </td>
                        <td className="px-4 py-2 text-center">
                          <input
                            type="text"
                            value={row.masuk}
                            onChange={(e) =>
                              handleEditCell(row, "masuk", e.target.value)
                            }
                            placeholder="-"
                            className="w-20 rounded-lg border border-transparent bg-transparent px-2 py-1 text-center font-mono font-semibold text-sky-200 placeholder-white/25 hover:border-white/25 focus:border-amber-300/60 focus:bg-black/40 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-2 text-center">
                          <input
                            type="text"
                            value={row.pulang}
                            onChange={(e) =>
                              handleEditCell(row, "pulang", e.target.value)
                            }
                            placeholder="-"
                            className="w-20 rounded-lg border border-transparent bg-transparent px-2 py-1 text-center font-mono font-semibold text-amber-200 placeholder-white/25 hover:border-white/25 focus:border-amber-300/60 focus:bg-black/40 focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          {(row.masuk || row.pulang) && (
                            <button
                              type="button"
                              onClick={() => handleSwapRow(row)}
                              title="Tukar jam Masuk ↔ Pulang"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-white/50 hover:bg-white/15 hover:text-white cursor-pointer"
                            >
                              <ArrowLeftRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {row.status === "ok" && (
                              <span className="rounded-lg border border-emerald-300/30 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-100">
                                Lengkap
                              </span>
                            )}
                            {row.status === "single_scan" && (
                              <span className="rounded-lg border border-amber-300/35 bg-amber-500/25 px-2 py-0.5 text-[11px] font-semibold text-amber-100">
                                Hanya 1x Absen
                              </span>
                            )}
                            {row.status === "short_span" && (
                              <span className="rounded-lg border border-orange-300/35 bg-orange-500/25 px-2 py-0.5 text-[11px] font-semibold text-orange-100">
                                Rentang &lt; 30 mnt
                              </span>
                            )}
                            {row.status === "empty" && (
                              <span className="rounded-lg border border-white/15 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white/55">
                                Kosong
                              </span>
                            )}
                            {row.allTimes.length > 0 && (
                              <span className="font-mono text-[11px] text-white/55">
                                [{row.allTimes.join(", ")}]
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Empty State Guide */}
        {!extraction && (
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="liquid-glass rounded-3xl p-5">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
                <Settings2 className="h-4 w-4 text-amber-300" />
                1. Upload PDF Zoho Forms
              </div>
              <p className="text-xs leading-relaxed text-white/75">
                Langsung unggah PDF laporan absen <strong>Jateng</strong> atau{" "}
                <strong>Grobogan</strong>. Sistem otomatis mengenali wilayah dan tanggal yang ada di dalam PDF.
              </p>
            </div>
            <div className="liquid-glass rounded-3xl p-5">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
                <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                2. Verifikasi &amp; Salin 1 Klik
              </div>
              <p className="text-xs leading-relaxed text-white/75">
                Klik <strong>Salin Berangkat</strong> lalu tempel (Ctrl+V) ke Google Sheets, kemudian klik <strong>Salin Pulang</strong> dan tempel di kolom pulang. Baris kosong aman tidak bergeser.
              </p>
            </div>
            <div className="liquid-glass rounded-3xl p-5">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
                <Sparkles className="h-4 w-4 text-sky-300" />
                3. Export Excel &amp; AI Opsional
              </div>
              <p className="text-xs leading-relaxed text-white/75">
                Tersedia tombol <strong>Export Excel (.xlsx)</strong> rapi siap kirim, plus bantuan Gemini AI opsional jika suatu saat ada PDF scan gambar atau typo nama baru.
              </p>
            </div>
          </section>
        )}
      </main>

      {showMasterModal && (
        <MasterManagerModal
          preset={activePreset}
          onSave={(updated) =>
            savePresets({
              ...presets,
              [activeRegion]: updated,
            })
          }
          onReset={() =>
            savePresets({
              ...presets,
              [activeRegion]: defaultPresets[activeRegion],
            })
          }
          onClose={() => setShowMasterModal(false)}
        />
      )}

      {showAiModal && (
        <AiSettingsModal
          apiKey={aiApiKey}
          model={aiModel}
          onSave={saveAiConfig}
          onClose={() => setShowAiModal(false)}
        />
      )}
    </div>
  );
}
