import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Rekap Absen KPU — Jateng & Grobogan",
  description:
    "Ekstraksi otomatis PDF absensi Zoho Forms KPU Jawa Tengah (73 pegawai) dan KPU Grobogan (30 pegawai) siap salin ke Google Sheets dan export Excel.",
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
    >
      <body className="min-h-full flex flex-col bg-[#1b0507] text-white selection:bg-amber-400/30 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}
