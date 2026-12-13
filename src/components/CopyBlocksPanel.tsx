"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  FileSpreadsheet,
  ArrowDown,
  Columns2,
  AlertCircle,
} from "lucide-react";
import type { RecapRow } from "@/lib/pdf-parser";

interface CopyBlocksPanelProps {
  rows: RecapRow[];
  dateStr: string;
  regionLabel: string;
  onExportExcel: () => void;
  isExporting: boolean;
}

type CopyKind = "masuk" | "pulang" | "combined";

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } finally {
    textarea.remove();
  }
  return ok;
}

export function CopyBlocksPanel({
  rows,
  dateStr,
  regionLabel,
  onExportExcel,
  isExporting,
}: CopyBlocksPanelProps) {
  const [copiedKind, setCopiedKind] = useState<CopyKind | null>(null);

  const masukText = rows.map((r) => r.masuk).join("\n");
  const pulangText = rows.map((r) => r.pulang).join("\n");
  const combinedText = rows.map((r) => `${r.masuk}\t${r.pulang}`).join("\n");

  const firstMasukEmpty = rows.length > 0 && rows[0].masuk === "";
  const firstPulangEmpty = rows.length > 0 && rows[0].pulang === "";

  const handleCopy = async (kind: CopyKind, text: string) => {
    const ok = await copyTextSafely(text);
    if (ok) {
      setCopiedKind(kind);
      setTimeout(() => {
        setCopiedKind((prev) => (prev === kind ? null : prev));
      }, 2200);
    }
  };

  return (
    <section className="liquid-glass rounded-3xl p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-white">
            Salin ke Google Sheets — {regionLabel}{" "}
            <span className="text-amber-300">({dateStr})</span>
          </h2>
          <p className="mt-0.5 text-xs text-white/70">
            Tepat <span className="font-semibold text-white">{rows.length} baris</span>{" "}
            berurutan ke bawah sesuai Master List (baris kosong tetap dijaga agar tidak bergeser).
          </p>
        </div>

        <button
          type="button"
          onClick={onExportExcel}
          disabled={isExporting}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border border-emerald-300/35 bg-emerald-500/25 px-4 py-2.5 text-sm font-semibold text-emerald-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] backdrop-blur-md transition hover:bg-emerald-500/40 disabled:opacity-60 cursor-pointer"
        >
          <FileSpreadsheet className="h-4 w-4 text-emerald-300" />
          {isExporting ? "Membuat Excel..." : "Export Excel (.xlsx)"}
        </button>
      </div>

      {(firstMasukEmpty || firstPulangEmpty) && (
        <div className="mt-3.5 flex items-start gap-2.5 rounded-2xl border border-amber-300/30 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-100 backdrop-blur-md">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            Baris ke-1 (<strong>{rows[0]?.name}</strong>) kosong pada{" "}
            {firstMasukEmpty && firstPulangEmpty
              ? "Jam Berangkat & Pulang"
              : firstMasukEmpty
              ? "Jam Berangkat"
              : "Jam Pulang"}
            . Gunakan tombol <strong>Salin</strong> di bawah ini (jangan blok teks manual) agar baris kosong paling atas ikut tersalin dan posisi bawah tidak bergeser naik.
          </span>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Jam Berangkat */}
        <div className="liquid-glass-dark flex flex-col rounded-2xl p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ArrowDown className="h-4 w-4 text-sky-300" />
              <span className="text-sm font-semibold text-white">
                1. Jam Berangkat
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy("masuk", masukText)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] transition cursor-pointer ${
                copiedKind === "masuk"
                  ? "border-emerald-300/40 bg-emerald-500/35 text-emerald-100"
                  : "border-sky-300/35 bg-sky-500/30 text-sky-50 hover:bg-sky-500/45"
              }`}
            >
              {copiedKind === "masuk" ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Tersalin!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Salin Berangkat
                </>
              )}
            </button>
          </div>
          <pre className="glass-scroll max-h-52 overflow-y-auto rounded-xl border border-white/10 bg-black/30 p-2.5 font-mono text-xs leading-5 text-white/90 select-all">
            {rows.map((r, i) => (
              <div key={r.index} className="flex gap-2">
                <span className="w-6 shrink-0 select-none text-right text-white/30">
                  {i + 1}
                </span>
                <span className={r.masuk ? "text-sky-200 font-medium" : "text-white/25"}>
                  {r.masuk || "·"}
                </span>
              </div>
            ))}
          </pre>
        </div>

        {/* Jam Pulang */}
        <div className="liquid-glass-dark flex flex-col rounded-2xl p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ArrowDown className="h-4 w-4 text-amber-300" />
              <span className="text-sm font-semibold text-white">
                2. Jam Pulang
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy("pulang", pulangText)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] transition cursor-pointer ${
                copiedKind === "pulang"
                  ? "border-emerald-300/40 bg-emerald-500/35 text-emerald-100"
                  : "border-amber-300/40 bg-amber-500/30 text-amber-50 hover:bg-amber-500/45"
              }`}
            >
              {copiedKind === "pulang" ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Tersalin!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Salin Pulang
                </>
              )}
            </button>
          </div>
          <pre className="glass-scroll max-h-52 overflow-y-auto rounded-xl border border-white/10 bg-black/30 p-2.5 font-mono text-xs leading-5 text-white/90 select-all">
            {rows.map((r, i) => (
              <div key={r.index} className="flex gap-2">
                <span className="w-6 shrink-0 select-none text-right text-white/30">
                  {i + 1}
                </span>
                <span className={r.pulang ? "text-amber-200 font-medium" : "text-white/25"}>
                  {r.pulang || "·"}
                </span>
              </div>
            ))}
          </pre>
        </div>

        {/* Gabungan Berangkat + Pulang */}
        <div className="liquid-glass-dark flex flex-col rounded-2xl p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Columns2 className="h-4 w-4 text-rose-200" />
              <span className="text-sm font-semibold text-white">
                3. Gabung (Tab)
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy("combined", combinedText)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] transition cursor-pointer ${
                copiedKind === "combined"
                  ? "border-emerald-300/40 bg-emerald-500/35 text-emerald-100"
                  : "border-white/25 bg-white/15 text-white hover:bg-white/25"
              }`}
            >
              {copiedKind === "combined" ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Tersalin!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Salin 2 Kolom
                </>
              )}
            </button>
          </div>
          <pre className="glass-scroll max-h-52 overflow-y-auto rounded-xl border border-white/10 bg-black/30 p-2.5 font-mono text-xs leading-5 text-white/90 select-all">
            {rows.map((r, i) => (
              <div key={r.index} className="flex gap-2">
                <span className="w-6 shrink-0 select-none text-right text-white/30">
                  {i + 1}
                </span>
                <span className={r.masuk ? "w-12 text-sky-200" : "w-12 text-white/25"}>
                  {r.masuk || "·"}
                </span>
                <span className={r.pulang ? "text-amber-200" : "text-white/25"}>
                  {r.pulang || "·"}
                </span>
              </div>
            ))}
          </pre>
        </div>
      </div>
    </section>
  );
}
