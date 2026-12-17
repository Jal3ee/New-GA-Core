import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { LoadingProvider } from './context/LoadingContext';
import { MainLayout } from './layouts/MainLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import CalendarPage from './pages/CalendarPage';
import KaryawanPage from './pages/KaryawanPage';
import AuditLogPage from './pages/AuditLogPage';
import ProfilePage from './pages/ProfilePage';
import MessSetupPage from './pages/MessSetupPage';
import MessDashboardPage from './pages/MessDashboardPage';
import MessMatrixPage from './pages/MessMatrixPage';
import MessTransferPage from './pages/MessTransferPage';
import { Toaster } from 'sonner';
import ErrorBoundary from './components/ErrorBoundary';
import StatusPage from './pages/StatusPage';

const CHUNK_RELOAD_KEY = 'ga_core_chunk_reload_at';

function lazyWithRetry(importer) {
  return lazy(() =>
    importer().catch((err) => {
      try {
        const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
        const now = Date.now();
        if (!lastReload || now - lastReload > 15000) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
          window.location.reload();
          return new Promise(() => {});
        }
      } catch {
        // Ignore sessionStorage errors and let ErrorBoundary handle it
      }
      throw err;
    })
  );
}

// Lazy loaded assets routes
const VendorContractsPage = lazyWithRetry(() => import('./pages/assets/VendorContractsPage'));
const UnitContractsPage   = lazyWithRetry(() => import('./pages/assets/UnitContractsPage'));
const InvoicePage         = lazyWithRetry(() => import('./pages/docs/InvoicePage'));
const InvoiceDetailPage   = lazyWithRetry(() => import('./pages/docs/InvoiceDetailPage'));
const InvoiceDashboardPage= lazyWithRetry(() => import('./pages/docs/InvoiceDashboardPage'));
const FinancePortal       = lazyWithRetry(() => import('./pages/portal/FinancePortal'));
const TicketingPage       = lazyWithRetry(() => import('./pages/transport/TicketingPage'));
const BusMonitoringAdminPage = lazyWithRetry(() => import('./pages/transport/BusMonitoringAdminPage'));
const FuelManagementPage  = lazyWithRetry(() => import('./pages/transport/FuelManagementPage'));
const DriverBusPwaPage    = lazyWithRetry(() => import('./pages/transport/DriverBusPwaPage'));
const FuelOcrPwaPage      = lazyWithRetry(() => import('./pages/transport/FuelOcrPwaPage'));
const SplRekapPage        = lazyWithRetry(() => import('./pages/transport/SplRekapPage'));
const SplDriverPwaPage    = lazyWithRetry(() => import('./pages/transport/SplDriverPwaPage'));
const SplApprovalPage     = lazyWithRetry(() => import('./pages/transport/SplApprovalPage'));
const SopPage             = lazyWithRetry(() => import('./pages/docs/SopPage'));
const CateringScoringPage = lazyWithRetry(() => import('./pages/catering/CateringScoringPage'));
const CateringInspectionPwaPage = lazyWithRetry(() => import('./pages/catering/CateringInspectionPwaPage'));
const CateringIncidentsPage = lazyWithRetry(() => import('./pages/catering/CateringIncidentsPage'));
const ReimbursementPage   = lazyWithRetry(() => import('./pages/docs/ReimbursementPage'));
const BhpMessPage         = lazyWithRetry(() => import('./pages/mess/BhpMessPage'));
const PersonalWorkspacePage = lazyWithRetry(() => import('./pages/PersonalWorkspacePage'));
const SettingsPage        = lazyWithRetry(() => import('./pages/SettingsPage'));

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <LoadingProvider>
          <Toaster position="top-right" richColors />
          <ErrorBoundary>
            <Suspense fallback={<div className="flex h-screen items-center justify-center bg-[var(--background)] text-sm text-[var(--muted-foreground)]">Memuat halaman...</div>}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/finance-portal" element={<FinancePortal />} />
                <Route path="/driver-bus-pwa" element={<DriverBusPwaPage />} />
                <Route path="/fuel-pwa" element={<FuelOcrPwaPage />} />
                <Route path="/bus-pwa" element={<Navigate to="/driver-bus-pwa" replace />} />
                <Route path="/catering-pwa" element={<CateringInspectionPwaPage />} />
                <Route path="/inspeksi-catering" element={<Navigate to="/catering-pwa" replace />} />
                <Route path="/spl-pwa" element={<SplDriverPwaPage />} />
                <Route path="/spl-approval/:token" element={<SplApprovalPage />} />
                <Route path="/400" element={<StatusPage code={400} />} />
                <Route path="/401" element={<StatusPage code={401} />} />
                <Route path="/403" element={<StatusPage code={403} />} />
                <Route path="/404" element={<StatusPage code={404} />} />
                <Route path="/500" element={<StatusPage code={500} />} />
                <Route path="/502" element={<StatusPage code={502} />} />
                <Route path="/503" element={<StatusPage code={503} />} />
                <Route path="/505" element={<StatusPage code={505} />} />
                <Route path="/error" element={<StatusPage code={500} />} />
              <Route element={<MainLayout />}>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/calendar" element={<CalendarPage />} />
                <Route path="/mess/dashboard" element={<MessDashboardPage />} />
                <Route path="/mess/matrix" element={<MessMatrixPage />} />
                <Route path="/mess/setup" element={<MessSetupPage />} />
                <Route path="/mess/transfer" element={<MessTransferPage />} />
                <Route path="/mess/bhp" element={<BhpMessPage />} />
                <Route path="/bhp" element={<Navigate to="/mess/bhp" replace />} />
                <Route path="/users" element={<KaryawanPage />} />
                <Route path="/user" element={<Navigate to="/users" replace />} />
                <Route path="/karyawan" element={<Navigate to="/users" replace />} />
                <Route path="/audit-log" element={<AuditLogPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/my-workspace" element={<PersonalWorkspacePage />} />
                <Route path="/personal-workspace" element={<Navigate to="/my-workspace" replace />} />
                
                {/* Travel & Transport */}
                <Route path="/transport" element={<Navigate to="/transport/ticketing" replace />} />
                <Route path="/transport/ticketing" element={<TicketingPage />} />
                <Route path="/transport/fuel" element={<FuelManagementPage />} />
                <Route path="/transport/bus-monitoring" element={<BusMonitoringAdminPage />} />
                <Route path="/transport/spl" element={<SplRekapPage />} />

                {/* Assets */}
                <Route path="/assets/vendor" element={<VendorContractsPage />} />
                <Route path="/assets/unit" element={<UnitContractsPage />} />
                
                {/* Catering */}
                <Route path="/catering" element={<Navigate to="/catering/scoring" replace />} />
                <Route path="/catering/scoring" element={<CateringScoringPage />} />
                <Route path="/catering/incidents" element={<CateringIncidentsPage />} />
                
                {/* Docs */}
                <Route path="/invoice/dashboard" element={<InvoiceDashboardPage />} />
                <Route path="/invoice" element={<InvoicePage />} />
                <Route path="/invoice/:id" element={<InvoiceDetailPage />} />
                <Route path="/docs" element={<Navigate to="/docs/standards" replace />} />
                <Route path="/docs/standards" element={<SopPage />} />
                <Route path="/docs/reimbursement" element={<ReimbursementPage />} />
                
                {/* Catch-all for undefined routes inside layout */}
                <Route path="*" element={<StatusPage code={404} />} />
              </Route>
            </Routes>
            </Suspense>
          </ErrorBoundary>
        </LoadingProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
