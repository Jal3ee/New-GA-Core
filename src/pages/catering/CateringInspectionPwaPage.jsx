import React, { useState, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import {
  Utensils, CheckCircle2, Camera, X, Check, ChevronDown, ChevronUp,
  RotateCcw, Send, Award, MapPin, Building2
} from 'lucide-react';
import criteriaData from '../../data/cateringChecklistCriteria.json';
import CustomSelect from '../../components/ui/CustomSelect';

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

function derivePeriodFromDate(dateStr) {
  const d = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  return {
    year: valid.getFullYear(),
    month: MONTHS[valid.getMonth()],
    week: `W${Math.min(4, Math.ceil(valid.getDate() / 7))}`
  };
}

const FALLBACK_VENDORS = [
  { id: 'VEND-ABS', vendor_name: 'CV ABS', catering_name: 'Catering GAS', site: 'LBCT', kitchen_type: 'A1' },
  { id: 'VEND-MOMS', vendor_name: 'CV Moms Ainun', catering_name: "Catering Mom's", site: 'IDMG', kitchen_type: 'A2' },
  { id: 'VEND-SANDAGA', vendor_name: 'PT Sandaga Perkasa', catering_name: 'Catering Sandaga', site: 'SPCT', kitchen_type: 'A1' },
  { id: 'VEND-MANGGALA', vendor_name: 'CV Manggala Raya', catering_name: 'Catering Manggala Raya', site: 'LBCT', kitchen_type: 'A1' }
];

function buildInitialAnswers(kitchenType) {
  const answers = {};
  criteriaData.forEach((cat) => {
    cat.items.forEach((item) => {
      if (item.is_header) return;
      if (kitchenType === 'A1' && item.a1_na) {
        answers[item.id] = 'NA';
      } else if (kitchenType === 'A2' && item.a2_na) {
        answers[item.id] = 'NA';
      } else {
        answers[item.id] = 1;
      }
    });
  });
  return answers;
}

export default function CateringInspectionPwaPage() {
  const [vendors, setVendors] = useState(FALLBACK_VENDORS);
  const [officers, setOfficers] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState(null);
  const [openCategories, setOpenCategories] = useState(() =>
    Object.fromEntries(criteriaData.map((c, idx) => [c.code, idx === 0]))
  );

  const todayStr = new Date().toISOString().slice(0, 10);
  const initialPeriod = derivePeriodFromDate(todayStr);
  const [formData, setFormData] = useState(() => {
    const first = FALLBACK_VENDORS[0];
    return {
      vendor_id: first.id,
      vendor_name: first.vendor_name,
      catering_name: first.catering_name,
      site: first.site,
      kitchen_type: first.kitchen_type,
      year: initialPeriod.year,
      month: initialPeriod.month,
      week: initialPeriod.week,
      inspection_date: todayStr,
      auditor_name: '',
      findings_notes: '',
      corrective_actions: '',
      checklist_answers: buildInitialAnswers(first.kitchen_type),
      photos: []
    };
  });

  useEffect(() => {
    document.title = 'Inspeksi Catering — GA Core PWA';
    let active = true;
    fetch('/api/public/catering-inspection/vendors')
      .then((r) => r.json())
      .then((res) => {
        if (!active || !res?.ok || !Array.isArray(res.data) || res.data.length === 0) return;
        setVendors(res.data);
        const first = res.data[0];
        setFormData((prev) => ({
          ...prev,
          vendor_id: first.id,
          vendor_name: first.vendor_name,
          catering_name: first.catering_name,
          site: first.site,
          kitchen_type: first.kitchen_type,
          checklist_answers: buildInitialAnswers(first.kitchen_type)
        }));
      })
      .catch(() => {});
    fetch('/api/public/catering-inspection/officers')
      .then((r) => r.json())
      .then((res) => {
        if (!active || !res?.ok || !Array.isArray(res.data)) return;
        setOfficers(res.data);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const handleVendorSelect = (vendorId) => {
    const v = vendors.find((item) => item.id === vendorId || item.vendor_name === vendorId);
    if (!v) return;
    setFormData((prev) => ({
      ...prev,
      vendor_id: v.id,
      vendor_name: v.vendor_name,
      catering_name: v.catering_name,
      site: v.site,
      kitchen_type: v.kitchen_type,
      checklist_answers: buildInitialAnswers(v.kitchen_type)
    }));
  };

  const calculation = useMemo(() => {
    let totalScore = 0;
    let maxPoints = 0;
    const categoryScores = {};

    criteriaData.forEach((cat) => {
      let catScore = 0;
      let catMax = 0;
      cat.items.forEach((item) => {
        if (item.is_header) return;
        const isNa =
          (formData.kitchen_type === 'A1' && item.a1_na) ||
          (formData.kitchen_type === 'A2' && item.a2_na);
        if (isNa) return;
        catMax += 1;
        if (formData.checklist_answers[item.id] === 1) catScore += 1;
      });
      categoryScores[cat.code] = { score: catScore, max: catMax };
      totalScore += catScore;
      maxPoints += catMax;
    });

    const percent = maxPoints > 0 ? (totalScore / maxPoints) * 100 : 0;
    let grade = 'Kurang (D)';
    let gradeClass = 'bg-rose-50 text-rose-700 border-rose-200';
    if (percent >= 90) {
      grade = 'Sangat Baik (A)';
      gradeClass = 'bg-[var(--primary)]/10 text-[var(--primary)] border-[var(--primary)]/30';
    } else if (percent >= 80) {
      grade = 'Baik (B)';
      gradeClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
    } else if (percent >= 70) {
      grade = 'Cukup (C)';
      gradeClass = 'bg-amber-50 text-amber-700 border-amber-200';
    }

    return { totalScore, maxPoints, percent: percent.toFixed(1), grade, gradeClass, categoryScores };
  }, [formData.checklist_answers, formData.kitchen_type]);

  const handleSetAllYes = () => {
    setFormData((prev) => ({
      ...prev,
      checklist_answers: buildInitialAnswers(prev.kitchen_type)
    }));
    toast.success('Semua item diset Memenuhi');
  };

  const compressImageFile = (file, maxDimension = 1600, quality = 0.78) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(reader.result);
        img.onload = () => {
          const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(reader.result);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed.length < String(reader.result || '').length ? compressed : reader.result);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        toast.error(`${file.name} bukan file gambar`);
        continue;
      }
      if (file.size > 15 * 1024 * 1024) {
        toast.error(`Ukuran ${file.name} melebihi 15MB`);
        continue;
      }
      try {
        const dataUrl = await compressImageFile(file);
        setFormData((prev) => ({
          ...prev,
          photos: [
            ...prev.photos,
            { id: `P-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: file.name, data: dataUrl }
          ]
        }));
      } catch {
        toast.error(`Gagal memproses ${file.name}`);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.auditor_name.trim()) {
      toast.error('Nama petugas inspeksi wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/catering-inspection/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendor_id: formData.vendor_id,
          vendor_name: formData.vendor_name,
          catering_name: formData.catering_name,
          site: formData.site,
          kitchen_type: formData.kitchen_type,
          year: formData.year,
          month: formData.month,
          week: formData.week,
          week_period: `${formData.year} - ${formData.month} ${formData.week}`,
          inspection_date: formData.inspection_date,
          auditor_name: formData.auditor_name.trim(),
          total_score: calculation.totalScore,
          max_score: calculation.maxPoints,
          food_index_percent: parseFloat(calculation.percent),
          grade: calculation.grade,
          checklist_answers_json: JSON.stringify(formData.checklist_answers),
          findings_notes: formData.findings_notes.trim(),
          corrective_actions: formData.corrective_actions.trim(),
          photos_json: JSON.stringify(formData.photos)
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json?.error || 'Gagal mengirim penilaian');
      }
      setSubmittedResult({
        vendor_name: formData.vendor_name,
        site: formData.site,
        percent: calculation.percent,
        grade: calculation.grade,
        week: formData.week,
        month: formData.month
      });
      toast.success('Penilaian inspeksi berhasil dikirim!');
    } catch (err) {
      toast.error(err.message || 'Gagal mengirim penilaian');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetNew = () => {
    const first = vendors[0] || FALLBACK_VENDORS[0];
    setSubmittedResult(null);
    setFormData((prev) => ({
      ...prev,
      vendor_id: first.id,
      vendor_name: first.vendor_name,
      catering_name: first.catering_name,
      site: first.site,
      kitchen_type: first.kitchen_type,
      findings_notes: '',
      corrective_actions: '',
      checklist_answers: buildInitialAnswers(first.kitchen_type),
      photos: []
    }));
  };

  if (submittedResult) {
    return (
      <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div>
            <h1 className="text-xl font-bold font-display text-[var(--foreground)]">Penilaian Tersimpan</h1>
            <p className="text-xs text-[var(--muted-foreground)] mt-1">
              Data inspeksi catering telah masuk ke sistem GA Core.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[var(--muted)]/50 border border-[var(--border)] text-xs space-y-1.5 text-left">
            <div className="flex justify-between">
              <span className="text-[var(--muted-foreground)]">Vendor:</span>
              <span className="font-bold">{submittedResult.vendor_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--muted-foreground)]">Site / Periode:</span>
              <span className="font-semibold">{submittedResult.site} • {submittedResult.month} {submittedResult.week}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--muted-foreground)]">Skor Food Index:</span>
              <span className="font-bold text-[var(--primary)]">{submittedResult.percent}% ({submittedResult.grade})</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetNew}
            className="w-full py-3 rounded-xl bg-[var(--primary)] hover:opacity-95 text-white text-xs font-bold shadow-sm transition-all"
          >
            Input Inspeksi Lainnya
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex flex-col max-w-lg mx-auto border-x border-[var(--border)]/60 pb-24">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-[var(--card)]/95 backdrop-blur-md border-b border-[var(--border)] px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--primary)]/10 border border-[var(--primary)]/25 flex items-center justify-center text-[var(--primary)] shrink-0">
            <Utensils className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold font-display text-[var(--foreground)] truncate">Inspeksi Catering</h1>
            <p className="text-[11px] text-[var(--muted-foreground)] truncate">Penilaian Food Index Mobile</p>
          </div>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-xs font-bold border shrink-0 ${calculation.gradeClass}`}>
          {calculation.percent}%
        </span>
      </header>

      <form id="pwaInspectionForm" onSubmit={handleSubmit} className="p-4 space-y-4">
        {/* Identitas Vendor & Petugas */}
        <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-2xs space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[var(--foreground)] mb-1">Vendor Catering *</label>
            <CustomSelect
              value={formData.vendor_id}
              onChange={handleVendorSelect}
              options={vendors.map((v) => ({
                value: v.id,
                label: v.vendor_name,
                subtext: `${v.catering_name} • ${v.site} • Tipe ${v.kitchen_type}`
              }))}
              searchPlaceholder="Cari vendor catering..."
            />
          </div>

          <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[var(--muted)]/50 border border-[var(--border)] text-[11px]">
            <div className="min-w-0">
              <span className="text-[var(--muted-foreground)] block">Katering</span>
              <span className="font-bold truncate block">{formData.catering_name}</span>
            </div>
            <div>
              <span className="text-[var(--muted-foreground)] flex items-center gap-1"><MapPin className="w-3 h-3" /> Site</span>
              <span className="font-bold">{formData.site}</span>
            </div>
            <div>
              <span className="text-[var(--muted-foreground)] flex items-center gap-1"><Building2 className="w-3 h-3" /> Dapur</span>
              <span className="font-bold text-[var(--primary)]">Tipe {formData.kitchen_type}</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--foreground)] mb-1">Nama Petugas Inspeksi *</label>
            <CustomSelect
              value={formData.auditor_name}
              onChange={(val) => setFormData({ ...formData, auditor_name: val })}
              options={officers.map((u) => ({
                value: u.name,
                label: u.name,
                subtext: [u.nik, u.role, u.site].filter(Boolean).join(' • ')
              }))}
              placeholder="Pilih petugas aktif..."
              searchPlaceholder="Cari nama atau NIK petugas..."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-[var(--foreground)] mb-1">Tanggal Inspeksi *</label>
              <input
                type="date"
                required
                value={formData.inspection_date}
                onChange={(e) => {
                  const val = e.target.value;
                  const p = derivePeriodFromDate(val);
                  setFormData({ ...formData, inspection_date: val, year: p.year, month: p.month, week: p.week });
                }}
                className="w-full px-3.5 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--foreground)] mb-1">Periode (Otomatis)</label>
              <div className="w-full px-3.5 py-2 text-xs bg-[var(--muted)]/50 border border-[var(--border)] rounded-xl font-semibold text-[var(--foreground)]">
                {formData.month} {formData.year} • {formData.week}
              </div>
            </div>
          </div>
        </section>

        {/* Live Score Summary */}
        <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-2xs flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--muted-foreground)]">
              <Award className="w-4 h-4 text-[var(--primary)]" />
              Skor Food Index
            </div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-bold font-display text-[var(--primary)]">{calculation.percent}%</span>
              <span className="text-xs text-[var(--muted-foreground)] font-mono">
                ({calculation.totalScore}/{calculation.maxPoints} Poin)
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSetAllYes}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--muted)] hover:bg-[var(--border)] text-xs font-bold text-[var(--foreground)] transition-colors shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Set Semua Ya
          </button>
        </section>

        {/* Checklist Kriteria */}
        <section className="space-y-2.5">
          {criteriaData.map((cat) => {
            const isOpen = Boolean(openCategories[cat.code]);
            const catStat = calculation.categoryScores[cat.code] || { score: 0, max: 0 };
            return (
              <div key={cat.code} className="bg-[var(--card)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-2xs">
                <button
                  type="button"
                  onClick={() => setOpenCategories((prev) => ({ ...prev, [cat.code]: !prev[cat.code] }))}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[var(--muted)]/30 transition-colors"
                >
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-[var(--foreground)] block truncate">
                      {cat.code}. {cat.title}
                    </span>
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      {catStat.score} / {catStat.max} Memenuhi
                    </span>
                  </div>
                  {isOpen ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                </button>

                {isOpen && (
                  <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                    {cat.items.map((item) => {
                      const itemText = item.text || item.label || '';
                      if (item.is_header) {
                        return (
                          <div key={item.id} className="px-4 py-2 bg-[var(--muted)]/40 text-[11px] font-bold text-[var(--muted-foreground)]">
                            {item.num ? `${item.num}. ` : ''}{itemText}
                          </div>
                        );
                      }
                      const isNa =
                        (formData.kitchen_type === 'A1' && item.a1_na) ||
                        (formData.kitchen_type === 'A2' && item.a2_na);
                      const val = formData.checklist_answers[item.id];
                      return (
                        <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-3">
                          <span className={`text-xs leading-snug ${isNa ? 'text-[var(--muted-foreground)] line-through' : 'text-[var(--foreground)]'}`}>
                            {item.num ? <span className="font-mono font-bold mr-1.5 text-[var(--muted-foreground)]">{item.num}.</span> : null}
                            {itemText}
                          </span>
                          {isNa ? (
                            <span className="px-2.5 py-1 rounded-lg bg-[var(--muted)] text-[10px] font-bold text-[var(--muted-foreground)] shrink-0">
                              N/A
                            </span>
                          ) : (
                            <div className="inline-flex bg-[var(--muted)] p-0.5 rounded-full border border-[var(--border)] shrink-0">
                              <button
                                type="button"
                                onClick={() => setFormData((prev) => ({
                                  ...prev,
                                  checklist_answers: { ...prev.checklist_answers, [item.id]: 1 }
                                }))}
                                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                                  val === 1
                                    ? 'bg-[var(--primary)] text-white shadow-xs'
                                    : 'text-[var(--muted-foreground)]'
                                }`}
                              >
                                <Check className="w-3 h-3 inline mr-0.5" /> Ya
                              </button>
                              <button
                                type="button"
                                onClick={() => setFormData((prev) => ({
                                  ...prev,
                                  checklist_answers: { ...prev.checklist_answers, [item.id]: 0 }
                                }))}
                                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                                  val === 0
                                    ? 'bg-rose-600 text-white shadow-xs'
                                    : 'text-[var(--muted-foreground)]'
                                }`}
                              >
                                <X className="w-3 h-3 inline mr-0.5" /> Tidak
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {/* Catatan & Foto */}
        <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-2xs space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[var(--foreground)] mb-1">Catatan Temuan</label>
            <textarea
              rows={2}
              value={formData.findings_notes}
              onChange={(e) => setFormData({ ...formData, findings_notes: e.target.value })}
              placeholder="Catat temuan lapangan (opsional)"
              className="w-full px-3.5 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--foreground)] mb-1">Tindakan Perbaikan</label>
            <textarea
              rows={2}
              value={formData.corrective_actions}
              onChange={(e) => setFormData({ ...formData, corrective_actions: e.target.value })}
              placeholder="Saran perbaikan untuk vendor (opsional)"
              className="w-full px-3.5 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--foreground)] mb-1.5">Foto Dokumentasi</label>
            <label className="flex items-center justify-center gap-2 p-3.5 rounded-xl border-2 border-dashed border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] cursor-pointer text-xs font-semibold text-[var(--muted-foreground)]">
              <Camera className="w-4 h-4 text-[var(--primary)]" />
              Pilih Foto dari Galeri
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>
            {formData.photos.length > 0 && (
              <div className="grid grid-cols-3 gap-2 mt-2.5">
                {formData.photos.map((p) => (
                  <div key={p.id} className="relative rounded-xl overflow-hidden border border-[var(--border)] aspect-square">
                    <img src={p.data} alt={p.name} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setFormData((prev) => ({
                        ...prev,
                        photos: prev.photos.filter((item) => item.id !== p.id)
                      }))}
                      className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </form>

      {/* Fixed Bottom Submit Bar */}
      <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg z-30 bg-[var(--card)]/95 backdrop-blur-md border-t border-[var(--border)] p-3">
        <button
          type="submit"
          form="pwaInspectionForm"
          disabled={submitting}
          className="w-full py-3 rounded-xl bg-[var(--primary)] hover:opacity-95 disabled:opacity-50 text-white text-xs font-bold shadow-sm flex items-center justify-center gap-2 transition-all active:scale-98"
        >
          <Send className="w-4 h-4" />
          {submitting ? 'Mengirim Penilaian...' : 'Kirim Penilaian Inspeksi'}
        </button>
      </div>
    </div>
  );
}
