import crypto from 'crypto';

export const SPL_SCHEMA = `
CREATE TABLE IF NOT EXISTS spl_drivers (
  id SERIAL PRIMARY KEY,
  nik VARCHAR(50) NOT NULL,
  name VARCHAR(150) NOT NULL,
  department VARCHAR(100) NOT NULL DEFAULT 'HCGA',
  position VARCHAR(100) NOT NULL DEFAULT 'Driver',
  site VARCHAR(20) NOT NULL CHECK (site IN ('IDMG', 'LBCT')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS spl_records (
  id SERIAL PRIMARY KEY,
  approval_token VARCHAR(64) UNIQUE NOT NULL,
  site VARCHAR(20) NOT NULL CHECK (site IN ('IDMG', 'LBCT')),
  driver_id INTEGER REFERENCES spl_drivers(id) ON DELETE SET NULL,
  nik VARCHAR(50) NOT NULL,
  driver_name VARCHAR(150) NOT NULL,
  department VARCHAR(100) NOT NULL DEFAULT 'HCGA',
  spl_date DATE NOT NULL,
  start_time VARCHAR(10) NOT NULL,
  end_time VARCHAR(10) NOT NULL,
  total_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  requester_name VARCHAR(150) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'open',
  current_stage VARCHAR(30) NOT NULL DEFAULT 'user',
  user_signer_name VARCHAR(150),
  user_signature_data TEXT,
  user_signed_at TIMESTAMPTZ,
  supervisor_signer_name VARCHAR(150),
  supervisor_signature_data TEXT,
  supervisor_signed_at TIMESTAMPTZ,
  superintendent_signer_name VARCHAR(150),
  superintendent_signature_data TEXT,
  superintendent_signed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  rejected_by_stage VARCHAR(30),
  rejected_by_name VARCHAR(150),
  is_holiday BOOLEAN NOT NULL DEFAULT FALSE,
  site_manager_signer_name VARCHAR(150),
  site_manager_signature_data TEXT,
  site_manager_signed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE spl_records ADD COLUMN IF NOT EXISTS is_holiday BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE spl_records ADD COLUMN IF NOT EXISTS site_manager_signer_name VARCHAR(150);
ALTER TABLE spl_records ADD COLUMN IF NOT EXISTS site_manager_signature_data TEXT;
ALTER TABLE spl_records ADD COLUMN IF NOT EXISTS site_manager_signed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS spl_signer_profiles (
  role_key VARCHAR(30) PRIMARY KEY,
  signer_name VARCHAR(150) NOT NULL,
  signature_data TEXT NOT NULL DEFAULT '',
  updated_by VARCHAR(100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE spl_signer_profiles DROP CONSTRAINT IF EXISTS spl_signer_profiles_role_key_check;
ALTER TABLE spl_signer_profiles ADD CONSTRAINT spl_signer_profiles_role_key_check CHECK (role_key IN ('supervisor', 'superintendent', 'site_manager'));

INSERT INTO spl_signer_profiles (role_key, signer_name, signature_data)
VALUES
  ('supervisor', 'Kamila Adhiba', ''),
  ('superintendent', 'Ari Susanto', ''),
  ('site_manager', 'Abdul Rohman', '')
ON CONFLICT (role_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS spl_settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  setting_value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO spl_settings (setting_key, setting_value)
VALUES ('hc_sect_head_name', 'Andi Chaerul Akbar')
ON CONFLICT (setting_key) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_spl_records_site_date ON spl_records (site, spl_date DESC);
CREATE INDEX IF NOT EXISTS idx_spl_records_token ON spl_records (approval_token);
`;

const ALLOWED_SITES = new Set(['IDMG', 'LBCT']);

export function calculateSplHours(startTime, endTime) {
  const [sh, sm] = String(startTime || '').split(':').map(Number);
  const [eh, em] = String(endTime || '').split(':').map(Number);
  if (!Number.isFinite(sh) || !Number.isFinite(sm) || !Number.isFinite(eh) || !Number.isFinite(em)) {
    return 0;
  }
  const startMin = sh * 60 + sm;
  let endMin = eh * 60 + em;
  if (endMin <= startMin) {
    endMin += 24 * 60;
  }
  return Number(((endMin - startMin) / 60).toFixed(2));
}

function formatDateYmd(val) {
  if (!val) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return str.slice(0, 10);
}

function isSundayYmd(ymd) {
  const parts = String(ymd || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return false;
  return new Date(parts[0], parts[1] - 1, parts[2]).getDay() === 0;
}

function getMakassarTodayYmd() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

function addDaysYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function sanitizePublicSplRecord(row) {
  if (!row) return null;
  return {
    id: row.id,
    approval_token: row.approval_token,
    site: row.site,
    driver_id: row.driver_id,
    nik: row.nik,
    driver_name: row.driver_name,
    department: row.department,
    spl_date: formatDateYmd(row.spl_date),
    is_holiday: Boolean(row.is_holiday) || isSundayYmd(formatDateYmd(row.spl_date)),
    start_time: row.start_time,
    end_time: row.end_time,
    total_hours: Number(row.total_hours || 0),
    description: row.description || '',
    requester_name: row.requester_name || '',
    status: row.status,
    current_stage: row.current_stage,
    user_signer_name: row.user_signer_name,
    user_signed_at: row.user_signed_at,
    has_user_signature: Boolean(row.user_signature_data),
    supervisor_signer_name: row.supervisor_signer_name,
    supervisor_signed_at: row.supervisor_signed_at,
    has_supervisor_signature: Boolean(row.supervisor_signature_data),
    superintendent_signer_name: row.superintendent_signer_name,
    superintendent_signed_at: row.superintendent_signed_at,
    has_superintendent_signature: Boolean(row.superintendent_signature_data),
    site_manager_signer_name: row.site_manager_signer_name,
    site_manager_signed_at: row.site_manager_signed_at,
    has_site_manager_signature: Boolean(row.site_manager_signature_data),
    rejection_reason: row.rejection_reason || '',
    rejected_by_stage: row.rejected_by_stage || '',
    rejected_by_name: row.rejected_by_name || '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function registerSplRoutes(app, { query, publicRateLimit }) {
  let schemaReady = false;
  const ensureSchema = async () => {
    if (schemaReady) return;
    await query(SPL_SCHEMA);
    schemaReady = true;
  };

  // --- PUBLIC PWA ENDPOINTS ---
  app.get('/api/public/spl/drivers', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await ensureSchema();
      const site = String(req.query.site || '').toUpperCase().trim();
      const params = [];
      let where = 'WHERE is_active = TRUE';
      if (ALLOWED_SITES.has(site)) {
        params.push(site);
        where += ` AND site = $${params.length}`;
      }
      const result = await query(
        `SELECT id, nik, name, department, position, site
         FROM spl_drivers
         ${where}
         ORDER BY site ASC, name ASC;`,
        params
      );
      return res.json({ ok: true, data: result.rows });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal memuat daftar driver SPL.' });
    }
  });

  app.post('/api/public/spl/submit', publicRateLimit, async (req, res) => {
    try {
      await ensureSchema();
      const body = req.body || {};
      const site = String(body.site || '').toUpperCase().trim();
      const driverId = body.driver_id ? Number(body.driver_id) : null;
      let nik = String(body.nik || '').trim();
      let driverName = String(body.driver_name || '').trim();
      let department = String(body.department || 'HCGA').trim() || 'HCGA';
      const splDate = String(body.spl_date || '').slice(0, 10);
      const startTime = String(body.start_time || '').trim();
      const endTime = String(body.end_time || '').trim();
      const description = String(body.description || '').trim();
      const requesterName = String(body.requester_name || '').trim();

      if (driverId) {
        const drv = await query(
          'SELECT id, nik, name, department, site FROM spl_drivers WHERE id = $1 AND is_active = TRUE LIMIT 1;',
          [driverId]
        );
        if (drv.rows.length > 0) {
          nik = drv.rows[0].nik;
          driverName = drv.rows[0].name;
          department = drv.rows[0].department || department;
        }
      }

      if (!ALLOWED_SITES.has(site)) {
        return res.status(400).json({ ok: false, error: 'Site wajib dipilih (IDMG atau LBCT).' });
      }
      if (!driverName || !nik) {
        return res.status(400).json({ ok: false, error: 'Nama driver dan NIK wajib dipilih.' });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(splDate)) {
        return res.status(400).json({ ok: false, error: 'Tanggal SPL tidak valid.' });
      }
      const minAllowedDate = addDaysYmd(getMakassarTodayYmd(), -7);
      if (splDate < minAllowedDate) {
        return res.status(400).json({ ok: false, error: 'Pengajuan SPL maksimal mundur 7 hari dari hari ini.' });
      }
      if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
        return res.status(400).json({ ok: false, error: 'Jam mulai dan jam berakhir wajib diisi.' });
      }
      if (!requesterName) {
        return res.status(400).json({ ok: false, error: 'Nama user wajib diisi.' });
      }

      const totalHours = calculateSplHours(startTime, endTime);
      const isHoliday = isSundayYmd(splDate);
      const token = crypto.randomBytes(12).toString('hex');

      const inserted = await query(
        `INSERT INTO spl_records (
          approval_token, site, driver_id, nik, driver_name, department,
          spl_date, is_holiday, start_time, end_time, total_hours, description,
          requester_name, status, current_stage
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'open','user')
        RETURNING *;`,
        [
          token, site, driverId || null, nik, driverName, department,
          splDate, isHoliday, startTime, endTime, totalHours, description, requesterName
        ]
      );

      return res.json({ ok: true, data: sanitizePublicSplRecord(inserted.rows[0]) });
    } catch (err) {
      console.error('[SPL-Submit-Error]:', err.message);
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan pengajuan SPL.' });
    }
  });

  app.get('/api/public/spl/approval/:token', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await ensureSchema();
      const token = String(req.params.token || '').trim();
      if (!token) return res.status(400).json({ ok: false, error: 'Token tidak valid.' });

      const result = await query('SELECT * FROM spl_records WHERE approval_token = $1 LIMIT 1;', [token]);
      if (result.rows.length === 0) {
        return res.status(404).json({ ok: false, error: 'Data SPL tidak ditemukan.' });
      }
      return res.json({ ok: true, data: sanitizePublicSplRecord(result.rows[0]) });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal memuat data SPL.' });
    }
  });

  // Public link is strictly for User stage only; Supervisor & Superintendent approve via GA Core web menu
  app.post('/api/public/spl/approval/:token/respond', publicRateLimit, async (req, res) => {
    try {
      await ensureSchema();
      const token = String(req.params.token || '').trim();
      const { action, signer_name, signature_data, reason } = req.body || {};

      const existingRes = await query('SELECT * FROM spl_records WHERE approval_token = $1 LIMIT 1;', [token]);
      if (existingRes.rows.length === 0) {
        return res.status(404).json({ ok: false, error: 'Data SPL tidak ditemukan.' });
      }
      const rec = existingRes.rows[0];

      if (rec.status !== 'open') {
        return res.status(400).json({ ok: false, error: 'SPL ini sudah selesai diproses atau tidak lagi berstatus Open.' });
      }
      if (rec.current_stage !== 'user') {
        return res.status(400).json({
          ok: false,
          error: 'Tanda tangan User sudah selesai. Tahap Supervisor & Superintendent dilakukan melalui menu SPL di web GA Core.'
        });
      }

      const cleanSigner = String(signer_name || '').trim();
      if (!cleanSigner) {
        return res.status(400).json({ ok: false, error: 'Nama penandatangan wajib diisi.' });
      }

      if (action === 'approve') {
        const cleanSig = String(signature_data || '').trim();
        if (!cleanSig.startsWith('data:image/')) {
          return res.status(400).json({ ok: false, error: 'Tanda tangan (canvas atau foto) wajib disertakan.' });
        }

        const updated = await query(
          `UPDATE spl_records
           SET user_signer_name = $1, user_signature_data = $2, user_signed_at = NOW(),
               current_stage = 'supervisor', status = 'open', updated_at = NOW()
           WHERE id = $3 RETURNING *;`,
          [cleanSigner, cleanSig, rec.id]
        );
        return res.json({ ok: true, data: sanitizePublicSplRecord(updated.rows[0]) });
      }

      if (action === 'revise' || action === 'reject') {
        const cleanReason = String(reason || '').trim();
        if (!cleanReason) {
          return res.status(400).json({
            ok: false,
            error: action === 'revise' ? 'Catatan revisi wajib diisi.' : 'Alasan penolakan wajib diisi.'
          });
        }
        const newStatus = action === 'revise' ? 'revision' : 'rejected';
        const updated = await query(
          `UPDATE spl_records
           SET status = $1, current_stage = $1, rejection_reason = $2,
               rejected_by_stage = 'user', rejected_by_name = $3, updated_at = NOW()
           WHERE id = $4 RETURNING *;`,
          [newStatus, cleanReason, cleanSigner, rec.id]
        );
        return res.json({ ok: true, data: sanitizePublicSplRecord(updated.rows[0]) });
      }

      return res.status(400).json({ ok: false, error: 'Aksi tidak valid.' });
    } catch (err) {
      console.error('[SPL-Respond-Error]:', err.message);
      return res.status(500).json({ ok: false, error: 'Gagal memproses persetujuan SPL.' });
    }
  });

  // --- ADMIN AUTHENTICATED ENDPOINTS ---
  app.get('/api/spl/settings', async (_req, res) => {
    try {
      await ensureSchema();
      const result = await query(
        "SELECT setting_value FROM spl_settings WHERE setting_key = 'hc_sect_head_name' LIMIT 1;"
      );
      return res.json({
        ok: true,
        data: {
          hc_sect_head_name: result.rows[0]?.setting_value || 'Andi Chaerul Akbar'
        }
      });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal memuat pengaturan report SPL.' });
    }
  });

  app.put('/api/spl/settings', async (req, res) => {
    try {
      await ensureSchema();
      if (String(req.user?.role || '').toLowerCase().trim() !== 'admin') {
        return res.status(403).json({ ok: false, error: 'Hanya Super Admin yang dapat mengubah nama pejabat report.' });
      }
      const cleanName = String(req.body?.hc_sect_head_name || '').trim() || 'Andi Chaerul Akbar';
      await query(
        `INSERT INTO spl_settings (setting_key, setting_value, updated_at)
         VALUES ('hc_sect_head_name', $1, NOW())
         ON CONFLICT (setting_key)
         DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = NOW();`,
        [cleanName]
      );
      return res.json({ ok: true, data: { hc_sect_head_name: cleanName } });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan pengaturan report SPL.' });
    }
  });

  app.get('/api/spl/signers', async (_req, res) => {
    try {
      await ensureSchema();
      const result = await query(
        `SELECT role_key, signer_name, signature_data, updated_by, updated_at
         FROM spl_signer_profiles
         ORDER BY CASE role_key
           WHEN 'supervisor' THEN 1
           WHEN 'superintendent' THEN 2
           ELSE 3
         END;`
      );
      return res.json({ ok: true, data: result.rows });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal memuat pengaturan TTD pejabat.' });
    }
  });

  app.put('/api/spl/signers/:roleKey', async (req, res) => {
    try {
      await ensureSchema();
      const roleKey = String(req.params.roleKey || '').toLowerCase().trim();
      if (!['supervisor', 'superintendent', 'site_manager'].includes(roleKey)) {
        return res.status(400).json({ ok: false, error: 'Role pejabat tidak valid.' });
      }
      const actorName = String(req.user?.nama || req.user?.name || '').trim();
      const actorNik = String(req.user?.nik || '').trim();
      const isAhmadTajali = actorNik === '0262210037' || /ahmad\s+tajali/i.test(actorName);
      const isKamila = actorNik === '0262210036' || /kamila\s+adhiba/i.test(actorName);
      const isAri = actorNik === '0242310006' || /ari\s+susanto/i.test(actorName);
      const isAbdulRohman = /abdul\s+rohman/i.test(actorName);

      if (roleKey === 'supervisor' && !isKamila && !isAhmadTajali) {
        return res.status(403).json({ ok: false, error: 'Anda tidak memiliki akses mengubah TTD Supervisor.' });
      }
      if (roleKey === 'superintendent' && !isAri && !isAhmadTajali) {
        return res.status(403).json({ ok: false, error: 'Anda tidak memiliki akses mengubah TTD Superintendent.' });
      }
      if (roleKey === 'site_manager' && !isAbdulRohman && !isAhmadTajali) {
        return res.status(403).json({ ok: false, error: 'Anda tidak memiliki akses mengubah TTD Site Manager.' });
      }

      const { signer_name, signature_data } = req.body || {};
      const defaultName =
        roleKey === 'supervisor'
          ? 'Kamila Adhiba'
          : roleKey === 'superintendent'
            ? 'Ari Susanto'
            : 'Abdul Rohman';
      const cleanName = String(signer_name || '').trim() || defaultName;
      const cleanSig = String(signature_data || '').trim();
      if (!cleanSig.startsWith('data:image/')) {
        return res.status(400).json({ ok: false, error: 'Gambar tanda tangan wajib diisi.' });
      }
      const updatedBy = req.user?.nama || req.user?.name || req.user?.nik || 'admin';
      const result = await query(
        `INSERT INTO spl_signer_profiles (role_key, signer_name, signature_data, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (role_key)
         DO UPDATE SET signer_name = EXCLUDED.signer_name, signature_data = EXCLUDED.signature_data,
                       updated_by = EXCLUDED.updated_by, updated_at = NOW()
         RETURNING role_key, signer_name, signature_data, updated_by, updated_at;`,
        [roleKey, cleanName, cleanSig, updatedBy]
      );
      return res.json({ ok: true, data: result.rows[0] });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan TTD pejabat.' });
    }
  });

  // Web approval / revision / rejection for Supervisor (Kamila Adhiba) & Superintendent (Ari Susanto)
  app.post('/api/spl/records/:id/review', async (req, res) => {
    try {
      await ensureSchema();
      const id = Number(req.params.id);
      const { action, reason } = req.body || {};

      const existingRes = await query('SELECT * FROM spl_records WHERE id = $1 LIMIT 1;', [id]);
      if (existingRes.rows.length === 0) {
        return res.status(404).json({ ok: false, error: 'Data SPL tidak ditemukan.' });
      }
      const rec = existingRes.rows[0];

      if (rec.status !== 'open' || !['supervisor', 'superintendent', 'site_manager'].includes(rec.current_stage)) {
        return res.status(400).json({ ok: false, error: 'SPL ini tidak berada pada tahap persetujuan Supervisor, Superintendent, atau Site Manager.' });
      }

      const actorName = String(req.user?.nama || req.user?.name || '').trim();
      const actorNik = String(req.user?.nik || '').trim();
      const isAhmadTajali = actorNik === '0262210037' || /ahmad\s+tajali/i.test(actorName);
      const isKamila = actorNik === '0262210036' || /kamila\s+adhiba/i.test(actorName);
      const isAri = actorNik === '0242310006' || /ari\s+susanto/i.test(actorName);
      const isAbdulRohman = /abdul\s+rohman/i.test(actorName);

      if (rec.current_stage === 'supervisor') {
        if (!isKamila && !isAhmadTajali) {
          return res.status(403).json({ ok: false, error: 'Hanya Kamila Adhiba atau Ahmad Tajali yang dapat menyetujui tahap Supervisor.' });
        }
      } else if (rec.current_stage === 'superintendent') {
        if (!isAri && !isAhmadTajali) {
          return res.status(403).json({ ok: false, error: 'Hanya Ari Susanto atau Ahmad Tajali yang dapat menyetujui tahap Superintendent.' });
        }
      } else if (rec.current_stage === 'site_manager') {
        if (!isAbdulRohman && !isAhmadTajali) {
          return res.status(403).json({ ok: false, error: 'Hanya Abdul Rohman atau Ahmad Tajali yang dapat menyetujui tahap Site Manager.' });
        }
      }

      const isSundayRec = Boolean(rec.is_holiday) || isSundayYmd(formatDateYmd(rec.spl_date));

      if (action === 'approve') {
        const profileRes = await query(
          'SELECT role_key, signer_name, signature_data FROM spl_signer_profiles WHERE role_key = $1 LIMIT 1;',
          [rec.current_stage]
        );
        const profile = profileRes.rows[0];
        if (!profile || !String(profile.signature_data || '').startsWith('data:image/')) {
          const defaultLabel =
            rec.current_stage === 'supervisor'
              ? 'Supervisor (Kamila Adhiba)'
              : rec.current_stage === 'superintendent'
                ? 'Superintendent (Ari Susanto)'
                : 'Site Manager (Abdul Rohman)';
          return res.status(400).json({
            ok: false,
            error: `TTD default ${defaultLabel} belum diinput di Pengaturan TTD.`
          });
        }

        if (rec.current_stage === 'supervisor') {
          const updated = await query(
            `UPDATE spl_records
             SET supervisor_signer_name = $1, supervisor_signature_data = $2, supervisor_signed_at = NOW(),
                 current_stage = 'superintendent', status = 'open', updated_at = NOW()
             WHERE id = $3 RETURNING *;`,
            [profile.signer_name, profile.signature_data, rec.id]
          );
          return res.json({ ok: true, data: sanitizePublicSplRecord(updated.rows[0]) });
        }

        if (rec.current_stage === 'superintendent') {
          const nextStage = isSundayRec ? 'site_manager' : 'completed';
          const nextStatus = isSundayRec ? 'open' : 'approved';
          const updated = await query(
            `UPDATE spl_records
             SET superintendent_signer_name = $1, superintendent_signature_data = $2, superintendent_signed_at = NOW(),
                 current_stage = $3, status = $4, updated_at = NOW()
             WHERE id = $5 RETURNING *;`,
            [profile.signer_name, profile.signature_data, nextStage, nextStatus, rec.id]
          );
          return res.json({ ok: true, data: sanitizePublicSplRecord(updated.rows[0]) });
        }

        const updated = await query(
          `UPDATE spl_records
           SET site_manager_signer_name = $1, site_manager_signature_data = $2, site_manager_signed_at = NOW(),
               current_stage = 'completed', status = 'approved', updated_at = NOW()
           WHERE id = $3 RETURNING *;`,
          [profile.signer_name, profile.signature_data, rec.id]
        );
        return res.json({ ok: true, data: sanitizePublicSplRecord(updated.rows[0]) });
      }

      if (action === 'revise' || action === 'reject') {
        const cleanReason = String(reason || '').trim();
        if (!cleanReason) {
          return res.status(400).json({
            ok: false,
            error: action === 'revise' ? 'Catatan revisi wajib diisi.' : 'Alasan penolakan wajib diisi.'
          });
        }
        const newStatus = action === 'revise' ? 'revision' : 'rejected';
        const fallbackReviewer =
          rec.current_stage === 'supervisor'
            ? 'Kamila Adhiba'
            : rec.current_stage === 'superintendent'
              ? 'Ari Susanto'
              : 'Abdul Rohman';
        const reviewerName = actorName || fallbackReviewer;
        const updated = await query(
          `UPDATE spl_records
           SET status = $1, current_stage = $1, rejection_reason = $2,
               rejected_by_stage = $3, rejected_by_name = $4, updated_at = NOW()
           WHERE id = $5 RETURNING *;`,
          [newStatus, cleanReason, rec.current_stage, reviewerName, rec.id]
        );
        return res.json({ ok: true, data: sanitizePublicSplRecord(updated.rows[0]) });
      }

      return res.status(400).json({ ok: false, error: 'Aksi tidak valid.' });
    } catch (err) {
      console.error('[SPL-Web-Review-Error]:', err.message);
      return res.status(500).json({ ok: false, error: 'Gagal memproses persetujuan SPL.' });
    }
  });

  app.get('/api/spl/drivers', async (req, res) => {
    try {
      await ensureSchema();
      const site = String(req.query.site || '').toUpperCase().trim();
      const params = [];
      let where = '';
      if (ALLOWED_SITES.has(site)) {
        params.push(site);
        where = `WHERE site = $1`;
      }
      const result = await query(
        `SELECT id, nik, name, department, position, site, is_active, created_at
         FROM spl_drivers
         ${where}
         ORDER BY is_active DESC, site ASC, name ASC;`,
        params
      );
      return res.json({ ok: true, data: result.rows });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal memuat daftar driver SPL.' });
    }
  });

  app.post('/api/spl/drivers', async (req, res) => {
    try {
      await ensureSchema();
      const { nik, name, department, position, site, is_active } = req.body || {};
      const cleanNik = String(nik || '').trim();
      const cleanName = String(name || '').trim();
      const cleanSite = String(site || '').toUpperCase().trim();
      const cleanDept = String(department || 'HCGA').trim() || 'HCGA';
      const cleanPos = String(position || 'Driver').trim() || 'Driver';

      if (!cleanNik || !cleanName) {
        return res.status(400).json({ ok: false, error: 'NIK dan Nama driver wajib diisi.' });
      }
      if (!ALLOWED_SITES.has(cleanSite)) {
        return res.status(400).json({ ok: false, error: 'Site hanya boleh IDMG atau LBCT.' });
      }

      const inserted = await query(
        `INSERT INTO spl_drivers (nik, name, department, position, site, is_active)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *;`,
        [cleanNik, cleanName, cleanDept, cleanPos, cleanSite, is_active !== false]
      );
      return res.json({ ok: true, data: inserted.rows[0] });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal menambahkan driver SPL.' });
    }
  });

  app.put('/api/spl/drivers/:id', async (req, res) => {
    try {
      await ensureSchema();
      const id = Number(req.params.id);
      const { nik, name, department, position, site, is_active } = req.body || {};
      const cleanNik = String(nik || '').trim();
      const cleanName = String(name || '').trim();
      const cleanSite = String(site || '').toUpperCase().trim();
      const cleanDept = String(department || 'HCGA').trim() || 'HCGA';
      const cleanPos = String(position || 'Driver').trim() || 'Driver';

      if (!id || !cleanNik || !cleanName || !ALLOWED_SITES.has(cleanSite)) {
        return res.status(400).json({ ok: false, error: 'Data driver tidak lengkap atau site tidak valid.' });
      }

      const updated = await query(
        `UPDATE spl_drivers
         SET nik = $1, name = $2, department = $3, position = $4, site = $5, is_active = $6, updated_at = NOW()
         WHERE id = $7 RETURNING *;`,
        [cleanNik, cleanName, cleanDept, cleanPos, cleanSite, is_active !== false, id]
      );
      if (updated.rows.length === 0) {
        return res.status(404).json({ ok: false, error: 'Driver tidak ditemukan.' });
      }
      return res.json({ ok: true, data: updated.rows[0] });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal memperbarui data driver.' });
    }
  });

  app.delete('/api/spl/drivers/:id', async (req, res) => {
    try {
      await ensureSchema();
      const id = Number(req.params.id);
      await query('DELETE FROM spl_drivers WHERE id = $1;', [id]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal menghapus driver.' });
    }
  });

  app.get('/api/spl/records', async (req, res) => {
    try {
      await ensureSchema();
      const site = String(req.query.site || 'LBCT').toUpperCase().trim();
      const startDate = String(req.query.start_date || '').slice(0, 10);
      const endDate = String(req.query.end_date || '').slice(0, 10);
      const year = Number(req.query.year);
      const month = Number(req.query.month);
      const includeSignatures = req.query.include_signatures === '1';

      const params = [];
      const clauses = [];

      if (ALLOWED_SITES.has(site)) {
        params.push(site);
        clauses.push(`site = $${params.length}`);
      }

      if (/^\d{4}-\d{2}-\d{2}$/.test(startDate) && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        params.push(startDate, endDate);
        clauses.push(`spl_date BETWEEN $${params.length - 1} AND $${params.length}`);
      } else {
        if (Number.isFinite(year) && year > 2000) {
          params.push(year);
          clauses.push(`EXTRACT(YEAR FROM spl_date) = $${params.length}`);
        }
        if (Number.isFinite(month) && month >= 1 && month <= 12) {
          params.push(month);
          clauses.push(`EXTRACT(MONTH FROM spl_date) = $${params.length}`);
        }
      }

      const sigCols = includeSignatures
        ? ', user_signature_data, supervisor_signature_data, superintendent_signature_data, site_manager_signature_data'
        : '';

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const result = await query(
        `SELECT id, approval_token, site, driver_id, nik, driver_name, department,
                TO_CHAR(spl_date, 'YYYY-MM-DD') AS spl_date,
                is_holiday, start_time, end_time, total_hours, description, requester_name,
                status, current_stage,
                user_signer_name, user_signed_at,
                supervisor_signer_name, supervisor_signed_at,
                superintendent_signer_name, superintendent_signed_at,
                site_manager_signer_name, site_manager_signed_at,
                rejection_reason, rejected_by_stage, rejected_by_name,
                created_at, updated_at${sigCols}
         FROM spl_records
         ${where}
         ORDER BY spl_date ASC, id ASC;`,
        params
      );
      return res.json({ ok: true, data: result.rows });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal memuat rekap SPL.' });
    }
  });

  app.delete('/api/spl/records/:id', async (req, res) => {
    try {
      await ensureSchema();
      const id = Number(req.params.id);
      await query('DELETE FROM spl_records WHERE id = $1;', [id]);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal menghapus data SPL.' });
    }
  });
}
