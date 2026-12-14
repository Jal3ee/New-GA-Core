import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Home,
  Lock,
  RefreshCw,
  ServerCrash,
  ShieldAlert,
  WifiOff,
  FileQuestion,
} from 'lucide-react';

const STATUS_META = {
  400: {
    code: '400',
    title: 'Permintaan Tidak Valid',
    description:
      'Parameter atau format permintaan yang dikirim tidak dapat diproses oleh sistem.',
    icon: AlertTriangle,
    tone: 'text-amber-600 bg-amber-500/10 border-amber-500/20',
  },
  401: {
    code: '401',
    title: 'Sesi Tidak Terautentikasi',
    description:
      'Sesi login Anda telah berakhir atau kredensial tidak valid. Silakan masuk kembali.',
    icon: Lock,
    tone: 'text-amber-600 bg-amber-500/10 border-amber-500/20',
  },
  403: {
    code: '403',
    title: 'Akses Dibatasi',
    description:
      'Akun Anda tidak memiliki izin untuk membuka halaman atau modul ini.',
    icon: ShieldAlert,
    tone: 'text-rose-600 bg-rose-500/10 border-rose-500/20',
  },
  404: {
    code: '404',
    title: 'Halaman Tidak Ditemukan',
    description:
      'Alamat halaman yang Anda tuju tidak tersedia, sudah dipindahkan, atau tautannya keliru.',
    icon: FileQuestion,
    tone: 'text-[var(--primary)] bg-[var(--primary)]/10 border-[var(--primary)]/20',
  },
  500: {
    code: '500',
    title: 'Terjadi Gangguan Sistem',
    description:
      'Server mengalami kendala internal saat memproses permintaan. Silakan muat ulang atau coba beberapa saat lagi.',
    icon: ServerCrash,
    tone: 'text-rose-600 bg-rose-500/10 border-rose-500/20',
  },
  502: {
    code: '502',
    title: 'Bad Gateway',
    description:
      'Layanan backend sedang tidak merespons atau sedang dimulai ulang. Coba muat ulang dalam beberapa detik.',
    icon: WifiOff,
    tone: 'text-amber-600 bg-amber-500/10 border-amber-500/20',
  },
  503: {
    code: '503',
    title: 'Layanan Sedang Pemeliharaan',
    description:
      'Server sementara sibuk atau sedang dalam pembaruan sistem. Silakan coba kembali sebentar lagi.',
    icon: ServerCrash,
    tone: 'text-amber-600 bg-amber-500/10 border-amber-500/20',
  },
  505: {
    code: '505',
    title: 'Versi HTTP Tidak Didukung',
    description:
      'Protokol permintaan yang digunakan browser tidak kompatibel dengan konfigurasi server saat ini.',
    icon: AlertTriangle,
    tone: 'text-rose-600 bg-rose-500/10 border-rose-500/20',
  },
};

export default function StatusPage({
  code = 404,
  title,
  description,
  errorMessage,
  onRetry,
}) {
  const navigate = useNavigate();
  const numericCode = Number(code) || 404;
  const meta = STATUS_META[numericCode] || STATUS_META[500];
  const Icon = meta.icon;

  const displayTitle = title || meta.title;
  const displayDesc = description || meta.description;

  const handleReload = () => {
    if (onRetry) {
      onRetry();
      return;
    }
    window.location.reload();
  };

  return (
    <div className="min-h-[80vh] w-full flex items-center justify-center p-6 bg-[var(--background)] text-[var(--foreground)]">
      <div className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 shadow-sm text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--muted)]/50">
          <Icon className="h-7 w-7 text-[var(--primary)]" />
        </div>

        <div
          className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold tracking-wider uppercase mb-3 ${meta.tone}`}
        >
          Error {meta.code}
        </div>

        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--foreground)]">
          {displayTitle}
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-[var(--muted-foreground)]">
          {displayDesc}
        </p>

        {errorMessage && (
          <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 px-3.5 py-2.5 text-left text-xs font-mono text-[var(--muted-foreground)] break-words">
            {errorMessage}
          </div>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali
          </button>

          <button
            type="button"
            onClick={handleReload}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            Muat Ulang
          </button>

          <button
            type="button"
            onClick={() => navigate('/', { replace: true })}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Home className="h-4 w-4" />
            Ke Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
