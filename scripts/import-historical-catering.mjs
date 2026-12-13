import 'dotenv/config';
import { query, pool } from '../server/db.js';
import { createInvoiceService } from '../server/invoiceService.js';

const MONTHS = {
  januari: 1, februari: 2, feberuari: 2, maret: 3, april: 4, mei: 5, juni: 6,
  juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12,
};

function lastDayOfMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function makeDates(year, month, periodeNum, customPeriodLabel) {
  const m = pad2(month);
  const last = pad2(lastDayOfMonth(year, month));
  if (periodeNum === 1) {
    return {
      periode_start: `${year}-${m}-01`,
      periode_end: `${year}-${m}-15`,
      tgl_berkas: `${year}-${m}-16`,
      period: customPeriodLabel || `Periode 1 (01-15 ${m}/${year})`,
    };
  }
  if (periodeNum === 2) {
    return {
      periode_start: `${year}-${m}-16`,
      periode_end: `${year}-${m}-${last}`,
      tgl_berkas: `${year}-${m}-${last}`,
      period: customPeriodLabel || `Periode 2 (16-${last} ${m}/${year})`,
    };
  }
  return {
    periode_start: `${year}-${m}-01`,
    periode_end: `${year}-${m}-${last}`,
    tgl_berkas: `${year}-${m}-${last}`,
    period: customPeriodLabel || `Periode ${periodeNum}`,
  };
}

function normalizeVendor(raw) {
  const v = String(raw || '').trim();
  if (!v) return '';
  if (/^manggala raya$/i.test(v)) return 'Manggala Raya Catering';
  if (/^sandaga$/i.test(v)) return 'Sandaga';
  if (/^ila miawa$/i.test(v)) return 'Ila Miawa';
  if (/^moms ainun$/i.test(v)) return 'Moms Ainun';
  if (/^gemoy$/i.test(v)) return 'Gemoy';
  return v;
}

function slug(s) {
  return String(s).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 16);
}

// 1. Sheet: Rekap Catering IDMG 2025-2026
// [bulan, periode, tahun, vendor, qty, dpp, pbjt, catatan]
const IDMG_ROWS = [
  ['Januari', 1, 2025, 'Manggala Raya', 5250, 105125000, 10512500, ''],
  ['Januari', 2, 2025, 'Sandaga', 5657, 113140000, 11314000, ''],
  ['Januari', 1, 2025, 'Ila Miawa', 556, 11120000, 0, ''],
  ['Januari', 2, 2025, 'Ila Miawa', 671, 13420000, 0, ''],
  ['Februari', 1, 2025, 'Manggala Raya', 5508, 110630000, 11063000, ''],
  ['Februari', 2, 2025, 'Sandaga', 4999, 100610000, 10061000, ''],
  ['Februari', 1, 2025, 'Ila Miawa', 627, 12540000, 0, ''],
  ['Februari', 2, 2025, 'Ila Miawa', 550, 11000000, 0, ''],
  ['Maret', 1, 2025, 'Manggala Raya', 7931, 159800000, 15980000, 'Snack Takjil'],
  ['Maret', 2, 2025, 'Sandaga', 7588, 151160000, 15116000, 'Snack Takjil'],
  ['Maret', 1, 2025, 'Ila Miawa', 773, 19780000, 0, 'Snack Takjil'],
  ['Maret', 2, 2025, 'Ila Miawa', 720, 18432000, 0, 'Snack Takjil'],
  ['April', 1, 2025, 'Manggala Raya', 5035, 100730000, 10073000, ''],
  ['April', 2, 2025, 'Sandaga', 5252, 105580000, 10558000, ''],
  ['April', 1, 2025, 'Ila Miawa', 574, 11480000, 0, ''],
  ['April', 2, 2025, 'Ila Miawa', 615, 12300000, 0, ''],
  ['Mei', 1, 2025, 'Manggala Raya', 5391, 107920000, 10792000, ''],
  ['Mei', 2, 2025, 'Sandaga', 5925, 118500000, 11850000, ''],
  ['Mei', 1, 2025, 'Ila Miawa', 587, 11740000, 0, ''],
  ['Mei', 2, 2025, 'Ila Miawa', 615, 12300000, 0, ''],
  ['Juni', 1, 2025, 'Manggala Raya', 5402, 108280000, 10828000, ''],
  ['Juni', 2, 2025, 'Sandaga', 5742, 115240000, 11524000, ''],
  ['Juni', 1, 2025, 'Ila Miawa', 632, 10640000, 0, ''],
  ['Juni', 2, 2025, 'Ila Miawa', 587, 11740000, 0, ''],
  ['Juli', 1, 2025, 'Manggala Raya', 6079, 122090000, 12209000, ''],
  ['Juli', 2, 2025, 'Sandaga', 6534, 130890000, 13089000, ''],
  ['Juli', 1, 2025, 'Ila Miawa', 575, 11500000, 0, ''],
  ['Juli', 2, 2025, 'Ila Miawa', 580, 11600000, 0, ''],
  ['Agustus', 1, 2025, 'Manggala Raya', 5777, 116040000, 11604000, ''],
  ['Agustus', 2, 2025, 'Sandaga', 6544, 134295000, 13429500, ''],
  ['Agustus', 1, 2025, 'Ila Miawa', 452, 9040000, 0, ''],
  ['Agustus', 2, 2025, 'Ila Miawa', 506, 10120000, 0, ''],
  ['September', 1, 2025, 'Manggala Raya', 5923, 119035000, 11903500, ''],
  ['September', 2, 2025, 'Sandaga', 5587, 111970000, 11197000, ''],
  ['September', 1, 2025, 'Ila Miawa', 515, 10300000, 0, ''],
  ['September', 2, 2025, 'Ila Miawa', 376, 7520000, 0, ''],
  ['Oktober', 1, 2025, 'Manggala Raya', 5504, 110200000, 11020000, ''],
  ['Oktober', 2, 2025, 'Sandaga', 6177, 123860000, 12386000, ''],
  ['Oktober', 1, 2025, 'Ila Miawa', 281, 5620000, 0, ''],
  ['Oktober', 2, 2025, 'Ila Miawa', 297, 5940000, 0, ''],
  ['November', 1, 2025, 'Manggala Raya', 5664, 114100000, 11410000, ''],
  ['November', 2, 2025, 'Sandaga', 5853, 117390000, 11739000, ''],
  ['November', 1, 2025, 'Ila Miawa', 270, 5400000, 0, ''],
  ['November', 2, 2025, 'Ila Miawa', 275, 5500000, 0, ''],
  ['Desember', 1, 2025, 'Manggala Raya', 5886, 117745000, 11774500, ''],
  ['Desember', 2, 2025, 'Sandaga', 6313, 126260000, 12626000, ''],
  ['Desember', 1, 2025, 'Ila Miawa', 280, 5600000, 0, ''],
  ['Desember', 2, 2025, 'Ila Miawa', 302, 6040000, 0, ''],
  ['Januari', 1, 2026, 'Manggala Raya', 5726, 114805000, 11480500, ''],
  ['Januari', 2, 2026, 'Sandaga', 6378, 146380000, 14638000, ''],
  ['Januari', 1, 2026, 'Ila Miawa', 295, 5900000, 0, ''],
  ['Januari', 2, 2026, 'Ila Miawa', 309, 6180000, 0, ''],
  ['Februari', 1, 2026, 'Manggala Raya', 5721, 114420000, 11442000, ''],
  ['Februari', 2, 2026, 'Sandaga', 6035, 126775000, 12677500, ''],
  ['Februari', 1, 2026, 'Ila Miawa', 292, 5840000, 0, ''],
  ['Februari', 2, 2026, 'Ila Miawa', 466, 9320000, 0, ''],
  ['Maret', 1, 2026, 'Manggala Raya', 7163, 151470000, 15147000, ''],
  ['Maret', 2, 2026, 'Sandaga', 6181, 126065000, 12606500, ''],
  ['Maret', 1, 2026, 'Ila Miawa', 630, 12600000, 0, ''],
  ['Maret', 2, 2026, 'Ila Miawa', 442, 8840000, 0, ''],
  ['April', 1, 2026, 'Manggala Raya', 5680, 113600000, 11360000, ''],
  ['April', 2, 2026, 'Sandaga', 5625, 112500000, 11250000, ''],
  ['April', 1, 2026, 'Ila Miawa', 359, 7180000, 0, ''],
  ['April', 2, 2026, 'Ila Miawa', 360, 7200000, 0, ''],
  ['Mei', 1, 2026, 'Manggala Raya', 5471, 109420000, 10942000, ''],
  ['Mei', 2, 2026, 'Sandaga', 5797, 115940000, 11594000, ''],
  ['Mei', 1, 2026, 'Ila Miawa', 349, 6980000, 0, ''],
  ['Mei', 2, 2026, 'Ila Miawa', 361, 7220000, 0, ''],
  ['Juni', 1, 2026, 'Manggala Raya', 5426, 108520000, 10852000, ''],
  ['Juni', 2, 2026, 'Sandaga', 5449, 108980000, 10898000, ''],
  ['Juni', 1, 2026, 'Ila Miawa', 334, 6680000, 0, ''],
  ['Juni', 2, 2026, 'Ila Miawa', 340, 6800000, 0, ''],
  ['Juli', 1, 2026, 'Manggala Raya', 5525, 110500000, 11050000, ''],
  ['Juli', 2, 2026, 'Sandaga', 5880, 117600000, 11760000, ''],
  ['Juli', 1, 2026, 'Ila Miawa', 345, 6900000, 0, ''],
  ['Juli', 2, 2026, 'Ila Miawa', 368, 7360000, 0, ''],
  ['Agustus', 1, 2026, 'Manggala Raya', 5024, 100480000, 10048000, ''],
  ['Agustus', 2, 2026, 'Sandaga', 5519, 110380000, 11038000, ''],
  ['Agustus', 1, 2026, 'Ila Miawa', 356, 7120000, 0, ''],
  ['Agustus', 2, 2026, 'Ila Miawa', 346, 6920000, 0, ''],
  ['September', 1, 2026, 'Manggala Raya', 5386, 107720000, 10772000, ''],
  ['September', 2, 2026, 'Sandaga', 5710, 114200000, 11420000, ''],
  ['September', 1, 2026, 'Ila Miawa', 338, 6760000, 0, ''],
  ['September', 2, 2026, 'Ila Miawa', 361, 7220000, 0, ''],
  ['Oktober', 1, 2026, 'Manggala Raya', 3793, 112600000, 11260000, ''],
  ['Oktober', 2, 2026, 'Sandaga', 5710, 114200000, 11420000, ''],
  ['Oktober', 1, 2026, 'Ila Miawa', 342, 6840000, 0, ''],
  ['Oktober', 2, 2026, 'Ila Miawa', 357, 7140000, 0, ''],
  ['November', 1, 2026, 'Manggala Raya', 5769, 115380000, 11538000, ''],
  ['November', 1, 2026, 'Ila Miawa', 330, 6600000, 0, ''],
];

// 2. Sheet: Rekap Catering Moms Ainuns LBCT (2025)
const MOMS_2025_ROWS = [
  ['Januari', 1, 5600, 112000000, ''],
  ['Januari', 2, 7064, 141280000, ''],
  ['Februari', 1, 6483, 129660000, ''],
  ['Februari', 2, 5710, 114200000, ''],
  ['Maret', 1, 4695, 117375000, 'Ramadhan'],
  ['Maret', 2, 3870, 96750000, 'Ramadhan'],
  ['April', 1, 3900, 78000000, ''],
  ['April', 2, 5199, 103980000, ''],
  ['Mei', 1, 5074, 101480000, ''],
  ['Mei', 2, 4881, 97620000, ''],
  ['Juni', 1, 5271, 105420000, ''],
  ['Juni', 2, 4804, 96080000, ''],
  ['Juli', 1, 4900, 98000000, ''],
  ['Juli', 2, 4709, 94180000, ''],
  ['Agustus', 1, 4589, 91780000, ''],
  ['Agustus', 2, 4523, 90460000, ''],
  ['September', 1, 3694, 73880000, ''],
  ['September', 2, 3796, 75920000, ''],
  ['Oktober', 1, 4897, 97940000, ''],
  ['Oktober', 2, 4963, 99260000, ''],
  ['November', 1, 4885, 97700000, ''],
  ['November', 2, 5244, 104880000, ''],
  ['Desember', 1, 4411, 88220000, ''],
  ['Desember', 2, 4609, 92180000, ''],
];

// 3. Sheet: Rekap Catering SPCT 2025-2026
const SPCT_ROWS = [
  ['Januari', 1, 2025, 3390, 105125000, 10512500, ''],
  ['Januari', 2, 2025, 3380, 67600000, 6760000, ''],
  ['Januari', 3, 2025, 3390, 67800000, 0, ''],
  ['Februari', 1, 2025, 3390, 110630000, 11063000, ''],
  ['Februari', 2, 2025, 3380, 100610000, 10061000, ''],
  ['Februari', 3, 2025, 3041, 60820000, 0, ''],
  ['Maret', 1, 2025, 3380, 159800000, 15980000, 'Snack Takjil'],
  ['Maret', 2, 2025, 3380, 151160000, 15116000, 'Snack Takjil'],
  ['Maret', 3, 2025, 3729, 19780000, 0, 'Snack Takjil'],
  ['April', 1, 2025, 3390, 100730000, 10073000, ''],
  ['April', 2, 2025, 3370, 105580000, 10558000, ''],
  ['April', 3, 2025, 3380, 67600000, 0, ''],
  ['Mei', 1, 2025, 3050, 107920000, 10792000, ''],
  ['Mei', 2, 2025, 3050, 118500000, 11850000, ''],
  ['Mei', 3, 2025, 3350, 67000000, 0, ''],
  ['Juni', 1, 2025, 3450, 108280000, 10828000, ''],
  ['Juni', 2, 2025, 3600, 115240000, 11524000, ''],
  ['Juni', 3, 2025, 3750, 10640000, 0, ''],
  ['Juli', 1, 2025, 3900, 122090000, 12209000, ''],
  ['Juli', 2, 2025, 3041, 130890000, 13089000, ''],
  ['Juli', 3, 2025, 3380, 11500000, 0, ''],
  ['Agustus', 1, 2025, 3606, 116040000, 11604000, ''],
  ['Agustus', 2, 2025, 3776, 134295000, 13429500, ''],
  ['Agustus', 3, 2025, 3380, 67600000, 0, ''],
  ['September', 1, 2025, 3380, 119035000, 11903500, ''],
  ['September', 2, 2025, 3390, 111970000, 11197000, ''],
  ['September', 3, 2025, 3380, 67600000, 0, ''],
  ['Oktober', 1, 2025, 3390, 110200000, 11020000, ''],
  ['Oktober', 2, 2025, 3390, 123860000, 12386000, ''],
  ['Oktober', 3, 2025, 3380, 67600000, 0, ''],
  ['November', 1, 2025, 3041, 114100000, 11410000, ''],
  ['November', 2, 2025, 3380, 117390000, 11739000, ''],
  ['November', 3, 2025, 3380, 67600000, 0, ''],
  ['Desember', 1, 2025, 3729, 117745000, 11774500, ''],
  ['Desember', 2, 2025, 3390, 126260000, 12626000, ''],
  ['Desember', 3, 2025, 3390, 5600000, 0, ''],
  ['Januari', 1, 2026, 3100, 114805000, 11480500, ''],
  ['Januari', 2, 2026, 3100, 146380000, 14638000, ''],
  ['Januari', 3, 2026, 3410, 5900000, 0, ''],
  ['Februari', 1, 2026, 3100, 114420000, 11442000, ''],
  ['Februari', 2, 2026, 3100, 126775000, 12677500, ''],
  ['Februari', 3, 2026, 2480, 5840000, 0, ''],
  ['Maret', 1, 2026, 3100, 151470000, 15147000, ''],
  ['Maret', 2, 2026, 3100, 126065000, 12606500, ''],
  ['Maret', 3, 2026, 3100, 12600000, 0, ''],
  ['April', 2, 2026, 3100, 113600000, 11360000, ''],
  ['April', 3, 2026, 3100, 7180000, 0, ''],
  ['Mei', 1, 2026, 3700, 109420000, 10942000, ''],
  ['Mei', 2, 2026, 3700, 115940000, 11594000, ''],
  ['Mei', 3, 2026, 4070, 6980000, 0, ''],
  ['Juni', 1, 2026, 3700, 108520000, 10852000, ''],
  ['Juni', 2, 2026, 3700, 108980000, 10898000, ''],
  ['Juni', 3, 2026, 3700, 6680000, 0, ''],
  ['Juli', 1, 2026, 3700, 110500000, 11050000, ''],
  ['Juli', 2, 2026, 3700, 117600000, 11760000, ''],
  ['Juli', 3, 2026, 4070, 6900000, 0, ''],
  ['Agustus', 1, 2026, 3740, 100480000, 10048000, ''],
  ['Agustus', 2, 2026, 3690, 110380000, 11038000, ''],
  ['Agustus', 3, 2026, 3690, 7120000, 0, ''],
  ['September', 1, 2026, 3690, 107720000, 10772000, ''],
  ['September', 2, 2026, 3690, 114200000, 11420000, ''],
  ['September', 3, 2026, 3490, 6760000, 0, ''],
  ['Oktober', 1, 2026, 3690, 107720000, 10772000, ''],
  ['Oktober', 2, 2026, 3690, 114200000, 11420000, ''],
  ['Oktober', 3, 2026, 3490, 6760000, 0, ''],
];

// 4. Sheet: GEMOY (LBCT, 2026)
const GEMOY_2026_ROWS = [
  ['Januari', 1, '01-14 JANUARI 2026', 6409, 138491000],
  ['Januari', 2, '15-31 JANUARI 2026', 8200, 174336000],
  ['Februari', 1, '01-14 FEBRUARI 2026', 6731, 143013000],
  ['Februari', 2, '15-28 FEBRUARI 2026', 9288, 200099000],
  ['Maret', 1, '01-14 MARET 2026', 10033, 216293000],
  ['Maret', 2, '15-25 MARET 2026', 5570, 121740500],
  ['Mei', 1, '01-14 MEI 2026', 6733, 143002000],
  ['Mei', 2, '16-31 MEI 2026', 8546, 181039000],
  ['Juni', 1, '01-14 JUNI 2026', 6615, 141979000],
  ['Juni', 2, '15-30 JUNI 2026', 7734, 166054000],
  ['Juli', 1, '01-14 JULI 2026', 6789, 145252000],
  ['Juli', 2, '15-31 JULI 2026', 8292, 176312000],
  ['Agustus', 1, '01-14 AGUSTUS 2026', 6192, 134986500],
  ['Agustus', 2, '15-31 AGUSTUS 2026', 7888, 168929000],
  ['September', 1, '01-14 SEPTEMBER 2026', 7243, 152881000],
  ['September', 2, '15-30 SEPTEMBER 2026', 8625, 181945000],
  ['Oktober', 1, '01-14 OKTOBER 2026', 7423, 156671000],
  ['Oktober', 2, '16-31 OKTOBER 2026', 9195, 193894000],
  ['November', 1, '01-14 NOVEMBER 2026', 6905, 147640000],
];

// 5. Sheet: MOMS AINUN (Mess Terpadu Rumintin / IDMG, 2026)
const MOMS_2026_ROWS = [
  ['Januari', 1, '01-15 JANUARI 2026', 5001, 102357000],
  ['Januari', 2, '16-31 JANUARI 2026', 4978, 101347000],
  ['Februari', 1, '01-15 FEBRUARI 2026', 4121, 83589000],
  ['Februari', 2, '16-28 FEBRUARI 2026', 4122, 96826000],
  ['Maret', 1, '01-15 MARET 2026', 4340, 104795000],
  ['Maret', 2, '16-31 MARET 2026', 5605, 117075000],
  ['April', 1, '01-15 APRIL 2026', 11224, 224480000],
  ['April', 2, '16-30 APRIL 2026', 12127, 242540000],
  ['Mei', 1, '01-15 MEI 2026', 5200, 104000000],
  ['Mei', 2, '16-19 & 29-31 MEI 2026', 2080, 41600000],
  ['Juni', 1, '01-15 JUNI 2026', 5011, 100220000],
  ['Juni', 2, '16-30 JUNI 2026', 4807, 96140000],
  ['Juli', 1, '01-15 JULI 2026', 5177, 103540000],
  ['Juli', 2, '16-31 JULI 2026', 5379, 107580000],
  ['Agustus', 1, '01-15 AGUSTUS 2026', 5122, 102440000],
  ['Agustus', 2, '16-31 AGUSTUS 2026', 4791, 102280000],
  ['September', 1, '01-15 SEPTEMBER 2026', 4875, 97500000],
  ['September', 2, '16-30 SEPTEMBER 2026', 5009, 100180000],
  ['Oktober', 1, '01-15 OKTOBER 2026', 3658, 73160000],
  ['Oktober', 2, '16-31 OKTOBER 2026', 3587, 105920000],
  ['November', 1, '1-15 November 2026', 3528, 93120000],
];

async function run() {
  const svc = createInvoiceService(query);
  const items = [];

  for (const [bulan, periode, tahun, rawVendor, qty, dpp, pbjt, catatan] of IDMG_ROWS) {
    const m = MONTHS[bulan.toLowerCase()];
    const vendor = normalizeVendor(rawVendor);
    const dates = makeDates(tahun, m, periode);
    items.push({
      invoice_number: `HIST-CAT-IDMG-${tahun}-${pad2(m)}-P${periode}-${slug(vendor)}`,
      vendor,
      category: 'Catering',
      site: 'IDMG',
      amount: dpp,
      qty,
      qty_unit: 'Pax',
      pbjt_amount: pbjt,
      status: 'PAID',
      notes: catatan || 'Rekap Historis Catering IDMG 2025-2026',
      ...dates,
    });
  }

  for (const [bulan, periode, qty, totalHarga, catatan] of MOMS_2025_ROWS) {
    const m = MONTHS[bulan.toLowerCase()];
    const vendor = 'Moms Ainun';
    const dates = makeDates(2025, m, periode);
    items.push({
      invoice_number: `HIST-CAT-LBCT-2025-${pad2(m)}-P${periode}-MOMS-AINUN`,
      vendor,
      category: 'Catering',
      site: 'LBCT',
      amount: totalHarga,
      qty,
      qty_unit: 'Pax',
      pbjt_amount: 0,
      status: 'PAID',
      notes: catatan || 'Rekap Historis Catering Moms Ainun LBCT 2025',
      ...dates,
    });
  }

  for (const [bulan, periode, tahun, qty, dpp, pbjt, catatan] of SPCT_ROWS) {
    const m = MONTHS[bulan.toLowerCase()];
    const vendor = 'Catering SPCT';
    const dates = makeDates(tahun, m, periode);
    items.push({
      invoice_number: `HIST-CAT-SPCT-${tahun}-${pad2(m)}-P${periode}-SPCT`,
      vendor,
      category: 'Catering',
      site: 'SPCT',
      amount: dpp,
      qty,
      qty_unit: 'Pax',
      pbjt_amount: pbjt,
      status: 'PAID',
      notes: catatan || 'Rekap Historis Catering SPCT 2025-2026',
      ...dates,
    });
  }

  for (const [bulan, periode, periodLabel, qty, total] of GEMOY_2026_ROWS) {
    const m = MONTHS[bulan.toLowerCase()];
    const vendor = 'Gemoy';
    const dates = makeDates(2026, m, periode, periodLabel);
    items.push({
      invoice_number: `HIST-CAT-LBCT-2026-${pad2(m)}-P${periode}-GEMOY`,
      vendor,
      category: 'Catering',
      site: 'LBCT',
      amount: total,
      qty,
      qty_unit: 'Pax',
      pbjt_amount: 0,
      status: 'PAID',
      notes: 'Rekap Historis Catering Gemoy LBCT 2026',
      ...dates,
    });
  }

  for (const [bulan, periode, periodLabel, qty, total] of MOMS_2026_ROWS) {
    const m = MONTHS[bulan.toLowerCase()];
    const vendor = 'Moms Ainun';
    const dates = makeDates(2026, m, periode, periodLabel);
    items.push({
      invoice_number: `HIST-CAT-IDMG-2026-${pad2(m)}-P${periode}-MOMS-AINUN`,
      vendor,
      category: 'Catering',
      site: 'IDMG',
      amount: total,
      qty,
      qty_unit: 'Pax',
      pbjt_amount: 0,
      status: 'PAID',
      notes: 'Rekap Historis Catering Moms Ainun Mess Terpadu Rumintin 2026',
      ...dates,
    });
  }

  let inserted = 0;
  let skipped = 0;
  for (const item of items) {
    try {
      await svc.create(item);
      inserted++;
    } catch (err) {
      if (err.status === 409) {
        skipped++;
      } else {
        console.error('Failed row:', item.invoice_number, err.message);
      }
    }
  }

  console.log(`Historical Catering Import Done: total=${items.length}, inserted=${inserted}, skipped=${skipped}`);
}

run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
