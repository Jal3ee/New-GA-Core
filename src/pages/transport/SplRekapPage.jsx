import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import {
  Clock, Users, RefreshCw, Plus, Trash2, Edit2, Copy, ExternalLink,
  Smartphone, Search, CheckCircle2, AlertTriangle, XCircle, X, MessageCircle,
  Download, FileSpreadsheet, FileText, PenTool, Upload, Eraser, Check
} from 'lucide-react';
import CustomSelect from '../../components/ui/CustomSelect';
import { copyToClipboard } from '../../utils/clipboard';
import { exportSplRekapExcel, exportSplDailyFormReport } from '../../utils/splExport';
import { useAuth } from '../../context/AuthContext';

const SITES = ['LBCT', 'IDMG'];
const MONTHS = [
  { value: 1, label: 'Januari' },
  { value: 2, label: 'Februari' },
  { value: 3, label: 'Maret' },
  { value: 4, label: 'April' },
  { value: 5, label: 'Mei' },
  { value: 6, label: 'Juni' },
  { value: 7, label: 'Juli' },
  { value: 8, label: 'Agustus' },
  { value: 9, label: 'September' },
  { value: 10, label: 'Oktober' },
  { value: 11, label: 'November' },
  { value: 12, label: 'Desember' },
];

function getAuthHeaders() {
  const token =
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('garda_jwt_token')) ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('garda_jwt_token')) ||
    '';
  return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
}

function formatStatusBadge(row) {
  if (row.status === 'approved' || row.current_stage === 'completed') {
    return {
      label: row.is_holiday ? 'Selesai (4/4 TTD)' : 'Selesai (3/3 TTD)',
      cls: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20',
      icon: CheckCircle2
    };
  }
  if (row.status === 'rejected') {
    const by = row.rejected_by_stage ? ` (${row.rejected_by_stage})` : '';
    return {
      label: `Ditolak${by}`,
      cls: 'bg-rose-500/10 text-rose-700 border-rose-500/20',
      icon: XCircle
    };
  }
  if (row.status === 'revision') {
    const by = row.rejected_by_stage ? ` (${row.rejected_by_stage})` : '';
    return {
      label: `Revisi${by}`,
      cls: 'bg-amber-500/10 text-amber-700 border-amber-500/20',
      icon: AlertTriangle
    };
  }
  const totalSteps = row.is_holiday ? 4 : 3;
  const stageMap = {
    user: `Open • TTD User (1/${totalSteps})`,
    supervisor: `Open • Approval Supervisor (2/${totalSteps})`,
    superintendent: `Open • Approval Superintendent (3/${totalSteps})`,
    site_manager: `Open • Approval Site Manager (4/${totalSteps})`
  };
  return {
    label: stageMap[row.current_stage] || 'Open',
    cls: 'bg-[var(--primary)]/10 text-[var(--primary)] border-[var(--primary)]/20',
    icon: Clock
  };
}

export default function SplRekapPage() {
  const { user } = useAuth();
  const now = new Date();
  const [selectedSite, setSelectedSite] = useState('LBCT');
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedDriverNik, setSelectedDriverNik] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [records, setRecords] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [signers, setSigners] = useState([]);
  const [loading, setLoading] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  // Driver Master Modal
  const [isDriverModalOpen, setIsDriverModalOpen] = useState(false);
  const [editingDriverId, setEditingDriverId] = useState(null);
  const [driverForm, setDriverForm] = useState({
    nik: '',
    name: '',
    department: 'HCGA',
    position: 'Driver',
    site: 'LBCT',
    is_active: true
  });
  const [savingDriver, setSavingDriver] = useState(false);

  // Download Range Modal
  const defaultMonthStr = String(now.getMonth() + 1).padStart(2, '0');
  const firstDayOfMonth = `${now.getFullYear()}-${defaultMonthStr}-01`;
  const todayStr = now.toISOString().slice(0, 10);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportRange, setExportRange] = useState({ startDate: firstDayOfMonth, endDate: todayStr });
  const [exportDriverNik, setExportDriverNik] = useState('all');
  const [exportingType, setExportingType] = useState('');
  const [hcSectHeadName, setHcSectHeadName] = useState('Andi Chaerul Akbar');
  const [savingHcSectHead, setSavingHcSectHead] = useState(false);

  // Review (Revise/Reject) Modal
  const [reviewModal, setReviewModal] = useState({ open: false, row: null, action: 'revise', reason: '' });

  // Signer TTD Settings Modal
  const [isSignerModalOpen, setIsSignerModalOpen] = useState(false);
  const [activeSignerRole, setActiveSignerRole] = useState('supervisor');
  const [signerNameInput, setSignerNameInput] = useState('Kamila Adhiba');
  const [signerSigMode, setSignerSigMode] = useState('canvas');
  const [signerUploadedSig, setSignerUploadedSig] = useState('');
  const [signerHasDrawn, setSignerHasDrawn] = useState(false);
  const [savingSigner, setSavingSigner] = useState(false);
  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);

  const actorName = String(user?.nama || user?.name || '').trim();
  const actorNik = String(user?.nik || '').trim();
  const actorRole = String(user?.role || '').toLowerCase().trim();
  const isSuperAdmin = actorRole === 'admin';
  const isAhmadTajali = actorNik === '0262210037' || /ahmad\s+tajali/i.test(actorName);
  const isKamila = actorNik === '0262210036' || /kamila\s+adhiba/i.test(actorName);
  const isAri = actorNik === '0242310006' || /ari\s+susanto/i.test(actorName);
  const isAbdulRohman = /abdul\s+rohman/i.test(actorName);
  const canApproveSupervisor = isKamila || isAhmadTajali;
  const canApproveSuperintendent = isAri || isAhmadTajali;
  const canApproveSiteManager = isAbdulRohman || isAhmadTajali;
  const canManageSigners = isKamila || isAri || isAbdulRohman || isAhmadTajali;
  const allowedSignerRoles = useMemo(() => {
    if (isAhmadTajali) return ['supervisor', 'superintendent', 'site_manager'];
    if (isKamila) return ['supervisor'];
    if (isAri) return ['superintendent'];
    if (isAbdulRohman) return ['site_manager'];
    return [];
  }, [isAhmadTajali, isKamila, isAri, isAbdulRohman]);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/spl/records?site=${encodeURIComponent(selectedSite)}&month=${selectedMonth}&year=${selectedYear}`,
        { headers: getAuthHeaders() }
      );
      const json = await res.json();
      if (json.ok && Array.isArray(json.data)) {
        setRecords(json.data);
      }
    } catch {
      toast.error('Gagal memuat data rekap SPL');
    } finally {
      setLoading(false);
    }
  }, [selectedSite, selectedMonth, selectedYear]);

  const loadDrivers = useCallback(async () => {
    try {
      const res = await fetch('/api/spl/drivers', { headers: getAuthHeaders() });
      const json = await res.json();
      if (json.ok && Array.isArray(json.data)) {
        setDrivers(json.data);
      }
    } catch {
      // ignore silent
    }
  }, []);

  const loadSigners = useCallback(async () => {
    try {
      const res = await fetch('/api/spl/signers', { headers: getAuthHeaders() });
      const json = await res.json();
      if (json.ok && Array.isArray(json.data)) {
        setSigners(json.data);
      }
    } catch {
      // ignore silent
    }
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/spl/settings', { headers: getAuthHeaders() });
      const json = await res.json();
      if (json.ok && json.data?.hc_sect_head_name) {
        setHcSectHeadName(json.data.hc_sect_head_name);
      }
    } catch {
      // ignore silent
    }
  }, []);

  useEffect(() => {
    loadRecords();
    setPage(1);
  }, [loadRecords]);

  useEffect(() => {
    loadDrivers();
    loadSigners();
    loadSettings();
  }, [loadDrivers, loadSigners, loadSettings]);

  const driverFilterOptions = useMemo(() => {
    const map = new Map();
    drivers
      .filter((d) => d.site === selectedSite)
      .forEach((d) => {
        if (d.nik) map.set(d.nik, { value: d.nik, label: d.name, subtext: d.nik });
      });
    records.forEach((r) => {
      if (r.nik && !map.has(r.nik)) {
        map.set(r.nik, { value: r.nik, label: r.driver_name || r.nik, subtext: r.nik });
      }
    });
    return [{ value: 'all', label: 'Semua Driver' }, ...Array.from(map.values())];
  }, [drivers, records, selectedSite]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((r) => {
      if (selectedDriverNik !== 'all' && r.nik !== selectedDriverNik) return false;
      if (!q) return true;
      return [r.nik, r.driver_name, r.department, r.description, r.requester_name, r.spl_date]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [records, searchTerm, selectedDriverNik]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const pagedRecords = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, page]);

  const summary = useMemo(() => {
    const totalCount = filteredRecords.length;
    const totalHours = filteredRecords.reduce((acc, r) => acc + Number(r.total_hours || 0), 0);
    const completedCount = filteredRecords.filter((r) => r.status === 'approved').length;
    const openCount = filteredRecords.filter((r) => r.status === 'open').length;
    return {
      totalCount,
      totalHours: totalHours.toFixed(1),
      completedCount,
      openCount
    };
  }, [filteredRecords]);

  const getApprovalUrl = (token) => {
    const { protocol, hostname, port, origin } = window.location;
    const isRawIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);
    const base = isRawIpv4
      ? `${protocol}//${hostname.replace(/\./g, '-')}.sslip.io${port ? `:${port}` : ''}`
      : origin;
    return `${base}/spl-approval/${token}`;
  };

  const handleCopyLink = async (row) => {
    const url = getApprovalUrl(row.approval_token);
    const ok = await copyToClipboard(url);
    if (ok) {
      toast.success('Link TTD User disalin ke clipboard');
    } else {
      toast.error('Gagal menyalin otomatis');
    }
  };

  const handleShareWa = (row) => {
    const url = getApprovalUrl(row.approval_token);
    const text =
      `*SURAT PERINTAH LEMBUR (SPL) - ${row.site}*\n` +
      `Halo *${row.requester_name}*,\n` +
      `Driver: ${row.driver_name} (${row.nik})\n` +
      `Tanggal: ${row.spl_date}\n` +
      `Jam: ${row.start_time} - ${row.end_time} (${row.total_hours} Jam)\n` +
      `Tugas: ${row.description || '-'}\n\n` +
      `Mohon TTD persetujuan *User* melalui tautan berikut:\n${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const handleApproveWeb = async (row) => {
    setReviewingId(row.id);
    try {
      const res = await fetch(`/api/spl/records/${row.id}/review`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ action: 'approve' })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json?.error || 'Gagal menyetujui SPL');
      }
      toast.success(
        row.current_stage === 'supervisor'
          ? 'Disetujui Supervisor & TTD Kamila Adhiba ditempel otomatis'
          : row.current_stage === 'superintendent'
            ? 'Disetujui Superintendent & TTD Ari Susanto ditempel otomatis'
            : 'Disetujui Site Manager & TTD Abdul Rohman ditempel otomatis'
      );
      loadRecords();
    } catch (err) {
      toast.error(err.message || 'Gagal menyetujui SPL');
    } finally {
      setReviewingId(null);
    }
  };

  const handleSubmitReviewReason = async (e) => {
    e.preventDefault();
    if (!reviewModal.row) return;
    if (!reviewModal.reason.trim()) {
      toast.error(reviewModal.action === 'revise' ? 'Catatan revisi wajib diisi' : 'Alasan penolakan wajib diisi');
      return;
    }
    setReviewingId(reviewModal.row.id);
    try {
      const res = await fetch(`/api/spl/records/${reviewModal.row.id}/review`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ action: reviewModal.action, reason: reviewModal.reason.trim() })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json?.error || 'Gagal memproses SPL');
      }
      toast.success(reviewModal.action === 'revise' ? 'SPL dikembalikan untuk revisi' : 'SPL ditolak');
      setReviewModal({ open: false, row: null, action: 'revise', reason: '' });
      loadRecords();
    } catch (err) {
      toast.error(err.message || 'Gagal memproses SPL');
    } finally {
      setReviewingId(null);
    }
  };

  const handleDeleteRecord = async (id) => {
    if (!window.confirm('Hapus data SPL ini?')) return;
    try {
      const res = await fetch(`/api/spl/records/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success('Data SPL dihapus');
      loadRecords();
    } catch (err) {
      toast.error(err.message || 'Gagal menghapus data SPL');
    }
  };

  const handleDownloadRange = async (type) => {
    if (!exportRange.startDate || !exportRange.endDate) {
      toast.error('Pilih tanggal mulai dan tanggal akhir');
      return;
    }
    if (exportRange.startDate > exportRange.endDate) {
      toast.error('Tanggal mulai tidak boleh melebihi tanggal akhir');
      return;
    }
    setExportingType(type);
    try {
      const includeSig = type === 'pdf' ? '&include_signatures=1' : '';
      const res = await fetch(
        `/api/spl/records?site=${encodeURIComponent(selectedSite)}&start_date=${encodeURIComponent(exportRange.startDate)}&end_date=${encodeURIComponent(exportRange.endDate)}${includeSig}`,
        { headers: getAuthHeaders() }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error || 'Gagal mengambil data SPL');
      const rawData = Array.isArray(json.data) ? json.data : [];
      const data = exportDriverNik === 'all' ? rawData : rawData.filter((r) => r.nik === exportDriverNik);
      if (data.length === 0) {
        toast.error(`Tidak ada data SPL site ${selectedSite} sesuai filter yang dipilih.`);
        return;
      }
      if (type === 'excel') {
        await exportSplRekapExcel({
          records: data,
          site: selectedSite,
          startDate: exportRange.startDate,
          endDate: exportRange.endDate
        });
        toast.success('File Excel rekap SPL berhasil diunduh');
      } else {
        const opened = exportSplDailyFormReport({
          records: data,
          site: selectedSite,
          startDate: exportRange.startDate,
          endDate: exportRange.endDate,
          hcSectHeadName
        });
        if (!opened) {
          toast.error('Pop-up diblokir browser. Izinkan pop-up untuk mencetak form PDF.');
        }
      }
    } catch (err) {
      toast.error(err.message || 'Gagal mengekspor data SPL');
    } finally {
      setExportingType('');
    }
  };

  // Signer TTD Canvas handlers
  const selectSignerRole = (roleKey) => {
    setActiveSignerRole(roleKey);
    const found = signers.find((s) => s.role_key === roleKey);
    const defaultName =
      roleKey === 'supervisor'
        ? 'Kamila Adhiba'
        : roleKey === 'superintendent'
          ? 'Ari Susanto'
          : 'Abdul Rohman';
    setSignerNameInput(found?.signer_name || defaultName);
    setSignerUploadedSig('');
    setSignerHasDrawn(false);
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  };

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) * canvas.width) / rect.width,
      y: ((clientY - rect.top) * canvas.height) / rect.height
    };
  };

  const startDraw = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
    isDrawingRef.current = true;
  };

  const moveDraw = (e) => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setSignerHasDrawn(true);
  };

  const endDraw = () => {
    isDrawingRef.current = false;
  };

  const handleUploadSignerPhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('File harus berupa gambar');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setSignerUploadedSig(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSignerProfile = async (e) => {
    e.preventDefault();
    let signatureData = '';
    if (signerSigMode === 'canvas') {
      if (!signerHasDrawn || !canvasRef.current) {
        toast.error('Gambar tanda tangan di canvas terlebih dahulu');
        return;
      }
      signatureData = canvasRef.current.toDataURL('image/png');
    } else {
      if (!signerUploadedSig) {
        toast.error('Upload foto tanda tangan terlebih dahulu');
        return;
      }
      signatureData = signerUploadedSig;
    }

    setSavingSigner(true);
    try {
      const res = await fetch(`/api/spl/signers/${activeSignerRole}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          signer_name: signerNameInput.trim(),
          signature_data: signatureData
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error || 'Gagal menyimpan TTD pejabat');
      toast.success(`TTD default ${signerNameInput} berhasil disimpan`);
      setSignerUploadedSig('');
      setSignerHasDrawn(false);
      loadSigners();
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan TTD pejabat');
    } finally {
      setSavingSigner(false);
    }
  };

  const resetDriverForm = () => {
    setEditingDriverId(null);
    setDriverForm({
      nik: '',
      name: '',
      department: 'HCGA',
      position: 'Driver',
      site: selectedSite,
      is_active: true
    });
  };

  const handleSaveDriver = async (e) => {
    e.preventDefault();
    if (!driverForm.nik.trim() || !driverForm.name.trim()) {
      toast.error('NIK dan Nama driver wajib diisi');
      return;
    }
    setSavingDriver(true);
    try {
      const url = editingDriverId ? `/api/spl/drivers/${editingDriverId}` : '/api/spl/drivers';
      const method = editingDriverId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(driverForm)
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Gagal menyimpan driver');
      toast.success(editingDriverId ? 'Data driver diperbarui' : 'Driver berhasil ditambahkan');
      resetDriverForm();
      loadDrivers();
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan driver');
    } finally {
      setSavingDriver(false);
    }
  };

  const handleDeleteDriver = async (id) => {
    if (!window.confirm('Hapus driver ini dari daftar?')) return;
    try {
      const res = await fetch(`/api/spl/drivers/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success('Driver dihapus');
      loadDrivers();
    } catch {
      toast.error('Gagal menghapus driver');
    }
  };

  const yearOptions = [2024, 2025, 2026, 2027].map((y) => ({ value: y, label: String(y) }));
  const currentSavedSigner = signers.find((s) => s.role_key === activeSignerRole);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-[var(--foreground)] tracking-tight">
            SPL Driver
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/spl-pwa"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors"
          >
            <Smartphone className="w-4 h-4 text-[var(--primary)]" />
            Buka PWA SPL
            <ExternalLink className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
          </a>
          {canManageSigners && (
            <button
              type="button"
              onClick={() => {
                selectSignerRole(allowedSignerRoles[0] || 'supervisor');
                setIsSignerModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors cursor-pointer"
            >
              <PenTool className="w-4 h-4 text-[var(--primary)]" />
              Pengaturan TTD
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExportModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-[var(--primary)]" />
            Download Report
          </button>
          <button
            type="button"
            onClick={() => {
              resetDriverForm();
              setIsDriverModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Users className="w-4 h-4" />
            Kelola Driver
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
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl bg-[var(--muted)] p-1 border border-[var(--border)]">
            {SITES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSelectedSite(s);
                  setSelectedDriverNik('all');
                  setExportDriverNik('all');
                }}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  selectedSite === s
                    ? 'bg-[var(--card)] text-[var(--primary)] shadow-2xs'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="w-36">
            <CustomSelect
              value={selectedMonth}
              onChange={(v) => setSelectedMonth(Number(v))}
              options={MONTHS}
              searchable={false}
            />
          </div>

          <div className="w-28">
            <CustomSelect
              value={selectedYear}
              onChange={(v) => setSelectedYear(Number(v))}
              options={yearOptions}
              searchable={false}
            />
          </div>

          <div className="w-48">
            <CustomSelect
              value={selectedDriverNik}
              onChange={(v) => {
                setSelectedDriverNik(v);
                setPage(1);
              }}
              options={driverFilterOptions}
              searchPlaceholder="Cari nama atau NIK driver..."
            />
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[var(--muted-foreground)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Cari NIK, nama driver, keterangan..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none focus:ring-2 focus:ring-[var(--ring)]"
          />
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Total SPL ({selectedSite})
          </span>
          <p className="text-2xl font-bold font-display text-[var(--foreground)] mt-1">{summary.totalCount}</p>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Total Jam Lembur
          </span>
          <p className="text-2xl font-bold font-display text-[var(--primary)] mt-1">{summary.totalHours} Jam</p>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Open (Proses TTD)
          </span>
          <p className="text-2xl font-bold font-display text-amber-600 mt-1">{summary.openCount}</p>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Selesai (3/3 TTD)
          </span>
          <p className="text-2xl font-bold font-display text-emerald-600 mt-1">{summary.completedCount}</p>
        </div>
      </div>

      {/* Monthly Recap Table (No TTD column) */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--muted)]/40 text-[11px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                <th className="py-3 px-3.5 w-10">No</th>
                <th className="py-3 px-3.5">NIK</th>
                <th className="py-3 px-3.5">Nama</th>
                <th className="py-3 px-3.5">Departemen</th>
                <th className="py-3 px-3.5">Tanggal SPL</th>
                <th className="py-3 px-3.5">Jam Mulai</th>
                <th className="py-3 px-3.5">Jam Berakhir</th>
                <th className="py-3 px-3.5 text-right">Total Jam</th>
                <th className="py-3 px-3.5">Keterangan</th>
                <th className="py-3 px-3.5">Status</th>
                <th className="py-3 px-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] text-xs">
              {pagedRecords.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-[var(--muted-foreground)]">
                    Belum ada data SPL untuk site {selectedSite} pada periode ini.
                  </td>
                </tr>
              ) : (
                pagedRecords.map((row, idx) => {
                  const st = formatStatusBadge(row);
                  const StatusIcon = st.icon;
                  const isSupStage = row.status === 'open' && row.current_stage === 'supervisor';
                  const isSuptStage = row.status === 'open' && row.current_stage === 'superintendent';
                  const isSmStage = row.status === 'open' && row.current_stage === 'site_manager';
                  const canAct =
                    (isSupStage && canApproveSupervisor) ||
                    (isSuptStage && canApproveSuperintendent) ||
                    (isSmStage && canApproveSiteManager);

                  return (
                    <tr key={row.id} className="hover:bg-[var(--muted)]/20 transition-colors">
                      <td className="py-3 px-3.5 font-mono text-[var(--muted-foreground)]">
                        {(page - 1) * pageSize + idx + 1}
                      </td>
                      <td className="py-3 px-3.5 font-mono font-semibold text-[var(--foreground)]">{row.nik}</td>
                      <td className="py-3 px-3.5 font-semibold text-[var(--foreground)]">{row.driver_name}</td>
                      <td className="py-3 px-3.5 text-[var(--muted-foreground)]">{row.department}</td>
                      <td className="py-3 px-3.5 font-mono">{row.spl_date}</td>
                      <td className="py-3 px-3.5 font-mono">{row.start_time}</td>
                      <td className="py-3 px-3.5 font-mono">{row.end_time}</td>
                      <td className="py-3 px-3.5 font-mono font-bold text-right text-[var(--primary)]">
                        {Number(row.total_hours || 0)} Jam
                      </td>
                      <td className="py-3 px-3.5 max-w-[220px]">
                        <p className="truncate text-[var(--foreground)]" title={row.description}>
                          {row.description || '-'}
                        </p>
                        <span className="text-[10px] text-[var(--muted-foreground)]">
                          User: {row.requester_name}
                        </span>
                      </td>
                      <td className="py-3 px-3.5">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold whitespace-nowrap ${st.cls}`}>
                          <StatusIcon className="w-3 h-3" />
                          {st.label}
                        </span>
                        {row.rejection_reason && (
                          <p className="text-[10px] text-rose-600 mt-1 max-w-[180px] truncate" title={row.rejection_reason}>
                            {row.rejection_reason}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {row.status === 'open' && row.current_stage === 'user' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleCopyLink(row)}
                                title="Salin Link TTD User"
                                className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)] text-[var(--foreground)] cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleShareWa(row)}
                                title="Kirim Link User via WhatsApp"
                                className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-emerald-500/10 text-emerald-600 cursor-pointer"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          {canAct && (
                            <>
                              <button
                                type="button"
                                disabled={reviewingId === row.id}
                                onClick={() => handleApproveWeb(row)}
                                title={
                                  isSupStage
                                    ? 'Approve Supervisor (Kamila Adhiba)'
                                    : isSuptStage
                                      ? 'Approve Superintendent (Ari Susanto)'
                                      : 'Approve Site Manager (Abdul Rohman)'
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={reviewingId === row.id}
                                onClick={() => setReviewModal({ open: true, row, action: 'revise', reason: '' })}
                                title="Minta Revisi"
                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 text-[11px] font-semibold hover:bg-amber-500/20 cursor-pointer"
                              >
                                Revisi
                              </button>
                              <button
                                type="button"
                                disabled={reviewingId === row.id}
                                onClick={() => setReviewModal({ open: true, row, action: 'reject', reason: '' })}
                                title="Tolak SPL"
                                className="p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(row.id)}
                            title="Hapus SPL"
                            className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-rose-500/10 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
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

      {/* Centered Modal Card: Download Report Range (Excel & Daily Form PDF) */}
      {isExportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
              <h2 className="text-base font-bold font-display">Download Report SPL ({selectedSite})</h2>
              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Dari Tanggal *</label>
                  <input
                    type="date"
                    value={exportRange.startDate}
                    onChange={(e) => setExportRange({ ...exportRange, startDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Sampai Tanggal *</label>
                  <input
                    type="date"
                    value={exportRange.endDate}
                    onChange={(e) => setExportRange({ ...exportRange, endDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Filter Driver</label>
                <CustomSelect
                  value={exportDriverNik}
                  onChange={setExportDriverNik}
                  options={driverFilterOptions}
                  searchPlaceholder="Cari nama atau NIK driver..."
                />
              </div>

              {isSuperAdmin && (
                <div className="pt-1">
                  <label className="block text-xs font-semibold mb-1">Nama HC Sect. Head (Form Report)</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={hcSectHeadName}
                      onChange={(e) => setHcSectHeadName(e.target.value)}
                      placeholder="Andi Chaerul Akbar"
                      className="flex-1 px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingHcSectHead}
                      onClick={async () => {
                        setSavingHcSectHead(true);
                        try {
                          const res = await fetch('/api/spl/settings', {
                            method: 'PUT',
                            headers: getAuthHeaders(),
                            body: JSON.stringify({ hc_sect_head_name: hcSectHeadName })
                          });
                          const json = await res.json();
                          if (!res.ok || !json.ok) throw new Error(json?.error || 'Gagal menyimpan');
                          setHcSectHeadName(json.data.hc_sect_head_name);
                          toast.success('Nama HC Sect. Head disimpan');
                        } catch (err) {
                          toast.error(err.message || 'Gagal menyimpan');
                        } finally {
                          setSavingHcSectHead(false);
                        }
                      }}
                      className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 text-xs font-semibold hover:bg-[var(--muted)] cursor-pointer disabled:opacity-50"
                    >
                      {savingHcSectHead ? '...' : 'Simpan'}
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={Boolean(exportingType)}
                  onClick={() => handleDownloadRange('excel')}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-2 hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  {exportingType === 'excel' ? 'Menyiapkan Excel...' : 'Download Rekap Excel (.xlsx)'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(exportingType)}
                  onClick={() => handleDownloadRange('pdf')}
                  className="w-full py-2.5 px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-bold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  {exportingType === 'pdf' ? 'Menyiapkan Form...' : 'Download Form Report Harian + TTD (PDF)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Centered Modal Card: Pengaturan TTD Pejabat (Kamila Adhiba & Ari Susanto) */}
      {isSignerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
              <h2 className="text-base font-bold font-display">Pengaturan TTD</h2>
              <button
                type="button"
                onClick={() => setIsSignerModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSignerProfile} className="p-5 overflow-y-auto space-y-4">
              {allowedSignerRoles.length > 1 ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => selectSignerRole('supervisor')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                      activeSignerRole === 'supervisor'
                        ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                        : 'bg-[var(--background)] border-[var(--border)]'
                    }`}
                  >
                    Supervisor (Kamila)
                  </button>
                  <button
                    type="button"
                    onClick={() => selectSignerRole('superintendent')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                      activeSignerRole === 'superintendent'
                        ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                        : 'bg-[var(--background)] border-[var(--border)]'
                    }`}
                  >
                    Superintendent (Ari)
                  </button>
                  <button
                    type="button"
                    onClick={() => selectSignerRole('site_manager')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                      activeSignerRole === 'site_manager'
                        ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                        : 'bg-[var(--background)] border-[var(--border)]'
                    }`}
                  >
                    Site Manager (Abdul)
                  </button>
                </div>
              ) : (
                <div className="px-3 py-2 rounded-xl bg-[var(--muted)]/40 border border-[var(--border)] text-xs font-bold text-[var(--foreground)]">
                  {activeSignerRole === 'supervisor'
                    ? 'Supervisor (Kamila Adhiba)'
                    : activeSignerRole === 'superintendent'
                      ? 'Superintendent (Ari Susanto)'
                      : 'Site Manager (Abdul Rohman)'}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">Nama Pejabat</label>
                <input
                  type="text"
                  value={signerNameInput}
                  onChange={(e) => setSignerNameInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none"
                />
              </div>

              {currentSavedSigner?.signature_data && (
                <div className="bg-[var(--muted)]/30 border border-[var(--border)] rounded-xl p-3">
                  <span className="text-[11px] font-semibold text-[var(--muted-foreground)] block mb-1.5">
                    TTD Tersimpan Saat Ini:
                  </span>
                  <img
                    src={currentSavedSigner.signature_data}
                    alt="TTD Tersimpan"
                    className="max-h-20 bg-white rounded-lg p-1.5 border border-[var(--border)] object-contain"
                  />
                </div>
              )}

              <div className="flex rounded-xl bg-[var(--muted)] p-1 border border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => setSignerSigMode('canvas')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    signerSigMode === 'canvas' ? 'bg-[var(--card)] text-[var(--primary)] shadow-2xs' : 'text-[var(--muted-foreground)]'
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5" /> Gambar Canvas
                </button>
                <button
                  type="button"
                  onClick={() => setSignerSigMode('upload')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    signerSigMode === 'upload' ? 'bg-[var(--card)] text-[var(--primary)] shadow-2xs' : 'text-[var(--muted-foreground)]'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" /> Upload Foto TTD
                </button>
              </div>

              {signerSigMode === 'canvas' ? (
                <div className="space-y-2">
                  <div className="border-2 border-dashed border-[var(--border)] rounded-xl bg-white overflow-hidden touch-none">
                    <canvas
                      ref={canvasRef}
                      width={460}
                      height={160}
                      onMouseDown={startDraw}
                      onMouseMove={moveDraw}
                      onMouseUp={endDraw}
                      onMouseLeave={endDraw}
                      onTouchStart={startDraw}
                      onTouchMove={moveDraw}
                      onTouchEnd={endDraw}
                      className="w-full h-40 cursor-crosshair block"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (!canvasRef.current) return;
                        canvasRef.current.getContext('2d').clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
                        setSignerHasDrawn(false);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      <Eraser className="w-3.5 h-3.5" /> Hapus Coretan
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-[var(--border)] rounded-xl p-5 cursor-pointer hover:bg-[var(--muted)]/30">
                    <Upload className="w-6 h-6 text-[var(--primary)] mb-1.5" />
                    <span className="text-xs font-semibold">Pilih Foto Tanda Tangan</span>
                    <input type="file" accept="image/*" onChange={handleUploadSignerPhoto} className="hidden" />
                  </label>
                  {signerUploadedSig && (
                    <img src={signerUploadedSig} alt="Preview TTD" className="max-h-28 mx-auto bg-white rounded-lg p-2 border border-[var(--border)] object-contain" />
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={savingSigner}
                className="w-full py-2.5 rounded-xl bg-[var(--primary)] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {savingSigner ? 'Menyimpan...' : 'Simpan TTD Default Pejabat'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Centered Modal Card: Revisi / Tolak */}
      {reviewModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
              <h2 className="text-base font-bold font-display">
                {reviewModal.action === 'revise' ? 'Minta Revisi SPL' : 'Tolak SPL'}
              </h2>
              <button
                type="button"
                onClick={() => setReviewModal({ open: false, row: null, action: 'revise', reason: '' })}
                className="p-1.5 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitReviewReason} className="p-5 space-y-4">
              <div className="text-xs text-[var(--muted-foreground)]">
                Driver: <strong className="text-[var(--foreground)]">{reviewModal.row?.driver_name}</strong> ({reviewModal.row?.spl_date})
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {reviewModal.action === 'revise' ? 'Catatan Revisi *' : 'Alasan Penolakan *'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={reviewModal.reason}
                  onChange={(e) => setReviewModal({ ...reviewModal, reason: e.target.value })}
                  placeholder="Tuliskan catatan secara jelas..."
                  className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none resize-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewModal({ open: false, row: null, action: 'revise', reason: '' })}
                  className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={Boolean(reviewingId)}
                  className={`px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer ${
                    reviewModal.action === 'revise' ? 'bg-amber-600' : 'bg-rose-600'
                  }`}
                >
                  {reviewModal.action === 'revise' ? 'Kirim Revisi' : 'Tolak SPL'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Centered Modal Card: Kelola Driver SPL */}
      {isDriverModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-3xl bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
              <h2 className="text-base font-bold font-display text-[var(--foreground)]">
                Master Driver SPL (Non-Login)
              </h2>
              <button
                type="button"
                onClick={() => setIsDriverModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              <form onSubmit={handleSaveDriver} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-[var(--muted)]/30 border border-[var(--border)] rounded-xl p-4">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--foreground)] mb-1">NIK *</label>
                  <input
                    type="text"
                    required
                    value={driverForm.nik}
                    onChange={(e) => setDriverForm({ ...driverForm, nik: e.target.value })}
                    placeholder="Contoh: 0232210190"
                    className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--foreground)] mb-1">Nama Driver *</label>
                  <input
                    type="text"
                    required
                    value={driverForm.name}
                    onChange={(e) => setDriverForm({ ...driverForm, name: e.target.value })}
                    placeholder="Nama lengkap driver"
                    className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--foreground)] mb-1">Departemen</label>
                  <input
                    type="text"
                    value={driverForm.department}
                    onChange={(e) => setDriverForm({ ...driverForm, department: e.target.value })}
                    placeholder="HCGA"
                    className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--foreground)] mb-1">Site *</label>
                  <CustomSelect
                    value={driverForm.site}
                    onChange={(v) => setDriverForm({ ...driverForm, site: v })}
                    options={SITES.map((s) => ({ value: s, label: s }))}
                    searchable={false}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--foreground)] mb-1">Status</label>
                  <CustomSelect
                    value={driverForm.is_active ? 'active' : 'inactive'}
                    onChange={(v) => setDriverForm({ ...driverForm, is_active: v === 'active' })}
                    options={[
                      { value: 'active', label: 'Aktif' },
                      { value: 'inactive', label: 'Nonaktif' }
                    ]}
                    searchable={false}
                  />
                </div>
                <div className="flex items-end gap-2">
                  <button
                    type="submit"
                    disabled={savingDriver}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold hover:opacity-90 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {editingDriverId ? 'Simpan' : 'Tambah'}
                  </button>
                  {editingDriverId && (
                    <button
                      type="button"
                      onClick={resetDriverForm}
                      className="px-3 py-2 rounded-xl border border-[var(--border)] text-xs font-semibold cursor-pointer"
                    >
                      Batal
                    </button>
                  )}
                </div>
              </form>

              <div className="border border-[var(--border)] rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[var(--muted)]/40 border-b border-[var(--border)] text-[11px] font-bold uppercase text-[var(--muted-foreground)]">
                      <th className="py-2.5 px-3">NIK</th>
                      <th className="py-2.5 px-3">Nama Driver</th>
                      <th className="py-2.5 px-3">Departemen</th>
                      <th className="py-2.5 px-3">Site</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {drivers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-[var(--muted-foreground)]">
                          Belum ada driver SPL terdaftar.
                        </td>
                      </tr>
                    ) : (
                      drivers.map((d) => (
                        <tr key={d.id} className="hover:bg-[var(--muted)]/20">
                          <td className="py-2.5 px-3 font-mono font-semibold">{d.nik}</td>
                          <td className="py-2.5 px-3 font-semibold">{d.name}</td>
                          <td className="py-2.5 px-3 text-[var(--muted-foreground)]">{d.department}</td>
                          <td className="py-2.5 px-3 font-bold">{d.site}</td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                d.is_active
                                  ? 'bg-emerald-500/10 text-emerald-700'
                                  : 'bg-slate-500/10 text-slate-600'
                              }`}
                            >
                              {d.is_active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDriverId(d.id);
                                setDriverForm({
                                  nik: d.nik,
                                  name: d.name,
                                  department: d.department || 'HCGA',
                                  position: d.position || 'Driver',
                                  site: d.site,
                                  is_active: d.is_active !== false
                                });
                              }}
                              className="p-1 rounded hover:bg-[var(--muted)] text-[var(--foreground)] mr-1 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDriver(d.id)}
                              className="p-1 rounded hover:bg-rose-500/10 text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
