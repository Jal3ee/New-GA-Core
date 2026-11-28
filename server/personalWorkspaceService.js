import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { uploadDirectToDrive } from './drive.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PERSONAL_WORKSPACE_OWNER_NIK = '0262210037';

export function isAuthorizedPersonalWorkspaceUser(user) {
  if (!user || !user.nik) return false;
  const clean = String(user.nik).trim();
  const stripped = clean.replace(/^0+/, '');
  return clean === PERSONAL_WORKSPACE_OWNER_NIK || stripped === '262210037';
}

export const PERSONAL_WORKSPACE_SCHEMA = `
-- 1. TABEL TO-DO LIST & PEKERJAAN REPETITIF KHUSUS NIK 0262210037
CREATE TABLE IF NOT EXISTS personal_workspace_tasks (
    id BIGSERIAL PRIMARY KEY,
    owner_nik VARCHAR(50) NOT NULL DEFAULT '0262210037',
    title VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(80) DEFAULT 'Operasional GA',
    priority VARCHAR(30) DEFAULT 'HIGH',
    status VARCHAR(30) DEFAULT 'TODO',
    is_pinned BOOLEAN DEFAULT FALSE,
    is_recurring BOOLEAN DEFAULT FALSE,
    recurrence_type VARCHAR(40) DEFAULT 'NONE',
    recurrence_config JSONB DEFAULT '{}'::jsonb,
    due_date DATE,
    next_due_date DATE,
    last_completed_date DATE,
    streak_count INT DEFAULT 0,
    total_completed_count INT DEFAULT 0,
    checklist JSONB DEFAULT '[]'::jsonb,
    completion_history JSONB DEFAULT '[]'::jsonb,
    tags JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pw_tasks_owner_due ON personal_workspace_tasks(owner_nik, next_due_date);

-- 2. TABEL JURNAL HARIAN (JUDUL, DESKRIPSI, LAMPIRAN, MOOD/TAG, PIN)
CREATE TABLE IF NOT EXISTS personal_workspace_journals (
    id BIGSERIAL PRIMARY KEY,
    owner_nik VARCHAR(50) NOT NULL DEFAULT '0262210037',
    journal_date DATE NOT NULL DEFAULT CURRENT_DATE,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    category VARCHAR(80) DEFAULT 'Daily Log',
    mood VARCHAR(40) DEFAULT 'Productive',
    tags JSONB DEFAULT '[]'::jsonb,
    attachments JSONB DEFAULT '[]'::jsonb,
    linked_task_ids JSONB DEFAULT '[]'::jsonb,
    is_pinned BOOLEAN DEFAULT FALSE,
    is_highlight BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pw_journals_owner_date ON personal_workspace_journals(owner_nik, journal_date DESC);

-- 3. TABEL QUICK SCRATCHPAD & CATATAN KILAT HARIAN
CREATE TABLE IF NOT EXISTS personal_workspace_notes (
    owner_nik VARCHAR(50) PRIMARY KEY DEFAULT '0262210037',
    scratchpad_text TEXT DEFAULT '',
    focus_goal_today VARCHAR(255) DEFAULT '',
    pomodoro_completed_today INT DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
`;

/**
 * Hitung tanggal jatuh tempo berikutnya (next_due_date) untuk kerjaan repetitif:
 * - DAILY: Setiap hari (+1 hari dari baseDate)
 * - WEEKLY: Seminggu sekali (+7 hari atau hari tertentu dalam minggu)
 * - BIWEEKLY: Setiap 2 minggu (+14 hari)
 * - MONTHLY: Setiap 1 bulan (tanggal yang sama bulan depan / dayOfMonth)
 * - SPECIFIC_DATE: Tanggal tertentu (daftar tanggal spesifik atau tanggal kalender tertentu)
 */
export function computeNextOccurrenceDate(recurrenceType, recurrenceConfig = {}, baseDateStr = null) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const refStr = baseDateStr && /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr) ? baseDateStr : todayStr;
  const base = new Date(`${refStr}T00:00:00Z`);

  const type = String(recurrenceType || 'NONE').toUpperCase();
  if (type === 'NONE') return refStr;

  if (type === 'DAILY') {
    const next = new Date(base);
    next.setUTCDate(next.getUTCDate() + 1);
    return next.toISOString().slice(0, 10);
  }

  if (type === 'WEEKLY') {
    const next = new Date(base);
    const targetDow =
      recurrenceConfig?.dayOfWeek !== undefined && recurrenceConfig?.dayOfWeek !== ''
        ? Number(recurrenceConfig.dayOfWeek)
        : null;
    if (targetDow !== null && Number.isInteger(targetDow) && targetDow >= 0 && targetDow <= 6) {
      let addDays = (targetDow - next.getUTCDay() + 7) % 7;
      if (addDays === 0) addDays = 7;
      next.setUTCDate(next.getUTCDate() + addDays);
    } else {
      next.setUTCDate(next.getUTCDate() + 7);
    }
    return next.toISOString().slice(0, 10);
  }

  if (type === 'BIWEEKLY') {
    const next = new Date(base);
    next.setUTCDate(next.getUTCDate() + 14);
    return next.toISOString().slice(0, 10);
  }

  if (type === 'MONTHLY') {
    const year = base.getUTCFullYear();
    const month = base.getUTCMonth() + 1;
    const desiredDay = Number(recurrenceConfig?.dayOfMonth) || base.getUTCDate();
    const nextMonthFirst = new Date(Date.UTC(year, month, 1));
    const maxDayInNextMonth = new Date(
      Date.UTC(nextMonthFirst.getUTCFullYear(), nextMonthFirst.getUTCMonth() + 1, 0)
    ).getUTCDate();
    const clampedDay = Math.min(Math.max(1, desiredDay), maxDayInNextMonth);
    const next = new Date(Date.UTC(nextMonthFirst.getUTCFullYear(), nextMonthFirst.getUTCMonth(), clampedDay));
    return next.toISOString().slice(0, 10);
  }

  if (type === 'SPECIFIC_DATE') {
    const dates = Array.isArray(recurrenceConfig?.specificDates)
      ? recurrenceConfig.specificDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()
      : [];
    const future = dates.find((d) => d > refStr);
    if (future) return future;
    if (recurrenceConfig?.specificDate && /^\d{4}-\d{2}-\d{2}$/.test(recurrenceConfig.specificDate)) {
      return recurrenceConfig.specificDate;
    }
    return dates[dates.length - 1] || refStr;
  }

  return refStr;
}

// ====================================================================
// LOCAL DURABLE JSON VAULT FALLBACK (KETIKA CLOUD DB POOLER MAINTENANCE)
// ====================================================================
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const LOCAL_VAULT_PATH = isServerless
  ? path.join('/tmp', 'personal_workspace_0262210037.json')
  : path.resolve(__dirname, '../database/personal_workspace_0262210037.json');

function buildDefaultSeedState() {
  const today = new Date().toISOString().slice(0, 10);
  return {
    nextTaskId: 6,
    nextJournalId: 2,
    notes: {
      owner_nik: PERSONAL_WORKSPACE_OWNER_NIK,
      scratchpad_text:
        '• Catatan Cepat Ahmad Tajali (0262210037):\n- Pantau rekonsiliasi BHP Mess W3 & forecast siklus bulanan\n- Verifikasi approval harian Bus PT. TDK & PT. AMP beserta Berita Acara Full Tank\n- Follow up SLA invoice vendor ke Finance',
      focus_goal_today: 'Menuntaskan pengawasan operasional GA Core & rekap laporan tepat waktu',
      pomodoro_completed_today: 0,
      updated_at: new Date().toISOString(),
    },
    tasks: [
      {
        id: 1,
        owner_nik: PERSONAL_WORKSPACE_OWNER_NIK,
        title: 'Verifikasi Approval Harian Operasional & Fuel Bus (PT. TDK & PT. AMP)',
        description: 'Periksa kesesuaian foto odometer CI/CO, jumlah penumpang, struk solar, serta Berita Acara Full Tank.',
        category: 'Bus & Transport',
        priority: 'URGENT',
        status: 'TODO',
        is_pinned: true,
        is_recurring: true,
        recurrence_type: 'DAILY',
        recurrence_config: { note: 'Rutinitas setiap pagi pukul 08:30 WITA' },
        due_date: today,
        next_due_date: today,
        last_completed_date: null,
        streak_count: 0,
        total_completed_count: 0,
        checklist: [
          { id: 'c1', text: 'Cek anomali radius geofencing CI/CO', done: false },
          { id: 'c2', text: 'Validasi foto odometer & Berita Acara Full Tank', done: false },
          { id: 'c3', text: 'Approve harian per unit', done: false },
        ],
        completion_history: [],
        tags: ['Bus', 'Fuel', 'Harian'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 2,
        owner_nik: PERSONAL_WORKSPACE_OWNER_NIK,
        title: 'Inspeksi & Scoring Mingguan Katering & Food Index Mess',
        description: 'Rekapitulasi nilai rasa, higienitas, variasi menu, dan ketepatan waktu vendor katering.',
        category: 'Mess & BHP',
        priority: 'HIGH',
        status: 'TODO',
        is_pinned: true,
        is_recurring: true,
        recurrence_type: 'WEEKLY',
        recurrence_config: { dayOfWeek: 1 },
        due_date: today,
        next_due_date: today,
        last_completed_date: null,
        streak_count: 0,
        total_completed_count: 0,
        checklist: [
          { id: 'w1', text: 'Kumpulkan form scoring site LBCT/IDMG/SPCT', done: false },
          { id: 'w2', text: 'Evaluasi temuan sidak katering', done: false },
        ],
        completion_history: [],
        tags: ['Catering', 'Mingguan'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 3,
        owner_nik: PERSONAL_WORKSPACE_OWNER_NIK,
        title: 'Rekonsiliasi & Pengajuan Periode Reimbursement Transport (2 Mingguan)',
        description: 'Verifikasi lampiran tiket & kwitansi klaim reimbursement periode P1/P2 sebelum diserahkan ke Finance.',
        category: 'Invoice & Finance',
        priority: 'HIGH',
        status: 'TODO',
        is_pinned: false,
        is_recurring: true,
        recurrence_type: 'BIWEEKLY',
        recurrence_config: { intervalDays: 14 },
        due_date: today,
        next_due_date: today,
        last_completed_date: null,
        streak_count: 0,
        total_completed_count: 0,
        checklist: [
          { id: 'b1', text: 'Cek kelengkapan berkas PDF klaim', done: false },
          { id: 'b2', text: 'Update status workflow periode ke Finance', done: false },
        ],
        completion_history: [],
        tags: ['Reimbursement', '2-Minggu'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 4,
        owner_nik: PERSONAL_WORKSPACE_OWNER_NIK,
        title: 'Stock Opname & Perhitungan Forecast BHP Mess Siklus Bulanan',
        description: 'Hitung fisik stok BHP di gudang mess dan terbitkan PDF Rekomendasi Forecast dengan dua tanda tangan.',
        category: 'Mess & BHP',
        priority: 'URGENT',
        status: 'TODO',
        is_pinned: true,
        is_recurring: true,
        recurrence_type: 'MONTHLY',
        recurrence_config: { dayOfMonth: 20 },
        due_date: today,
        next_due_date: today,
        last_completed_date: null,
        streak_count: 0,
        total_completed_count: 0,
        checklist: [
          { id: 'm1', text: 'Input hasil stock opname fisik', done: false },
          { id: 'm2', text: 'Generate rekomendasi forecast 28 hari', done: false },
        ],
        completion_history: [],
        tags: ['BHP', 'Bulanan'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 5,
        owner_nik: PERSONAL_WORKSPACE_OWNER_NIK,
        title: 'Review Kontrak Vendor & Evaluasi SLA Akhir Tahun',
        description: 'Evaluasi menyeluruh kontrak unit dan vendor jasa sebelum perpanjangan kontrak.',
        category: 'Kontrak & Vendor',
        priority: 'MEDIUM',
        status: 'TODO',
        is_pinned: false,
        is_recurring: true,
        recurrence_type: 'SPECIFIC_DATE',
        recurrence_config: { specificDate: '2026-12-15', specificDates: ['2026-12-15', '2027-01-15'] },
        due_date: '2026-12-15',
        next_due_date: '2026-12-15',
        last_completed_date: null,
        streak_count: 0,
        total_completed_count: 0,
        checklist: [{ id: 's1', text: 'Rekap daftar kontrak jatuh tempo', done: false }],
        completion_history: [],
        tags: ['Kontrak', 'Tanggal-Tertentu'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ],
    journals: [
      {
        id: 1,
        owner_nik: PERSONAL_WORKSPACE_OWNER_NIK,
        journal_date: today,
        title: 'Peluncuran & QC Modul Pengawasan Bus, Fuel & Command Center Pribadi',
        description:
          'Telah dilakukan pemeriksaan menyeluruh terhadap operasional armada bus vendor PT. TDK dan PT. AMP, pengaturan radius geofencing lokasi Clock In/Out, serta validasi Berita Acara Full Tank. Seluruh laporan KM harian, jumlah penumpang per sesi, dan pemakaian solar tercatat rapi untuk bahan evaluasi bulanan.',
        category: 'Operasional GA',
        mood: 'Productive',
        tags: ['Bus-Monitoring', 'QC', 'Operasional', 'GA-Core'],
        attachments: [],
        linked_task_ids: [],
        is_pinned: true,
        is_highlight: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ],
  };
}

function readLocalVault() {
  try {
    if (fs.existsSync(LOCAL_VAULT_PATH)) {
      const raw = fs.readFileSync(LOCAL_VAULT_PATH, 'utf8');
      return JSON.parse(raw);
    }
  } catch {}
  const seed = buildDefaultSeedState();
  writeLocalVault(seed);
  return seed;
}

function writeLocalVault(data) {
  try {
    const dir = path.dirname(LOCAL_VAULT_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(LOCAL_VAULT_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {
    console.warn('[PersonalWorkspace Vault Write Warning]:', e.message);
  }
}

export function registerPersonalWorkspace(app, { query, authenticateToken }) {
  let dbAvailable = true;
  let initialized = null;

  async function ensureStorageReady() {
    if (!dbAvailable) return false;
    if (initialized) return initialized;
    initialized = (async () => {
      try {
        await query(PERSONAL_WORKSPACE_SCHEMA);
        const today = new Date().toISOString().slice(0, 10);

        await query(
          `INSERT INTO personal_workspace_notes (owner_nik, scratchpad_text, focus_goal_today)
           VALUES ($1, $2, $3)
           ON CONFLICT (owner_nik) DO NOTHING;`,
          [
            PERSONAL_WORKSPACE_OWNER_NIK,
            '• Catatan Cepat Ahmad Tajali (0262210037):\n- Pantau rekonsiliasi BHP Mess W3 & forecast siklus bulanan\n- Verifikasi approval harian Bus PT. TDK & PT. AMP beserta Berita Acara Full Tank\n- Follow up SLA invoice vendor ke Finance',
            'Menuntaskan pengawasan operasional GA Core & rekap laporan tepat waktu',
          ]
        );

        const countRes = await query(
          'SELECT COUNT(*)::int as cnt FROM personal_workspace_tasks WHERE owner_nik = $1;',
          [PERSONAL_WORKSPACE_OWNER_NIK]
        );
        if (countRes.rows[0].cnt === 0) {
          const seed = buildDefaultSeedState();
          for (const t of seed.tasks) {
            await query(
              `INSERT INTO personal_workspace_tasks (
                owner_nik, title, description, category, priority, status, is_pinned,
                is_recurring, recurrence_type, recurrence_config, due_date, next_due_date, checklist, tags
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::date, $12::date, $13, $14);`,
              [
                PERSONAL_WORKSPACE_OWNER_NIK,
                t.title,
                t.description,
                t.category,
                t.priority,
                t.status,
                t.is_pinned,
                t.is_recurring,
                t.recurrence_type,
                JSON.stringify(t.recurrence_config),
                t.due_date,
                t.next_due_date,
                JSON.stringify(t.checklist),
                JSON.stringify(t.tags),
              ]
            );
          }
        }

        const jCount = await query(
          'SELECT COUNT(*)::int as cnt FROM personal_workspace_journals WHERE owner_nik = $1;',
          [PERSONAL_WORKSPACE_OWNER_NIK]
        );
        if (jCount.rows[0].cnt === 0) {
          await query(
            `INSERT INTO personal_workspace_journals (
              owner_nik, journal_date, title, description, category, mood, tags, attachments, is_pinned, is_highlight
            ) VALUES (
              $1, $2::date,
              'Peluncuran & QC Modul Pengawasan Bus, Fuel & Command Center Pribadi',
              'Telah dilakukan pemeriksaan menyeluruh terhadap operasional armada bus vendor PT. TDK dan PT. AMP, pengaturan radius geofencing lokasi Clock In/Out, serta validasi Berita Acara Full Tank. Seluruh laporan KM harian, jumlah penumpang per sesi, dan pemakaian solar tercatat rapi untuk bahan evaluasi bulanan.',
              'Operasional GA', 'Productive',
              '["Bus-Monitoring","QC","Operasional","GA-Core"]'::jsonb,
              '[]'::jsonb,
              TRUE, TRUE
            );`,
            [PERSONAL_WORKSPACE_OWNER_NIK, today]
          );
        }
        return true;
      } catch (dbErr) {
        console.warn('[PersonalWorkspace] Cloud DB Pooler unavailable, activating Local Vault Storage:', dbErr.message);
        dbAvailable = false;
        initialized = null;
        readLocalVault();
        return false;
      }
    })();
    return initialized;
  }

  function requireExclusiveOwner(req, res, next) {
    if (!isAuthorizedPersonalWorkspaceUser(req.user)) {
      return res.status(403).json({
        ok: false,
        error: 'FORBIDDEN_EXCLUSIVE_FEATURE',
        message:
          'Akses Ditolak: Fitur Personal Command Center & Jurnal Eksekutif ini dikunci secara eksklusif hanya untuk NIK 0262210037 (Ahmad Tajali).',
      });
    }
    next();
  }

  const guarded = (fn) => [
    authenticateToken,
    requireExclusiveOwner,
    async (req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        const usePg = await ensureStorageReady();
        await fn(req, res, usePg);
      } catch (err) {
        console.error('[PersonalWorkspace Error]:', err.message);
        res.status(err.status || 500).json({
          ok: false,
          error: err.message || 'Gagal memproses data Personal Workspace.',
        });
      }
    },
  ];

  async function processAttachments(attachmentsInput = []) {
    if (!Array.isArray(attachmentsInput)) return [];
    const results = [];
    for (const att of attachmentsInput) {
      if (!att) continue;
      if (att.fileUrl && !String(att.fileUrl).startsWith('data:')) {
        results.push({
          id: att.id || `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          fileName: att.fileName || 'Lampiran',
          fileUrl: att.fileUrl,
          fileType: att.fileType || 'application/octet-stream',
          fileSize: Number(att.fileSize) || 0,
          uploadedAt: att.uploadedAt || new Date().toISOString(),
        });
      } else if (att.fileData || (att.fileUrl && String(att.fileUrl).startsWith('data:'))) {
        const raw = att.fileData || att.fileUrl;
        const parts = String(raw).split('base64,');
        const mime =
          parts.length > 1 ? parts[0].replace('data:', '').replace(';', '') : att.fileType || 'application/pdf';
        const b64 = parts.length > 1 ? parts[1] : parts[0];
        const buffer = Buffer.from(b64, 'base64');
        const uploaded = await uploadDirectToDrive(
          buffer,
          att.fileName || `lampiran_${Date.now()}.pdf`,
          'PersonalJournal_0262210037',
          mime
        );
        results.push({
          id: att.id || `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          fileName: uploaded.fileName || att.fileName,
          fileUrl: uploaded.fileUrl,
          fileType: mime,
          fileSize: uploaded.fileSize || buffer.length,
          uploadedAt: new Date().toISOString(),
        });
      }
    }
    return results;
  }

  // 1. BOOTSTRAP
  app.get('/api/personal-workspace/bootstrap', ...guarded(async (req, res, usePg) => {
    if (usePg) {
      const tasks = (
        await query(
          `SELECT t.*,
                  t.due_date::text as due_date,
                  t.next_due_date::text as next_due_date,
                  t.last_completed_date::text as last_completed_date
           FROM personal_workspace_tasks t
           WHERE t.owner_nik = $1
           ORDER BY t.is_pinned DESC,
                    CASE t.status WHEN 'IN_PROGRESS' THEN 0 WHEN 'TODO' THEN 1 ELSE 2 END ASC,
                    COALESCE(t.next_due_date, t.due_date, CURRENT_DATE) ASC,
                    t.id DESC;`,
          [PERSONAL_WORKSPACE_OWNER_NIK]
        )
      ).rows;

      const journals = (
        await query(
          `SELECT j.*, j.journal_date::text as journal_date
           FROM personal_workspace_journals j
           WHERE j.owner_nik = $1
           ORDER BY j.journal_date DESC, j.is_pinned DESC, j.created_at DESC;`,
          [PERSONAL_WORKSPACE_OWNER_NIK]
        )
      ).rows;

      const noteRow =
        (await query(`SELECT * FROM personal_workspace_notes WHERE owner_nik = $1;`, [PERSONAL_WORKSPACE_OWNER_NIK]))
          .rows[0] || { scratchpad_text: '', focus_goal_today: '', pomodoro_completed_today: 0 };

      return res.json({
        ok: true,
        ownerNik: PERSONAL_WORKSPACE_OWNER_NIK,
        storageMode: 'postgresql_16',
        data: { tasks, journals, notes: noteRow },
      });
    }

    const vault = readLocalVault();
    return res.json({
      ok: true,
      ownerNik: PERSONAL_WORKSPACE_OWNER_NIK,
      storageMode: 'durable_local_vault',
      data: {
        tasks: vault.tasks,
        journals: vault.journals,
        notes: vault.notes,
      },
    });
  }));

  // 2. CREATE / UPDATE TASK & REPETITIVE WORK
  app.post('/api/personal-workspace/tasks', ...guarded(async (req, res, usePg) => {
    const {
      id,
      title,
      description,
      category,
      priority,
      status,
      is_pinned,
      is_recurring,
      recurrence_type,
      recurrence_config,
      due_date,
      checklist,
      tags,
    } = req.body || {};

    if (!title || !String(title).trim()) {
      return res.status(400).json({ ok: false, error: 'Judul To-Do / Pekerjaan wajib diisi.' });
    }

    const recType = is_recurring ? String(recurrence_type || 'DAILY').toUpperCase() : 'NONE';
    const recConfig = recurrence_config && typeof recurrence_config === 'object' ? recurrence_config : {};
    const todayStr = new Date().toISOString().slice(0, 10);
    const effectiveDue =
      due_date && /^\d{4}-\d{2}-\d{2}$/.test(due_date)
        ? due_date
        : recType === 'SPECIFIC_DATE' && recConfig.specificDate
        ? recConfig.specificDate
        : todayStr;

    if (usePg) {
      if (id) {
        const result = await query(
          `UPDATE personal_workspace_tasks
           SET title = $1, description = $2, category = $3, priority = $4, status = $5,
               is_pinned = $6, is_recurring = $7, recurrence_type = $8, recurrence_config = $9,
               due_date = $10::date, next_due_date = $10::date, checklist = $11, tags = $12, updated_at = NOW()
           WHERE id = $13 AND owner_nik = $14
           RETURNING *, due_date::text as due_date, next_due_date::text as next_due_date, last_completed_date::text as last_completed_date;`,
          [
            String(title).trim(),
            description || null,
            category || 'Operasional GA',
            priority || 'HIGH',
            status || 'TODO',
            Boolean(is_pinned),
            Boolean(is_recurring && recType !== 'NONE'),
            recType,
            JSON.stringify(recConfig),
            effectiveDue,
            JSON.stringify(Array.isArray(checklist) ? checklist : []),
            JSON.stringify(Array.isArray(tags) ? tags : []),
            id,
            PERSONAL_WORKSPACE_OWNER_NIK,
          ]
        );
        return res.json({ ok: true, data: result.rows[0] });
      } else {
        const result = await query(
          `INSERT INTO personal_workspace_tasks (
            owner_nik, title, description, category, priority, status, is_pinned,
            is_recurring, recurrence_type, recurrence_config, due_date, next_due_date, checklist, tags
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::date, $11::date, $12, $13)
          RETURNING *, due_date::text as due_date, next_due_date::text as next_due_date, last_completed_date::text as last_completed_date;`,
          [
            PERSONAL_WORKSPACE_OWNER_NIK,
            String(title).trim(),
            description || null,
            category || 'Operasional GA',
            priority || 'HIGH',
            status || 'TODO',
            Boolean(is_pinned),
            Boolean(is_recurring && recType !== 'NONE'),
            recType,
            JSON.stringify(recConfig),
            effectiveDue,
            JSON.stringify(Array.isArray(checklist) ? checklist : []),
            JSON.stringify(Array.isArray(tags) ? tags : []),
          ]
        );
        return res.json({ ok: true, data: result.rows[0] });
      }
    }

    // Local Vault Execution
    const vault = readLocalVault();
    if (id) {
      const idx = vault.tasks.findIndex((t) => Number(t.id) === Number(id));
      if (idx === -1) return res.status(404).json({ ok: false, error: 'Tugas tidak ditemukan.' });
      vault.tasks[idx] = {
        ...vault.tasks[idx],
        title: String(title).trim(),
        description: description || null,
        category: category || 'Operasional GA',
        priority: priority || 'HIGH',
        status: status || 'TODO',
        is_pinned: Boolean(is_pinned),
        is_recurring: Boolean(is_recurring && recType !== 'NONE'),
        recurrence_type: recType,
        recurrence_config: recConfig,
        due_date: effectiveDue,
        next_due_date: effectiveDue,
        checklist: Array.isArray(checklist) ? checklist : [],
        tags: Array.isArray(tags) ? tags : [],
        updated_at: new Date().toISOString(),
      };
      writeLocalVault(vault);
      return res.json({ ok: true, data: vault.tasks[idx] });
    } else {
      const newTask = {
        id: vault.nextTaskId++,
        owner_nik: PERSONAL_WORKSPACE_OWNER_NIK,
        title: String(title).trim(),
        description: description || null,
        category: category || 'Operasional GA',
        priority: priority || 'HIGH',
        status: status || 'TODO',
        is_pinned: Boolean(is_pinned),
        is_recurring: Boolean(is_recurring && recType !== 'NONE'),
        recurrence_type: recType,
        recurrence_config: recConfig,
        due_date: effectiveDue,
        next_due_date: effectiveDue,
        last_completed_date: null,
        streak_count: 0,
        total_completed_count: 0,
        checklist: Array.isArray(checklist) ? checklist : [],
        completion_history: [],
        tags: Array.isArray(tags) ? tags : [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      vault.tasks.unshift(newTask);
      writeLocalVault(vault);
      return res.json({ ok: true, data: newTask });
    }
  }));

  // 3. COMPLETE TASK & AUTO-ADVANCE RECURRING CYCLE + OPTIONAL AUTO-JOURNAL
  app.post('/api/personal-workspace/tasks/:id/complete', ...guarded(async (req, res, usePg) => {
    const taskId = req.params.id;
    const { note, create_journal_entry, completion_date } = req.body || {};
    const todayStr =
      completion_date && /^\d{4}-\d{2}-\d{2}$/.test(completion_date)
        ? completion_date
        : new Date().toISOString().slice(0, 10);

    if (usePg) {
      const task = (
        await query(
          `SELECT *, due_date::text as due_date, next_due_date::text as next_due_date
           FROM personal_workspace_tasks WHERE id = $1 AND owner_nik = $2;`,
          [taskId, PERSONAL_WORKSPACE_OWNER_NIK]
        )
      ).rows[0];
      if (!task) return res.status(404).json({ ok: false, error: 'Tugas tidak ditemukan.' });

      const history = Array.isArray(task.completion_history) ? [...task.completion_history] : [];
      history.unshift({
        date: todayStr,
        completed_at: new Date().toISOString(),
        note: note || 'Selesai tepat waktu',
      });

      let newStatus = 'DONE';
      let nextDue = task.next_due_date || task.due_date || todayStr;
      let resetChecklist = Array.isArray(task.checklist) ? task.checklist : [];

      if (task.is_recurring && task.recurrence_type && task.recurrence_type !== 'NONE') {
        const baseForNext = task.next_due_date && task.next_due_date > todayStr ? task.next_due_date : todayStr;
        nextDue = computeNextOccurrenceDate(task.recurrence_type, task.recurrence_config || {}, baseForNext);
        newStatus = 'TODO';
        resetChecklist = resetChecklist.map((item) => ({ ...item, done: false }));
      }

      const updated = (
        await query(
          `UPDATE personal_workspace_tasks
           SET status = $1, due_date = $2::date, next_due_date = $2::date, last_completed_date = $3::date,
               streak_count = streak_count + 1, total_completed_count = total_completed_count + 1,
               checklist = $4, completion_history = $5, updated_at = NOW()
           WHERE id = $6 AND owner_nik = $7
           RETURNING *, due_date::text as due_date, next_due_date::text as next_due_date, last_completed_date::text as last_completed_date;`,
          [
            newStatus,
            nextDue,
            todayStr,
            JSON.stringify(resetChecklist),
            JSON.stringify(history.slice(0, 100)),
            taskId,
            PERSONAL_WORKSPACE_OWNER_NIK,
          ]
        )
      ).rows[0];

      let createdJournal = null;
      if (create_journal_entry) {
        const jRes = await query(
          `INSERT INTO personal_workspace_journals (
            owner_nik, journal_date, title, description, category, mood, tags, linked_task_ids
          ) VALUES ($1, $2::date, $3, $4, $5, 'Accomplished', $6, $7)
          RETURNING *, journal_date::text as journal_date;`,
          [
            PERSONAL_WORKSPACE_OWNER_NIK,
            todayStr,
            `[Selesai] ${task.title}`,
            `${task.description ? task.description + '\n\n' : ''}Catatan Penyelesaian: ${
              note || 'Pekerjaan telah diselesaikan sesuai standar operasional.'
            }${task.is_recurring ? `\nSiklus Repetitif (${task.recurrence_type}) — Jadwal berikutnya: ${nextDue}.` : ''}`,
            task.category || 'Operasional GA',
            JSON.stringify(task.tags || ['Completed-Task']),
            JSON.stringify([task.id]),
          ]
        );
        createdJournal = jRes.rows[0];
      }

      return res.json({ ok: true, data: updated, createdJournal });
    }

    // Local Vault Execution
    const vault = readLocalVault();
    const idx = vault.tasks.findIndex((t) => Number(t.id) === Number(taskId));
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Tugas tidak ditemukan.' });
    const task = vault.tasks[idx];

    const history = Array.isArray(task.completion_history) ? [...task.completion_history] : [];
    history.unshift({
      date: todayStr,
      completed_at: new Date().toISOString(),
      note: note || 'Selesai tepat waktu',
    });

    let newStatus = 'DONE';
    let nextDue = task.next_due_date || task.due_date || todayStr;
    let resetChecklist = Array.isArray(task.checklist) ? task.checklist : [];

    if (task.is_recurring && task.recurrence_type && task.recurrence_type !== 'NONE') {
      const baseForNext = task.next_due_date && task.next_due_date > todayStr ? task.next_due_date : todayStr;
      nextDue = computeNextOccurrenceDate(task.recurrence_type, task.recurrence_config || {}, baseForNext);
      newStatus = 'TODO';
      resetChecklist = resetChecklist.map((item) => ({ ...item, done: false }));
    }

    const updated = {
      ...task,
      status: newStatus,
      due_date: nextDue,
      next_due_date: nextDue,
      last_completed_date: todayStr,
      streak_count: (Number(task.streak_count) || 0) + 1,
      total_completed_count: (Number(task.total_completed_count) || 0) + 1,
      checklist: resetChecklist,
      completion_history: history.slice(0, 100),
      updated_at: new Date().toISOString(),
    };
    vault.tasks[idx] = updated;

    let createdJournal = null;
    if (create_journal_entry) {
      createdJournal = {
        id: vault.nextJournalId++,
        owner_nik: PERSONAL_WORKSPACE_OWNER_NIK,
        journal_date: todayStr,
        title: `[Selesai] ${task.title}`,
        description: `${task.description ? task.description + '\n\n' : ''}Catatan Penyelesaian: ${
          note || 'Pekerjaan telah diselesaikan sesuai standar operasional.'
        }${task.is_recurring ? `\nSiklus Repetitif (${task.recurrence_type}) — Jadwal berikutnya: ${nextDue}.` : ''}`,
        category: task.category || 'Operasional GA',
        mood: 'Accomplished',
        tags: task.tags || ['Completed-Task'],
        attachments: [],
        linked_task_ids: [task.id],
        is_pinned: false,
        is_highlight: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      vault.journals.unshift(createdJournal);
    }

    writeLocalVault(vault);
    return res.json({ ok: true, data: updated, createdJournal });
  }));

  app.patch('/api/personal-workspace/tasks/:id/quick', ...guarded(async (req, res, usePg) => {
    const taskId = req.params.id;
    const { status, is_pinned, checklist } = req.body || {};

    if (usePg) {
      const result = await query(
        `UPDATE personal_workspace_tasks
         SET status = COALESCE($1, status),
             is_pinned = COALESCE($2, is_pinned),
             checklist = COALESCE($3, checklist),
             updated_at = NOW()
         WHERE id = $4 AND owner_nik = $5
         RETURNING *, due_date::text as due_date, next_due_date::text as next_due_date, last_completed_date::text as last_completed_date;`,
        [
          status || null,
          is_pinned !== undefined ? Boolean(is_pinned) : null,
          checklist ? JSON.stringify(checklist) : null,
          taskId,
          PERSONAL_WORKSPACE_OWNER_NIK,
        ]
      );
      return res.json({ ok: true, data: result.rows[0] });
    }

    const vault = readLocalVault();
    const idx = vault.tasks.findIndex((t) => Number(t.id) === Number(taskId));
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Tugas tidak ditemukan.' });
    if (status !== undefined) vault.tasks[idx].status = status;
    if (is_pinned !== undefined) vault.tasks[idx].is_pinned = Boolean(is_pinned);
    if (checklist !== undefined) vault.tasks[idx].checklist = checklist;
    vault.tasks[idx].updated_at = new Date().toISOString();
    writeLocalVault(vault);
    return res.json({ ok: true, data: vault.tasks[idx] });
  }));

  app.delete('/api/personal-workspace/tasks/:id', ...guarded(async (req, res, usePg) => {
    if (usePg) {
      await query('DELETE FROM personal_workspace_tasks WHERE id = $1 AND owner_nik = $2;', [
        req.params.id,
        PERSONAL_WORKSPACE_OWNER_NIK,
      ]);
      return res.json({ ok: true });
    }
    const vault = readLocalVault();
    vault.tasks = vault.tasks.filter((t) => Number(t.id) !== Number(req.params.id));
    writeLocalVault(vault);
    return res.json({ ok: true });
  }));

  // 4. DAILY JOURNAL (TITLE, DESCRIPTION, ATTACHMENTS)
  app.post('/api/personal-workspace/journals', ...guarded(async (req, res, usePg) => {
    const { id, journal_date, title, description, category, mood, tags, attachments, is_pinned, is_highlight } =
      req.body || {};

    if (!title || !String(title).trim() || !description || !String(description).trim()) {
      return res.status(400).json({ ok: false, error: 'Judul dan Deskripsi Jurnal Harian wajib diisi.' });
    }

    const jDate =
      journal_date && /^\d{4}-\d{2}-\d{2}$/.test(journal_date)
        ? journal_date
        : new Date().toISOString().slice(0, 10);

    const processedAttachments = await processAttachments(attachments);

    if (usePg) {
      if (id) {
        const result = await query(
          `UPDATE personal_workspace_journals
           SET journal_date = $1::date, title = $2, description = $3, category = $4, mood = $5,
               tags = $6, attachments = $7, is_pinned = $8, is_highlight = $9, updated_at = NOW()
           WHERE id = $10 AND owner_nik = $11
           RETURNING *, journal_date::text as journal_date;`,
          [
            jDate,
            String(title).trim(),
            String(description).trim(),
            category || 'Daily Log',
            mood || 'Productive',
            JSON.stringify(Array.isArray(tags) ? tags : []),
            JSON.stringify(processedAttachments),
            Boolean(is_pinned),
            Boolean(is_highlight),
            id,
            PERSONAL_WORKSPACE_OWNER_NIK,
          ]
        );
        return res.json({ ok: true, data: result.rows[0] });
      } else {
        const result = await query(
          `INSERT INTO personal_workspace_journals (
            owner_nik, journal_date, title, description, category, mood, tags, attachments, is_pinned, is_highlight
          ) VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $10)
          RETURNING *, journal_date::text as journal_date;`,
          [
            PERSONAL_WORKSPACE_OWNER_NIK,
            jDate,
            String(title).trim(),
            String(description).trim(),
            category || 'Daily Log',
            mood || 'Productive',
            JSON.stringify(Array.isArray(tags) ? tags : []),
            JSON.stringify(processedAttachments),
            Boolean(is_pinned),
            Boolean(is_highlight),
          ]
        );
        return res.json({ ok: true, data: result.rows[0] });
      }
    }

    // Local Vault Execution
    const vault = readLocalVault();
    if (id) {
      const idx = vault.journals.findIndex((j) => Number(j.id) === Number(id));
      if (idx === -1) return res.status(404).json({ ok: false, error: 'Jurnal tidak ditemukan.' });
      vault.journals[idx] = {
        ...vault.journals[idx],
        journal_date: jDate,
        title: String(title).trim(),
        description: String(description).trim(),
        category: category || 'Daily Log',
        mood: mood || 'Productive',
        tags: Array.isArray(tags) ? tags : [],
        attachments: processedAttachments,
        is_pinned: Boolean(is_pinned),
        is_highlight: Boolean(is_highlight),
        updated_at: new Date().toISOString(),
      };
      writeLocalVault(vault);
      return res.json({ ok: true, data: vault.journals[idx] });
    } else {
      const newJournal = {
        id: vault.nextJournalId++,
        owner_nik: PERSONAL_WORKSPACE_OWNER_NIK,
        journal_date: jDate,
        title: String(title).trim(),
        description: String(description).trim(),
        category: category || 'Daily Log',
        mood: mood || 'Productive',
        tags: Array.isArray(tags) ? tags : [],
        attachments: processedAttachments,
        linked_task_ids: [],
        is_pinned: Boolean(is_pinned),
        is_highlight: Boolean(is_highlight),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      vault.journals.unshift(newJournal);
      writeLocalVault(vault);
      return res.json({ ok: true, data: newJournal });
    }
  }));

  app.delete('/api/personal-workspace/journals/:id', ...guarded(async (req, res, usePg) => {
    if (usePg) {
      await query('DELETE FROM personal_workspace_journals WHERE id = $1 AND owner_nik = $2;', [
        req.params.id,
        PERSONAL_WORKSPACE_OWNER_NIK,
      ]);
      return res.json({ ok: true });
    }
    const vault = readLocalVault();
    vault.journals = vault.journals.filter((j) => Number(j.id) !== Number(req.params.id));
    writeLocalVault(vault);
    return res.json({ ok: true });
  }));

  // 5. EXPORT RANGE (DARI KAPAN KE KAPAN)
  app.get('/api/personal-workspace/export-range', ...guarded(async (req, res, usePg) => {
    const startDate = req.query.startDate || '2026-01-01';
    const endDate = req.query.endDate || '2099-12-31';

    let journals = [];
    let tasks = [];

    if (usePg) {
      journals = (
        await query(
          `SELECT j.*, j.journal_date::text as journal_date
           FROM personal_workspace_journals j
           WHERE j.owner_nik = $1 AND j.journal_date >= $2::date AND j.journal_date <= $3::date
           ORDER BY j.journal_date ASC, j.created_at ASC;`,
          [PERSONAL_WORKSPACE_OWNER_NIK, startDate, endDate]
        )
      ).rows;

      tasks = (
        await query(
          `SELECT t.*, t.due_date::text as due_date, t.next_due_date::text as next_due_date, t.last_completed_date::text as last_completed_date
           FROM personal_workspace_tasks t
           WHERE t.owner_nik = $1
             AND ((t.due_date >= $2::date AND t.due_date <= $3::date)
               OR (t.last_completed_date >= $2::date AND t.last_completed_date <= $3::date)
               OR t.is_recurring = TRUE)
           ORDER BY COALESCE(t.last_completed_date, t.next_due_date, t.due_date) ASC;`,
          [PERSONAL_WORKSPACE_OWNER_NIK, startDate, endDate]
        )
      ).rows;
    } else {
      const vault = readLocalVault();
      journals = vault.journals
        .filter((j) => j.journal_date >= startDate && j.journal_date <= endDate)
        .sort((a, b) => String(a.journal_date).localeCompare(String(b.journal_date)));
      tasks = vault.tasks.filter(
        (t) =>
          t.is_recurring ||
          (t.due_date >= startDate && t.due_date <= endDate) ||
          (t.last_completed_date && t.last_completed_date >= startDate && t.last_completed_date <= endDate)
      );
    }

    const attachmentsInRange = [];
    for (const j of journals) {
      if (Array.isArray(j.attachments)) {
        for (const att of j.attachments) {
          attachmentsInRange.push({
            journalId: j.id,
            journalDate: j.journal_date,
            journalTitle: j.title,
            ...att,
          });
        }
      }
    }

    res.json({
      ok: true,
      range: { startDate, endDate },
      data: {
        journals,
        tasks,
        attachments: attachmentsInRange,
      },
    });
  }));

  // 6. SCRATCHPAD & FOCUS GOAL
  app.put('/api/personal-workspace/notes', ...guarded(async (req, res, usePg) => {
    const { scratchpad_text, focus_goal_today, pomodoro_completed_today } = req.body || {};

    if (usePg) {
      const result = await query(
        `INSERT INTO personal_workspace_notes (owner_nik, scratchpad_text, focus_goal_today, pomodoro_completed_today, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (owner_nik) DO UPDATE
         SET scratchpad_text = COALESCE($2, personal_workspace_notes.scratchpad_text),
             focus_goal_today = COALESCE($3, personal_workspace_notes.focus_goal_today),
             pomodoro_completed_today = COALESCE($4, personal_workspace_notes.pomodoro_completed_today),
             updated_at = NOW()
         RETURNING *;`,
        [
          PERSONAL_WORKSPACE_OWNER_NIK,
          scratchpad_text !== undefined ? scratchpad_text : null,
          focus_goal_today !== undefined ? focus_goal_today : null,
          pomodoro_completed_today !== undefined ? Number(pomodoro_completed_today) : null,
        ]
      );
      return res.json({ ok: true, data: result.rows[0] });
    }

    const vault = readLocalVault();
    if (scratchpad_text !== undefined) vault.notes.scratchpad_text = scratchpad_text;
    if (focus_goal_today !== undefined) vault.notes.focus_goal_today = focus_goal_today;
    if (pomodoro_completed_today !== undefined)
      vault.notes.pomodoro_completed_today = Number(pomodoro_completed_today);
    vault.notes.updated_at = new Date().toISOString();
    writeLocalVault(vault);
    return res.json({ ok: true, data: vault.notes });
  }));
}
