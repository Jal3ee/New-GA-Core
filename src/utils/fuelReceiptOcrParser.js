/**
 * OCR Parser specifically tuned for PT Antang Gunung Meratus Maintank Fuel Receipts
 * (PENGELUARAN MAINTANK LBR1 / MT05) including handling of curved paper,
 * thumb/finger left-margin occlusions, missing colons, and 2-line driver names.
 */

function fixNumericDigits(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/[OoQq]/g, '0')
    .replace(/[Il|!]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/[Bb]/g, '8')
    .replace(/[Zz]/g, '2')
    .replace(/,/g, '.')
    .replace(/[^0-9.]/g, '');
}

function parseIntSafe(raw) {
  const cleaned = fixNumericDigits(raw).replace(/\./g, '');
  if (!cleaned) return null;
  const n = Number.parseInt(cleaned, 10);
  return Number.isFinite(n) ? n : null;
}

function parseFloatSafe(raw) {
  const cleaned = fixNumericDigits(raw);
  if (!cleaned) return null;
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function normalizeDateDmyToIso(raw) {
  const m = String(raw || '').match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/);
  if (!m) return '';
  const day = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const year = Number.parseInt(m[3], 10);
  if (day < 1 || day > 31 || month < 1 || month > 12 || year < 2020 || year > 2099) return '';
  return `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function normalizeHullNo(raw) {
  if (!raw) return '';
  const cleaned = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const mhrt = cleaned.match(/MHRT[O0]?([0-9OILSBZ]{3})\b/);
  if (mhrt) {
    return `MHRT${fixNumericDigits(mhrt[1]).replace(/\./g, '')}`;
  }
  const m = cleaned.match(/([A-Z]{2,4})([0-9OILSBZ]{2,4})/);
  if (!m) return cleaned;
  const prefix = m[1].replace(/0/g, 'O');
  const digits = fixNumericDigits(m[2]).replace(/\./g, '');
  return `${prefix}${digits}`;
}

function normalizeReceiptNo(raw) {
  if (!raw) return '';
  const token = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (token.length < 7) return '';
  if (/^(LBR|MT)/.test(token)) {
    const head = token.slice(0, 2);
    let tail = token.slice(2).replace(/[O]/g, '0').replace(/[I]/g, '1').replace(/[S]/g, '5').replace(/^0E/, '05');
    if (head === 'MT' && tail.startsWith('0E')) tail = `05${tail.slice(2)}`;
    return `${head}${tail}`;
  }
  return token;
}

function extractValue(line, labelRegex) {
  const colonIdx = line.search(/[:;]/);
  if (colonIdx >= 0) {
    return line.slice(colonIdx + 1).trim();
  }
  if (labelRegex) {
    const m = line.match(labelRegex);
    if (m) {
      return line.slice(m.index + m[0].length).replace(/^[\s.~©®\-_=]+/, '').trim();
    }
  }
  return '';
}

function extractNumberToken(str) {
  const matches = String(str || '').match(/[0-9OIlSBZ.,]+/g);
  if (!matches) return '';
  // Pick the longest numeric-looking token
  return matches.sort((a, b) => b.length - a.length)[0] || '';
}

export function parseMaintankFuelReceipt(rawText) {
  const text = String(rawText || '').replace(/\r/g, '\n');
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const result = {
    maintank_unit: '',
    maintank_ref_id: '',
    receipt_no: '',
    operational_date: '',
    hull_no: '',
    hm_before: null,
    hm_after: null,
    hm_diff: null,
    liters: null,
    flowmeter_start: null,
    flowmeter_end: null,
    flowmeter_diff: null,
    avg_consumption: null,
    time_in: '',
    time_out: '',
    duration: '',
    fuelman_name: '',
    driver_name_receipt: '',
    department: 'HRGA',
    notes: '',
    validation: {
      hmValid: false,
      flowmeterValid: false,
      warnings: []
    }
  };

  for (const line of lines.slice(0, 12)) {
    const mtMatch = line.match(/MAINTANK\s+([A-Z0-9]+)\s*\[?(\d[\d\s]{3,7})?\]?/i);
    if (mtMatch && !result.maintank_unit) {
      const code = mtMatch[1].toUpperCase().replace(/^MT[O0]{1,2}5/, 'MT05');
      result.maintank_unit = `MAINTANK ${code}`;
      if (mtMatch[2]) result.maintank_ref_id = mtMatch[2].replace(/\s+/g, '');
    }
    const rcptMatch = line.match(/\b((?:LBR|MT)[0-9OISE]{6,10})\b/i);
    if (rcptMatch && !result.receipt_no) {
      const norm = normalizeReceiptNo(rcptMatch[1]);
      if (norm) result.receipt_no = norm;
    }
    const dtMatch = line.match(/(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4})/);
    if (dtMatch && !result.operational_date) {
      result.operational_date = normalizeDateDmyToIso(dtMatch[1]);
    }
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const upper = line.toUpperCase();

    if (/^FUELMAN\s+DRIVER$/i.test(upper)) break;

    if (/(NO\s*LAMBUNG|LAMBUNG)/.test(upper) && !result.hull_no) {
      const val = extractValue(line, /(?:NO\s*)?LAMBUNG/i);
      result.hull_no = normalizeHullNo(val || line);
    } else if (/(HM\s*SEBELUM|SEBELUM)/.test(upper) && result.hm_before === null) {
      const val = extractValue(line, /(?:HM\s*)?SEBELUM/i);
      result.hm_before = parseIntSafe(extractNumberToken(val || line));
    } else if (/(HM\s*TERK[I1]N[I1]|TERK[I1]N[I1])/.test(upper) && result.hm_after === null) {
      const val = extractValue(line, /(?:HM\s*|M\s*)?TERK[I1]N[I1]/i);
      result.hm_after = parseIntSafe(extractNumberToken(val || line));
    } else if (/(HM\s*SEL[I1]?S[I1]?H|^M\s*SEL[I1]?S[I1]?H|^SEL[I1]?S[I1]?H)/.test(upper) && !/FLOW|METER/.test(upper) && result.hm_diff === null) {
      const val = extractValue(line, /(?:HM\s*|M\s*)?SEL[I1]?S[I1]?H/i);
      result.hm_diff = parseIntSafe(extractNumberToken(val || line));
    } else if (/(JUMLAH|MLAH|LAH)\s*(ISI|1S1|1S!|IS!)/.test(upper) && result.liters === null) {
      const val = extractValue(line, /(?:JUMLAH|MLAH|LAH)\s*(?:ISI|1S1|1S!|IS!)/i);
      result.liters = parseFloatSafe(extractNumberToken(val || line));
    } else if (/(FLOW|LOW|W)?METER\s*AWAL/.test(upper) && result.flowmeter_start === null) {
      const val = extractValue(line, /(?:FLOW|LOW|W)?METER\s*AWAL/i);
      result.flowmeter_start = parseIntSafe(extractNumberToken(val || line));
    } else if (/(FLOW|LOW|W)?METER\s*AKH[I1]?R/.test(upper) && result.flowmeter_end === null) {
      const val = extractValue(line, /(?:FLOW|LOW|W)?METER\s*AKH[I1]?R/i);
      result.flowmeter_end = parseIntSafe(extractNumberToken(val || line));
    } else if (/(FLOW|LOW|W)?METER\s*SEL[I1]?S[I1]?H/.test(upper) && result.flowmeter_diff === null) {
      const val = extractValue(line, /(?:FLOW|LOW|W)?METER\s*SEL[I1]?S[I1]?H/i);
      result.flowmeter_diff = parseIntSafe(extractNumberToken(val || line));
    } else if (/(RATA\s*RATA|KONSUMS[I1])/.test(upper) && result.avg_consumption === null) {
      const val = extractValue(line, /(?:RATA\s*RATA\s*)?KONSUMS[I1]?/i);
      result.avg_consumption = parseFloatSafe(extractNumberToken(val || line));
    } else if (/(WAKTU|KTU|TU)\s*MASUK/.test(upper) && !result.time_in) {
      const m = line.match(/(\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\s+\d{1,2}:\d{2}(?::\d{2})?)/);
      result.time_in = m ? m[1] : extractValue(line, /(?:WAKTU|KTU|TU)\s*MASUK/i);
      if (!result.operational_date && m) {
        result.operational_date = normalizeDateDmyToIso(m[1]);
      }
    } else if (/(WAKTU|KTU|TU)\s*KELUAR/.test(upper) && !result.time_out) {
      const m = line.match(/(\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\s+\d{1,2}:\d{2}(?::\d{2})?)/);
      result.time_out = m ? m[1] : extractValue(line, /(?:WAKTU|KTU|TU)\s*KELUAR/i);
    } else if (/(DURASI|RASI|SI)\s*WAKTU/.test(upper) && !result.duration) {
      const m = line.match(/(\d{1,2}:\d{2}:\d{2})/);
      if (m) {
        result.duration = m[1];
      } else {
        const d6 = line.match(/\b(\d{2})(\d{2})(\d{2})\b/);
        result.duration = d6 ? `${d6[1]}:${d6[2]}:${d6[3]}` : extractValue(line, /(?:DURASI|RASI|SI)\s*WAKTU/i);
      }
    } else if (/(FUELMAN|UELMAN|ELMAN)/.test(upper) && !/DRIVER/.test(upper) && !result.fuelman_name) {
      const val = extractValue(line, /(?:FUELMAN|UELMAN|ELMAN)/i);
      result.fuelman_name = val.replace(/^[-:\s©.]+/, '').replace(/[<>|\\\/\[\]]+$/g, '').trim();
    } else if (/(DRIVER|RIVER)/.test(upper) && !/FUELMAN/.test(upper) && !result.driver_name_receipt) {
      const val = extractValue(line, /(?:DRIVER|RIVER)/i);
      let drv = val.replace(/^[-:\s©.]+/, '').replace(/[<>|\\\/\[\]]+$/g, '').trim();
      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        const nextUpper = nextLine.toUpperCase();
        if (!/(DEPARTEMEN|EPARTEMEN|PARTEMEN|KETERANGAN|RANGAN|FUELMAN)/.test(nextUpper) && !nextLine.includes(':')) {
          drv = `${drv} ${nextLine.trim()}`.trim();
        }
      }
      result.driver_name_receipt = drv;
    } else if (/(DEPARTEMEN|EPARTEMEN|PARTEMEN)/.test(upper)) {
      const val = extractValue(line, /(?:DEPARTEMEN|EPARTEMEN|PARTEMEN)/i);
      const dept = val.replace(/^[-:\s©.]+/, '').trim();
      if (dept) result.department = dept;
    } else if (/(KETERANGAN|TERANGAN|RANGAN)/.test(upper)) {
      const val = extractValue(line, /(?:KETERANGAN|TERANGAN|RANGAN)/i);
      const ket = val.replace(/^[-:\s©./]+/, '').trim();
      if (ket) result.notes = ket;
    }
  }

  // Cross-validation & 2-of-3 arithmetic auto-repair
  if (result.liters === null && result.flowmeter_diff !== null) {
    result.liters = result.flowmeter_diff;
  }
  if (result.flowmeter_diff === null && result.liters !== null) {
    result.flowmeter_diff = result.liters;
  }
  if (result.flowmeter_diff === null && result.flowmeter_start !== null && result.flowmeter_end !== null) {
    const diff = result.flowmeter_end - result.flowmeter_start;
    if (diff >= 0 && diff < 5000) {
      result.flowmeter_diff = diff;
      if (result.liters === null) result.liters = diff;
    }
  }
  if (result.flowmeter_start === null && result.flowmeter_end !== null && result.flowmeter_diff !== null) {
    const inferred = result.flowmeter_end - result.flowmeter_diff;
    if (inferred > 0) result.flowmeter_start = inferred;
  }
  if (result.flowmeter_end === null && result.flowmeter_start !== null && result.flowmeter_diff !== null) {
    result.flowmeter_end = result.flowmeter_start + result.flowmeter_diff;
  }

  if (result.hm_diff === null && result.hm_before !== null && result.hm_after !== null) {
    const diff = result.hm_after - result.hm_before;
    if (diff >= 0 && diff < 50000) result.hm_diff = diff;
  }
  if (result.hm_before === null && result.hm_after !== null && result.hm_diff !== null) {
    const inferred = result.hm_after - result.hm_diff;
    if (inferred >= 0) result.hm_before = inferred;
  }
  if (result.hm_after === null && result.hm_before !== null && result.hm_diff !== null) {
    result.hm_after = result.hm_before + result.hm_diff;
  }

  if (result.hm_before !== null && result.hm_after !== null && result.hm_diff !== null) {
    result.validation.hmValid = result.hm_after - result.hm_before === result.hm_diff;
    if (!result.validation.hmValid) {
      result.validation.warnings.push(
        `Selisih HM (${result.hm_after} - ${result.hm_before} = ${result.hm_after - result.hm_before}) berbeda dengan HM Selisih (${result.hm_diff}).`
      );
    }
  }

  if (result.flowmeter_start !== null && result.flowmeter_end !== null && result.liters !== null) {
    const fmDiff = result.flowmeter_end - result.flowmeter_start;
    result.validation.flowmeterValid = Math.abs(fmDiff - result.liters) < 0.01;
    if (!result.validation.flowmeterValid) {
      result.validation.warnings.push(
        `Selisih Flowmeter (${fmDiff}) berbeda dengan Jumlah Isi (${result.liters} L).`
      );
    }
  }

  return result;
}
