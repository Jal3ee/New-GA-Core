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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
    spl_date: row.spl_date ? String(row.spl_date).slice(0, 10) : '',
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
      if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
        return res.status(400).json({ ok: false, error: 'Jam mulai dan jam berakhir wajib diisi.' });
      }
      if (!requesterName) {
        return res.status(400).json({ ok: false, error: 'Nama user pemberi perintah wajib diisi.' });
      }

      const totalHours = calculateSplHours(startTime, endTime);
      const token = crypto.randomBytes(12).toString('hex');

      const inserted = await query(
        `INSERT INTO spl_records (
          approval_token, site, driver_id, nik, driver_name, department,
          spl_date, start_time, end_time, total_hours, description,
          requester_name, status, current_stage
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'open','user')
        RETURNING *;`,
        [
          token, site, driverId || null, nik, driverName, department,
          splDate, startTime, endTime, totalHours, description, requesterName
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

      if (rec.status !== 'open' || !['user', 'supervisor', 'superintendent'].includes(rec.current_stage)) {
        return res.status(400).json({ ok: false, error: 'SPL ini sudah selesai diproses atau tidak lagi berstatus Open.' });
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

        let updateSql = '';
        let params = [];
        if (rec.current_stage === 'user') {
          updateSql = `UPDATE spl_records
            SET user_signer_name = $1, user_signature_data = $2, user_signed_at = NOW(),
                current_stage = 'supervisor', status = 'open', updated_at = NOW()
            WHERE id = $3 RETURNING *;`;
          params = [cleanSigner, cleanSig, rec.id];
        } else if (rec.current_stage === 'supervisor') {
          updateSql = `UPDATE spl_records
            SET supervisor_signer_name = $1, supervisor_signature_data = $2, supervisor_signed_at = NOW(),
                current_stage = 'superintendent', status = 'open', updated_at = NOW()
            WHERE id = $3 RETURNING *;`;
          params = [cleanSigner, cleanSig, rec.id];
        } else {
          updateSql = `UPDATE spl_records
            SET superintendent_signer_name = $1, superintendent_signature_data = $2, superintendent_signed_at = NOW(),
                current_stage = 'completed', status = 'approved', updated_at = NOW()
            WHERE id = $3 RETURNING *;`;
          params = [cleanSigner, cleanSig, rec.id];
        }
        const updated = await query(updateSql, params);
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
               rejected_by_stage = $3, rejected_by_name = $4, updated_at = NOW()
           WHERE id = $5 RETURNING *;`,
          [newStatus, cleanReason, rec.current_stage, cleanSigner, rec.id]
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
      const year = Number(req.query.year);
      const month = Number(req.query.month); // 1-12

      const params = [];
      const clauses = [];

      if (ALLOWED_SITES.has(site)) {
        params.push(site);
        clauses.push(`site = $${params.length}`);
      }
      if (Number.isFinite(year) && year > 2000) {
        params.push(year);
        clauses.push(`EXTRACT(YEAR FROM spl_date) = $${params.length}`);
      }
      if (Number.isFinite(month) && month >= 1 && month <= 12) {
        params.push(month);
        clauses.push(`EXTRACT(MONTH FROM spl_date) = $${params.length}`);
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const result = await query(
        `SELECT id, approval_token, site, driver_id, nik, driver_name, department,
                TO_CHAR(spl_date, 'YYYY-MM-DD') AS spl_date,
                start_time, end_time, total_hours, description, requester_name,
                status, current_stage,
                user_signer_name, user_signed_at,
                supervisor_signer_name, supervisor_signed_at,
                superintendent_signer_name, superintendent_signed_at,
                rejection_reason, rejected_by_stage, rejected_by_name,
                created_at, updated_at
         FROM spl_records
         ${where}
         ORDER BY spl_date DESC, id DESC;`,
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
