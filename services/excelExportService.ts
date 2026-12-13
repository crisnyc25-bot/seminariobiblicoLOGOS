/**
 * Exportación segura a Excel (.xlsx) usando ExcelJS (reemplazo seguro de xlsx).
 */
export async function exportJsonToExcel(
  rows: Record<string, unknown>[],
  filename: string,
  sheetName = 'Datos'
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Seminario Bíblico Logos';
  workbook.created = new Date();

  const safeSheetName = sheetName.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Datos';
  const worksheet = workbook.addWorksheet(safeSheetName);

  if (rows.length > 0) {
    const headers = Object.keys(rows[0]);
    worksheet.columns = headers.map((header) => {
      const maxLen = rows.reduce((max, row) => {
        const val = row[header];
        const len = val === null || val === undefined ? 0 : String(val).length;
        return Math.max(max, len);
      }, header.length);
      return {
        header,
        key: header,
        width: Math.min(Math.max(maxLen + 4, 12), 50)
      };
    });

    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true };

    for (const row of rows) {
      const sanitizedRow: Record<string, string | number | boolean | Date | null> = {};
      for (const key of headers) {
        const raw = row[key];
        if (raw === null || raw === undefined) {
          sanitizedRow[key] = '';
        } else if (typeof raw === 'string') {
          // Mitigar CSV/Excel formula injection en strings que comiencen con =, +, -, @
          sanitizedRow[key] = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
        } else if (typeof raw === 'number' || typeof raw === 'boolean' || raw instanceof Date) {
          sanitizedRow[key] = raw;
        } else {
          sanitizedRow[key] = JSON.stringify(raw);
        }
      }
      worksheet.addRow(sanitizedRow);
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const cleanName = filename.replace(/[^a-zA-Z0-9_\-.áéíóúÁÉÍÓÚñÑ ]/g, '_');
  link.href = url;
  link.download = cleanName.endsWith('.xlsx') ? cleanName : `${cleanName}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
