"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { LockKeyhole, Eye, EyeOff, Loader2, ShieldAlert, ArrowRight } from "lucide-react";
import type { RegionId, RegionPreset } from "@/lib/types";
import { RecapWorkspace } from "./RecapWorkspace";

export function AuthGate() {
  const [status, setStatus] = useState<"checking" | "locked" | "unlocked">(
    "checking"
  );
  const [pinConfigured, setPinConfigured] = useState(true);
  const [serverPresets, setServerPresets] = useState<Record<
    RegionId,
    RegionPreset
  > | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function checkSession() {
      try {
        const res = await fetch("/api/session", { cache: "no-store" });
        const data = await res.json();
        if (cancelled) return;
        setPinConfigured(data.pinConfigured !== false);
        if (data.authenticated && data.presets) {
          setServerPresets(data.presets);
          setStatus("unlocked");
        } else {
          setStatus("locked");
        }
      } catch {
        if (!cancelled) {
          setStatus("locked");
          setErrorMsg("Gagal menghubungi server autentikasi.");
        }
      }
    }
    checkSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim() || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "PIN / Password salah.");
        return;
      }
      if (data.authenticated && data.presets) {
        setServerPresets(data.presets);
        setPinInput("");
        setStatus("unlocked");
      }
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan saat verifikasi PIN.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      setServerPresets(null);
      setStatus("locked");
    }
  };

  if (status === "unlocked" && serverPresets) {
    return (
      <RecapWorkspace
        defaultPresets={serverPresets}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4 text-white">
      {/* Scenic Background */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#1b0507]">
        <Image
          src="/images/kpu-bg.jpg"
          alt="Latar Belakang KPU Jawa Tengah"
          fill
          priority
          sizes="100vw"
          className="object-cover object-center opacity-55 scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#2b060a]/80 via-[#1f0508]/75 to-[#120305]/95" />
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-amber-500/20 blur-[120px]" />
        <div className="absolute -right-24 bottom-0 h-[26rem] w-[26rem] rounded-full bg-rose-600/25 blur-[130px]" />
      </div>

      <div className="liquid-glass relative z-10 w-full max-w-md rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <div className="relative h-20 w-20 overflow-hidden rounded-full border-2 border-amber-300/60 shadow-[0_0_28px_rgba(251,191,36,0.28)]">
            <Image
              src="/images/kpu-emblem.jpg"
              alt="Emblem KPU Jawa Tengah"
              fill
              sizes="80px"
              className="object-cover"
            />
          </div>

          <Image
            src="/images/kpu-logo-horizontal.png"
            alt="Logo KPU"
            width={160}
            height={40}
            className="mt-4 h-8 w-auto object-contain drop-shadow"
          />

          <h1 className="mt-3 text-lg font-bold tracking-tight text-white">
            Akses Terkunci — Rekap Absen KPU
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-white/70">
            Masukkan PIN / Password kantor untuk membuka sistem rekap Jateng &amp; Grobogan.
          </p>
        </div>

        {status === "checking" ? (
          <div className="mt-6 flex items-center justify-center gap-2 py-4 text-xs text-white/75">
            <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
            Memeriksa sesi...
          </div>
        ) : !pinConfigured ? (
          <div className="mt-5 rounded-2xl border border-amber-300/35 bg-amber-500/15 p-4 text-xs text-amber-100">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <div>
                <strong>APP_ACCESS_PIN belum disetel.</strong> Tambahkan Environment Variable{" "}
                <code className="rounded bg-black/35 px-1.5 py-0.5 font-mono">
                  APP_ACCESS_PIN
                </code>{" "}
                di Vercel Project Settings atau di file{" "}
                <code className="rounded bg-black/35 px-1.5 py-0.5 font-mono">
                  .env.local
                </code>{" "}
                lalu restart server.
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-white/85">
                <LockKeyhole className="h-3.5 w-3.5 text-amber-300" />
                PIN / Password Akses
              </label>
              <div className="relative">
                <input
                  type={showPin ? "text" : "password"}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Masukkan PIN..."
                  autoFocus
                  autoComplete="current-password"
                  className="w-full rounded-2xl border border-white/25 bg-black/35 py-3 pl-4 pr-11 text-sm font-mono tracking-wider text-white placeholder-white/35 focus:border-amber-300/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-white/55 hover:bg-white/10 hover:text-white cursor-pointer"
                  aria-label="Tampilkan atau sembunyikan PIN"
                >
                  {showPin ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-300/35 bg-rose-500/20 px-3.5 py-2.5 text-xs font-medium text-rose-100">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={!pinInput.trim() || submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-200/50 bg-gradient-to-b from-amber-300 to-amber-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_8px_24px_rgba(245,158,11,0.35)] transition hover:brightness-105 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Memeriksa...
                </>
              ) : (
                <>
                  Buka Rekap Absen <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
