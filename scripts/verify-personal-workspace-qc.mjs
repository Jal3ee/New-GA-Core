import assert from 'node:assert/strict';
import express from 'express';
import { registerSecurityBoundary } from '../server/securityBoundary.js';
import { authenticateToken, requireRole, createSessionToken } from '../server/auth.js';
import { registerPersonalWorkspace, computeNextOccurrenceDate } from '../server/personalWorkspaceService.js';
import { query, pool } from '../server/db.js';

const VALID_PDF_BASE64 =
  'data:application/pdf;base64,' +
  Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'utf8').toString('base64');

async function runPersonalWorkspaceQc() {
  console.log('================================================================');
  console.log('  QC & E2E VERIFICATION: PERSONAL WORKSPACE (NIK 0262210037)');
  console.log('================================================================');

  const app = express();
  app.use(express.json({ limit: '10mb' }));
  registerSecurityBoundary(app, { authenticateToken, requireRole });
  registerPersonalWorkspace(app, { query, authenticateToken });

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
  function ok(label, cond, detail = '') {
    assert.ok(cond, `FAILED [${label}]: ${detail}`);
    passed++;
    console.log(` ✅ [${String(passed).padStart(2, '0')}] ${label}`);
  }

  try {
    // 1. Test Kalkulasi Jadwal Kerjaan Repetitif (DAILY, WEEKLY, BIWEEKLY, MONTHLY, SPECIFIC_DATE)
    ok('Kalkulasi Repetitif DAILY (+1 hari)', computeNextOccurrenceDate('DAILY', {}, '2026-11-28') === '2026-11-29');
    ok('Kalkulasi Repetitif BIWEEKLY (+14 hari)', computeNextOccurrenceDate('BIWEEKLY', {}, '2026-11-28') === '2026-12-12');
    ok('Kalkulasi Repetitif MONTHLY (Tanggal setiap bulan)', computeNextOccurrenceDate('MONTHLY', { dayOfMonth: 25 }, '2026-11-28') === '2026-12-25');
    ok(
      'Kalkulasi Repetitif SPECIFIC_DATE (Tanggal tertentu berikutnya)',
      computeNextOccurrenceDate('SPECIFIC_DATE', { specificDates: ['2026-11-20', '2026-12-15', '2027-01-10'] }, '2026-11-28') === '2026-12-15'
    );

    // 2. Test Strict Single-User Lock (Menolak ADM001 atau user lain selain 0262210037)
    const otherAdminToken = createSessionToken({
      id: 1,
      nik: 'ADM001',
      name: 'Other Admin',
      role: 'admin',
      site: 'ALL',
    });
    const forbiddenRes = await apiCall('/personal-workspace/bootstrap', { token: otherAdminToken });
    ok(
      'Proteksi Eksklusif 1 User: Menolak user lain (bahkan Super Admin ADM001) dengan HTTP 403',
      forbiddenRes.status === 403 && forbiddenRes.json?.error === 'FORBIDDEN_EXCLUSIVE_FEATURE'
    );

    // 3. Test Authorized Owner NIK 0262210037 Bootstrap
    const ownerToken = createSessionToken({
      id: 2,
      nik: '0262210037',
      name: 'Ahmad Tajali',
      role: 'admin',
      site: 'ALL',
    });
    const bootRes = await apiCall('/personal-workspace/bootstrap', { token: ownerToken });
    ok(
      'Akses Eksklusif NIK 0262210037 Berhasil memuat To-Do, Kerjaan Repetitif, Jurnal & Scratchpad',
      bootRes.status === 200 &&
        bootRes.json?.ownerNik === '0262210037' &&
        Array.isArray(bootRes.json?.data?.tasks) &&
        bootRes.json.data.tasks.length >= 5
    );

    // 4. Test Buat Kerjaan Repetitif Baru (BIWEEKLY / Setiap 2 Minggu)
    const createRecTask = await apiCall('/personal-workspace/tasks', {
      method: 'POST',
      token: ownerToken,
      body: {
        title: 'QC Test: Audit Rutin 2 Mingguan Armada & Mess',
        description: 'Pemeriksaan berkala setiap 2 minggu sekali',
        category: 'Operasional GA',
        priority: 'URGENT',
        is_recurring: true,
        recurrence_type: 'BIWEEKLY',
        due_date: '2026-11-28',
        checklist: [{ id: 'c1', text: 'Langkah 1', done: true }],
        tags: ['QC', 'Biweekly'],
      },
    });
    ok(
      'Simpan Kerjaan Repetitif (Setiap 2 Minggu) beserta Sub-Checklist berhasil',
      createRecTask.status === 200 && createRecTask.json?.data?.recurrence_type === 'BIWEEKLY'
    );
    const taskId = createRecTask.json.data.id;

    // 5. Test Selesaikan Siklus Repetitif + Auto-Advance Next Due Date + 1-Click Auto-Journal
    const completeRes = await apiCall(`/personal-workspace/tasks/${taskId}/complete`, {
      method: 'POST',
      token: ownerToken,
      body: {
        completion_date: '2026-11-28',
        note: 'QC Selesai Tepat Waktu',
        create_journal_entry: true,
      },
    });
    ok(
      'Menyelesaikan Kerjaan Repetitif otomatis memajukan jadwal ke 2026-12-12, menambah Streak, mereset checklist & membuat Jurnal Harian otomatis',
      completeRes.status === 200 &&
        completeRes.json?.data?.next_due_date === '2026-12-12' &&
        Number(completeRes.json?.data?.streak_count) === 1 &&
        completeRes.json?.data?.checklist?.[0]?.done === false &&
        Boolean(completeRes.json?.createdJournal?.id)
    );
    const autoJournalId = completeRes.json.createdJournal.id;

    // 6. Test Buat Jurnal Harian dengan Judul, Deskripsi & Lampiran File
    const createJournal = await apiCall('/personal-workspace/journals', {
      method: 'POST',
      token: ownerToken,
      body: {
        journal_date: '2026-11-28',
        title: 'QC Test Jurnal Harian: Materi Evaluasi Bulanan GA Core',
        description: 'Catatan lengkap evaluasi operasional dengan lampiran dokumen resmi PDF.',
        category: 'Operasional GA',
        tags: ['Evaluasi', 'Materi'],
        attachments: [
          {
            fileName: 'Materi_Evaluasi_GA.pdf',
            fileType: 'application/pdf',
            fileData: VALID_PDF_BASE64,
          },
        ],
        is_pinned: true,
      },
    });
    ok(
      'Simpan Jurnal Harian dengan Judul, Deskripsi & Upload Lampiran Berkas berhasil',
      createJournal.status === 200 &&
        createJournal.json?.data?.attachments?.length === 1 &&
        Boolean(createJournal.json?.data?.attachments?.[0]?.fileUrl)
    );
    const manualJournalId = createJournal.json.data.id;

    // 7. Test Filter Range Tanggal untuk Download Materi (Dari Kapan ke Kapan)
    const exportRes = await apiCall(
      '/personal-workspace/export-range?startDate=2026-11-01&endDate=2026-11-30',
      { token: ownerToken }
    );
    ok(
      'Query Rentang Tanggal (Dari Kapan ke Kapan) mengembalikan Jurnal, Tugas & Daftar Lampiran yang siap diunduh',
      exportRes.status === 200 &&
        exportRes.json?.data?.journals?.some((j) => j.id === manualJournalId) &&
        exportRes.json?.data?.attachments?.some((a) => a.fileName.includes('Materi_Evaluasi_GA.pdf'))
    );

    // Cleanup QC artifacts
    await apiCall(`/personal-workspace/tasks/${taskId}`, { method: 'DELETE', token: ownerToken });
    await apiCall(`/personal-workspace/journals/${autoJournalId}`, { method: 'DELETE', token: ownerToken });
    await apiCall(`/personal-workspace/journals/${manualJournalId}`, { method: 'DELETE', token: ownerToken });

    console.log('================================================================');
    console.log(`  🎉 SEMUA ${passed} SKENARIO QC PERSONAL WORKSPACE (0262210037) LULUS!`);
    console.log('================================================================');
  } finally {
    server.close();
    await pool.end().catch(() => {});
  }
}

runPersonalWorkspaceQc().catch((err) => {
  console.error('❌ QC Personal Workspace Gagal:', err);
  process.exit(1);
});
