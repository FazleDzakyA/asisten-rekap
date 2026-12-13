"use client";

import { useState } from "react";
import { X, RotateCcw, Plus, Trash2, Save } from "lucide-react";
import type { RegionPreset } from "@/lib/types";

interface MasterManagerModalProps {
  preset: RegionPreset;
  onSave: (updated: RegionPreset) => void;
  onReset: () => void;
  onClose: () => void;
}

export function MasterManagerModal({
  preset,
  onSave,
  onReset,
  onClose,
}: MasterManagerModalProps) {
  const [namesText, setNamesText] = useState(preset.masterOrder.join("\n"));
  const [aliasEntries, setAliasEntries] = useState<Array<[string, string]>>(
    Object.entries(preset.aliases)
  );
  const [newAliasKey, setNewAliasKey] = useState("");
  const [newAliasTarget, setNewAliasTarget] = useState(
    preset.masterOrder[0] ?? ""
  );
  const [tab, setTab] = useState<"master" | "aliases">("master");

  const parsedNames = namesText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const handleSave = () => {
    const cleanedAliases: Record<string, string> = {};
    for (const [k, v] of aliasEntries) {
      if (k.trim() && v.trim()) {
        cleanedAliases[k.trim().toUpperCase()] = v.trim();
      }
    }
    onSave({
      ...preset,
      masterOrder: parsedNames,
      aliases: cleanedAliases,
    });
    onClose();
  };

  const handleAddAlias = () => {
    const k = newAliasKey.trim().toUpperCase();
    const t = newAliasTarget.trim();
    if (!k || !t) return;
    setAliasEntries((prev) => {
      const filtered = prev.filter(([existing]) => existing !== k);
      return [...filtered, [k, t]];
    });
    setNewAliasKey("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md">
      <div className="liquid-glass flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl text-white">
        <div className="flex items-center justify-between border-b border-white/15 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-white">
              Kelola Master List &amp; Alias — {preset.shortLabel}
            </h3>
            <p className="text-xs text-white/65">
              Urutan baris di sini menentukan urutan baris saat salin ke Google Sheets.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-white/60 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-white/10 bg-black/20 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab("master")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === "master"
                ? "border border-amber-300/40 bg-amber-500/25 text-amber-100"
                : "text-white/65 hover:bg-white/10 hover:text-white"
            }`}
          >
            Urutan Master ({parsedNames.length} Nama)
          </button>
          <button
            type="button"
            onClick={() => setTab("aliases")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              tab === "aliases"
                ? "border border-amber-300/40 bg-amber-500/25 text-amber-100"
                : "text-white/65 hover:bg-white/10 hover:text-white"
            }`}
          >
            Kamus Alias ({aliasEntries.length})
          </button>
        </div>

        <div className="glass-scroll flex-1 overflow-y-auto p-5">
          {tab === "master" ? (
            <div className="space-y-3">
              <p className="text-xs text-white/75">
                Satu nama per baris (bisa langsung tempel dari kolom Nama di Google Sheets).
              </p>
              <textarea
                value={namesText}
                onChange={(e) => setNamesText(e.target.value)}
                rows={16}
                className="glass-scroll w-full rounded-2xl border border-white/20 bg-black/35 p-3.5 font-mono text-xs leading-5 text-white placeholder-white/40 focus:border-amber-300/50 focus:outline-none"
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="liquid-glass-dark rounded-2xl p-3.5">
                <p className="mb-2 text-xs font-semibold text-white/85">
                  Tambah Alias Baru (Nama di PDF → Nama di Master List)
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    placeholder="Nama di PDF (misal CIPTO PRAYITN)"
                    value={newAliasKey}
                    onChange={(e) => setNewAliasKey(e.target.value)}
                    className="flex-1 rounded-xl border border-white/20 bg-black/40 px-3 py-2 text-xs text-white placeholder-white/40 focus:border-amber-300/50 focus:outline-none"
                  />
                  <select
                    value={newAliasTarget}
                    onChange={(e) => setNewAliasTarget(e.target.value)}
                    className="flex-1 rounded-xl border border-white/20 bg-[#2a0a0d] px-3 py-2 text-xs text-white focus:border-amber-300/50 focus:outline-none"
                  >
                    {parsedNames.map((n) => (
                      <option key={n} value={n} className="bg-[#23070a] text-white">
                        {n}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddAlias}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-300/40 bg-amber-500/30 px-3.5 py-2 text-xs font-semibold text-amber-50 hover:bg-amber-500/45 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Tambah
                  </button>
                </div>
              </div>

              <div className="divide-y divide-white/10 rounded-2xl border border-white/15 bg-black/25">
                {aliasEntries.length === 0 ? (
                  <p className="p-4 text-center text-xs text-white/50">
                    Belum ada alias tersimpan untuk preset ini.
                  </p>
                ) : (
                  aliasEntries.map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-mono font-semibold text-amber-200">
                          {k}
                        </span>
                        <span className="mx-2 text-white/40">→</span>
                        <span className="text-white/85">{v}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAliasEntries((prev) =>
                            prev.filter(([existing]) => existing !== k)
                          )
                        }
                        className="rounded-lg p-1 text-white/50 hover:bg-rose-500/20 hover:text-rose-200 cursor-pointer"
                        title="Hapus alias"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 bg-black/25 px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              onReset();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white/85 hover:bg-white/20 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Default
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3.5 py-2 text-xs font-semibold text-white/70 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-500/30 px-4 py-2 text-xs font-semibold text-amber-50 hover:bg-amber-500/45 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" /> Simpan Perubahan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
