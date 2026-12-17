import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { toast } from 'sonner';
import {
  Fuel, Plus, RefreshCw, Search, Edit2, Trash2, Eye, Check,
  X, ExternalLink, Smartphone, ScanLine, CheckCircle2, Clock
} from 'lucide-react';
import CustomSelect from '../../components/ui/CustomSelect';
import FuelOcrScanner from '../../components/transport/FuelOcrScanner';

const EMPTY_FORM = {
  operational_date: new Date().toISOString().slice(0, 10),
  receipt_no: '',
  maintank_unit: 'MAINTANK MT05',
  hull_no: '',
  hm_before: '',
  hm_after: '',
  hm_diff: '',
  liters: '',
  flowmeter_start: '',
  flowmeter_end: '',
  flowmeter_diff: '',
  avg_consumption: '',
  time_in: '',
  time_out: '',
  duration: '',
  fuelman_name: '',
  driver_name_receipt: '',
  department: 'HRGA',
  notes: '',
  approval_status: 'PENDING'
};

function getAuthHeaders() {
  const token =
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('garda_jwt_token')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('garda_jwt_token')) ||
    '';
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' };
}

export default function FuelManagementPage() {
  const now = new Date();
  const monthStr = String(now.getMonth() + 1).padStart(2, '0');
  const defaultStart = `${now.getFullYear()}-${monthStr}-01`;
  const defaultEnd = now.toISOString().slice(0, 10);

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [maintankFilter, setMaintankFilter] = useState('all');
  const [hullFilter, setHullFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [formTab, setFormTab] = useState('ocr'); // 'ocr' | 'manual'
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [previewModal, setPreviewModal] = useState(null);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (startDate && endDate) {
        qs.set('start_date', startDate);
        qs.set('end_date', endDate);
      }
      const res = await fetch(`/api/fuel-logs?${qs.toString()}`, {
        headers: getAuthHeaders()
      });
      const json = await res.json();
      if (json.ok && Array.isArray(json.data)) {
        setRecords(json.data);
      }
    } catch {
      toast.error('Gagal memuat data pengisian fuel');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    loadRecords();
    setPage(1);
  }, [loadRecords]);

  const maintankOptions = useMemo(() => {
    const set = new Set();
    records.forEach((r) => {
      const m = r.maintank_unit || r.station_name;
      if (m) set.add(m);
    });
    return [{ value: 'all', label: 'Semua Maintank' }, ...Array.from(set).sort().map((m) => ({ value: m, label: m }))];
  }, [records]);

  const hullOptions = useMemo(() => {
    const set = new Set();
    records.forEach((r) => {
      const h = (r.hull_no || r.unit_code || '').toUpperCase();
      if (h && h !== 'UNKNOWN') set.add(h);
    });
    return [{ value: 'all', label: 'Semua No Lambung' }, ...Array.from(set).sort().map((h) => ({ value: h, label: h }))];
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((r) => {
      const mt = r.maintank_unit || r.station_name || '';
      const hull = (r.hull_no || r.unit_code || '').toUpperCase();
      if (maintankFilter !== 'all' && mt !== maintankFilter) return false;
      if (hullFilter !== 'all' && hull !== hullFilter) return false;
      if (!q) return true;
      return [
        r.receipt_no,
        r.maintank_unit,
        r.hull_no,
        r.unit_code,
        r.driver_name_receipt,
        r.driver_name,
        r.fuelman_name,
        r.operational_date
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [records, maintankFilter, hullFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const pagedRecords = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, page]);

  const summary = useMemo(() => {
    const count = filteredRecords.length;
    const totalLiters = filteredRecords.reduce((acc, r) => acc + Number(r.liters || 0), 0);
    const pendingCount = filteredRecords.filter((r) => r.approval_status !== 'APPROVED').length;
    const avgList = filteredRecords.map((r) => Number(r.avg_consumption || 0)).filter((v) => v > 0);
    const avgCons = avgList.length ? avgList.reduce((a, b) => a + b, 0) / avgList.length : 0;
    return {
      count,
      totalLiters: totalLiters.toFixed(1),
      pendingCount,
      avgCons: avgCons.toFixed(2)
    };
  }, [filteredRecords]);

  const openAddModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormTab('ocr');
    setIsFormModalOpen(true);
  };

  const openEditModal = (row) => {
    setEditingId(row.id);
    setFormTab('manual');
    setForm({
      operational_date: row.operational_date || defaultEnd,
      receipt_no: row.receipt_no || '',
      maintank_unit: row.maintank_unit || row.station_name || '',
      hull_no: row.hull_no || row.unit_code || '',
      hm_before: row.hm_before ?? '',
      hm_after: row.hm_after ?? '',
      hm_diff: row.hm_diff ?? '',
      liters: row.liters ?? '',
      flowmeter_start: row.flowmeter_start ?? '',
      flowmeter_end: row.flowmeter_end ?? '',
      flowmeter_diff: row.flowmeter_diff ?? '',
      avg_consumption: row.avg_consumption ?? '',
      time_in: row.time_in || '',
      time_out: row.time_out || '',
      duration: row.duration || '',
      fuelman_name: row.fuelman_name || '',
      driver_name_receipt: row.driver_name_receipt || row.driver_name || '',
      department: row.department || 'HRGA',
      notes: row.driver_notes || '',
      approval_status: row.approval_status || 'PENDING'
    });
    setIsFormModalOpen(true);
  };

  const handleSaveManual = async (e) => {
    e.preventDefault();
    if (!form.hull_no.trim() || !form.liters || Number(form.liters) <= 0) {
      toast.error('No Lambung dan Jumlah Isi (Liter) wajib diisi');
      return;
    }
    setSaving(true);
    try {
      const url = editingId ? `/api/fuel-logs/${editingId}` : '/api/fuel-logs';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(form)
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error || 'Gagal menyimpan data fuel');
      toast.success(editingId ? 'Data fuel diperbarui' : 'Data fuel ditambahkan');
      setIsFormModalOpen(false);
      loadRecords();
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan data fuel');
    } finally {
      setSaving(false);
    }
  };

  const handleApproveQuick = async (row) => {
    try {
      const res = await fetch(`/api/fuel-logs/${row.id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ approval_status: 'APPROVED' })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error);
      toast.success('Data fuel diverifikasi');
      loadRecords();
    } catch (err) {
      toast.error(err.message || 'Gagal memverifikasi data');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Hapus data pengisian fuel ini?')) return;
    try {
      const res = await fetch(`/api/fuel-logs/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error);
      toast.success('Data fuel dihapus');
      loadRecords();
    } catch {
      toast.error('Gagal menghapus data fuel');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-[var(--foreground)] tracking-tight">
            Fuel Management
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/fuel-pwa"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors"
          >
            <Smartphone className="w-4 h-4 text-[var(--primary)]" />
            Buka PWA Fuel
            <ExternalLink className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
          </a>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah / Scan Nota
          </button>
          <button
            type="button"
            onClick={loadRecords}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono outline-none"
          />
          <span className="text-xs text-[var(--muted-foreground)]">s/d</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono outline-none"
          />

          <div className="w-44">
            <CustomSelect
              value={maintankFilter}
              onChange={(v) => {
                setMaintankFilter(v);
                setPage(1);
              }}
              options={maintankOptions}
              searchPlaceholder="Cari maintank..."
            />
          </div>

          <div className="w-44">
            <CustomSelect
              value={hullFilter}
              onChange={(v) => {
                setHullFilter(v);
                setPage(1);
              }}
              options={hullOptions}
              searchPlaceholder="Cari no lambung..."
            />
          </div>
        </div>

        <div className="relative w-full xl:w-72">
          <Search className="w-4 h-4 text-[var(--muted-foreground)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Cari no nota, unit, driver, fuelman..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none focus:ring-2 focus:ring-[var(--ring)]"
          />
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Total Pengisian
          </span>
          <p className="text-2xl font-bold font-display text-[var(--foreground)] mt-1">{summary.count}</p>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Total Pemakaian Solar
          </span>
          <p className="text-2xl font-bold font-display text-[var(--primary)] mt-1">{summary.totalLiters} L</p>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Rata-rata Konsumsi
          </span>
          <p className="text-2xl font-bold font-display text-[var(--foreground)] mt-1">{summary.avgCons}</p>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Perlu Verifikasi
          </span>
          <p className="text-2xl font-bold font-display text-amber-600 mt-1">{summary.pendingCount}</p>
        </div>
      </div>

      {/* Fuel Table */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--muted)]/40 text-[11px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                <th className="py-3 px-3.5 w-10">No</th>
                <th className="py-3 px-3.5">Tanggal & No Nota</th>
                <th className="py-3 px-3.5">Maintank</th>
                <th className="py-3 px-3.5">No Lambung</th>
                <th className="py-3 px-3.5">HM (Sblm → Terkini)</th>
                <th className="py-3 px-3.5 text-right">Jumlah Isi</th>
                <th className="py-3 px-3.5">Flowmeter</th>
                <th className="py-3 px-3.5">Fuelman & Driver</th>
                <th className="py-3 px-3.5">Nota</th>
                <th className="py-3 px-3.5">Status</th>
                <th className="py-3 px-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] text-xs">
              {pagedRecords.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-[var(--muted-foreground)]">
                    Belum ada data pengisian fuel pada rentang tanggal ini.
                  </td>
                </tr>
              ) : (
                pagedRecords.map((row, idx) => (
                  <tr key={row.id} className="hover:bg-[var(--muted)]/20 transition-colors">
                    <td className="py-3 px-3.5 font-mono text-[var(--muted-foreground)]">
                      {(page - 1) * pageSize + idx + 1}
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="font-mono font-semibold">{row.operational_date}</div>
                      <div className="text-[11px] font-mono text-[var(--primary)]">{row.receipt_no || '-'}</div>
                    </td>
                    <td className="py-3 px-3.5 font-medium">{row.maintank_unit || row.station_name || '-'}</td>
                    <td className="py-3 px-3.5 font-mono font-bold">{row.hull_no || row.unit_code}</td>
                    <td className="py-3 px-3.5 font-mono">
                      {row.hm_before !== null && row.hm_before !== undefined ? (
                        <>
                          <span>{Number(row.hm_before).toLocaleString('id-ID')}</span>
                          {' → '}
                          <span className="font-bold">{Number(row.hm_after || row.odometer_km).toLocaleString('id-ID')}</span>
                          {row.hm_diff !== null && (
                            <div className="text-[10px] text-[var(--muted-foreground)]">Selisih: {row.hm_diff}</div>
                          )}
                        </>
                      ) : (
                        <span>{Number(row.odometer_km || 0).toLocaleString('id-ID')}</span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-right">
                      <div className="font-mono font-bold text-[var(--primary)]">{row.liters} L</div>
                      {row.avg_consumption && (
                        <div className="text-[10px] text-[var(--muted-foreground)]">Avg: {row.avg_consumption}</div>
                      )}
                    </td>
                    <td className="py-3 px-3.5 font-mono text-[11px]">
                      {row.flowmeter_start ? (
                        <div>{row.flowmeter_start} → {row.flowmeter_end}</div>
                      ) : (
                        <span className="text-[var(--muted-foreground)]">-</span>
                      )}
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="font-semibold">{row.driver_name_receipt || row.driver_name || '-'}</div>
                      <div className="text-[10px] text-[var(--muted-foreground)]">
                        Fuelman: {row.fuelman_name || '-'}
                      </div>
                    </td>
                    <td className="py-3 px-3.5">
                      {row.receipt_photo_url ? (
                        <button
                          type="button"
                          onClick={() => setPreviewModal(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[11px] font-semibold hover:bg-[var(--muted)] cursor-pointer"
                        >
                          <Eye className="w-3 h-3 text-[var(--primary)]" />
                          Lihat
                        </button>
                      ) : (
                        <span className="text-[var(--muted-foreground)]">-</span>
                      )}
                    </td>
                    <td className="py-3 px-3.5">
                      {row.approval_status === 'APPROVED' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 text-[11px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-700 border border-amber-500/20 text-[11px] font-semibold">
                          <Clock className="w-3 h-3" /> Pending
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {row.approval_status !== 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => handleApproveQuick(row)}
                            title="Verifikasi"
                            className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(row)}
                          title="Edit"
                          className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)] text-[var(--foreground)] cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(row.id)}
                          title="Hapus"
                          className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-rose-500/10 text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--border)] text-xs text-[var(--muted-foreground)]">
            <span>
              Halaman {page} dari {totalPages} ({filteredRecords.length} data)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-[var(--border)] disabled:opacity-40 cursor-pointer"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-[var(--border)] disabled:opacity-40 cursor-pointer"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Centered Modal Card: Tambah (OCR / Manual) & Edit */}
      {isFormModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
              <h2 className="text-base font-bold font-display flex items-center gap-2">
                <Fuel className="w-4 h-4 text-[var(--primary)]" />
                {editingId ? 'Edit Data Fuel' : 'Tambah Data Fuel'}
              </h2>
              <button
                type="button"
                onClick={() => setIsFormModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {!editingId && (
                <div className="flex rounded-xl bg-[var(--muted)] p-1 border border-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => setFormTab('ocr')}
                    className={`flex-1 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      formTab === 'ocr' ? 'bg-[var(--card)] text-[var(--primary)] shadow-2xs' : 'text-[var(--muted-foreground)]'
                    }`}
                  >
                    <ScanLine className="w-3.5 h-3.5" /> Scan OCR Nota
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormTab('manual')}
                    className={`flex-1 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      formTab === 'manual' ? 'bg-[var(--card)] text-[var(--primary)] shadow-2xs' : 'text-[var(--muted-foreground)]'
                    }`}
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Input Manual
                  </button>
                </div>
              )}

              {formTab === 'ocr' && !editingId ? (
                <FuelOcrScanner
                  onSubmitRecord={async (ocrPayload) => {
                    const res = await fetch('/api/fuel-logs', {
                      method: 'POST',
                      headers: getAuthHeaders(),
                      body: JSON.stringify(ocrPayload)
                    });
                    const json = await res.json();
                    if (!res.ok || !json.ok) throw new Error(json?.error || 'Gagal menyimpan');
                    setIsFormModalOpen(false);
                    loadRecords();
                  }}
                />
              ) : (
                <form onSubmit={handleSaveManual} className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Tanggal *</label>
                      <input
                        type="date"
                        required
                        value={form.operational_date}
                        onChange={(e) => setForm({ ...form, operational_date: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">No Nota</label>
                      <input
                        type="text"
                        value={form.receipt_no}
                        onChange={(e) => setForm({ ...form, receipt_no: e.target.value })}
                        placeholder="MT05050163"
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Unit Maintank</label>
                      <input
                        type="text"
                        value={form.maintank_unit}
                        onChange={(e) => setForm({ ...form, maintank_unit: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">No Lambung *</label>
                      <input
                        type="text"
                        required
                        value={form.hull_no}
                        onChange={(e) => setForm({ ...form, hull_no: e.target.value })}
                        placeholder="MHRT029"
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-semibold mb-1">HM Sebelum</label>
                      <input
                        type="number"
                        value={form.hm_before}
                        onChange={(e) => setForm({ ...form, hm_before: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">HM Terkini</label>
                      <input
                        type="number"
                        value={form.hm_after}
                        onChange={(e) => setForm({ ...form, hm_after: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">HM Selisih</label>
                      <input
                        type="number"
                        value={form.hm_diff}
                        onChange={(e) => setForm({ ...form, hm_diff: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Jumlah Isi (Liter) *</label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        value={form.liters}
                        onChange={(e) => setForm({ ...form, liters: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Rata-rata Konsumsi</label>
                      <input
                        type="number"
                        step="0.01"
                        value={form.avg_consumption}
                        onChange={(e) => setForm({ ...form, avg_consumption: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-semibold mb-1">Flowmeter Awal</label>
                      <input
                        type="number"
                        value={form.flowmeter_start}
                        onChange={(e) => setForm({ ...form, flowmeter_start: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Flowmeter Akhir</label>
                      <input
                        type="number"
                        value={form.flowmeter_end}
                        onChange={(e) => setForm({ ...form, flowmeter_end: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Flowmeter Selisih</label>
                      <input
                        type="number"
                        step="0.01"
                        value={form.flowmeter_diff}
                        onChange={(e) => setForm({ ...form, flowmeter_diff: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Fuelman</label>
                      <input
                        type="text"
                        value={form.fuelman_name}
                        onChange={(e) => setForm({ ...form, fuelman_name: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Driver</label>
                      <input
                        type="text"
                        value={form.driver_name_receipt}
                        onChange={(e) => setForm({ ...form, driver_name_receipt: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Departemen</label>
                      <input
                        type="text"
                        value={form.department}
                        onChange={(e) => setForm({ ...form, department: e.target.value })}
                        className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Status</label>
                      <CustomSelect
                        value={form.approval_status}
                        onChange={(v) => setForm({ ...form, approval_status: v })}
                        options={[
                          { value: 'PENDING', label: 'Pending' },
                          { value: 'APPROVED', label: 'Verified' }
                        ]}
                        searchable={false}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Keterangan</label>
                    <input
                      type="text"
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                      className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsFormModalOpen(false)}
                      className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-semibold cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-5 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {saving ? 'Menyimpan...' : 'Simpan Data'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Centered Modal Card: Lihat Foto Nota */}
      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold font-display">
                  Nota Fuel • {previewModal.hull_no || previewModal.unit_code}
                </h3>
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  {previewModal.receipt_no || '-'} • {previewModal.operational_date} • {previewModal.liters} Liter
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[var(--muted)]/30 flex justify-center">
              <img
                src={previewModal.receipt_photo_url}
                alt="Nota Fuel"
                className="max-h-[65vh] rounded-xl border border-[var(--border)] object-contain bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
