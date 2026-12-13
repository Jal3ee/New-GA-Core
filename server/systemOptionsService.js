export const SYSTEM_OPTIONS_SCHEMA = `
CREATE TABLE IF NOT EXISTS system_options (
    id SERIAL PRIMARY KEY,
    group_key VARCHAR(60) NOT NULL,
    value VARCHAR(150) NOT NULL,
    label VARCHAR(150) NOT NULL,
    color VARCHAR(30),
    meta JSONB DEFAULT '{}'::jsonb,
    sort_order INT DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_system_options_group_val UNIQUE (group_key, value)
);

CREATE INDEX IF NOT EXISTS idx_system_options_group ON system_options(group_key, sort_order);
`;

const DEFAULT_SEEDS = [
  // Kategori Calendar of Event (masing-masing punya warna berbeda)
  { group_key: 'calendar_category', value: 'Meeting', label: 'Meeting', color: '#0F5C56', sort_order: 1 },
  { group_key: 'calendar_category', value: 'Maintenance', label: 'Maintenance', color: '#D97706', sort_order: 2 },
  { group_key: 'calendar_category', value: 'Audit', label: 'Audit', color: '#4F46E5', sort_order: 3 },
  { group_key: 'calendar_category', value: 'Visit', label: 'Kunjungan', color: '#0284C7', sort_order: 4 },
  { group_key: 'calendar_category', value: 'Other', label: 'Lain-lain', color: '#64748B', sort_order: 5 },
  { group_key: 'calendar_category', value: 'Birthday', label: 'Ulang Tahun', color: '#DB2777', sort_order: 6 },

  // Vendor Catering (otomatis muncul di modul Inspeksi Katering & Temuan Sidak)
  { group_key: 'catering_vendor', value: 'VEND-ABS', label: 'CV ABS', color: '#0F766E', meta: { vendor_category: 'catering', catering: 'Catering GAS', site: 'LBCT', kitchen_type: 'A1', pic_name: 'Pak Agus' }, sort_order: 1 },
  { group_key: 'catering_vendor', value: 'VEND-MOMS', label: 'CV Moms Ainun', color: '#0369A1', meta: { vendor_category: 'catering', catering: "Catering Mom's", site: 'IDMG', kitchen_type: 'A2', pic_name: 'Ibu Ainun' }, sort_order: 2 },
  { group_key: 'catering_vendor', value: 'VEND-SANDAGA', label: 'PT Sandaga Perkasa', color: '#B45309', meta: { vendor_category: 'catering', catering: 'Catering Sandaga', site: 'SPCT', kitchen_type: 'A3', pic_name: 'Pak Rudi' }, sort_order: 3 },
  { group_key: 'catering_vendor', value: 'VEND-MANGGALA', label: 'CV Manggala Raya', color: '#4338CA', meta: { vendor_category: 'catering', catering: 'Catering Manggala raya', site: 'LBCT', kitchen_type: 'A2', pic_name: 'Pak Hendra' }, sort_order: 4 },

  // Vendor Transport & Bus
  { group_key: 'transport_vendor', value: 'TDK', label: 'PT. TDK', color: '#4F46E5', meta: { vendor_category: 'transport', type: 'Bus Operasional' }, sort_order: 1 },
  { group_key: 'transport_vendor', value: 'AMP', label: 'PT. AMP', color: '#0D9488', meta: { vendor_category: 'transport', type: 'Bus Operasional' }, sort_order: 2 },

  // Vendor Umum / Kontraktor (Non-Catering)
  { group_key: 'general_vendor', value: 'VEND-GEN-01', label: 'PT Mitra Sarana Umum', color: '#64748B', meta: { vendor_category: 'general', site: 'LBCT', service: 'Maintenance & Sipil' }, sort_order: 1 },

  // Kategori Temuan & Sidak Katering
  { group_key: 'catering_incident_category', value: 'Higiene & Sanitasi', label: 'Higiene & Sanitasi', color: '#0284C7', sort_order: 1 },
  { group_key: 'catering_incident_category', value: 'Kualitas & Cita Rasa Makanan', label: 'Kualitas & Cita Rasa Makanan', color: '#D97706', sort_order: 2 },
  { group_key: 'catering_incident_category', value: 'Benda Asing (Food Hazard)', label: 'Benda Asing (Food Hazard)', color: '#DC2626', sort_order: 3 },
  { group_key: 'catering_incident_category', value: 'Ketepatan Waktu / Distribusi', label: 'Ketepatan Waktu / Distribusi', color: '#7C3AED', sort_order: 4 },
  { group_key: 'catering_incident_category', value: 'Kelengkapan Menu & Porsi', label: 'Kelengkapan Menu & Porsi', color: '#059669', sort_order: 5 },
  { group_key: 'catering_incident_category', value: 'Kepatuhan APD Petugas', label: 'Kepatuhan APD Petugas', color: '#EA580C', sort_order: 6 },
  { group_key: 'catering_incident_category', value: 'Kelayakan Sarana / Dapur', label: 'Kelayakan Sarana / Dapur', color: '#475569', sort_order: 7 },

  // Site Operasional
  { group_key: 'site_list', value: 'LBCT', label: 'LBCT', color: '#0F5C56', sort_order: 1 },
  { group_key: 'site_list', value: 'IDMG', label: 'IDMG', color: '#0284C7', sort_order: 2 },
  { group_key: 'site_list', value: 'SPCT', label: 'SPCT', color: '#7C3AED', sort_order: 3 },

  // Kategori Workspace & Jurnal
  { group_key: 'personal_category', value: 'Operasional GA', label: 'Operasional GA', color: '#0F5C56', sort_order: 1 },
  { group_key: 'personal_category', value: 'Mess & BHP', label: 'Mess & BHP', color: '#0284C7', sort_order: 2 },
  { group_key: 'personal_category', value: 'Bus & Transport', label: 'Bus & Transport', color: '#4F46E5', sort_order: 3 },
  { group_key: 'personal_category', value: 'Invoice & Finance', label: 'Invoice & Finance', color: '#059669', sort_order: 4 },
  { group_key: 'personal_category', value: 'Kontrak & Vendor', label: 'Kontrak & Vendor', color: '#D97706', sort_order: 5 },
  { group_key: 'personal_category', value: 'Katering & Food Index', label: 'Katering & Food Index', color: '#DB2777', sort_order: 6 },

  // Vendor Laundry
  { group_key: 'laundry_vendor', value: 'Berkah Laundry', label: 'Berkah Laundry', color: '#0284C7', sort_order: 1, meta: { vendor_category: 'laundry', site: 'LBCT' } },
  { group_key: 'laundry_vendor', value: 'Salsa Laundry', label: 'Salsa Laundry', color: '#0891B2', sort_order: 2, meta: { vendor_category: 'laundry', site: 'IDMG' } },

  // Vendor Gas & Galon
  { group_key: 'gas_gallon_vendor', value: 'Manggala Raya Gas & Galon', label: 'Manggala Raya Gas & Galon', color: '#EA580C', sort_order: 1, meta: { vendor_category: 'gas_galon', site: 'LBCT' } },
];

export function registerSystemOptions(app, { query, authenticateToken, requireRole }) {
  let initialized = null;

  async function ensureSeeded() {
    if (initialized) return initialized;
    initialized = (async () => {
      await query(SYSTEM_OPTIONS_SCHEMA);
      for (const item of DEFAULT_SEEDS) {
        await query(
          `INSERT INTO system_options (group_key, value, label, color, meta, sort_order, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, TRUE)
           ON CONFLICT (group_key, value) DO NOTHING;`,
          [
            item.group_key,
            item.value,
            item.label,
            item.color || '#0F5C56',
            JSON.stringify(item.meta || {}),
            item.sort_order || 0,
          ]
        );
      }
    })().catch((err) => {
      initialized = null;
      throw err;
    });
    return initialized;
  }

  app.get('/api/system-options', authenticateToken, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await ensureSeeded();
      const group = req.query.group ? String(req.query.group).trim() : null;
      const includeInactive = req.query.includeInactive === 'true';

      const result = await query(
        `SELECT * FROM system_options
         WHERE ($1::text IS NULL OR group_key = $1)
           AND ($2::boolean = TRUE OR is_active = TRUE)
         ORDER BY group_key ASC, sort_order ASC, id ASC;`,
        [group, includeInactive]
      );

      const grouped = {};
      for (const row of result.rows) {
        (grouped[row.group_key] ||= []).push(row);
      }

      return res.json({ ok: true, data: result.rows, grouped });
    } catch (err) {
      console.error('[SystemOptions GET]:', err.message);
      return res.status(500).json({ ok: false, error: 'Gagal memuat pengaturan pilihan sistem.' });
    }
  });

  app.post('/api/system-options', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
      await ensureSeeded();
      const { id, group_key, value, label, color, meta, sort_order, is_active } = req.body || {};
      if (!group_key || !label || !String(label).trim()) {
        return res.status(400).json({ ok: false, error: 'Grup dan Nama/Label pilihan wajib diisi.' });
      }
      const cleanGroup = String(group_key).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      const cleanLabel = String(label).trim();
      const cleanValue = value && String(value).trim() ? String(value).trim() : cleanLabel;
      const cleanColor = color && /^#[0-9a-fA-F]{3,8}$/.test(String(color).trim()) ? String(color).trim() : '#0F5C56';
      const cleanMeta = meta && typeof meta === 'object' ? meta : {};

      if (id) {
        const result = await query(
          `UPDATE system_options
           SET group_key = $1,
               value = $2,
               label = $3,
               color = $4,
               meta = $5,
               sort_order = COALESCE($6, sort_order),
               is_active = COALESCE($7, is_active),
               updated_at = NOW()
           WHERE id = $8
           RETURNING *;`,
          [
            cleanGroup,
            cleanValue,
            cleanLabel,
            cleanColor,
            JSON.stringify(cleanMeta),
            sort_order !== undefined ? Number(sort_order) : null,
            is_active !== undefined ? Boolean(is_active) : null,
            id,
          ]
        );
        return res.json({ ok: true, data: result.rows[0] });
      } else {
        const result = await query(
          `INSERT INTO system_options (group_key, value, label, color, meta, sort_order, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (group_key, value) DO UPDATE
           SET label = EXCLUDED.label,
               color = EXCLUDED.color,
               meta = EXCLUDED.meta,
               sort_order = EXCLUDED.sort_order,
               is_active = EXCLUDED.is_active,
               updated_at = NOW()
           RETURNING *;`,
          [
            cleanGroup,
            cleanValue,
            cleanLabel,
            cleanColor,
            JSON.stringify(cleanMeta),
            Number(sort_order) || 10,
            is_active !== false,
          ]
        );
        return res.json({ ok: true, data: result.rows[0] });
      }
    } catch (err) {
      console.error('[SystemOptions POST]:', err.message);
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan pilihan sistem: ' + err.message });
    }
  });

  app.delete('/api/system-options/:id', authenticateToken, requireRole('admin'), async (req, res) => {
    try {
      await ensureSeeded();
      await query('DELETE FROM system_options WHERE id = $1;', [req.params.id]);
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ ok: false, error: 'Gagal menghapus pilihan sistem.' });
    }
  });
}
