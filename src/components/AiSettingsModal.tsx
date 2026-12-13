"use client";

import { useState } from "react";
import { X, Sparkles, KeyRound, ShieldCheck, Save } from "lucide-react";

interface AiSettingsModalProps {
  apiKey: string;
  model: string;
  onSave: (apiKey: string, model: string) => void;
  onClose: () => void;
}

export function AiSettingsModal({
  apiKey,
  model,
  onSave,
  onClose,
}: AiSettingsModalProps) {
  const [keyInput, setKeyInput] = useState(apiKey);
  const [modelInput, setModelInput] = useState(model || "gemini-3.8-flash");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md">
      <div className="liquid-glass w-full max-w-lg overflow-hidden rounded-3xl text-white">
        <div className="flex items-center justify-between border-b border-white/15 px-5 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-amber-300" />
            <h3 className="text-base font-semibold text-white">
              Pengaturan AI (Opsional — Gemini)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-white/60 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-300/30 bg-emerald-500/15 p-3.5 text-xs text-emerald-100">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
            <div>
              <strong>PDF Zoho Forms normal tidak butuh API Key.</strong> Parser utama berjalan 100% lokal di browser (deterministik, cepat, nol biaya). Gemini AI hanya dipakai opsional saat PDF berupa scan gambar atau ada typo nama baru yang belum dikenal.
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-white/85">
              <KeyRound className="h-3.5 w-3.5 text-amber-300" />
              Gemini API Key (Disimpan di browser ini saja)
            </label>
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full rounded-xl border border-white/20 bg-black/35 px-3.5 py-2.5 text-xs font-mono text-white placeholder-white/40 focus:border-amber-300/50 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-white/85">
              Model Gemini
            </label>
            <select
              value={modelInput}
              onChange={(e) => setModelInput(e.target.value)}
              className="w-full rounded-xl border border-white/20 bg-[#2a0a0d] px-3.5 py-2.5 text-xs text-white focus:border-amber-300/50 focus:outline-none"
            >
              <option value="gemini-3.8-flash" className="bg-[#23070a] text-white">
                gemini-3.8-flash (Direkomendasikan — cepat &amp; akurat)
              </option>
              <option value="gemini-2.5-flash" className="bg-[#23070a] text-white">
                gemini-2.5-flash (Alternatif stabil)
              </option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/15 bg-black/25 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-3.5 py-2 text-xs font-semibold text-white/70 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(keyInput.trim(), modelInput);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-500/30 px-4 py-2 text-xs font-semibold text-amber-50 hover:bg-amber-500/45 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" /> Simpan
          </button>
        </div>
      </div>
    </div>
  );
}
