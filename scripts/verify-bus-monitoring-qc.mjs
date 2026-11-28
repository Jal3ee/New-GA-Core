import assert from 'node:assert/strict';
import express from 'express';
import { registerSecurityBoundary } from '../server/securityBoundary.js';
import { authenticateToken, requireRole, createSessionToken } from '../server/auth.js';
import { registerBusMonitoring, calculateDistanceMeters } from '../server/busMonitoringService.js';
import { query, pool } from '../server/db.js';

// 1x1 pixel valid JPEG base64 for camera photo & receipt testing
const VALID_JPEG_BASE64 =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

// Minimal valid PDF base64 for Berita Acara Full Tank testing
const VALID_PDF_BASE64 =
  'data:application/pdf;base64,' +
  Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'utf8').toString('base64');

async function runQcSuite() {
  console.log('================================================================');
  console.log('  QC & PROFESSIONAL E2E VERIFICATION SUITE: BUS & FUEL MODULE');
  console.log('================================================================');

  const app = express();
  app.use(express.json({ limit: '10mb' }));
  registerSecurityBoundary(app, { authenticateToken, requireRole });
  registerBusMonitoring(app, { query, pool, authenticateToken });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  async function apiCall(path, { method = 'GET', token = null, body = null } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  }

  let passed = 0;
  function ok(label, condition, detail = '') {
    assert.ok(condition, `FAILED [${label}]: ${detail}`);
    passed++;
    console.log(` ✅ [${String(passed).padStart(2, '0')}] ${label}`);
  }

  try {
    // 1. Test Haversine Geofence Math
    const distSame = calculateDistanceMeters(-3.316694, 114.590111, -3.316694, 114.590111);
    const dist500m = calculateDistanceMeters(-3.316694, 114.590111, -3.321194, 114.590111);
    ok('Kalkulasi Jarak Geofencing Haversine akurat (0m & ~500m)', distSame === 0 && dist500m > 480 && dist500m < 520);

    // 2. Test Driver Bus PWA Login (PT. TDK & PT. AMP)
    const loginTdk = await apiCall('/bus/auth/login', {
      method: 'POST',
      body: { nik: 'DRV-TDK-01', password: 'Bus12345' },
    });
    ok(
      'Driver Bus PWA Login dengan NIK & Password (PT. TDK)',
      loginTdk.status === 200 && loginTdk.json?.ok && loginTdk.json?.data?.vendor_code === 'TDK',
      JSON.stringify(loginTdk.json)
    );
    const tdkToken = loginTdk.json.token;

    const loginAmp = await apiCall('/bus/auth/login', {
      method: 'POST',
      body: { nik: 'DRV-AMP-01', password: 'Bus12345' },
    });
    ok(
      'Driver Bus PWA Login dengan NIK & Password (PT. AMP)',
      loginAmp.status === 200 && loginAmp.json?.ok && loginAmp.json?.data?.vendor_code === 'AMP'
    );
    const ampToken = loginAmp.json.token;

    // 3. Test Admin GA Core Token & Bootstrap
    const adminToken = createSessionToken({
      id: 1,
      nik: 'ADM001',
      name: 'GA Super Administrator',
      role: 'admin',
      site: 'ALL',
      vendor_code: 'ALL',
    });

    const bootAdmin = await apiCall('/bus/bootstrap', { token: adminToken });
    ok(
      'Admin GA Core Bootstrap memuat Vendor PT. TDK & PT. AMP, Unit, Akun, Sesi & Geofence',
      bootAdmin.status === 200 &&
        bootAdmin.json?.data?.vendors?.some((v) => v.code === 'TDK') &&
        bootAdmin.json?.data?.vendors?.some((v) => v.code === 'AMP') &&
        bootAdmin.json?.data?.units?.length >= 4 &&
        bootAdmin.json?.data?.sessions?.some((s) => s.cross_midnight === true)
    );

    // 4. Test Pembatasan Akses Berdasarkan Peran & Vendor (Vendor Isolation)
    const bootTdkDriver = await apiCall('/bus/bootstrap', { token: tdkToken });
    const tdkUnitsOnly = bootTdkDriver.json?.data?.units?.every((u) => u.vendor_code === 'TDK');
    ok('Pembatasan Akses Vendor: Driver PT. TDK hanya menerima daftar unit PT. TDK', tdkUnitsOnly && bootTdkDriver.json?.data?.units?.length >= 2);

    const tdkUnit = bootAdmin.json.data.units.find((u) => u.vendor_code === 'TDK');
    const ampUnit = bootAdmin.json.data.units.find((u) => u.vendor_code === 'AMP');
    const tdkDriver = bootAdmin.json.data.accounts.find((a) => a.nik === 'DRV-TDK-01');
    const tdkSession = bootAdmin.json.data.sessions.find((s) => s.vendor_code === 'TDK' && s.session_type === 'PAGI');

    // 5. Test Cross-Vendor Assignment Rejection (Driver TDK tidak boleh ditugaskan ke Unit AMP)
    const crossAssign = await apiCall('/bus/assignments', {
      method: 'POST',
      token: adminToken,
      body: { driver_id: tdkDriver.id, unit_id: ampUnit.id, is_primary: false },
    });
    ok('Validasi Otorisasi Unit: Menolak penugasan Driver PT. TDK ke Unit Bus PT. AMP', crossAssign.status === 400);

    // 6. Test Cross-Vendor Clock-In Rejection (Driver TDK mencoba Clock-In menggunakan Unit AMP)
    const crossClockIn = await apiCall('/bus/trips/clock-in', {
      method: 'POST',
      token: tdkToken,
      body: {
        client_submission_id: `QC-CROSS-${Date.now()}`,
        operational_date: '2026-11-22',
        unit_id: ampUnit.id,
        session_id: tdkSession.id,
        km_start: 62500,
        photo_odo_start: VALID_JPEG_BASE64,
        latitude: -3.316694,
        longitude: 114.590111,
      },
    });
    ok('Keamanan Vendor: Menolak Driver PT. TDK yang mencoba Clock In pada Unit PT. AMP', crossClockIn.status === 403);

    // 7. Test Clock In Normal (Dalam Radius Geofence) + Pencegahan Submit Berulang (Idempotency)
    const baseOdo = Number(tdkUnit.last_odometer_km) || 48210;
    const subId1 = `QC-CI-NORMAL-${Date.now()}`;
    const ciNormal = await apiCall('/bus/trips/clock-in', {
      method: 'POST',
      token: tdkToken,
      body: {
        client_submission_id: subId1,
        operational_date: '2026-11-22',
        unit_id: tdkUnit.id,
        session_id: tdkSession.id,
        km_start: baseOdo,
        photo_odo_start: VALID_JPEG_BASE64,
        latitude: -3.316694,
        longitude: 114.590111,
        accuracy_m: 12,
      },
    });
    ok(
      'Driver Clock In per sesi + Validasi Geofence Dalam Radius + Foto Odometer Awal',
      ciNormal.status === 200 &&
        ciNormal.json?.data?.clock_in_within_radius === true &&
        ciNormal.json?.data?.is_suspicious_location === false &&
        Boolean(ciNormal.json?.data?.photo_odo_start_url)
    );
    const tripId = ciNormal.json.data.id;

    // Duplicate submission with same client_submission_id
    const ciDup = await apiCall('/bus/trips/clock-in', {
      method: 'POST',
      token: tdkToken,
      body: {
        client_submission_id: subId1,
        operational_date: '2026-11-22',
        unit_id: tdkUnit.id,
        session_id: tdkSession.id,
        km_start: baseOdo,
        photo_odo_start: VALID_JPEG_BASE64,
      },
    });
    ok('Pencegahan Submit Berulang (Idempotency Check pada Clock In)', ciDup.status === 200 && ciDup.json?.idempotent === true && ciDup.json?.data?.id === tripId);

    // 8. Test Clock Out + Validasi Geofencing + KM Akhir + Foto Odometer Akhir + Jumlah Penumpang
    const coNormal = await apiCall(`/bus/trips/${tripId}/clock-out`, {
      method: 'POST',
      token: tdkToken,
      body: {
        km_end: baseOdo + 24.5,
        photo_odo_end: VALID_JPEG_BASE64,
        passenger_count: 38,
        latitude: -3.3245,
        longitude: 114.6052,
        accuracy_m: 15,
      },
    });
    ok(
      'Driver Clock Out + Validasi Geofence + KM Akhir (+24.5 KM) + Foto Odo Akhir + Input Jumlah Penumpang (38 org)',
      coNormal.status === 200 &&
        Number(coNormal.json?.data?.km_total) === 24.5 &&
        Number(coNormal.json?.data?.passenger_count) === 38 &&
        coNormal.json?.data?.clock_out_within_radius === true
    );

    // 9. Test Deteksi Lokasi & KM Mencurigakan (Clock In di luar radius geofence & lompatan KM)
    const subIdSusp = `QC-CI-SUSP-${Date.now()}`;
    const ciSuspicious = await apiCall('/bus/trips/clock-in', {
      method: 'POST',
      token: ampToken,
      body: {
        client_submission_id: subIdSusp,
        operational_date: '2026-11-22',
        unit_id: ampUnit.id,
        km_start: Number(ampUnit.last_odometer_km || 62400) + 950, // Lompatan > 500 KM
        photo_odo_start: VALID_JPEG_BASE64,
        latitude: -3.45, // Jauh di luar radius geofence (> 14km)
        longitude: 114.75,
        accuracy_m: 380,
      },
    });
    ok(
      'Deteksi Otomatis Lokasi & KM Mencurigakan (Di luar radius geofence + lompatan KM)',
      ciSuspicious.status === 200 &&
        ciSuspicious.json?.data?.is_suspicious_location === true &&
        ciSuspicious.json?.data?.is_suspicious_km === true &&
        ciSuspicious.json?.data?.suspicious_resolution_status === 'OPEN'
    );
    const suspTripId = ciSuspicious.json.data.id;

    // 10. Test Penanganan Data Lokasi/KM Mencurigakan oleh Admin GA Core
    const resolveSusp = await apiCall('/bus/suspicious/resolve', {
      method: 'POST',
      token: adminToken,
      body: {
        item_type: 'TRIP',
        item_id: suspTripId,
        resolution_status: 'CLEARED',
        resolution_notes: 'QC Test: Unit baru selesai perjalanan dinas luar kota dan parkir darurat.',
      },
    });
    ok(
      'Penanganan Data Lokasi/KM Mencurigakan oleh Admin GA Core (Status CLEARED)',
      resolveSusp.status === 200 && resolveSusp.json?.data?.suspicious_resolution_status === 'CLEARED'
    );

    // 11. Test Pencatatan Fuel: Validasi Full Tank WAJIB Upload Berita Acara
    const fuelMissingBa = await apiCall('/bus/fuel', {
      method: 'POST',
      token: tdkToken,
      body: {
        client_submission_id: `QC-FUEL-NOBA-${Date.now()}`,
        operational_date: '2026-11-22',
        unit_id: tdkUnit.id,
        odometer_km: baseOdo + 25,
        liters: 140,
        amount_idr: 2100000,
        is_full_tank: true,
        receipt_photo: VALID_JPEG_BASE64,
        berita_acara_file: '', // Kosong -> harus ditolak!
      },
    });
    ok('Validasi Fuel Full Tank: Menolak pengisian Full Tank jika Berita Acara tidak diunggah', fuelMissingBa.status === 400);

    // 12. Test Pencatatan Fuel Full Tank Lengkap dengan Struk & Berita Acara PDF
    const fuelOk = await apiCall('/bus/fuel', {
      method: 'POST',
      token: tdkToken,
      body: {
        client_submission_id: `QC-FUEL-OK-${Date.now()}`,
        operational_date: '2026-11-22',
        unit_id: tdkUnit.id,
        odometer_km: baseOdo + 25,
        liters: 145.5,
        amount_idr: 2182500,
        is_full_tank: true,
        receipt_photo: VALID_JPEG_BASE64,
        berita_acara_file: VALID_PDF_BASE64,
      },
    });
    ok(
      'Pencatatan Fuel Full Tank + Foto Struk Fuel + Upload Berita Acara berhasil',
      fuelOk.status === 200 &&
        fuelOk.json?.data?.is_full_tank === true &&
        Boolean(fuelOk.json?.data?.receipt_photo_url) &&
        Boolean(fuelOk.json?.data?.berita_acara_url)
    );
    const fuelId = fuelOk.json.data.id;

    // 13. Test Siklus Approval: Admin Mengembalikan Data untuk Revisi (Wajib Alasan) -> Driver Memperbaiki -> Admin Menyetujui
    const revWithoutNotes = await apiCall('/bus/approvals/item', {
      method: 'POST',
      token: adminToken,
      body: { item_type: 'TRIP', item_id: tripId, status: 'REVISION_REQUIRED', notes: '' },
    });
    ok('Validasi Approval: Menolak status Revisi/Penolakan tanpa catatan alasan', revWithoutNotes.status === 400);

    const requestRevision = await apiCall('/bus/approvals/item', {
      method: 'POST',
      token: adminToken,
      body: {
        item_type: 'TRIP',
        item_id: tripId,
        status: 'REVISION_REQUIRED',
        notes: 'QC Test: Mohon koreksi jumlah penumpang sesuai manifest sore (40 orang).',
      },
    });
    ok(
      'Admin GA Core mengembalikan data ke Driver dengan catatan alasan revisi',
      requestRevision.status === 200 && requestRevision.json?.data?.approval_status === 'REVISION_REQUIRED'
    );

    const driverRevise = await apiCall(`/bus/trips/${tripId}/revise`, {
      method: 'PUT',
      token: tdkToken,
      body: {
        km_start: baseOdo,
        km_end: baseOdo + 25,
        passenger_count: 40,
        driver_notes: 'Sudah diperbaiki menjadi 40 penumpang sesuai manifest.',
      },
    });
    ok(
      'Driver memperbaiki data yang dikembalikan Admin & status kembali PENDING (revision_count + 1)',
      driverRevise.status === 200 &&
        driverRevise.json?.data?.approval_status === 'PENDING' &&
        Number(driverRevise.json?.data?.passenger_count) === 40 &&
        Number(driverRevise.json?.data?.revision_count) >= 1
    );

    // 14. Test Approval Harian Per Unit dan Tanggal (Batch Daily Unit Approval)
    const dailyApprove = await apiCall('/bus/approvals/daily', {
      method: 'POST',
      token: adminToken,
      body: {
        operational_date: '2026-11-22',
        unit_id: tdkUnit.id,
        status: 'APPROVED',
        notes: 'QC Daily Approval: Seluruh perjalanan & fuel BUS-TDK-01 tanggal 2026-11-22 disetujui.',
      },
    });
    ok(
      'Approval Harian per Unit dan Tanggal menyetujui seluruh trip & fuel unit terkait sekaligus',
      dailyApprove.status === 200 &&
        dailyApprove.json?.data?.status === 'APPROVED' &&
        Number(dailyApprove.json?.data?.total_trips) >= 1
    );

    // 15. Test Pengaturan Retensi & Audit Log
    const updateRet = await apiCall('/bus/retention', {
      method: 'PUT',
      token: adminToken,
      body: {
        active_retention_days: 180,
        photo_retention_days: 90,
        audit_retention_days: 365,
        auto_archive_enabled: true,
        archive_only_approved: true,
      },
    });
    ok('Pengaturan Retensi & Arsip Data berhasil disimpan', updateRet.status === 200 && updateRet.json?.data?.active_retention_days === 180);

    // Cleanup QC test records so production/demo database stays clean
    await query('DELETE FROM bus_fuel_logs WHERE id = $1;', [fuelId]);
    await query('DELETE FROM bus_trip_logs WHERE id IN ($1, $2);', [tripId, suspTripId]);
    await query("DELETE FROM bus_daily_approvals WHERE notes LIKE 'QC Daily Approval%';");
    await query('UPDATE bus_units SET last_odometer_km = $1 WHERE id = $2;', [baseOdo, tdkUnit.id]);

    console.log('================================================================');
    console.log(`  🎉 SEMUA ${passed} SKENARIO QC & E2E TEST LULUS 100% TANPA ERROR!`);
    console.log('================================================================');
  } finally {
    server.close();
    await pool.end().catch(() => {});
  }
}

runQcSuite().catch((err) => {
  console.error('❌ QC Suite Gagal:', err);
  process.exit(1);
});
