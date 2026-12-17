import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'sonner';

const pathname = window.location.pathname;
const isPublicReimb = /^\/cek-reimb(?:ursement|uresement)\/?$/.test(pathname);
const isPublicSpl = /^\/spl-(?:pwa|approval\/[^/]+)\/?$/.test(pathname);
const isPublicFuel = /^\/fuel-pwa\/?$/.test(pathname);

if (isPublicReimb) {
  import('./pages/public/PublicReimbursementPage.jsx').then(({ default: Page }) => {
    createRoot(document.getElementById('root')).render(
      <StrictMode>
        <Page />
      </StrictMode>
    );
  });
} else if (isPublicSpl) {
  const SplDriverPwaPage = lazy(() => import('./pages/transport/SplDriverPwaPage.jsx'));
  const SplApprovalPage = lazy(() => import('./pages/transport/SplApprovalPage.jsx'));
  import('./index.css').then(() => {
    createRoot(document.getElementById('root')).render(
      <StrictMode>
        <BrowserRouter>
          <Toaster position="top-right" richColors />
          <Suspense
            fallback={
              <div className="flex h-screen items-center justify-center bg-[var(--background)] text-sm text-[var(--muted-foreground)]">
                Memuat halaman...
              </div>
            }
          >
            <Routes>
              <Route path="/spl-pwa" element={<SplDriverPwaPage />} />
              <Route path="/spl-approval/:token" element={<SplApprovalPage />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </StrictMode>
    );
  });
} else if (isPublicFuel) {
  const FuelOcrPwaPage = lazy(() => import('./pages/transport/FuelOcrPwaPage.jsx'));
  import('./index.css').then(() => {
    createRoot(document.getElementById('root')).render(
      <StrictMode>
        <BrowserRouter>
          <Toaster position="top-right" richColors />
          <Suspense
            fallback={
              <div className="flex h-screen items-center justify-center bg-[var(--background)] text-sm text-[var(--muted-foreground)]">
                Memuat halaman...
              </div>
            }
          >
            <Routes>
              <Route path="/fuel-pwa" element={<FuelOcrPwaPage />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </StrictMode>
    );
  });
} else {
  Promise.all([import('./App.jsx'), import('./index.css')]).then(([{ default: Page }]) => {
    createRoot(document.getElementById('root')).render(
      <StrictMode>
        <Page />
      </StrictMode>
    );
  });
}
