import React, { useState, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import {
  Clock, Send, CheckCircle2, Copy, MessageCircle, RotateCcw,
  UserCheck, MapPin, Calendar, ExternalLink
} from 'lucide-react';
import CustomSelect from '../../components/ui/CustomSelect';
import { copyToClipboard } from '../../utils/clipboard';

const SITES = ['LBCT', 'IDMG'];

function computeHours(startTime, endTime) {
  const [sh, sm] = String(startTime || '').split(':').map(Number);
  const [eh, em] = String(endTime || '').split(':').map(Number);
  if (!Number.isFinite(sh) || !Number.isFinite(sm) || !Number.isFinite(eh) || !Number.isFinite(em)) {
    return { hours: 0, crossMidnight: false };
  }
  const startMin = sh * 60 + sm;
  let endMin = eh * 60 + em;
  let crossMidnight = false;
  if (endMin <= startMin) {
    endMin += 24 * 60;
    crossMidnight = true;
  }
  return {
    hours: Number(((endMin - startMin) / 60).toFixed(2)),
    crossMidnight
  };
}

function toLocalYmd(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function SplDriverPwaPage() {
  const todayStr = useMemo(() => toLocalYmd(new Date()), []);
  const minDateStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return toLocalYmd(d);
  }, []);
  const [drivers, setDrivers] = useState([]);
  const [site, setSite] = useState('LBCT');
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [splDate, setSplDate] = useState(todayStr);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('17:00');
  const [description, setDescription] = useState('');
  const [requesterName, setRequesterName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState(null);

  useEffect(() => {
    document.title = 'SPL Driver — GA Core PWA';
    let active = true;
    fetch('/api/public/spl/drivers')
      .then((r) => r.json())
      .then((json) => {
        if (!active || !json?.ok || !Array.isArray(json.data)) return;
        setDrivers(json.data);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const siteDrivers = useMemo(
    () => drivers.filter((d) => d.site === site),
    [drivers, site]
  );

  const selectedDriver = useMemo(
    () => siteDrivers.find((d) => String(d.id) === String(selectedDriverId)) || null,
    [siteDrivers, selectedDriverId]
  );

  const durationInfo = useMemo(
    () => computeHours(startTime, endTime),
    [startTime, endTime]
  );

  const isSundayDate = useMemo(() => {
    const parts = String(splDate || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return false;
    return new Date(parts[0], parts[1] - 1, parts[2]).getDay() === 0;
  }, [splDate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDriver) {
      toast.error('Silakan pilih nama driver terlebih dahulu.');
      return;
    }
    if (!splDate || splDate < minDateStr) {
      toast.error('Pengajuan SPL maksimal mundur 7 hari dari hari ini.');
      return;
    }
    if (!requesterName.trim()) {
      toast.error('Nama user wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/spl/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          site,
          driver_id: selectedDriver.id,
          nik: selectedDriver.nik,
          driver_name: selectedDriver.name,
          department: selectedDriver.department || 'HCGA',
          spl_date: splDate,
          start_time: startTime,
          end_time: endTime,
          description: description.trim(),
          requester_name: requesterName.trim()
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json?.error || 'Gagal mengajukan SPL');
      }
      setSubmittedRecord(json.data);
      toast.success('SPL berhasil dibuat dengan status Open');
    } catch (err) {
      toast.error(err.message || 'Gagal mengajukan SPL');
    } finally {
      setSubmitting(false);
    }
  };

  const approvalUrl = submittedRecord
    ? (() => {
        const { protocol, hostname, port, origin } = window.location;
        const isRawIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);
        const base = isRawIpv4
          ? `${protocol}//${hostname.replace(/\./g, '-')}.sslip.io${port ? `:${port}` : ''}`
          : origin;
        return `${base}/spl-approval/${submittedRecord.approval_token}`;
      })()
    : '';

  const handleCopy = async () => {
    if (!approvalUrl) return;
    const ok = await copyToClipboard(approvalUrl);
    if (ok) {
      toast.success('Link TTD SPL disalin');
    } else {
      toast.error('Gagal menyalin otomatis, silakan salin link secara manual');
    }
  };

  const handleSendWa = () => {
    if (!submittedRecord || !approvalUrl) return;
    const text =
      `*SURAT PERINTAH LEMBUR (SPL) - ${submittedRecord.site}*\n` +
      `Halo *${submittedRecord.requester_name}*,\n` +
      `Berikut pengajuan SPL Driver:\n` +
      `• Nama: ${submittedRecord.driver_name} (${submittedRecord.nik})\n` +
      `• Tanggal: ${submittedRecord.spl_date}\n` +
      `• Jam: ${submittedRecord.start_time} - ${submittedRecord.end_time} (${submittedRecord.total_hours} Jam)\n` +
      `• Keterangan: ${submittedRecord.description || '-'}\n\n` +
      `Silakan lakukan tanda tangan / persetujuan melalui link berikut:\n${approvalUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const handleReset = () => {
    setSubmittedRecord(null);
    setDescription('');
    setRequesterName('');
  };

  if (submittedRecord) {
    return (
      <div className="min-h-screen bg-[var(--background)] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
          <div className="text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center mb-3">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--primary)]/10 text-[var(--primary)] border border-[var(--primary)]/20 mb-2">
              Status: Open • Menunggu TTD User
            </span>
            <h1 className="text-lg font-bold font-display text-[var(--foreground)]">
              SPL Berhasil Diajukan
            </h1>
            <p className="text-xs text-[var(--muted-foreground)] mt-1">
              Kirimkan tautan di bawah ini ke <strong>{submittedRecord.requester_name}</strong> untuk tanda tangan.
            </p>
          </div>

          <div className="bg-[var(--muted)]/40 border border-[var(--border)] rounded-xl p-3.5 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-[var(--muted-foreground)]">Driver</span>
              <span className="font-semibold">{submittedRecord.driver_name} ({submittedRecord.nik})</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--muted-foreground)]">Site / Tanggal</span>
              <span className="font-semibold">{submittedRecord.site} • {submittedRecord.spl_date}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--muted-foreground)]">Jam Lembur</span>
              <span className="font-bold text-[var(--primary)]">
                {submittedRecord.start_time} – {submittedRecord.end_time} ({submittedRecord.total_hours} Jam)
              </span>
            </div>
          </div>

          <div className="bg-[var(--background)] border border-[var(--border)] rounded-xl p-3 text-[11px] font-mono break-all text-[var(--muted-foreground)]">
            {approvalUrl}
          </div>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleSendWa}
              className="w-full py-3 px-4 rounded-xl bg-emerald-600 text-white text-sm font-bold flex items-center justify-center gap-2 hover:bg-emerald-700 transition-colors cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              Kirim ke WhatsApp User
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="w-full py-2.5 px-4 rounded-xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[var(--muted)] transition-colors cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              Salin Link TTD
            </button>
            <a
              href={approvalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 rounded-xl border border-[var(--border)] bg-[var(--card)] text-[var(--primary)] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[var(--muted)] transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              Buka Halaman Approval & TTD
            </a>
            <button
              type="button"
              onClick={handleReset}
              className="w-full py-2.5 px-4 rounded-xl text-[var(--muted-foreground)] text-xs font-semibold flex items-center justify-center gap-1.5 hover:text-[var(--foreground)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Ajukan SPL Baru
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] pb-8">
      <header className="sticky top-0 z-20 bg-[var(--card)] border-b border-[var(--border)] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold font-display leading-tight">SPL Driver</h1>
            <p className="text-[11px] text-[var(--muted-foreground)]">Surat Perintah Lembur</p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-[var(--primary)]/10 text-[var(--primary)] text-xs font-bold">
          {site}
        </span>
      </header>

      <form id="splPwaForm" onSubmit={handleSubmit} className="max-w-lg mx-auto p-4 space-y-4">
        <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 space-y-3.5 shadow-2xs">
          <div>
            <label className="block text-xs font-bold mb-1.5 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[var(--primary)]" />
              Site Operasional *
            </label>
            <div className="grid grid-cols-2 gap-2">
              {SITES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setSite(s);
                    setSelectedDriverId('');
                  }}
                  className={`py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    site === s
                      ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                      : 'bg-[var(--background)] text-[var(--foreground)] border-[var(--border)]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">Nama Driver *</label>
            <CustomSelect
              value={selectedDriverId}
              onChange={(val) => setSelectedDriverId(val)}
              options={siteDrivers.map((d) => ({
                value: String(d.id),
                label: d.name,
                subtext: `${d.nik} • ${d.department}`
              }))}
              placeholder={siteDrivers.length ? 'Pilih nama driver...' : `Belum ada driver di ${site}`}
              searchPlaceholder="Cari nama atau NIK driver..."
            />
          </div>

          {selectedDriver && (
            <div className="grid grid-cols-2 gap-2 bg-[var(--muted)]/40 border border-[var(--border)] rounded-xl p-2.5 text-xs">
              <div>
                <span className="text-[10px] text-[var(--muted-foreground)] block">NIK</span>
                <span className="font-mono font-bold">{selectedDriver.nik}</span>
              </div>
              <div>
                <span className="text-[10px] text-[var(--muted-foreground)] block">Departemen</span>
                <span className="font-bold">{selectedDriver.department}</span>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold mb-1 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[var(--primary)]" />
              Tanggal SPL *
            </label>
            <input
              type="date"
              required
              min={minDateStr}
              value={splDate}
              onChange={(e) => setSplDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none font-mono"
            />
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[var(--muted-foreground)]">Maks. mundur 7 hari ({minDateStr})</span>
              <span
                className={`px-2 py-0.5 rounded-full font-semibold ${
                  isSundayDate
                    ? 'bg-rose-500/10 text-rose-700 border border-rose-500/20'
                    : 'bg-sky-500/10 text-sky-700 border border-sky-500/20'
                }`}
              >
                {isSundayDate ? 'Hari Minggu (s/d Site Manager)' : 'Hari Kerja (Senin–Sabtu)'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold mb-1">Jam Mulai *</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Jam Berakhir *</label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none font-mono"
              />
            </div>
          </div>

          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--primary)]/5 border border-[var(--primary)]/20 text-xs">
            <span className="text-[var(--muted-foreground)] font-medium">Total Jam Kerja</span>
            <span className="font-bold font-mono text-[var(--primary)]">
              {durationInfo.hours} Jam {durationInfo.crossMidnight ? '(Lintas Tengah Malam)' : ''}
            </span>
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">Keterangan / Uraian Tugas</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Antar jemput karyawan"
              className="w-full px-3.5 py-2.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-[var(--primary)]" />
              Nama User *
            </label>
            <input
              type="text"
              required
              value={requesterName}
              onChange={(e) => setRequesterName(e.target.value)}
              placeholder="Ketik nama user yang menandatangani"
              className="w-full px-3.5 py-2.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none focus:ring-2 focus:ring-[var(--ring)]"
            />
          </div>
        </section>

        <div className="pt-1 pb-4">
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 px-4 rounded-xl bg-[var(--primary)] text-white text-sm font-bold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Mengajukan SPL...' : 'Ajukan SPL & Buat Link TTD'}
          </button>
        </div>
      </form>
    </div>
  );
}
