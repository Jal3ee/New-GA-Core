import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  CheckCircle2, XCircle, AlertTriangle, PenTool, Upload, Eraser,
  Clock, Copy, MessageCircle, Loader2
} from 'lucide-react';
import { copyToClipboard } from '../../utils/clipboard';

const STAGES = [
  { key: 'user', label: 'User' },
  { key: 'supervisor', label: 'Supervisor' },
  { key: 'superintendent', label: 'Superintendent' },
];

export default function SplApprovalPage() {
  const { token } = useParams();
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Signing states
  const [signerName, setSignerName] = useState('');
  const [sigMode, setSigMode] = useState('canvas'); // 'canvas' | 'upload'
  const [uploadedSig, setUploadedSig] = useState('');
  const [hasDrawn, setHasDrawn] = useState(false);
  const [actionMode, setActionMode] = useState('sign'); // 'sign' | 'revise' | 'reject'
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);

  const loadSpl = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/public/spl/approval/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json?.error || 'Data SPL tidak ditemukan');
      }
      setRecord(json.data);
      if (json.data.current_stage === 'user' && json.data.requester_name) {
        setSignerName(json.data.requester_name);
      } else {
        setSignerName('');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Gagal memuat data SPL');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    document.title = 'Persetujuan & TTD SPL — GA Core';
    loadSpl();
  }, [token]);

  // Canvas drawing handlers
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
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasDrawn(true);
  };

  const endDraw = () => {
    isDrawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleUploadPhoto = (e) => {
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
        setUploadedSig(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleRespond = async (action) => {
    if (!signerName.trim()) {
      toast.error('Nama penandatangan wajib diisi');
      return;
    }

    let signatureData = '';
    if (action === 'approve') {
      if (sigMode === 'canvas') {
        if (!hasDrawn || !canvasRef.current) {
          toast.error('Silakan tanda tangan di canvas terlebih dahulu');
          return;
        }
        signatureData = canvasRef.current.toDataURL('image/png');
      } else {
        if (!uploadedSig) {
          toast.error('Silakan upload foto tanda tangan terlebih dahulu');
          return;
        }
        signatureData = uploadedSig;
      }
    } else if (!reason.trim()) {
      toast.error(action === 'revise' ? 'Catatan revisi wajib diisi' : 'Alasan penolakan wajib diisi');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/spl/approval/${encodeURIComponent(token)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          signer_name: signerName.trim(),
          signature_data: signatureData,
          reason: reason.trim()
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json?.error || 'Gagal menyimpan respon');
      }
      setRecord(json.data);
      setActionMode('sign');
      setReason('');
      setUploadedSig('');
      setHasDrawn(false);
      setSignerName('');
      toast.success(
        action === 'approve'
          ? 'Tanda tangan berhasil disimpan'
          : action === 'revise'
            ? 'SPL dikembalikan untuk revisi'
            : 'SPL ditolak'
      );
    } catch (err) {
      toast.error(err.message || 'Gagal memproses persetujuan');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareNextWa = () => {
    if (!record) return;
    const url = window.location.href;
    const nextRole = record.current_stage === 'supervisor' ? 'Supervisor' : 'Superintendent';
    const text =
      `*LANJUTAN TTD SPL (${record.site})*\n` +
      `Driver: ${record.driver_name} (${record.nik})\n` +
      `Tanggal: ${record.spl_date} (${record.start_time} - ${record.end_time}, ${record.total_hours} Jam)\n` +
      `Mohon TTD persetujuan *${nextRole}* melalui link berikut:\n${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--background)] flex items-center justify-center p-6 text-xs text-[var(--muted-foreground)]">
        <Loader2 className="w-5 h-5 animate-spin mr-2 text-[var(--primary)]" />
        Memuat data SPL...
      </div>
    );
  }

  if (errorMsg || !record) {
    return (
      <div className="min-h-screen bg-[var(--background)] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 text-center">
          <XCircle className="w-10 h-10 text-rose-500 mx-auto mb-3" />
          <h1 className="text-base font-bold font-display">Data SPL Tidak Ditemukan</h1>
          <p className="text-xs text-[var(--muted-foreground)] mt-1">{errorMsg}</p>
        </div>
      </div>
    );
  }

  const currentStageLabel =
    record.current_stage === 'user'
      ? 'User'
      : record.current_stage === 'supervisor'
        ? 'Supervisor'
        : record.current_stage === 'superintendent'
          ? 'Superintendent'
          : '';

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] py-6 px-4">
      <div className="max-w-lg mx-auto space-y-4">
        {/* Header Card */}
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <span className="px-2.5 py-1 rounded-lg bg-[var(--primary)]/10 text-[var(--primary)] text-xs font-bold">
              SPL • {record.site}
            </span>
            <span className="text-xs font-mono text-[var(--muted-foreground)]">{record.spl_date}</span>
          </div>
          <h1 className="text-lg font-bold font-display">Surat Perintah Lembur</h1>

          <div className="mt-4 grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs border-t border-[var(--border)] pt-3.5">
            <div>
              <span className="text-[11px] text-[var(--muted-foreground)] block">NIK</span>
              <span className="font-mono font-bold">{record.nik}</span>
            </div>
            <div>
              <span className="text-[11px] text-[var(--muted-foreground)] block">Nama Driver</span>
              <span className="font-bold">{record.driver_name}</span>
            </div>
            <div>
              <span className="text-[11px] text-[var(--muted-foreground)] block">Departemen</span>
              <span className="font-semibold">{record.department}</span>
            </div>
            <div>
              <span className="text-[11px] text-[var(--muted-foreground)] block">Jam Lembur</span>
              <span className="font-mono font-bold text-[var(--primary)]">
                {record.start_time} – {record.end_time} ({record.total_hours} Jam)
              </span>
            </div>
            <div className="col-span-2">
              <span className="text-[11px] text-[var(--muted-foreground)] block">Keterangan / Tugas</span>
              <span className="font-medium">{record.description || '-'}</span>
            </div>
          </div>
        </div>

        {/* Progress TTD 3 Tahap */}
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted-foreground)] mb-3">
            Alur Tanda Tangan
          </p>
          <div className="grid grid-cols-3 gap-2">
            {STAGES.map((st, idx) => {
              const signedName =
                st.key === 'user'
                  ? record.user_signer_name
                  : st.key === 'supervisor'
                    ? record.supervisor_signer_name
                    : record.superintendent_signer_name;
              const isDone = Boolean(signedName);
              const isCurrent = record.status === 'open' && record.current_stage === st.key;
              return (
                <div
                  key={st.key}
                  className={`rounded-xl border p-2.5 text-center ${
                    isDone
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700'
                      : isCurrent
                        ? 'bg-[var(--primary)]/10 border-[var(--primary)]/40 text-[var(--primary)]'
                        : 'bg-[var(--muted)]/30 border-[var(--border)] text-[var(--muted-foreground)]'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase">
                    {idx + 1}. {st.label}
                  </div>
                  <div className="text-[11px] font-semibold mt-1 truncate">
                    {isDone ? signedName : isCurrent ? 'Menunggu TTD' : 'Menunggu'}
                  </div>
                </div>
              );
            })}
          </div>

          {record.status === 'open' && (record.current_stage === 'supervisor' || record.current_stage === 'superintendent') && (
            <div className="mt-3 pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--muted-foreground)]">
                Teruskan link ini ke <strong>{currentStageLabel}</strong>:
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyToClipboard(window.location.href);
                    if (ok) {
                      toast.success('Link disalin');
                    } else {
                      toast.error('Gagal menyalin link');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] text-[11px] font-semibold cursor-pointer"
                >
                  <Copy className="w-3 h-3" /> Salin
                </button>
                <button
                  type="button"
                  onClick={handleShareNextWa}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                >
                  <MessageCircle className="w-3 h-3" /> Kirim WA
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Status Completed / Revision / Rejected */}
        {record.status === 'approved' && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-5 text-center space-y-1.5">
            <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
            <h2 className="text-sm font-bold text-emerald-800">SPL Telah Disetujui Lengkap</h2>
            <p className="text-xs text-emerald-700">
              Seluruh tanda tangan (User, Supervisor, dan Superintendent) sudah tercatat.
            </p>
          </div>
        )}

        {(record.status === 'revision' || record.status === 'rejected') && (
          <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
              {record.status === 'revision' ? <AlertTriangle className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
              {record.status === 'revision' ? 'SPL Dikembalikan untuk Revisi' : 'SPL Ditolak'}
            </div>
            <p className="text-xs text-rose-800">
              Oleh: <strong>{record.rejected_by_name}</strong> ({record.rejected_by_stage})
            </p>
            <p className="text-xs bg-white/70 rounded-xl p-3 border border-rose-200 text-rose-900">
              {record.rejection_reason}
            </p>
          </div>
        )}

        {/* Active Signing Card */}
        {record.status === 'open' && (
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--primary)]" />
              <h2 className="text-sm font-bold font-display">
                Persetujuan Tahap: {currentStageLabel}
              </h2>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Nama {currentStageLabel} *</label>
              <input
                type="text"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                placeholder={`Masukkan nama ${currentStageLabel}`}
                className="w-full px-3.5 py-2.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none focus:ring-2 focus:ring-[var(--ring)]"
              />
            </div>

            {actionMode === 'sign' ? (
              <>
                <div className="flex rounded-xl bg-[var(--muted)] p-1 border border-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => setSigMode('canvas')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      sigMode === 'canvas' ? 'bg-[var(--card)] text-[var(--primary)] shadow-2xs' : 'text-[var(--muted-foreground)]'
                    }`}
                  >
                    <PenTool className="w-3.5 h-3.5" /> TTD Canvas
                  </button>
                  <button
                    type="button"
                    onClick={() => setSigMode('upload')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      sigMode === 'upload' ? 'bg-[var(--card)] text-[var(--primary)] shadow-2xs' : 'text-[var(--muted-foreground)]'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" /> Upload Foto TTD
                  </button>
                </div>

                {sigMode === 'canvas' ? (
                  <div className="space-y-2">
                    <div className="border-2 border-dashed border-[var(--border)] rounded-xl bg-white overflow-hidden touch-none">
                      <canvas
                        ref={canvasRef}
                        width={460}
                        height={180}
                        onMouseDown={startDraw}
                        onMouseMove={moveDraw}
                        onMouseUp={endDraw}
                        onMouseLeave={endDraw}
                        onTouchStart={startDraw}
                        onTouchMove={moveDraw}
                        onTouchEnd={endDraw}
                        className="w-full h-44 cursor-crosshair block"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={clearCanvas}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                      >
                        <Eraser className="w-3.5 h-3.5" /> Hapus Coretan
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <label className="flex flex-col items-center justify-center border-2 border-dashed border-[var(--border)] rounded-xl p-5 cursor-pointer hover:bg-[var(--muted)]/30">
                      <Upload className="w-6 h-6 text-[var(--primary)] mb-1.5" />
                      <span className="text-xs font-semibold">Pilih Foto Tanda Tangan</span>
                      <input type="file" accept="image/*" onChange={handleUploadPhoto} className="hidden" />
                    </label>
                    {uploadedSig && (
                      <div className="border border-[var(--border)] rounded-xl p-2 bg-white">
                        <img src={uploadedSig} alt="Preview TTD" className="max-h-36 mx-auto object-contain" />
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRespond('approve')}
                    className="w-full py-3 rounded-xl bg-[var(--primary)] text-white text-sm font-bold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {submitting ? 'Menyimpan...' : 'Setujui & Simpan TTD'}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setActionMode('revise')}
                      className="py-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" /> Minta Revisi
                    </button>
                    <button
                      type="button"
                      onClick={() => setActionMode('reject')}
                      className="py-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Tolak SPL
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold mb-1">
                    {actionMode === 'revise' ? 'Catatan Revisi *' : 'Alasan Penolakan *'}
                  </label>
                  <textarea
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Tuliskan alasan secara jelas..."
                    className="w-full px-3.5 py-2.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none resize-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActionMode('sign');
                      setReason('');
                    }}
                    className="py-2.5 rounded-xl border border-[var(--border)] text-xs font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRespond(actionMode === 'revise' ? 'revise' : 'reject')}
                    className={`py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-50 ${
                      actionMode === 'revise' ? 'bg-amber-600' : 'bg-rose-600'
                    }`}
                  >
                    {submitting ? 'Memproses...' : actionMode === 'revise' ? 'Kirim Revisi' : 'Konfirmasi Tolak'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
