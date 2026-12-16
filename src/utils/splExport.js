import ExcelJS from 'exceljs';
import { LOGO_AGM_BASE64 } from '../assets/logos/logosBase64';

const ID_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const ID_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatShortDate(isoDate) {
  const parts = String(isoDate || '').split('-');
  if (parts.length !== 3) return isoDate || '-';
  return `${parts[2]}-${parts[1]}-${parts[0].slice(-2)}`;
}

function formatIndonesianDayDate(isoDate) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate || '-';
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  const dayName = ID_DAYS[dt.getDay()] || '';
  const monthName = ID_MONTHS[parts[1] - 1] || '';
  return `${dayName}, ${parts[2]} ${monthName} ${parts[0]}`;
}

function formatStatusLabel(row) {
  if (row.status === 'approved' || row.current_stage === 'completed') return 'Selesai (3/3 TTD)';
  if (row.status === 'rejected') return `Ditolak (${row.rejected_by_stage || '-'})`;
  if (row.status === 'revision') return `Revisi (${row.rejected_by_stage || '-'})`;
  if (row.current_stage === 'user') return 'Open - Menunggu TTD User';
  if (row.current_stage === 'supervisor') return 'Open - Menunggu Supervisor';
  if (row.current_stage === 'superintendent') return 'Open - Menunggu Superintendent';
  return 'Open';
}

function getIndonesianDayName(isoDate) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '-';
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return ID_DAYS[dt.getDay()] || '-';
}

function formatApprovalChainSummary(r) {
  const u = r.user_signer_name ? `User: ${r.user_signer_name}` : 'User: -';
  const s = r.supervisor_signer_name ? `Sup: ${r.supervisor_signer_name}` : 'Sup: -';
  const st = r.superintendent_signer_name ? `Supt: ${r.superintendent_signer_name}` : 'Supt: -';
  return `${u} | ${s} | ${st}`;
}

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
};

export async function exportSplRekapExcel({ records, site, startDate, endDate }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GA Core';
  wb.created = new Date();

  const totalHours = records.reduce((sum, r) => sum + Number(r.total_hours || 0), 0);
  const completedCount = records.filter((r) => r.status === 'approved').length;
  const openCount = records.filter((r) => r.status === 'open').length;

  // --- SHEET 1: REKAP SPL ---
  const ws = wb.addWorksheet(`Rekap SPL ${site}`, {
    views: [{ state: 'frozen', ySplit: 8 }]
  });

  ws.columns = [
    { key: 'no', width: 6 },
    { key: 'nik', width: 15 },
    { key: 'driver_name', width: 24 },
    { key: 'department', width: 14 },
    { key: 'spl_date', width: 14 },
    { key: 'day', width: 11 },
    { key: 'start_time', width: 12 },
    { key: 'end_time', width: 13 },
    { key: 'total_hours', width: 12 },
    { key: 'description', width: 34 },
    { key: 'requester_name', width: 22 },
    { key: 'status', width: 28 },
    { key: 'progress', width: 48 }
  ];

  // Title Banner
  ws.mergeCells('A1:M1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `REKAPITULASI SURAT PERINTAH LEMBUR (SPL) DRIVER — SITE ${site}`;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F5C56' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:M2');
  const subCell = ws.getCell('A2');
  subCell.value = `PT. ANTANG GUNUNG MERATUS  •  Periode: ${startDate} s/d ${endDate}  •  Diunduh: ${new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })}`;
  subCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F5C56' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4F1' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;

  ws.getRow(3).height = 8;

  // Compact KPI Summary Box (Rows 4-5)
  const kpiRows = [
    ['Site Operasional', site, 'Total Pengajuan', records.length, 'Selesai (3/3 TTD)', completedCount],
    ['Rentang Tanggal', `${startDate} s/d ${endDate}`, 'Total Jam Lembur', Number(totalHours.toFixed(2)), 'Open (Proses)', openCount]
  ];
  kpiRows.forEach((vals, idx) => {
    const rNum = 4 + idx;
    const row = ws.getRow(rNum);
    row.height = 20;
    const pairs = [
      [1, 2, vals[0], vals[1]],
      [4, 5, vals[2], vals[3]],
      [7, 8, vals[4], vals[5]]
    ];
    pairs.forEach(([cLabel, cVal, label, val]) => {
      const lc = row.getCell(cLabel);
      lc.value = label;
      lc.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF334155' } };
      lc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      lc.border = THIN_BORDER;
      lc.alignment = { vertical: 'middle', horizontal: 'left' };

      const vc = row.getCell(cVal);
      vc.value = val;
      vc.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      vc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
      vc.border = THIN_BORDER;
      vc.alignment = { vertical: 'middle', horizontal: typeof val === 'number' ? 'right' : 'left' };
      if (typeof val === 'number' && label.includes('Jam')) vc.numFmt = '#,##0.00';
    });
  });

  ws.getRow(6).height = 10;
  ws.getRow(7).height = 6;

  // Table Header (Row 8)
  const headers = [
    'No',
    'NIK',
    'Nama Driver',
    'Departemen',
    'Tanggal SPL',
    'Hari',
    'Jam Mulai',
    'Jam Berakhir',
    'Total Jam',
    'Keterangan / Uraian Tugas',
    'Nama User',
    'Status SPL',
    'Progres TTD (User | Supervisor | Superintendent)'
  ];
  const headerRow = ws.getRow(8);
  headerRow.height = 26;
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F5C56' } };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0F5C56' } },
      left: { style: 'thin', color: { argb: 'FF1E7A72' } },
      bottom: { style: 'medium', color: { argb: 'FF0A3F3B' } },
      right: { style: 'thin', color: { argb: 'FF1E7A72' } }
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  const firstDataRow = 9;
  records.forEach((r, idx) => {
    const rowNum = firstDataRow + idx;
    const row = ws.getRow(rowNum);
    row.height = 21;
    const isEven = idx % 2 === 1;
    const baseBg = isEven ? 'FFF8FAFC' : 'FFFFFFFF';
    const statusLabel = formatStatusLabel(r);

    const rowVals = [
      idx + 1,
      r.nik || '-',
      r.driver_name || '-',
      r.department || 'HCGA',
      r.spl_date || '-',
      getIndonesianDayName(r.spl_date),
      r.start_time || '-',
      r.end_time || '-',
      Number(r.total_hours || 0),
      r.description || '-',
      r.requester_name || '-',
      statusLabel,
      formatApprovalChainSummary(r)
    ];

    rowVals.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseBg } };
      cell.border = THIN_BORDER;

      if ([0, 1, 3, 4, 5, 6, 7].includes(cIdx)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (cIdx === 8) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '0.00';
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F5C56' } };
      } else if (cIdx === 11) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (r.status === 'approved' || r.current_stage === 'completed') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF065F46' } };
        } else if (r.status === 'rejected' || r.status === 'revision') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE4E6' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF9F1239' } };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF92400E' } };
        }
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      }
    });
  });

  const lastDataRow = firstDataRow + Math.max(0, records.length - 1);
  if (records.length > 0) {
    ws.autoFilter = `A8:M${lastDataRow}`;
    const totalRow = ws.getRow(lastDataRow + 1);
    totalRow.height = 24;
    for (let c = 1; c <= 13; c += 1) {
      const cell = totalRow.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4F1' } };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF0F5C56' } },
        bottom: { style: 'double', color: { argb: 'FF0F5C56' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
      };
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F5C56' } };
    }
    ws.mergeCells(`A${lastDataRow + 1}:H${lastDataRow + 1}`);
    const labelCell = totalRow.getCell(1);
    labelCell.value = 'TOTAL JAM LEMBUR';
    labelCell.alignment = { vertical: 'middle', horizontal: 'right' };

    const sumCell = totalRow.getCell(9);
    sumCell.value = { formula: `SUM(I${firstDataRow}:I${lastDataRow})` };
    sumCell.numFmt = '0.00';
    sumCell.alignment = { vertical: 'middle', horizontal: 'right' };

    const countCell = totalRow.getCell(10);
    countCell.value = `${records.length} Pengajuan SPL`;
    countCell.alignment = { vertical: 'middle', horizontal: 'left' };
  }

  // --- SHEET 2: RINGKASAN PER DRIVER ---
  const driverMap = new Map();
  records.forEach((r) => {
    const key = `${r.nik || '-'}__${r.driver_name || '-'}`;
    if (!driverMap.has(key)) {
      driverMap.set(key, {
        nik: r.nik || '-',
        name: r.driver_name || '-',
        department: r.department || 'HCGA',
        count: 0,
        hours: 0,
        approved: 0,
        open: 0,
        other: 0
      });
    }
    const item = driverMap.get(key);
    item.count += 1;
    item.hours += Number(r.total_hours || 0);
    if (r.status === 'approved') item.approved += 1;
    else if (r.status === 'open') item.open += 1;
    else item.other += 1;
  });

  const driverList = Array.from(driverMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'id'));
  const wsSummary = wb.addWorksheet('Ringkasan per Driver', {
    views: [{ state: 'frozen', ySplit: 4 }]
  });
  wsSummary.columns = [
    { key: 'no', width: 6 },
    { key: 'nik', width: 15 },
    { key: 'name', width: 25 },
    { key: 'department', width: 14 },
    { key: 'count', width: 13 },
    { key: 'hours', width: 18 },
    { key: 'approved', width: 11 },
    { key: 'open', width: 11 },
    { key: 'other', width: 14 }
  ];

  wsSummary.mergeCells('A1:I1');
  const sTitle = wsSummary.getCell('A1');
  sTitle.value = `RINGKASAN JAM LEMBUR PER DRIVER — SITE ${site}`;
  sTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  sTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F5C56' } };
  sTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsSummary.getRow(1).height = 28;

  wsSummary.mergeCells('A2:I2');
  const sSub = wsSummary.getCell('A2');
  sSub.value = `Periode: ${startDate} s/d ${endDate}`;
  sSub.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F5C56' } };
  sSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4F1' } };
  sSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsSummary.getRow(2).height = 20;
  wsSummary.getRow(3).height = 8;

  const sHeaders = ['No', 'NIK', 'Nama Driver', 'Departemen', 'Jumlah SPL', 'Total Jam Lembur', 'Selesai', 'Open', 'Revisi / Tolak'];
  const sHeaderRow = wsSummary.getRow(4);
  sHeaderRow.height = 25;
  sHeaders.forEach((h, idx) => {
    const cell = sHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F5C56' } };
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  driverList.forEach((d, idx) => {
    const row = wsSummary.getRow(5 + idx);
    row.height = 21;
    const bg = idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
    const vals = [idx + 1, d.nik, d.name, d.department, d.count, Number(d.hours.toFixed(2)), d.approved, d.open, d.other];
    vals.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = THIN_BORDER;
      if ([0, 1, 3, 4, 6, 7, 8].includes(cIdx)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (cIdx === 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '0.00';
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F5C56' } };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  if (driverList.length > 0) {
    const sFirst = 5;
    const sLast = 4 + driverList.length;
    wsSummary.autoFilter = `A4:I${sLast}`;
    const sTot = wsSummary.getRow(sLast + 1);
    sTot.height = 24;
    for (let c = 1; c <= 9; c += 1) {
      const cell = sTot.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4F1' } };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF0F5C56' } },
        bottom: { style: 'double', color: { argb: 'FF0F5C56' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
      };
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F5C56' } };
    }
    wsSummary.mergeCells(`A${sLast + 1}:D${sLast + 1}`);
    sTot.getCell(1).value = 'TOTAL';
    sTot.getCell(1).alignment = { vertical: 'middle', horizontal: 'right' };

    [5, 6, 7, 8, 9].forEach((cIdx) => {
      const colLetter = String.fromCharCode(64 + cIdx);
      const cell = sTot.getCell(cIdx);
      cell.value = { formula: `SUM(${colLetter}${sFirst}:${colLetter}${sLast})` };
      cell.alignment = { vertical: 'middle', horizontal: cIdx === 6 ? 'right' : 'center' };
      if (cIdx === 6) cell.numFmt = '0.00';
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Rekap_SPL_${site}_${startDate}_sd_${endDate}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportSplDailyFormReport({
  records,
  site,
  startDate,
  endDate,
  hcSectHeadName = 'Andi Chaerul Akbar'
}) {
  const groupedByDate = new Map();
  records.forEach((r) => {
    const key = r.spl_date || 'Tanpa Tanggal';
    if (!groupedByDate.has(key)) groupedByDate.set(key, []);
    groupedByDate.get(key).push(r);
  });

  const dateKeys = Array.from(groupedByDate.keys()).sort();
  if (dateKeys.length === 0) return false;

  const pagesHtml = dateKeys
    .map((dateKey, pageIdx) => {
      const dayRecords = groupedByDate.get(dateKey) || [];
      const first = dayRecords[0] || {};
      const departments = Array.from(new Set(dayRecords.map((r) => r.department || 'HCGA'))).join(', ');
      const descriptions = Array.from(
        new Set(dayRecords.map((r) => String(r.description || '').trim()).filter(Boolean))
      ).join('; ') || '-';

      // Pick representative signers for the day's form
      const userSignedRec = dayRecords.find((r) => r.user_signature_data) || first;
      const supSignedRec = dayRecords.find((r) => r.supervisor_signature_data) || first;
      const suptSignedRec = dayRecords.find((r) => r.superintendent_signature_data) || first;

      const userSigImg = userSignedRec.user_signature_data
        ? `<img src="${userSignedRec.user_signature_data}" class="sig-img" alt="TTD User" />`
        : '<div class="sig-empty"></div>';
      const supSigImg = supSignedRec.supervisor_signature_data
        ? `<img src="${supSignedRec.supervisor_signature_data}" class="sig-img" alt="TTD Supervisor" />`
        : '<div class="sig-empty"></div>';
      const suptSigImg = suptSignedRec.superintendent_signature_data
        ? `<img src="${suptSignedRec.superintendent_signature_data}" class="sig-img" alt="TTD Superintendent" />`
        : '<div class="sig-empty"></div>';

      const rowsHtml = dayRecords
        .map(
          (r, i) => `
          <tr>
            <td class="center">${i + 1}</td>
            <td class="mono">${escapeHtml(r.nik)}</td>
            <td>${escapeHtml(r.driver_name)}</td>
            <td class="center">Driver</td>
            <td class="center mono">${escapeHtml(r.start_time)}</td>
            <td class="center mono">${escapeHtml(r.end_time)}</td>
            <td class="center mono">${Number(r.total_hours || 0)}</td>
            <td class="center">${r.user_signature_data ? '✓' : ''}</td>
            <td class="center mono">#${r.id}</td>
          </tr>`
        )
        .join('');

      const emptyRowsCount = Math.max(0, 4 - dayRecords.length);
      const fillerHtml = Array.from({ length: emptyRowsCount })
        .map(
          () => `
          <tr>
            <td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td>
          </tr>`
        )
        .join('');

      const pageBreakClass = pageIdx < dateKeys.length - 1 ? 'page-break' : '';

      return `
      <div class="spl-page ${pageBreakClass}">
        <table class="doc-header">
          <tr>
            <td class="logo-cell" rowspan="2">
              <img src="${LOGO_AGM_BASE64}" class="company-logo" alt="PT Antang Gunung Meratus" />
            </td>
            <td class="title-cell" colspan="2">
              <div class="title-main">FORMULIR</div>
              <div class="title-sub">SURAT PERINTAH LEMBUR HARI KERJA</div>
            </td>
          </tr>
          <tr>
            <td class="meta-cell">
              <div><strong>No. Dokumen</strong> : FRM/HR/X-2023/010</div>
              <div><strong>Tanggal Terbit</strong> : 23 Oktober 2023</div>
            </td>
            <td class="meta-cell">
              <div><strong>Revisi</strong> : 0</div>
              <div><strong>Level</strong> : 04</div>
            </td>
          </tr>
        </table>

        <table class="info-table">
          <tr>
            <td class="info-label">Tanggal SPL</td>
            <td class="info-val">: ${escapeHtml(formatShortDate(dateKey))} (Site ${escapeHtml(site)})</td>
          </tr>
          <tr>
            <td class="info-label">Departemen</td>
            <td class="info-val">: ${escapeHtml(departments)}</td>
          </tr>
          <tr>
            <td class="info-label">Hari dan Tanggal Lembur</td>
            <td class="info-val">: ${escapeHtml(formatIndonesianDayDate(dateKey))}</td>
          </tr>
          <tr>
            <td class="info-label">Uraian Tugas Lembur</td>
            <td class="info-val">: ${escapeHtml(descriptions)}</td>
          </tr>
        </table>

        <div class="intro-line">Memberikan perintah lembur kepada :</div>

        <table class="worker-table">
          <thead>
            <tr>
              <th rowspan="2" style="width:32px;">No</th>
              <th rowspan="2" style="width:90px;">NIK</th>
              <th rowspan="2">Nama Pekerja</th>
              <th rowspan="2" style="width:70px;">Jabatan</th>
              <th colspan="3">Jam Lembur</th>
              <th rowspan="2" style="width:65px;">Paraf Pekerja</th>
              <th rowspan="2" style="width:82px;">No Pengajuan</th>
            </tr>
            <tr>
              <th style="width:65px;">Jam Mulai</th>
              <th style="width:65px;">Jam Berakhir</th>
              <th style="width:55px;">Total Jam</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            ${fillerHtml}
          </tbody>
        </table>

        <table class="sig-table">
          <tr>
            <th>Diketahui Oleh</th>
            <th>Diketahui Oleh</th>
            <th>Disetujui Oleh</th>
            <th>Diketahui Oleh</th>
          </tr>
          <tr>
            <td>
              <div class="sig-box">${userSigImg}</div>
              <div class="sig-name">${escapeHtml(userSignedRec.user_signer_name || userSignedRec.requester_name || '....................')}</div>
              <div class="sig-role">User</div>
            </td>
            <td>
              <div class="sig-box">${supSigImg}</div>
              <div class="sig-name">${escapeHtml(supSignedRec.supervisor_signer_name || 'Kamila Adhiba')}</div>
              <div class="sig-role">Supervisor</div>
            </td>
            <td>
              <div class="sig-box">${suptSigImg}</div>
              <div class="sig-name">${escapeHtml(suptSignedRec.superintendent_signer_name || 'Ari Susanto')}</div>
              <div class="sig-role">Superintendent</div>
            </td>
            <td>
              <div class="sig-box"><div class="sig-empty"></div></div>
              <div class="sig-name">${escapeHtml(hcSectHeadName || 'Andi Chaerul Akbar')}</div>
              <div class="sig-role">HC Sect. Head</div>
            </td>
          </tr>
        </table>
      </div>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Form Report SPL Harian ${escapeHtml(site)} (${escapeHtml(startDate)} s/d ${escapeHtml(endDate)})</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 0; padding: 0; font-size: 11px; }
    .spl-page { width: 100%; }
    .page-break { page-break-after: always; }
    table { width: 100%; border-collapse: collapse; }
    .doc-header td { border: 1px solid #111827; padding: 6px 8px; }
    .logo-cell { width: 28%; text-align: center; vertical-align: middle; }
    .company-logo { max-width: 150px; max-height: 58px; object-fit: contain; }
    .title-cell { background: #56b4e9; text-align: center; color: #0f172a; padding: 10px 8px; }
    .title-main { font-size: 13px; font-weight: 700; letter-spacing: 0.4px; }
    .title-sub { font-size: 13px; font-weight: 700; margin-top: 2px; }
    .meta-cell { font-size: 10px; line-height: 1.5; width: 36%; }
    .info-table { margin-top: 12px; }
    .info-table td { padding: 3px 4px; font-size: 11px; vertical-align: top; }
    .info-label { width: 165px; font-weight: 600; }
    .intro-line { margin-top: 10px; margin-bottom: 6px; font-size: 11px; }
    .worker-table th, .worker-table td { border: 1px solid #111827; padding: 5px 6px; font-size: 10.5px; }
    .worker-table th { background: #f8fafc; font-weight: 700; text-align: center; }
    .center { text-align: center; }
    .mono { font-family: 'Courier New', monospace; }
    .sig-table { margin-top: 14px; width: 88%; }
    .sig-table th, .sig-table td { border: 1px solid #111827; width: 25%; text-align: center; padding: 5px; }
    .sig-table th { font-size: 10.5px; font-weight: 700; background: #f8fafc; }
    .sig-box { height: 64px; display: flex; align-items: center; justify-content: center; }
    .sig-img { max-height: 58px; max-width: 115px; object-fit: contain; }
    .sig-empty { height: 58px; }
    .sig-name { font-size: 10.5px; font-weight: 600; border-bottom: 1px dotted #475569; padding-bottom: 2px; margin: 2px 6px 3px; }
    .sig-role { font-size: 10px; font-weight: 700; }
  </style>
</head>
<body>
  ${pagesHtml}
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 250);
    };
  </script>
</body>
</html>`;

  const printWin = window.open('', '_blank', 'width=960,height=720');
  if (!printWin) return false;
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  return true;
}
