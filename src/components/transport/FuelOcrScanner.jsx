import React, { useState, useRef, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { createWorker, PSM } from 'tesseract.js';
import {
  Camera, Upload, ScanLine, RotateCcw, CheckCircle2, AlertTriangle,
  Send, Loader2, Maximize2, X
} from 'lucide-react';
import { detectReceiptCornersFromCanvas, warpPerspectiveReceipt } from '../../utils/perspectiveWarp';
import { parseMaintankFuelReceipt } from '../../utils/fuelReceiptOcrParser';

const INITIAL_FORM = {
  receipt_no: '',
  maintank_unit: '',
  hull_no: '',
  operational_date: new Date().toISOString().slice(0, 10),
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
  notes: ''
};

export default function FuelOcrScanner({ onSubmitRecord, defaultDriverName = '', defaultHullNo = '' }) {
  const [step, setStep] = useState('upload'); // 'upload' | 'warp' | 'review' | 'done'
  const [sourceCanvas, setSourceCanvas] = useState(null);
  const [corners, setCorners] = useState([
    { x: 0.08, y: 0.06 },
    { x: 0.92, y: 0.06 },
    { x: 0.92, y: 0.94 },
    { x: 0.08, y: 0.94 }
  ]);
  const [warpedPreviewUrl, setWarpedPreviewUrl] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [ocrConfidence, setOcrConfidence] = useState(0);
  const [ocrRawText, setOcrRawText] = useState('');
  const [validation, setValidation] = useState({ hmValid: false, flowmeterValid: false, warnings: [] });
  const [form, setForm] = useState({
    ...INITIAL_FORM,
    driver_name_receipt: defaultDriverName,
    hull_no: defaultHullNo
  });
  const [submitting, setSubmitting] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);

  const editorCanvasRef = useRef(null);
  const activeCornerIdxRef = useRef(-1);
  const cameraInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const drawWarpEditor = useCallback(() => {
    const view = editorCanvasRef.current;
    if (!view || !sourceCanvas) return;
    const maxDisplayW = 460;
    const scale = Math.min(1, maxDisplayW / sourceCanvas.width);
    const dw = Math.round(sourceCanvas.width * scale);
    const dh = Math.round(sourceCanvas.height * scale);
    if (view.width !== dw || view.height !== dh) {
      view.width = dw;
      view.height = dh;
    }
    const ctx = view.getContext('2d');
    ctx.clearRect(0, 0, dw, dh);
    ctx.drawImage(sourceCanvas, 0, 0, dw, dh);

    // Semi-transparent mask outside selected quad
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.beginPath();
    ctx.rect(0, 0, dw, dh);
    ctx.moveTo(corners[0].x * dw, corners[0].y * dh);
    ctx.lineTo(corners[3].x * dw, corners[3].y * dh);
    ctx.lineTo(corners[2].x * dw, corners[2].y * dh);
    ctx.lineTo(corners[1].x * dw, corners[1].y * dh);
    ctx.closePath();
    ctx.fill('evenodd');
    ctx.restore();

    // Polygon border
    ctx.beginPath();
    ctx.moveTo(corners[0].x * dw, corners[0].y * dh);
    for (let i = 1; i < 4; i += 1) {
      ctx.lineTo(corners[i].x * dw, corners[i].y * dh);
    }
    ctx.closePath();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#14b8a6';
    ctx.stroke();

    // 4 Corner handles
    const labels = ['TL', 'TR', 'BR', 'BL'];
    corners.forEach((c, idx) => {
      const cx = c.x * dw;
      const cy = c.y * dh;
      ctx.beginPath();
      ctx.arc(cx, cy, 13, 0, Math.PI * 2);
      ctx.fillStyle = '#0f5c56';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labels[idx], cx, cy);
    });
  }, [sourceCanvas, corners]);

  useEffect(() => {
    if (step === 'warp') {
      drawWarpEditor();
    }
  }, [step, drawWarpEditor]);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraStarting(false);
  }, []);

  useEffect(() => () => stopCameraStream(), [stopCameraStream]);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraOpen]);

  const loadSourceToWarp = useCallback((source, srcWidth, srcHeight) => {
    const maxDim = 1500;
    const scale = Math.min(1, maxDim / Math.max(srcWidth || 1, srcHeight || 1));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(srcWidth * scale));
    c.height = Math.max(1, Math.round(srcHeight * scale));
    c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);

    const detected = detectReceiptCornersFromCanvas(c);
    setSourceCanvas(c);
    setCorners(detected);
    setStep('warp');
  }, []);

  const handleOpenDirectCamera = async () => {
    const isMobile = typeof window !== 'undefined' && (
      window.matchMedia?.('(pointer: coarse)')?.matches ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
    );

    if (isMobile || !navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }

    setCameraStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch {
      cameraInputRef.current?.click();
    } finally {
      setCameraStarting(false);
    }
  };

  const handleCaptureFromVideo = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      toast.error('Kamera belum siap, tunggu sebentar.');
      return;
    }
    loadSourceToWarp(video, video.videoWidth, video.videoHeight);
    stopCameraStream();
  };

  const handleFilePick = (e) => {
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
        loadSourceToWarp(img, img.width, img.height);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const getPointerNorm = (e) => {
    const view = editorCanvasRef.current;
    if (!view) return { x: 0.5, y: 0.5 };
    const rect = view.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: Math.min(0.99, Math.max(0.01, (clientX - rect.left) / rect.width)),
      y: Math.min(0.99, Math.max(0.01, (clientY - rect.top) / rect.height))
    };
  };

  const handlePointerDown = (e) => {
    const pt = getPointerNorm(e);
    let nearest = -1;
    let bestDist = 0.09; // ~9% hit radius for touch
    corners.forEach((c, idx) => {
      const dist = Math.hypot(c.x - pt.x, c.y - pt.y);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = idx;
      }
    });
    activeCornerIdxRef.current = nearest;
  };

  const handlePointerMove = (e) => {
    const idx = activeCornerIdxRef.current;
    if (idx < 0) return;
    const pt = getPointerNorm(e);
    setCorners((prev) => prev.map((c, i) => (i === idx ? pt : c)));
  };

  const handlePointerUp = () => {
    activeCornerIdxRef.current = -1;
  };

  const handleWarpAndScan = async () => {
    if (!sourceCanvas) return;
    setScanning(true);
    setScanProgress(10);
    try {
      const { outCanvas, ocrCanvas } = warpPerspectiveReceipt(sourceCanvas, corners);
      const previewUrl = outCanvas.toDataURL('image/jpeg', 0.82);
      setWarpedPreviewUrl(previewUrl);
      setScanProgress(30);

      const worker = await createWorker('eng', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            setScanProgress(30 + Math.round(m.progress * 65));
          }
        }
      });
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      const ocrUrl = ocrCanvas.toDataURL('image/png');
      const { data } = await worker.recognize(ocrUrl);
      await worker.terminate();

      setScanProgress(100);
      setOcrConfidence(Math.round(data.confidence || 0));
      setOcrRawText(data.text || '');

      const parsed = parseMaintankFuelReceipt(data.text);
      setValidation(parsed.validation);
      setForm({
        receipt_no: parsed.receipt_no || '',
        maintank_unit: parsed.maintank_unit || '',
        hull_no: parsed.hull_no || defaultHullNo || '',
        operational_date: parsed.operational_date || new Date().toISOString().slice(0, 10),
        hm_before: parsed.hm_before ?? '',
        hm_after: parsed.hm_after ?? '',
        hm_diff: parsed.hm_diff ?? '',
        liters: parsed.liters ?? '',
        flowmeter_start: parsed.flowmeter_start ?? '',
        flowmeter_end: parsed.flowmeter_end ?? '',
        flowmeter_diff: parsed.flowmeter_diff ?? '',
        avg_consumption: parsed.avg_consumption ?? '',
        time_in: parsed.time_in || '',
        time_out: parsed.time_out || '',
        duration: parsed.duration || '',
        fuelman_name: parsed.fuelman_name || '',
        driver_name_receipt: parsed.driver_name_receipt || defaultDriverName || '',
        department: parsed.department || 'HRGA',
        notes: parsed.notes || ''
      });
      setStep('review');
      toast.success('Nota berhasil diluruskan & dibaca OCR');
    } catch (err) {
      toast.error(err.message || 'Gagal memproses OCR nota');
    } finally {
      setScanning(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.liters || Number(form.liters) <= 0) {
      toast.error('Jumlah Isi (Liter) wajib diisi');
      return;
    }
    if (!warpedPreviewUrl) {
      toast.error('Foto nota wajib ada');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        liters: Number(form.liters),
        hm_before: form.hm_before !== '' ? Number(form.hm_before) : null,
        hm_after: form.hm_after !== '' ? Number(form.hm_after) : null,
        hm_diff: form.hm_diff !== '' ? Number(form.hm_diff) : null,
        flowmeter_start: form.flowmeter_start !== '' ? Number(form.flowmeter_start) : null,
        flowmeter_end: form.flowmeter_end !== '' ? Number(form.flowmeter_end) : null,
        flowmeter_diff: form.flowmeter_diff !== '' ? Number(form.flowmeter_diff) : null,
        avg_consumption: form.avg_consumption !== '' ? Number(form.avg_consumption) : null,
        receipt_photo: warpedPreviewUrl,
        ocr_confidence: ocrConfidence,
        ocr_raw_text: ocrRawText
      };

      if (onSubmitRecord) {
        await onSubmitRecord(payload);
      } else {
        const res = await fetch('/api/public/fuel-ocr/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error(json?.error || 'Gagal menyimpan data fuel');
      }

      toast.success('Data nota fuel masuk ke tabel sistem!');
      setStep('done');
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan data fuel');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAll = () => {
    setStep('upload');
    setSourceCanvas(null);
    setWarpedPreviewUrl('');
    setOcrRawText('');
    setValidation({ hmValid: false, flowmeterValid: false, warnings: [] });
    setForm({
      ...INITIAL_FORM,
      driver_name_receipt: defaultDriverName,
      hull_no: defaultHullNo
    });
  };

  if (step === 'done') {
    return (
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
          <CheckCircle2 className="w-7 h-7" />
        </div>
        <div>
          <h2 className="text-base font-bold font-display">Nota Fuel Tersimpan</h2>
          <p className="text-xs text-[var(--muted-foreground)] mt-1">
            <strong>{form.hull_no || 'Unit'}</strong> • {form.liters} Liter ({form.receipt_no || 'OCR'}) sudah masuk ke tabel Fuel sistem.
          </p>
        </div>
        <button
          type="button"
          onClick={resetAll}
          className="w-full py-3 rounded-xl bg-[var(--primary)] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
        >
          <ScanLine className="w-4 h-4" />
          Scan Nota Fuel Berikutnya
        </button>
      </div>
    );
  }

  if (step === 'upload') {
    if (cameraOpen) {
      return (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold font-display">Kamera Langsung</h2>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                Posisikan nota fuel dengan jelas di dalam bingkai lalu tekan Ambil Foto.
              </p>
            </div>
            <button
              type="button"
              onClick={stopCameraStream}
              className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)] cursor-pointer"
              title="Tutup Kamera"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="relative rounded-xl overflow-hidden border border-[var(--border)] bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full max-h-[60vh] object-contain"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={stopCameraStream}
              className="px-4 py-3 rounded-xl border border-[var(--border)] text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleCaptureFromVideo}
              className="flex-1 py-3 px-4 rounded-xl bg-[var(--primary)] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer hover:opacity-90"
            >
              <Camera className="w-4 h-4" /> Ambil Foto
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center">
          <ScanLine className="w-7 h-7" />
        </div>
        <div>
          <h2 className="text-base font-bold font-display">Scan OCR Nota Fuel</h2>
          <p className="text-xs text-[var(--muted-foreground)] mt-1">
            Foto langsung dengan kamera atau upload gambar struk Maintank. Sistem otomatis meluruskan perspektif dan membaca seluruh nilai ke tabel Fuel.
          </p>
        </div>

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFilePick}
          className="hidden"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={cameraStarting}
            onClick={handleOpenDirectCamera}
            className="w-full py-3.5 px-4 rounded-xl bg-[var(--primary)] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer hover:opacity-90 disabled:opacity-60"
          >
            {cameraStarting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
            Foto Langsung
          </button>

          <label className="w-full py-3.5 px-4 rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 hover:bg-[var(--muted)] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4" />
            Upload Gambar
            <input type="file" accept="image/*" onChange={handleFilePick} className="hidden" />
          </label>
        </div>
      </div>
    );
  }

  if (step === 'warp') {
    return (
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold font-display flex items-center gap-1.5">
              <Maximize2 className="w-4 h-4 text-[var(--primary)]" />
              Koreksi Distorsi Perspektif
            </h2>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              Geser 4 titik sudut (TL, TR, BR, BL) tepat ke sudut kertas nota.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCorners([
              { x: 0.08, y: 0.06 },
              { x: 0.92, y: 0.06 },
              { x: 0.92, y: 0.94 },
              { x: 0.08, y: 0.94 }
            ])}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        </div>

        <div className="rounded-xl overflow-hidden border border-[var(--border)] bg-slate-900 flex justify-center touch-none">
          <canvas
            ref={editorCanvasRef}
            onMouseDown={handlePointerDown}
            onMouseMove={handlePointerMove}
            onMouseUp={handlePointerUp}
            onMouseLeave={handlePointerUp}
            onTouchStart={handlePointerDown}
            onTouchMove={handlePointerMove}
            onTouchEnd={handlePointerUp}
            className="max-w-full h-auto cursor-crosshair block"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={resetAll}
            disabled={scanning}
            className="py-2.5 rounded-xl border border-[var(--border)] text-xs font-semibold cursor-pointer"
          >
            Ganti Foto
          </button>
          <button
            type="button"
            onClick={handleWarpAndScan}
            disabled={scanning}
            className="py-2.5 rounded-xl bg-[var(--primary)] text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanLine className="w-4 h-4" />}
            {scanning ? `Scan OCR ${scanProgress}%` : 'Luruskan & Scan OCR'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Warped Preview & OCR Validation */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold font-display">Hasil Luruskan & OCR ({ocrConfidence}%)</span>
          <button
            type="button"
            onClick={() => setStep('warp')}
            className="text-[11px] font-semibold text-[var(--primary)] cursor-pointer"
          >
            Atur Ulang Sudut
          </button>
        </div>

        {warpedPreviewUrl && (
          <img
            src={warpedPreviewUrl}
            alt="Nota Diluruskan"
            className="max-h-56 mx-auto rounded-xl border border-[var(--border)] object-contain bg-white"
          />
        )}

        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className={`px-2 py-0.5 rounded-full font-semibold ${validation.hmValid ? 'bg-emerald-500/10 text-emerald-700' : 'bg-amber-500/10 text-amber-700'}`}>
            {validation.hmValid ? '✓ HM Selisih Cocok' : 'Periksa HM'}
          </span>
          <span className={`px-2 py-0.5 rounded-full font-semibold ${validation.flowmeterValid ? 'bg-emerald-500/10 text-emerald-700' : 'bg-amber-500/10 text-amber-700'}`}>
            {validation.flowmeterValid ? '✓ Flowmeter Cocok' : 'Periksa Flowmeter'}
          </span>
        </div>

        {validation.warnings.length > 0 && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-2.5 text-[11px] text-amber-800 space-y-1">
            {validation.warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Extracted Fields */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block font-bold mb-1">No Nota</label>
            <input
              type="text"
              value={form.receipt_no}
              onChange={(e) => setForm({ ...form, receipt_no: e.target.value })}
              className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Unit Maintank</label>
            <input
              type="text"
              value={form.maintank_unit}
              onChange={(e) => setForm({ ...form, maintank_unit: e.target.value })}
              className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">No Lambung *</label>
            <input
              type="text"
              required
              value={form.hull_no}
              onChange={(e) => setForm({ ...form, hull_no: e.target.value })}
              className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Tanggal *</label>
            <input
              type="date"
              required
              value={form.operational_date}
              onChange={(e) => setForm({ ...form, operational_date: e.target.value })}
              className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block font-bold mb-1">HM Sebelum</label>
            <input
              type="number"
              value={form.hm_before}
              onChange={(e) => setForm({ ...form, hm_before: e.target.value })}
              className="w-full px-2.5 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">HM Terkini</label>
            <input
              type="number"
              value={form.hm_after}
              onChange={(e) => setForm({ ...form, hm_after: e.target.value })}
              className="w-full px-2.5 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">HM Selisih</label>
            <input
              type="number"
              value={form.hm_diff}
              onChange={(e) => setForm({ ...form, hm_diff: e.target.value })}
              className="w-full px-2.5 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block font-bold mb-1">Jumlah Isi (Liter) *</label>
            <input
              type="number"
              step="0.01"
              required
              value={form.liters}
              onChange={(e) => setForm({ ...form, liters: e.target.value })}
              className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono font-bold text-[var(--primary)]"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Rata-rata Konsumsi</label>
            <input
              type="number"
              step="0.01"
              value={form.avg_consumption}
              onChange={(e) => setForm({ ...form, avg_consumption: e.target.value })}
              className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block font-bold mb-1">FM Awal</label>
            <input
              type="number"
              value={form.flowmeter_start}
              onChange={(e) => setForm({ ...form, flowmeter_start: e.target.value })}
              className="w-full px-2.5 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">FM Akhir</label>
            <input
              type="number"
              value={form.flowmeter_end}
              onChange={(e) => setForm({ ...form, flowmeter_end: e.target.value })}
              className="w-full px-2.5 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">FM Selisih</label>
            <input
              type="number"
              step="0.01"
              value={form.flowmeter_diff}
              onChange={(e) => setForm({ ...form, flowmeter_diff: e.target.value })}
              className="w-full px-2.5 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block font-bold mb-1">Fuelman</label>
            <input
              type="text"
              value={form.fuelman_name}
              onChange={(e) => setForm({ ...form, fuelman_name: e.target.value })}
              className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Driver</label>
            <input
              type="text"
              value={form.driver_name_receipt}
              onChange={(e) => setForm({ ...form, driver_name_receipt: e.target.value })}
              className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block font-bold mb-1">Departemen</label>
            <input
              type="text"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Durasi</label>
            <input
              type="text"
              value={form.duration}
              onChange={(e) => setForm({ ...form, duration: e.target.value })}
              className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold mb-1">Keterangan</label>
          <input
            type="text"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full py-3.5 rounded-xl bg-[var(--primary)] text-white text-sm font-bold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer"
      >
        <Send className="w-4 h-4" />
        {submitting ? 'Menyimpan...' : 'Simpan Data Fuel ke Sistem'}
      </button>
    </form>
  );
}
