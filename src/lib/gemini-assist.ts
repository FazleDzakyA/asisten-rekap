export interface AiMatchSuggestion {
  rawName: string;
  matchedMasterName: string | null;
  confidence: "high" | "medium" | "low";
  reason: string;
}

export async function matchUnmatchedNamesWithGemini(params: {
  apiKey: string;
  model?: string;
  unmatchedNames: string[];
  masterOrder: string[];
}): Promise<AiMatchSuggestion[]> {
  const { apiKey, model = "gemini-3.8-flash", unmatchedNames, masterOrder } = params;
  if (!apiKey.trim() || unmatchedNames.length === 0) return [];

  const prompt = `Kamu membantu mencocokkan nama pegawai dari log absensi Zoho Forms ke daftar Master Pegawai.
Aturan ketat:
- Hanya cocokkan jika memang merujuk ke orang yang sama (typo, singkatan nama, atau variasi gelar).
- Jika nama tersebut memang TIDAK ADA di Master List (orang baru / di luar daftar), isi matchedMasterName dengan null.
- Jangan menebak paksa nama yang berbeda orang.

Daftar Master Pegawai:
${masterOrder.map((n, i) => `${i + 1}. ${n}`).join("\n")}

Nama belum cocok dari PDF:
${unmatchedNames.map((n, i) => `${i + 1}. ${n}`).join("\n")}

Kembalikan JSON array dengan format:
[{"rawName": "...", "matchedMasterName": "..." | null, "confidence": "high"|"medium"|"low", "reason": "..."}]`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey.trim(),
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return [];

  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [];
}

/**
 * Fallback OCR for scanned/image-only PDFs: renders PDF pages to JPEG and extracts
 * (rawName, dateStr, time24) via Gemini multimodal structured output.
 */
export async function ocrScannedPdfWithGemini(params: {
  apiKey: string;
  model?: string;
  file: File;
  onProgress?: (page: number, total: number) => void;
}): Promise<Array<{ rawName: string; dateStr: string; time24: string }>> {
  const { apiKey, model = "gemini-3.8-flash", file, onProgress } = params;
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
  }).promise;

  const allEntries: Array<{ rawName: string; dateStr: string; time24: string }> = [];

  for (let p = 1; p <= doc.numPages; p++) {
    onProgress?.(p, doc.numPages);
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const base64 = canvas.toDataURL("image/jpeg", 0.85).split(",")[1];

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey.trim(),
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: "image/jpeg",
                    data: base64,
                  },
                },
                {
                  text: `Ekstrak seluruh baris absensi dari tabel gambar halaman ini.
Kembalikan JSON array of objects:
[{"rawName": "NAMA TANPA NIP/JABATAN", "dateStr": "DD-Mon-YYYY (misal 02-Dec-2026)", "time24": "HH:MM (24 jam)"}]`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini OCR error (${res.status}): ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (text) {
      const rows = JSON.parse(text);
      if (Array.isArray(rows)) {
        for (const r of rows) {
          if (r?.rawName && r?.dateStr && r?.time24) {
            allEntries.push({
              rawName: String(r.rawName),
              dateStr: String(r.dateStr),
              time24: String(r.time24),
            });
          }
        }
      }
    }
  }

  return allEntries;
}
