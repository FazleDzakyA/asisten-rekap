import type { DailyRecap } from "./pdf-parser";

function styleHeaderCell(
  cell: import("exceljs").Cell,
  bgArgb = "FF1E293B"
) {
  cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
  cell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: bgArgb },
  };
  cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  cell.border = {
    top: { style: "thin", color: { argb: "FFCBD5E1" } },
    left: { style: "thin", color: { argb: "FFCBD5E1" } },
    bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
    right: { style: "thin", color: { argb: "FFCBD5E1" } },
  };
}

function addThinBorder(cell: import("exceljs").Cell) {
  cell.border = {
    top: { style: "thin", color: { argb: "FFE2E8F0" } },
    left: { style: "thin", color: { argb: "FFE2E8F0" } },
    bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
    right: { style: "thin", color: { argb: "FFE2E8F0" } },
  };
}

function statusLabel(status: DailyRecap["rows"][number]["status"]): string {
  switch (status) {
    case "ok":
      return "Lengkap";
    case "single_scan":
      return "Hanya 1x Absen";
    case "short_span":
      return "Rentang < 30 mnt";
    case "empty":
      return "Tidak Ada Log";
  }
}

export async function exportRecapsToExcel(
  recaps: DailyRecap[],
  regionName: string,
  fileNameBase: string
) {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Rekap Absen KPU";
  workbook.created = new Date();

  for (const recap of recaps) {
    const safeSheetName = recap.dateStr.replace(/[\\/?*[\]:]/g, "-").slice(0, 31);
    const sheet = workbook.addWorksheet(safeSheetName, {
      views: [{ state: "frozen", ySplit: 3 }],
    });

    sheet.mergeCells("A1:F1");
    const titleCell = sheet.getCell("A1");
    titleCell.value = `REKAP ABSENSI — ${regionName.toUpperCase()} (${recap.dateStr})`;
    titleCell.font = { bold: true, size: 13, color: { argb: "FF0F172A" } };
    titleCell.alignment = { vertical: "middle", horizontal: "left" };
    sheet.getRow(1).height = 28;

    sheet.mergeCells("A2:F2");
    const subCell = sheet.getCell("A2");
    subCell.value = `Total Master: ${recap.stats.totalMaster} | Lengkap: ${recap.stats.presentBoth} | 1x Absen: ${recap.stats.singleScan} | Kosong: ${recap.stats.empty}`;
    subCell.font = { size: 10, color: { argb: "FF475569" } };
    sheet.getRow(2).height = 20;

    const headerRow = sheet.getRow(3);
    headerRow.height = 24;
    const headers = [
      "No",
      "Nama Pegawai",
      "Jam Berangkat",
      "Jam Pulang",
      "Status",
      "Semua Scan",
    ];
    headers.forEach((h, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = h;
      styleHeaderCell(cell);
    });

    recap.rows.forEach((row, idx) => {
      const r = sheet.getRow(4 + idx);
      r.height = 20;
      r.getCell(1).value = row.index;
      r.getCell(2).value = row.name;
      r.getCell(3).value = row.masuk || "";
      r.getCell(4).value = row.pulang || "";
      r.getCell(5).value = statusLabel(row.status);
      r.getCell(6).value = row.allTimes.join(", ");

      let bgArgb: string | null = idx % 2 === 1 ? "FFF8FAFC" : null;
      if (row.status === "single_scan" || row.status === "short_span") {
        bgArgb = "FFFEF3C7";
      } else if (row.status === "empty") {
        bgArgb = "FFF1F5F9";
      }

      for (let c = 1; c <= 6; c++) {
        const cell = r.getCell(c);
        addThinBorder(cell);
        cell.font = {
          size: 10,
          color: {
            argb: row.status === "empty" ? "FF64748B" : "FF0F172A",
          },
          bold: c === 3 || c === 4,
        };
        cell.alignment = {
          vertical: "middle",
          horizontal: c === 1 || c === 3 || c === 4 ? "center" : "left",
        };
        if (bgArgb) {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: bgArgb },
          };
        }
      }
    });

    if (recap.unmatched.length > 0) {
      const startRow = 4 + recap.rows.length + 2;
      sheet.mergeCells(`A${startRow}:F${startRow}`);
      const warnTitle = sheet.getCell(`A${startRow}`);
      warnTitle.value = "NAMA DI LUAR DAFTAR MASTER (CEK MANUAL)";
      warnTitle.font = { bold: true, size: 11, color: { argb: "FF991B1B" } };

      const uHeader = sheet.getRow(startRow + 1);
      ["No", "Nama di PDF", "Jam Berangkat", "Jam Pulang", "Keterangan", "Semua Scan"].forEach(
        (h, i) => {
          const cell = uHeader.getCell(i + 1);
          cell.value = h;
          styleHeaderCell(cell, "FF991B1B");
        }
      );

      recap.unmatched.forEach((u, idx) => {
        const r = sheet.getRow(startRow + 2 + idx);
        r.getCell(1).value = idx + 1;
        r.getCell(2).value = u.rawName;
        r.getCell(3).value = u.masuk || "";
        r.getCell(4).value = u.pulang || "";
        r.getCell(5).value =
          u.suggestions[0]
            ? `Mirip: ${u.suggestions[0].targetName} (${Math.round(u.suggestions[0].score * 100)}%)`
            : "Di luar master";
        r.getCell(6).value = u.times.join(", ");
        for (let c = 1; c <= 6; c++) {
          const cell = r.getCell(c);
          addThinBorder(cell);
          cell.alignment = {
            vertical: "middle",
            horizontal: c === 1 || c === 3 || c === 4 ? "center" : "left",
          };
        }
      });
    }

    sheet.getColumn(1).width = 6;
    sheet.getColumn(2).width = 46;
    sheet.getColumn(3).width = 16;
    sheet.getColumn(4).width = 16;
    sheet.getColumn(5).width = 22;
    sheet.getColumn(6).width = 24;
  }

  // Combined sheet when multiple dates exist
  if (recaps.length > 1) {
    const comb = workbook.addWorksheet("Gabungan Semua Tanggal", {
      views: [{ state: "frozen", xSplit: 2, ySplit: 2 }],
    });
    const totalCols = 2 + recaps.length * 2;
    comb.mergeCells(1, 1, 1, totalCols);
    const t = comb.getCell(1, 1);
    t.value = `REKAP GABUNGAN — ${regionName.toUpperCase()}`;
    t.font = { bold: true, size: 13 };
    comb.getRow(1).height = 26;

    const hRow = comb.getRow(2);
    hRow.height = 26;
    hRow.getCell(1).value = "No";
    hRow.getCell(2).value = "Nama Pegawai";
    styleHeaderCell(hRow.getCell(1));
    styleHeaderCell(hRow.getCell(2));

    recaps.forEach((recap, rIdx) => {
      const colStart = 3 + rIdx * 2;
      hRow.getCell(colStart).value = `${recap.dateStr}\nMasuk`;
      hRow.getCell(colStart + 1).value = `${recap.dateStr}\nPulang`;
      styleHeaderCell(hRow.getCell(colStart));
      styleHeaderCell(hRow.getCell(colStart + 1));
    });

    const masterCount = recaps[0].rows.length;
    for (let i = 0; i < masterCount; i++) {
      const r = comb.getRow(3 + i);
      r.height = 20;
      r.getCell(1).value = recaps[0].rows[i].index;
      r.getCell(2).value = recaps[0].rows[i].name;
      addThinBorder(r.getCell(1));
      addThinBorder(r.getCell(2));
      r.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
      r.getCell(2).alignment = { horizontal: "left", vertical: "middle" };

      recaps.forEach((recap, rIdx) => {
        const colStart = 3 + rIdx * 2;
        const row = recap.rows[i];
        const c1 = r.getCell(colStart);
        const c2 = r.getCell(colStart + 1);
        c1.value = row?.masuk || "";
        c2.value = row?.pulang || "";
        c1.alignment = { horizontal: "center", vertical: "middle" };
        c2.alignment = { horizontal: "center", vertical: "middle" };
        addThinBorder(c1);
        addThinBorder(c2);
      });
    }

    comb.getColumn(1).width = 6;
    comb.getColumn(2).width = 46;
    for (let c = 3; c <= totalCols; c++) {
      comb.getColumn(c).width = 15;
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileNameBase}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
