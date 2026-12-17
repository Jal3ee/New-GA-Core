import React, { useEffect } from 'react';
import { Fuel } from 'lucide-react';
import FuelOcrScanner from '../../components/transport/FuelOcrScanner';

export default function FuelOcrPwaPage() {
  useEffect(() => {
    document.title = 'Scan Nota Fuel — GA Core PWA';
  }, []);

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] pb-10">
      <header className="sticky top-0 z-20 bg-[var(--card)] border-b border-[var(--border)] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center">
            <Fuel className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold font-display leading-tight">OCR Nota Fuel</h1>
            <p className="text-[11px] text-[var(--muted-foreground)]">Scan Pengisian Maintank</p>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto p-4">
        <FuelOcrScanner />
      </main>
    </div>
  );
}
