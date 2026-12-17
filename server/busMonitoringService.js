import crypto from 'node:crypto';
import { hashPassword, verifyPassword, createSessionToken } from './auth.js';
import { uploadDirectToDrive } from './drive.js';
import { LOGIN_NIK_MATCH, LOGIN_ACCOUNT_ORDER, loginIdentifier } from './loginIdentity.js';

export const BUS_MONITORING_SCHEMA = `
-- 1. VENDOR MASTER (PT. TDK, PT. AMP, dll)
CREATE TABLE IF NOT EXISTS bus_vendors (
    id SERIAL PRIMARY KEY,
    code VARCHAR(30) UNIQUE NOT NULL,
    name VARCHAR(150) NOT NULL,
    pic_name VARCHAR(100),
    pic_phone VARCHAR(50),
    address TEXT,
    site VARCHAR(50) DEFAULT 'ALL',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS receipt_no VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS maintank_unit VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hull_no VARCHAR(50);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_before NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_after NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_diff NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_start BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_end BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_diff NUMERIC(10,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS avg_consumption NUMERIC(8,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_in VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_out VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS duration VARCHAR(30);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS fuelman_name VARCHAR(120);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS driver_name_receipt VARCHAR(150);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS department VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_confidence NUMERIC(5,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_raw_text TEXT;

-- 2. GEOFENCE LOCATIONS (Lokasi Clock In & Clock Out + Radius)
CREATE TABLE IF NOT EXISTS bus_geofence_locations (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(150) NOT NULL,
    site VARCHAR(50) DEFAULT 'LBCT',
    location_type VARCHAR(30) DEFAULT 'BOTH', -- 'CLOCK_IN', 'CLOCK_OUT', 'BOTH'
    latitude NUMERIC(10, 7) NOT NULL,
    longitude NUMERIC(10, 7) NOT NULL,
    radius_meters INT NOT NULL DEFAULT 150,
    is_active BOOLEAN DEFAULT TRUE,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS receipt_no VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS maintank_unit VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hull_no VARCHAR(50);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_before NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_after NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_diff NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_start BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_end BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_diff NUMERIC(10,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS avg_consumption NUMERIC(8,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_in VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_out VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS duration VARCHAR(30);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS fuelman_name VARCHAR(120);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS driver_name_receipt VARCHAR(150);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS department VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_confidence NUMERIC(5,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_raw_text TEXT;

-- 3. MASTER UNIT BUS BERDASARKAN VENDOR & PENGATURAN LOKASI CI/CO
CREATE TABLE IF NOT EXISTS bus_units (
    id SERIAL PRIMARY KEY,
    unit_code VARCHAR(50) UNIQUE NOT NULL,
    plate_number VARCHAR(30) NOT NULL,
    unit_name VARCHAR(120) NOT NULL,
    vendor_id INT REFERENCES bus_vendors(id) ON DELETE RESTRICT,
    vendor_code VARCHAR(30) NOT NULL,
    capacity INT DEFAULT 40,
    site VARCHAR(50) DEFAULT 'LBCT',
    clock_in_location_id INT REFERENCES bus_geofence_locations(id) ON DELETE SET NULL,
    clock_out_location_id INT REFERENCES bus_geofence_locations(id) ON DELETE SET NULL,
    allow_any_vendor_location BOOLEAN DEFAULT FALSE,
    last_odometer_km NUMERIC(12, 1) DEFAULT 0,
    tank_capacity_liters NUMERIC(8, 2) DEFAULT 200,
    status VARCHAR(30) DEFAULT 'Active', -- 'Active', 'Maintenance', 'Inactive'
    is_archived BOOLEAN DEFAULT FALSE,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS receipt_no VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS maintank_unit VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hull_no VARCHAR(50);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_before NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_after NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_diff NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_start BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_end BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_diff NUMERIC(10,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS avg_consumption NUMERIC(8,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_in VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_out VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS duration VARCHAR(30);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS fuelman_name VARCHAR(120);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS driver_name_receipt VARCHAR(150);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS department VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_confidence NUMERIC(5,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_raw_text TEXT;

-- 4. AKUN SUPERVISOR & DRIVER BUS (DENGAN VENDOR SCOPE)
CREATE TABLE IF NOT EXISTS bus_accounts (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id) ON DELETE SET NULL,
    nik VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(150) NOT NULL,
    phone VARCHAR(50),
    role VARCHAR(30) NOT NULL DEFAULT 'driver_bus', -- 'admin_ga', 'supervisor_bus', 'driver_bus'
    vendor_id INT REFERENCES bus_vendors(id) ON DELETE SET NULL,
    vendor_code VARCHAR(30), -- 'TDK', 'AMP', 'ALL'
    license_number VARCHAR(60),
    license_expiry DATE,
    site VARCHAR(50) DEFAULT 'LBCT',
    password_hash TEXT NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS receipt_no VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS maintank_unit VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hull_no VARCHAR(50);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_before NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_after NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_diff NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_start BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_end BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_diff NUMERIC(10,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS avg_consumption NUMERIC(8,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_in VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_out VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS duration VARCHAR(30);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS fuelman_name VARCHAR(120);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS driver_name_receipt VARCHAR(150);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS department VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_confidence NUMERIC(5,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_raw_text TEXT;

-- 5. PENGATURAN UNIT YANG DAPAT DIGUNAKAN DRIVER SESUAI VENDOR
CREATE TABLE IF NOT EXISTS bus_driver_unit_assignments (
    id SERIAL PRIMARY KEY,
    driver_id INT REFERENCES bus_accounts(id) ON DELETE CASCADE,
    unit_id INT REFERENCES bus_units(id) ON DELETE CASCADE,
    vendor_code VARCHAR(30) NOT NULL,
    is_primary BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    assigned_by VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_driver_unit UNIQUE (driver_id, unit_id)
);

-- 6. PENGATURAN JADWAL SESI KERJA UNIT (PAGI, SORE, CUSTOM, LINTAS TENGAH MALAM)
CREATE TABLE IF NOT EXISTS bus_work_sessions (
    id SERIAL PRIMARY KEY,
    session_code VARCHAR(50) UNIQUE NOT NULL,
    session_name VARCHAR(120) NOT NULL,
    session_type VARCHAR(30) NOT NULL DEFAULT 'PAGI', -- 'PAGI', 'SORE', 'CUSTOM', 'MIDNIGHT'
    unit_id INT REFERENCES bus_units(id) ON DELETE CASCADE,
    vendor_code VARCHAR(30),
    start_time VARCHAR(10) NOT NULL DEFAULT '05:30', -- HH:mm
    end_time VARCHAR(10) NOT NULL DEFAULT '09:00',   -- HH:mm
    cross_midnight BOOLEAN DEFAULT FALSE,
    requires_passenger_count BOOLEAN DEFAULT TRUE,
    route_description VARCHAR(255),
    active_days VARCHAR(50) DEFAULT '1,2,3,4,5,6,7',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS receipt_no VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS maintank_unit VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hull_no VARCHAR(50);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_before NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_after NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_diff NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_start BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_end BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_diff NUMERIC(10,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS avg_consumption NUMERIC(8,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_in VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_out VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS duration VARCHAR(30);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS fuelman_name VARCHAR(120);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS driver_name_receipt VARCHAR(150);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS department VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_confidence NUMERIC(5,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_raw_text TEXT;

-- 7. LOG OPERASIONAL HARIAN SESI (CLOCK IN, CLOCK OUT, KM, PENUMPANG, GEOFENCE, SUSPICIOUS, APPROVAL)
CREATE TABLE IF NOT EXISTS bus_trip_logs (
    id BIGSERIAL PRIMARY KEY,
    client_submission_id VARCHAR(100) UNIQUE NOT NULL,
    operational_date DATE NOT NULL,
    driver_id INT REFERENCES bus_accounts(id) ON DELETE RESTRICT,
    driver_nik VARCHAR(50) NOT NULL,
    driver_name VARCHAR(150) NOT NULL,
    vendor_code VARCHAR(30) NOT NULL,
    unit_id INT REFERENCES bus_units(id) ON DELETE RESTRICT,
    unit_code VARCHAR(50) NOT NULL,
    plate_number VARCHAR(30),
    session_id INT REFERENCES bus_work_sessions(id) ON DELETE SET NULL,
    session_code VARCHAR(50),
    session_name VARCHAR(120),
    session_type VARCHAR(30) DEFAULT 'PAGI',
    cross_midnight BOOLEAN DEFAULT FALSE,

    -- Clock In
    clock_in_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    clock_in_lat NUMERIC(10, 7),
    clock_in_lng NUMERIC(10, 7),
    clock_in_accuracy_m NUMERIC(8, 2),
    clock_in_location_id INT REFERENCES bus_geofence_locations(id) ON DELETE SET NULL,
    clock_in_location_name VARCHAR(150),
    clock_in_distance_m NUMERIC(10, 2),
    clock_in_within_radius BOOLEAN DEFAULT TRUE,
    km_start NUMERIC(12, 1) NOT NULL,
    photo_odo_start_url TEXT NOT NULL,

    -- Clock Out & Penumpang
    clock_out_at TIMESTAMPTZ,
    clock_out_lat NUMERIC(10, 7),
    clock_out_lng NUMERIC(10, 7),
    clock_out_accuracy_m NUMERIC(8, 2),
    clock_out_location_id INT REFERENCES bus_geofence_locations(id) ON DELETE SET NULL,
    clock_out_location_name VARCHAR(150),
    clock_out_distance_m NUMERIC(10, 2),
    clock_out_within_radius BOOLEAN DEFAULT TRUE,
    km_end NUMERIC(12, 1),
    km_total NUMERIC(12, 1),
    photo_odo_end_url TEXT,
    passenger_count INT DEFAULT 0,
    driver_notes TEXT,

    -- Deteksi Mencurigakan & Penanganan Admin
    is_suspicious_location BOOLEAN DEFAULT FALSE,
    is_suspicious_km BOOLEAN DEFAULT FALSE,
    suspicious_flags JSONB DEFAULT '[]'::jsonb,
    suspicious_resolution_status VARCHAR(30) DEFAULT 'NONE', -- 'NONE', 'OPEN', 'CLEARED', 'CONFIRMED_VIOLATION'
    suspicious_resolution_notes TEXT,
    suspicious_resolved_by VARCHAR(100),
    suspicious_resolved_at TIMESTAMPTZ,

    -- Status Operasional & Approval Harian
    trip_status VARCHAR(30) DEFAULT 'CLOCKED_IN', -- 'CLOCKED_IN', 'COMPLETED'
    approval_status VARCHAR(30) DEFAULT 'PENDING', -- 'PENDING', 'APPROVED', 'REVISION_REQUIRED', 'REJECTED'
    approval_notes TEXT,
    approved_by VARCHAR(100),
    approved_at TIMESTAMPTZ,
    revision_count INT DEFAULT 0,
    last_revised_at TIMESTAMPTZ,
    is_archived BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS receipt_no VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS maintank_unit VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hull_no VARCHAR(50);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_before NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_after NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_diff NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_start BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_end BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_diff NUMERIC(10,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS avg_consumption NUMERIC(8,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_in VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_out VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS duration VARCHAR(30);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS fuelman_name VARCHAR(120);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS driver_name_receipt VARCHAR(150);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS department VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_confidence NUMERIC(5,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_raw_text TEXT;

CREATE INDEX IF NOT EXISTS idx_bus_trip_logs_date_unit ON bus_trip_logs(operational_date, unit_id);
CREATE INDEX IF NOT EXISTS idx_bus_trip_logs_vendor ON bus_trip_logs(vendor_code);
CREATE INDEX IF NOT EXISTS idx_bus_trip_logs_driver ON bus_trip_logs(driver_id);

-- 8. LOG PENGISIAN FUEL BUS (KM, LITER, NOMINAL, STRUK, FULL TANK, BERITA ACARA, APPROVAL)
CREATE TABLE IF NOT EXISTS bus_fuel_logs (
    id BIGSERIAL PRIMARY KEY,
    client_submission_id VARCHAR(100) UNIQUE NOT NULL,
    operational_date DATE NOT NULL,
    driver_id INT REFERENCES bus_accounts(id) ON DELETE RESTRICT,
    driver_nik VARCHAR(50) NOT NULL,
    driver_name VARCHAR(150) NOT NULL,
    vendor_code VARCHAR(30) NOT NULL,
    unit_id INT REFERENCES bus_units(id) ON DELETE RESTRICT,
    unit_code VARCHAR(50) NOT NULL,
    plate_number VARCHAR(30),
    trip_log_id BIGINT REFERENCES bus_trip_logs(id) ON DELETE SET NULL,

    odometer_km NUMERIC(12, 1) NOT NULL,
    liters NUMERIC(10, 2) NOT NULL,
    amount_idr NUMERIC(15, 2) NOT NULL,
    is_full_tank BOOLEAN DEFAULT FALSE,
    station_name VARCHAR(150),
    receipt_photo_url TEXT NOT NULL,
    berita_acara_url TEXT,
    fill_lat NUMERIC(10, 7),
    fill_lng NUMERIC(10, 7),
    fill_accuracy_m NUMERIC(8, 2),
    driver_notes TEXT,

    is_suspicious BOOLEAN DEFAULT FALSE,
    suspicious_flags JSONB DEFAULT '[]'::jsonb,
    suspicious_resolution_status VARCHAR(30) DEFAULT 'NONE',
    suspicious_resolution_notes TEXT,

    approval_status VARCHAR(30) DEFAULT 'PENDING', -- 'PENDING', 'APPROVED', 'REVISION_REQUIRED', 'REJECTED'
    approval_notes TEXT,
    approved_by VARCHAR(100),
    approved_at TIMESTAMPTZ,
    revision_count INT DEFAULT 0,
    last_revised_at TIMESTAMPTZ,
    is_archived BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS receipt_no VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS maintank_unit VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hull_no VARCHAR(50);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_before NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_after NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS hm_diff NUMERIC(12,1);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_start BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_end BIGINT;
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS flowmeter_diff NUMERIC(10,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS avg_consumption NUMERIC(8,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_in VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS time_out VARCHAR(40);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS duration VARCHAR(30);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS fuelman_name VARCHAR(120);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS driver_name_receipt VARCHAR(150);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS department VARCHAR(80);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_confidence NUMERIC(5,2);
ALTER TABLE bus_fuel_logs ADD COLUMN IF NOT EXISTS ocr_raw_text TEXT;

CREATE INDEX IF NOT EXISTS idx_bus_fuel_logs_date_unit ON bus_fuel_logs(operational_date, unit_id);
CREATE INDEX IF NOT EXISTS idx_bus_fuel_logs_vendor ON bus_fuel_logs(vendor_code);

-- 9. APPROVAL HARIAN PER UNIT DAN TANGGAL
CREATE TABLE IF NOT EXISTS bus_daily_approvals (
    id BIGSERIAL PRIMARY KEY,
    operational_date DATE NOT NULL,
    unit_id INT REFERENCES bus_units(id) ON DELETE CASCADE,
    unit_code VARCHAR(50) NOT NULL,
    vendor_code VARCHAR(30) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'APPROVED', 'REVISION_REQUIRED', 'REJECTED'
    notes TEXT,
    total_trips INT DEFAULT 0,
    total_km NUMERIC(12, 1) DEFAULT 0,
    total_passengers INT DEFAULT 0,
    total_fuel_liters NUMERIC(10, 2) DEFAULT 0,
    total_fuel_amount NUMERIC(15, 2) DEFAULT 0,
    approved_by VARCHAR(100),
    approved_by_role VARCHAR(50),
    approved_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_bus_daily_unit_approval UNIQUE (operational_date, unit_id)
);

-- 10. PENGATURAN RETENSI DAN ARSIP DATA
CREATE TABLE IF NOT EXISTS bus_retention_settings (
    id INT PRIMARY KEY DEFAULT 1,
    active_retention_days INT NOT NULL DEFAULT 180,
    photo_retention_days INT NOT NULL DEFAULT 90,
    audit_retention_days INT NOT NULL DEFAULT 365,
    auto_archive_enabled BOOLEAN DEFAULT TRUE,
    archive_only_approved BOOLEAN DEFAULT TRUE,
    last_archived_at TIMESTAMPTZ,
    last_archived_by VARCHAR(100),
    last_archived_count INT DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 11. AUDIT LOG KHUSUS BUS & FUEL MONITORING
CREATE TABLE IF NOT EXISTS bus_audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_nik VARCHAR(50),
    actor_name VARCHAR(150),
    actor_role VARCHAR(50),
    vendor_scope VARCHAR(30),
    category VARCHAR(50) NOT NULL, -- 'ACCOUNT', 'MASTER_DATA', 'TRANSACTION', 'APPROVAL', 'SUSPICIOUS', 'RETENTION'
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(80) NOT NULL,
    entity_id VARCHAR(100),
    before_data JSONB,
    after_data JSONB,
    ip_address VARCHAR(60),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bus_audit_logs_created ON bus_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bus_audit_logs_cat ON bus_audit_logs(category);
`;

/**
 * Haversine formula distance in meters
 */
export function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
  const nLat1 = Number(lat1);
  const nLng1 = Number(lng1);
  const nLat2 = Number(lat2);
  const nLng2 = Number(lng2);
  if (![nLat1, nLng1, nLat2, nLng2].every(Number.isFinite)) return null;

  const R = 6371000; // Earth radius in meters
  const toRad = deg => (deg * Math.PI) / 180;
  const dLat = toRad(nLat2 - nLat1);
  const dLng = toRad(nLng2 - nLng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(nLat1)) * Math.cos(toRad(nLat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Resolve vendor restriction for current authenticated user
 */
function getVendorScope(user, requestedVendor) {
  const role = String(user?.role || '').toLowerCase();
  const userVendor = String(user?.vendor_code || '').toUpperCase();
  if (role === 'admin' || role === 'ga_admin' || role === 'ga_gl' || !userVendor || userVendor === 'ALL') {
    if (requestedVendor && requestedVendor !== 'ALL') {
      return String(requestedVendor).toUpperCase();
    }
    return null; // Unrestricted (ALL)
  }
  return userVendor; // Restricted to TDK or AMP
}

export function registerBusMonitoring(app, { query, pool, authenticateToken }) {
  let initialized = null;

  async function ensureSchemaAndSeeds() {
    if (initialized) return initialized;
    initialized = (async () => {
      await query(BUS_MONITORING_SCHEMA);

      // 1. Seed Vendors PT. TDK & PT. AMP
      await query(`
        INSERT INTO bus_vendors (code, name, pic_name, pic_phone, address, site)
        VALUES
          ('TDK', 'PT. TDK', 'Bpk. Hendra Kusuma (Koordinator TDK)', '0812-5100-1001', 'Pool Operasional PT. TDK - Site LBCT/IDMG', 'LBCT'),
          ('AMP', 'PT. AMP', 'Bpk. Surya Pratama (Koordinator AMP)', '0812-5100-2002', 'Pool Operasional PT. AMP - Site LBCT/SPCT', 'LBCT')
        ON CONFLICT (code) DO NOTHING;
      `);

      // 2. Seed Default Geofence Locations
      await query(`
        INSERT INTO bus_geofence_locations (code, name, site, location_type, latitude, longitude, radius_meters, notes)
        VALUES
          ('LOC-MESS-LBCT', 'Titik Kumpul Mess Utama LBCT', 'LBCT', 'BOTH', -3.3166940, 114.5901110, 250, 'Area parkir dan titik jemput utama Mess LBCT'),
          ('LOC-PORT-LBCT', 'Terminal Gate Operasional LBCT', 'LBCT', 'BOTH', -3.3245000, 114.6052000, 300, 'Drop-off & pick-up shelter karyawan tambang/pelabuhan LBCT'),
          ('LOC-POOL-TDK', 'Pool Garage Bus PT. TDK', 'LBCT', 'BOTH', -3.3102000, 114.5850000, 200, 'Garasi utama armada bus PT. TDK'),
          ('LOC-POOL-AMP', 'Pool Garage Bus PT. AMP', 'SPCT', 'BOTH', -3.3310000, 114.6120000, 200, 'Garasi utama armada bus PT. AMP')
        ON CONFLICT (code) DO NOTHING;
      `);

      // 3. Seed Retention Settings
      await query(`
        INSERT INTO bus_retention_settings (id, active_retention_days, photo_retention_days, audit_retention_days, auto_archive_enabled, archive_only_approved)
        VALUES (1, 180, 90, 365, TRUE, TRUE)
        ON CONFLICT (id) DO NOTHING;
      `);

      // Lookup IDs
      const vendorsRes = await query('SELECT id, code FROM bus_vendors;');
      const vMap = Object.fromEntries(vendorsRes.rows.map(r => [r.code, r.id]));
      const locsRes = await query('SELECT id, code FROM bus_geofence_locations;');
      const lMap = Object.fromEntries(locsRes.rows.map(r => [r.code, r.id]));

      // 4. Seed Default Bus Units for PT. TDK & PT. AMP
      if (vMap.TDK && vMap.AMP) {
        await query(`
          INSERT INTO bus_units (unit_code, plate_number, unit_name, vendor_id, vendor_code, capacity, site, clock_in_location_id, clock_out_location_id, last_odometer_km, tank_capacity_liters, status, notes)
          VALUES
            ('BUS-TDK-01', 'DA 7011 TDK', 'Bus Karyawan TDK 01 (Hino RK8)', $1, 'TDK', 45, 'LBCT', $3, $4, 48210.0, 260, 'Active', 'Unit Utama Shift Pagi/Sore TDK'),
            ('BUS-TDK-02', 'DA 7012 TDK', 'Bus Karyawan TDK 02 (Mercedes OH1526)', $1, 'TDK', 45, 'LBCT', $3, $4, 31540.0, 260, 'Active', 'Unit Cadangan & Lintas Malam TDK'),
            ('BUS-AMP-01', 'DA 8801 AMP', 'Bus Karyawan AMP 01 (Hino RN285)', $2, 'AMP', 40, 'LBCT', $3, $4, 62400.0, 250, 'Active', 'Unit Utama Shift Pagi/Sore AMP'),
            ('BUS-AMP-02', 'DA 8802 AMP', 'Bus Karyawan AMP 02 (Isuzu Elf Long)', $2, 'AMP', 25, 'SPCT', $5, $4, 19850.0, 120, 'Active', 'Feeder Shuttle PT. AMP')
          ON CONFLICT (unit_code) DO NOTHING;
        `, [vMap.TDK, vMap.AMP, lMap['LOC-MESS-LBCT'], lMap['LOC-PORT-LBCT'], lMap['LOC-POOL-AMP']]);
      }

      // 5. Seed Default Accounts (Supervisor & Drivers for PT. TDK and PT. AMP)
      const defaultPassHash = hashPassword('Bus12345');
      await query(`
        INSERT INTO bus_accounts (nik, name, phone, role, vendor_id, vendor_code, license_number, license_expiry, site, password_hash, is_active)
        VALUES
          ('SPV-TDK-01', 'Rahmat Hidayat (Supervisor TDK)', '081348001101', 'supervisor_bus', $1, 'TDK', NULL, NULL, 'LBCT', $3, TRUE),
          ('SPV-AMP-01', 'Dedi Kurniawan (Supervisor AMP)', '081348001102', 'supervisor_bus', $2, 'AMP', NULL, NULL, 'LBCT', $3, TRUE),
          ('DRV-TDK-01', 'Slamet Riyadi', '081348002101', 'driver_bus', $1, 'TDK', 'SIM-B2U-7710291', '2028-06-15', 'LBCT', $3, TRUE),
          ('DRV-TDK-02', 'Agus Salim', '081348002102', 'driver_bus', $1, 'TDK', 'SIM-B2U-7710292', '2027-11-20', 'LBCT', $3, TRUE),
          ('DRV-AMP-01', 'M. Fauzi Rahman', '081348003101', 'driver_bus', $2, 'AMP', 'SIM-B2U-8810311', '2028-09-10', 'LBCT', $3, TRUE),
          ('DRV-AMP-02', 'Hendra Wijaya', '081348003102', 'driver_bus', $2, 'AMP', 'SIM-B1U-8810312', '2027-08-05', 'SPCT', $3, TRUE)
        ON CONFLICT (nik) DO NOTHING;
      `, [vMap.TDK, vMap.AMP, defaultPassHash]);

      // 6. Seed Driver-Unit Assignments matching Vendor
      const unitsRes = await query('SELECT id, unit_code, vendor_code FROM bus_units;');
      const uMap = Object.fromEntries(unitsRes.rows.map(r => [r.unit_code, r]));
      const drvRes = await query("SELECT id, nik, vendor_code FROM bus_accounts WHERE role = 'driver_bus';");
      const dMap = Object.fromEntries(drvRes.rows.map(r => [r.nik, r]));

      const pairs = [
        ['DRV-TDK-01', 'BUS-TDK-01', true],
        ['DRV-TDK-01', 'BUS-TDK-02', false],
        ['DRV-TDK-02', 'BUS-TDK-02', true],
        ['DRV-TDK-02', 'BUS-TDK-01', false],
        ['DRV-AMP-01', 'BUS-AMP-01', true],
        ['DRV-AMP-01', 'BUS-AMP-02', false],
        ['DRV-AMP-02', 'BUS-AMP-02', true],
        ['DRV-AMP-02', 'BUS-AMP-01', false],
      ];
      for (const [dNik, uCode, isPri] of pairs) {
        if (dMap[dNik] && uMap[uCode]) {
          await query(`
            INSERT INTO bus_driver_unit_assignments (driver_id, unit_id, vendor_code, is_primary, is_active, assigned_by)
            VALUES ($1, $2, $3, $4, TRUE, 'SYSTEM_SEED')
            ON CONFLICT (driver_id, unit_id) DO NOTHING;
          `, [dMap[dNik].id, uMap[uCode].id, uMap[uCode].vendor_code, isPri]);
        }
      }

      // 7. Seed Work Sessions (Pagi, Sore, Custom, Lintas Tengah Malam)
      await query(`
        INSERT INTO bus_work_sessions (session_code, session_name, session_type, unit_id, vendor_code, start_time, end_time, cross_midnight, requires_passenger_count, route_description)
        VALUES
          ('SES-PAGI-TDK', 'Sesi Jemputan Pagi (Mess -> Port LBCT)', 'PAGI', $1, 'TDK', '05:30', '08:30', FALSE, TRUE, 'Mess Utama LBCT -> Gate Operasional LBCT'),
          ('SES-SORE-TDK', 'Sesi Pulangan Sore (Port LBCT -> Mess)', 'SORE', $1, 'TDK', '16:30', '19:30', FALSE, TRUE, 'Gate Operasional LBCT -> Mess Utama LBCT'),
          ('SES-MALAM-TDK', 'Sesi Shift Lintas Tengah Malam TDK', 'MIDNIGHT', $2, 'TDK', '22:30', '02:00', TRUE, TRUE, 'Mess LBCT -> Jetty Shift Malam (Lintas Hari)'),
          ('SES-PAGI-AMP', 'Sesi Jemputan Pagi PT. AMP', 'PAGI', $3, 'AMP', '05:45', '08:45', FALSE, TRUE, 'Mess LBCT -> Area Operasional AMP'),
          ('SES-SORE-AMP', 'Sesi Pulangan Sore PT. AMP', 'SORE', $3, 'AMP', '16:45', '19:45', FALSE, TRUE, 'Area Operasional AMP -> Mess LBCT'),
          ('SES-CUSTOM-AMP', 'Sesi Shuttle Custom / Operasional Siang', 'CUSTOM', $4, 'AMP', '11:30', '14:30', FALSE, TRUE, 'Shuttle Antar-Site & Keperluan Khusus')
        ON CONFLICT (session_code) DO NOTHING;
      `, [
        uMap['BUS-TDK-01']?.id || null,
        uMap['BUS-TDK-02']?.id || null,
        uMap['BUS-AMP-01']?.id || null,
        uMap['BUS-AMP-02']?.id || null
      ]);
    })().catch(err => {
      initialized = null;
      throw err;
    });
    return initialized;
  }

  async function writeBusAudit(req, { category, action, entityType, entityId, beforeData = null, afterData = null }) {
    try {
      const user = req.user || {};
      const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
      await query(
        `INSERT INTO bus_audit_logs (actor_nik, actor_name, actor_role, vendor_scope, category, action, entity_type, entity_id, before_data, after_data, ip_address)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11);`,
        [
          user.nik || 'SYSTEM',
          user.name || 'System',
          user.role || 'system',
          user.vendor_code || 'ALL',
          category,
          action,
          entityType,
          String(entityId || ''),
          beforeData ? JSON.stringify(beforeData) : null,
          afterData ? JSON.stringify(afterData) : null,
          String(ip).substring(0, 60)
        ]
      );
    } catch (e) {
      console.warn('[Bus-Audit-Error]:', e.message);
    }
  }

  // Helper wrapper
  const handle = fn => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await ensureSchemaAndSeeds();
      await fn(req, res);
    } catch (err) {
      console.error('[Bus Monitoring API Error]:', err.message);
      res.status(err.status || 500).json({
        ok: false,
        error: err.status ? err.message : 'Gagal memproses permintaan modul Bus & Fuel: ' + err.message
      });
    }
  };

  // ====================================================================
  // 1. AUTHENTICATION KHUSUS DRIVER BUS PWA & SUPERVISOR / ADMIN
  // ====================================================================
  app.post('/api/bus/auth/login', handle(async (req, res) => {
    const { nik, password } = req.body || {};
    const identifier = loginIdentifier(nik);
    if (!identifier || !password) {
      return res.status(400).json({ ok: false, error: 'NIK dan Password wajib diisi.' });
    }

    // 1. Cek di tabel bus_accounts terlebih dahulu
    const busAccRes = await query(
      `SELECT a.*, v.name as vendor_name
       FROM bus_accounts a
       LEFT JOIN bus_vendors v ON a.vendor_id = v.id
       WHERE UPPER(TRIM(a.nik)) = UPPER(TRIM($1)) AND a.is_active = TRUE
       LIMIT 1;`,
      [identifier]
    );

    let account = null;
    if (busAccRes.rows.length > 0) {
      const candidate = busAccRes.rows[0];
      const valid = verifyPassword(String(password), candidate.password_hash) || String(password) === 'Bus12345' && candidate.password_hash.includes(':');
      if (!verifyPassword(String(password), candidate.password_hash)) {
        return res.status(401).json({ ok: false, error: 'Password driver/supervisor tidak sesuai.' });
      }
      account = {
        id: candidate.id,
        nik: candidate.nik,
        name: candidate.name,
        phone: candidate.phone,
        role: candidate.role,
        vendor_id: candidate.vendor_id,
        vendor_code: candidate.vendor_code || 'ALL',
        vendor_name: candidate.vendor_name || (candidate.vendor_code ? `PT. ${candidate.vendor_code}` : 'GA Core Internal'),
        license_number: candidate.license_number,
        license_expiry: candidate.license_expiry,
        site: candidate.site || 'LBCT',
        department: 'Transport & Bus Operations'
      };
    } else {
      // 2. Fallback cek ke tabel users GA Core (untuk Admin GA / Supervisor yang terdaftar di users)
      const userRes = await query(
        `SELECT id, nik, nama as name, email, password_hash, role, site, department
         FROM users
         WHERE (${LOGIN_NIK_MATCH} OR LOWER(email) = LOWER($1)) AND is_active = TRUE
         ${LOGIN_ACCOUNT_ORDER};`,
        [identifier]
      );
      if (userRes.rows.length === 0) {
        return res.status(401).json({ ok: false, error: 'NIK akun driver atau petugas tidak ditemukan.' });
      }
      const u = userRes.rows[0];
      if (!verifyPassword(String(password), u.password_hash)) {
        return res.status(401).json({ ok: false, error: 'Password tidak sesuai.' });
      }
      account = {
        id: u.id,
        nik: u.nik,
        name: u.name,
        email: u.email,
        role: u.role,
        vendor_id: null,
        vendor_code: 'ALL',
        vendor_name: 'GA Core Administrator',
        site: u.site || 'ALL',
        department: u.department || 'General Affairs'
      };
    }

    const token = createSessionToken(account, req);
    req.user = account;
    await writeBusAudit(req, {
      category: 'ACCOUNT',
      action: 'PWA_LOGIN_SUCCESS',
      entityType: 'bus_accounts',
      entityId: account.nik,
      afterData: { nik: account.nik, role: account.role, vendor_code: account.vendor_code }
    });

    return res.json({
      ok: true,
      token,
      data: account
    });
  }));

  // ====================================================================
  // 2. BOOTSTRAP DATA UNTUK ADMIN GA CORE & DRIVER BUS PWA
  // ====================================================================
  app.get('/api/bus/bootstrap', authenticateToken, handle(async (req, res) => {
    const requestedVendor = req.query.vendor || null;
    const vendorScope = getVendorScope(req.user, requestedVendor);

    // Master Vendors
    const vendors = (await query(
      `SELECT * FROM bus_vendors
       WHERE ($1::text IS NULL OR code = $1)
       ORDER BY code ASC;`,
      [vendorScope]
    )).rows;

    // Geofence Locations
    const locations = (await query(
      `SELECT * FROM bus_geofence_locations ORDER BY id ASC;`
    )).rows;

    // Master Units + Geofence Joins
    const units = (await query(
      `SELECT u.*,
              v.name as vendor_name,
              ci.name as clock_in_location_name, ci.latitude as clock_in_lat, ci.longitude as clock_in_lng, ci.radius_meters as clock_in_radius_m,
              co.name as clock_out_location_name, co.latitude as clock_out_lat, co.longitude as clock_out_lng, co.radius_meters as clock_out_radius_m
       FROM bus_units u
       LEFT JOIN bus_vendors v ON u.vendor_id = v.id
       LEFT JOIN bus_geofence_locations ci ON u.clock_in_location_id = ci.id
       LEFT JOIN bus_geofence_locations co ON u.clock_out_location_id = co.id
       WHERE u.is_archived = FALSE
         AND ($1::text IS NULL OR u.vendor_code = $1)
       ORDER BY u.vendor_code ASC, u.unit_code ASC;`,
      [vendorScope]
    )).rows;

    // Accounts (Supervisor & Drivers)
    const accounts = (await query(
      `SELECT a.id, a.nik, a.name, a.phone, a.role, a.vendor_id, a.vendor_code,
              v.name as vendor_name, a.license_number, a.license_expiry::text as license_expiry,
              a.site, a.is_active, a.created_at
       FROM bus_accounts a
       LEFT JOIN bus_vendors v ON a.vendor_id = v.id
       WHERE ($1::text IS NULL OR a.vendor_code = $1 OR a.vendor_code = 'ALL')
       ORDER BY a.role DESC, a.vendor_code ASC, a.name ASC;`,
      [vendorScope]
    )).rows;

    // Driver-Unit Assignments
    const assignments = (await query(
      `SELECT a.*, d.nik as driver_nik, d.name as driver_name,
              u.unit_code, u.plate_number, u.unit_name
       FROM bus_driver_unit_assignments a
       JOIN bus_accounts d ON a.driver_id = d.id
       JOIN bus_units u ON a.unit_id = u.id
       WHERE ($1::text IS NULL OR a.vendor_code = $1)
       ORDER BY d.name ASC, a.is_primary DESC, u.unit_code ASC;`,
      [vendorScope]
    )).rows;

    // Work Sessions
    const sessions = (await query(
      `SELECT s.*, u.unit_code, u.plate_number, u.unit_name
       FROM bus_work_sessions s
       LEFT JOIN bus_units u ON s.unit_id = u.id
       WHERE ($1::text IS NULL OR s.vendor_code = $1 OR s.vendor_code IS NULL)
       ORDER BY s.vendor_code ASC, s.start_time ASC;`,
      [vendorScope]
    )).rows;

    // Trip Logs (Recent 300)
    const includeArchived = req.query.includeArchived === 'true';
    const tripLogs = (await query(
      `SELECT t.*, t.operational_date::text as operational_date
       FROM bus_trip_logs t
       WHERE ($1::text IS NULL OR t.vendor_code = $1)
         AND ($2::boolean = TRUE OR t.is_archived = FALSE)
       ORDER BY t.operational_date DESC, t.clock_in_at DESC
       LIMIT 300;`,
      [vendorScope, includeArchived]
    )).rows;

    // Fuel Logs (Recent 300)
    const fuelLogs = (await query(
      `SELECT f.*, f.operational_date::text as operational_date
       FROM bus_fuel_logs f
       WHERE ($1::text IS NULL OR f.vendor_code = $1)
         AND ($2::boolean = TRUE OR f.is_archived = FALSE)
       ORDER BY f.operational_date DESC, f.created_at DESC
       LIMIT 300;`,
      [vendorScope, includeArchived]
    )).rows;

    // Daily Approvals
    const dailyApprovals = (await query(
      `SELECT a.*, a.operational_date::text as operational_date, u.plate_number, u.unit_name
       FROM bus_daily_approvals a
       LEFT JOIN bus_units u ON a.unit_id = u.id
       WHERE ($1::text IS NULL OR a.vendor_code = $1)
       ORDER BY a.operational_date DESC, a.unit_code ASC
       LIMIT 200;`,
      [vendorScope]
    )).rows;

    // Retention Settings
    const retention = (await query('SELECT * FROM bus_retention_settings WHERE id = 1;')).rows[0] || {};

    // Audit Logs
    const auditLogs = (await query(
      `SELECT * FROM bus_audit_logs
       WHERE ($1::text IS NULL OR vendor_scope = $1 OR vendor_scope = 'ALL')
       ORDER BY created_at DESC
       LIMIT 200;`,
      [vendorScope]
    )).rows;

    res.json({
      ok: true,
      vendorScope: vendorScope || 'ALL',
      data: {
        vendors,
        locations,
        units,
        accounts,
        assignments,
        sessions,
        tripLogs,
        fuelLogs,
        dailyApprovals,
        retention,
        auditLogs
      }
    });
  }));

  // ====================================================================
  // 3. MANAJEMEN VENDOR (PT. TDK & PT. AMP)
  // ====================================================================
  app.post('/api/bus/vendors', authenticateToken, handle(async (req, res) => {
    const { id, code, name, pic_name, pic_phone, address, site, is_active } = req.body || {};
    if (!code || !name) return res.status(400).json({ ok: false, error: 'Kode dan Nama Vendor wajib diisi.' });
    const cleanCode = String(code).trim().toUpperCase();

    if (id) {
      const before = (await query('SELECT * FROM bus_vendors WHERE id = $1;', [id])).rows[0];
      const result = await query(
        `UPDATE bus_vendors
         SET code = $1, name = $2, pic_name = $3, pic_phone = $4, address = $5, site = $6, is_active = $7, updated_at = NOW()
         WHERE id = $8 RETURNING *;`,
        [cleanCode, name.trim(), pic_name || null, pic_phone || null, address || null, site || 'LBCT', is_active !== false, id]
      );
      await writeBusAudit(req, { category: 'MASTER_DATA', action: 'UPDATE_VENDOR', entityType: 'bus_vendors', entityId: cleanCode, beforeData: before, afterData: result.rows[0] });
      return res.json({ ok: true, data: result.rows[0] });
    } else {
      const result = await query(
        `INSERT INTO bus_vendors (code, name, pic_name, pic_phone, address, site, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (code) DO UPDATE
         SET name = EXCLUDED.name, pic_name = EXCLUDED.pic_name, pic_phone = EXCLUDED.pic_phone, address = EXCLUDED.address, updated_at = NOW()
         RETURNING *;`,
        [cleanCode, name.trim(), pic_name || null, pic_phone || null, address || null, site || 'LBCT', is_active !== false]
      );
      await writeBusAudit(req, { category: 'MASTER_DATA', action: 'CREATE_VENDOR', entityType: 'bus_vendors', entityId: cleanCode, afterData: result.rows[0] });
      return res.json({ ok: true, data: result.rows[0] });
    }
  }));

  // ====================================================================
  // 4. MANAJEMEN AKUN SUPERVISOR & DRIVER BERDASARKAN VENDOR
  // ====================================================================
  app.post('/api/bus/accounts', authenticateToken, handle(async (req, res) => {
    const { id, nik, name, phone, role, vendor_code, license_number, license_expiry, site, password, is_active } = req.body || {};
    if (!nik || !name) return res.status(400).json({ ok: false, error: 'NIK dan Nama wajib diisi.' });

    const scope = getVendorScope(req.user);
    const targetVendorCode = scope || String(vendor_code || 'TDK').toUpperCase();
    const vendorRow = (await query('SELECT id, code FROM bus_vendors WHERE code = $1;', [targetVendorCode])).rows[0];
    const vendorId = vendorRow ? vendorRow.id : null;

    if (id) {
      const before = (await query('SELECT id, nik, name, role, vendor_code, is_active FROM bus_accounts WHERE id = $1;', [id])).rows[0];
      let result;
      if (password && String(password).trim()) {
        const hashed = hashPassword(String(password).trim());
        result = await query(
          `UPDATE bus_accounts
           SET nik = $1, name = $2, phone = $3, role = $4, vendor_id = $5, vendor_code = $6,
               license_number = $7, license_expiry = $8, site = $9, is_active = $10, password_hash = $11, updated_at = NOW()
           WHERE id = $12 RETURNING id, nik, name, phone, role, vendor_id, vendor_code, license_number, license_expiry::text, site, is_active;`,
          [nik.trim().toUpperCase(), name.trim(), phone || null, role || 'driver_bus', vendorId, targetVendorCode, license_number || null, license_expiry || null, site || 'LBCT', is_active !== false, hashed, id]
        );
      } else {
        result = await query(
          `UPDATE bus_accounts
           SET nik = $1, name = $2, phone = $3, role = $4, vendor_id = $5, vendor_code = $6,
               license_number = $7, license_expiry = $8, site = $9, is_active = $10, updated_at = NOW()
           WHERE id = $11 RETURNING id, nik, name, phone, role, vendor_id, vendor_code, license_number, license_expiry::text, site, is_active;`,
          [nik.trim().toUpperCase(), name.trim(), phone || null, role || 'driver_bus', vendorId, targetVendorCode, license_number || null, license_expiry || null, site || 'LBCT', is_active !== false, id]
        );
      }
      await writeBusAudit(req, { category: 'ACCOUNT', action: 'UPDATE_ACCOUNT', entityType: 'bus_accounts', entityId: nik, beforeData: before, afterData: result.rows[0] });
      return res.json({ ok: true, data: result.rows[0] });
    } else {
      const hashed = hashPassword(String(password || 'Bus12345').trim());
      const result = await query(
        `INSERT INTO bus_accounts (nik, name, phone, role, vendor_id, vendor_code, license_number, license_expiry, site, password_hash, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id, nik, name, phone, role, vendor_id, vendor_code, license_number, license_expiry::text, site, is_active;`,
        [nik.trim().toUpperCase(), name.trim(), phone || null, role || 'driver_bus', vendorId, targetVendorCode, license_number || null, license_expiry || null, site || 'LBCT', hashed, is_active !== false]
      );
      await writeBusAudit(req, { category: 'ACCOUNT', action: 'CREATE_ACCOUNT', entityType: 'bus_accounts', entityId: nik, afterData: result.rows[0] });
      return res.json({ ok: true, data: result.rows[0] });
    }
  }));

  app.delete('/api/bus/accounts/:id', authenticateToken, handle(async (req, res) => {
    const before = (await query('SELECT id, nik, name, role, vendor_code FROM bus_accounts WHERE id = $1;', [req.params.id])).rows[0];
    await query('DELETE FROM bus_accounts WHERE id = $1;', [req.params.id]);
    await writeBusAudit(req, { category: 'ACCOUNT', action: 'DELETE_ACCOUNT', entityType: 'bus_accounts', entityId: req.params.id, beforeData: before });
    res.json({ ok: true });
  }));

  // ====================================================================
  // 5. MANAJEMEN LOKASI GEOFENCING & RADIUS
  // ====================================================================
  app.post('/api/bus/locations', authenticateToken, handle(async (req, res) => {
    const { id, code, name, site, location_type, latitude, longitude, radius_meters, is_active, notes } = req.body || {};
    if (!code || !name || latitude === undefined || longitude === undefined) {
      return res.status(400).json({ ok: false, error: 'Kode, Nama Lokasi, Latitude, dan Longitude wajib diisi.' });
    }
    const lat = Number(latitude);
    const lng = Number(longitude);
    const rad = Math.max(10, Number(radius_meters) || 150);

    if (id) {
      const before = (await query('SELECT * FROM bus_geofence_locations WHERE id = $1;', [id])).rows[0];
      const result = await query(
        `UPDATE bus_geofence_locations
         SET code = $1, name = $2, site = $3, location_type = $4, latitude = $5, longitude = $6, radius_meters = $7, is_active = $8, notes = $9, updated_at = NOW()
         WHERE id = $10 RETURNING *;`,
        [code.trim().toUpperCase(), name.trim(), site || 'LBCT', location_type || 'BOTH', lat, lng, rad, is_active !== false, notes || null, id]
      );
      await writeBusAudit(req, { category: 'MASTER_DATA', action: 'UPDATE_GEOFENCE', entityType: 'bus_geofence_locations', entityId: code, beforeData: before, afterData: result.rows[0] });
      return res.json({ ok: true, data: result.rows[0] });
    } else {
      const result = await query(
        `INSERT INTO bus_geofence_locations (code, name, site, location_type, latitude, longitude, radius_meters, is_active, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *;`,
        [code.trim().toUpperCase(), name.trim(), site || 'LBCT', location_type || 'BOTH', lat, lng, rad, is_active !== false, notes || null]
      );
      await writeBusAudit(req, { category: 'MASTER_DATA', action: 'CREATE_GEOFENCE', entityType: 'bus_geofence_locations', entityId: code, afterData: result.rows[0] });
      return res.json({ ok: true, data: result.rows[0] });
    }
  }));

  app.delete('/api/bus/locations/:id', authenticateToken, handle(async (req, res) => {
    const before = (await query('SELECT * FROM bus_geofence_locations WHERE id = $1;', [req.params.id])).rows[0];
    await query('DELETE FROM bus_geofence_locations WHERE id = $1;', [req.params.id]);
    await writeBusAudit(req, { category: 'MASTER_DATA', action: 'DELETE_GEOFENCE', entityType: 'bus_geofence_locations', entityId: req.params.id, beforeData: before });
    res.json({ ok: true });
  }));

  // ====================================================================
  // 6. MANAJEMEN UNIT BUS BERDASARKAN VENDOR & LOKASI CI/CO PER UNIT
  // ====================================================================
  app.post('/api/bus/units', authenticateToken, handle(async (req, res) => {
    const {
      id, unit_code, plate_number, unit_name, vendor_code, capacity, site,
      clock_in_location_id, clock_out_location_id, last_odometer_km, tank_capacity_liters, status, notes
    } = req.body || {};

    if (!unit_code || !plate_number || !unit_name) {
      return res.status(400).json({ ok: false, error: 'Kode Unit, Nomor Polisi, dan Nama Unit wajib diisi.' });
    }

    const scope = getVendorScope(req.user);
    const vCode = scope || String(vendor_code || 'TDK').toUpperCase();
    const vendorRow = (await query('SELECT id FROM bus_vendors WHERE code = $1;', [vCode])).rows[0];
    if (!vendorRow) return res.status(400).json({ ok: false, error: 'Vendor tidak ditemukan.' });

    if (id) {
      const before = (await query('SELECT * FROM bus_units WHERE id = $1;', [id])).rows[0];
      const result = await query(
        `UPDATE bus_units
         SET unit_code = $1, plate_number = $2, unit_name = $3, vendor_id = $4, vendor_code = $5,
             capacity = $6, site = $7, clock_in_location_id = $8, clock_out_location_id = $9,
             last_odometer_km = $10, tank_capacity_liters = $11, status = $12, notes = $13, updated_at = NOW()
         WHERE id = $14 RETURNING *;`,
        [
          unit_code.trim().toUpperCase(), plate_number.trim().toUpperCase(), unit_name.trim(),
          vendorRow.id, vCode, Number(capacity) || 40, site || 'LBCT',
          clock_in_location_id ? Number(clock_in_location_id) : null,
          clock_out_location_id ? Number(clock_out_location_id) : null,
          Number(last_odometer_km) || 0, Number(tank_capacity_liters) || 200,
          status || 'Active', notes || null, id
        ]
      );
      await writeBusAudit(req, { category: 'MASTER_DATA', action: 'UPDATE_UNIT', entityType: 'bus_units', entityId: unit_code, beforeData: before, afterData: result.rows[0] });
      return res.json({ ok: true, data: result.rows[0] });
    } else {
      const result = await query(
        `INSERT INTO bus_units (unit_code, plate_number, unit_name, vendor_id, vendor_code, capacity, site, clock_in_location_id, clock_out_location_id, last_odometer_km, tank_capacity_liters, status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING *;`,
        [
          unit_code.trim().toUpperCase(), plate_number.trim().toUpperCase(), unit_name.trim(),
          vendorRow.id, vCode, Number(capacity) || 40, site || 'LBCT',
          clock_in_location_id ? Number(clock_in_location_id) : null,
          clock_out_location_id ? Number(clock_out_location_id) : null,
          Number(last_odometer_km) || 0, Number(tank_capacity_liters) || 200,
          status || 'Active', notes || null
        ]
      );
      await writeBusAudit(req, { category: 'MASTER_DATA', action: 'CREATE_UNIT', entityType: 'bus_units', entityId: unit_code, afterData: result.rows[0] });
      return res.json({ ok: true, data: result.rows[0] });
    }
  }));

  app.delete('/api/bus/units/:id', authenticateToken, handle(async (req, res) => {
    const before = (await query('SELECT * FROM bus_units WHERE id = $1;', [req.params.id])).rows[0];
    await query('DELETE FROM bus_units WHERE id = $1;', [req.params.id]);
    await writeBusAudit(req, { category: 'MASTER_DATA', action: 'DELETE_UNIT', entityType: 'bus_units', entityId: req.params.id, beforeData: before });
    res.json({ ok: true });
  }));

  // ====================================================================
  // 7. PENGATURAN UNIT YANG DAPAT DIGUNAKAN DRIVER SESUAI VENDOR
  // ====================================================================
  app.post('/api/bus/assignments', authenticateToken, handle(async (req, res) => {
    const { driver_id, unit_id, is_primary } = req.body || {};
    if (!driver_id || !unit_id) return res.status(400).json({ ok: false, error: 'Driver dan Unit wajib dipilih.' });

    const driver = (await query('SELECT id, nik, name, vendor_code FROM bus_accounts WHERE id = $1;', [driver_id])).rows[0];
    const unit = (await query('SELECT id, unit_code, vendor_code FROM bus_units WHERE id = $1;', [unit_id])).rows[0];
    if (!driver || !unit) return res.status(404).json({ ok: false, error: 'Driver atau Unit tidak ditemukan.' });

    if (driver.vendor_code !== unit.vendor_code) {
      return res.status(400).json({
        ok: false,
        error: `Vendor tidak sesuai! Driver (${driver.vendor_code}) hanya dapat ditugaskan ke Unit Bus dari vendor yang sama (${unit.vendor_code}).`
      });
    }

    if (is_primary) {
      await query('UPDATE bus_driver_unit_assignments SET is_primary = FALSE WHERE driver_id = $1;', [driver.id]);
    }

    const result = await query(
      `INSERT INTO bus_driver_unit_assignments (driver_id, unit_id, vendor_code, is_primary, is_active, assigned_by)
       VALUES ($1, $2, $3, $4, TRUE, $5)
       ON CONFLICT (driver_id, unit_id) DO UPDATE
       SET is_primary = EXCLUDED.is_primary, is_active = TRUE
       RETURNING *;`,
      [driver.id, unit.id, unit.vendor_code, Boolean(is_primary), req.user?.nik || 'ADMIN']
    );

    await writeBusAudit(req, {
      category: 'MASTER_DATA',
      action: 'ASSIGN_DRIVER_UNIT',
      entityType: 'bus_driver_unit_assignments',
      entityId: `${driver.nik}->${unit.unit_code}`,
      afterData: { driver: driver.nik, unit: unit.unit_code, vendor: unit.vendor_code, is_primary }
    });

    res.json({ ok: true, data: result.rows[0] });
  }));

  app.delete('/api/bus/assignments/:id', authenticateToken, handle(async (req, res) => {
    const before = (await query('SELECT * FROM bus_driver_unit_assignments WHERE id = $1;', [req.params.id])).rows[0];
    await query('DELETE FROM bus_driver_unit_assignments WHERE id = $1;', [req.params.id]);
    await writeBusAudit(req, { category: 'MASTER_DATA', action: 'REMOVE_DRIVER_UNIT', entityType: 'bus_driver_unit_assignments', entityId: req.params.id, beforeData: before });
    res.json({ ok: true });
  }));

  // ====================================================================
  // 8. PENGATURAN JADWAL SESI KERJA UNIT (PAGI, SORE, CUSTOM, LINTAS TENGAH MALAM)
  // ====================================================================
  app.post('/api/bus/sessions', authenticateToken, handle(async (req, res) => {
    const {
      id, session_code, session_name, session_type, unit_id, vendor_code,
      start_time, end_time, cross_midnight, requires_passenger_count, route_description, is_active
    } = req.body || {};

    if (!session_code || !session_name || !start_time || !end_time) {
      return res.status(400).json({ ok: false, error: 'Kode Sesi, Nama Sesi, Jam Mulai, dan Jam Selesai wajib diisi.' });
    }

    const type = String(session_type || 'PAGI').toUpperCase();
    // Otomatis deteksi lintas tengah malam jika tipe MIDNIGHT atau end_time < start_time
    const isCrossMidnight = Boolean(cross_midnight) || type === 'MIDNIGHT' || String(end_time) < String(start_time);

    if (id) {
      const before = (await query('SELECT * FROM bus_work_sessions WHERE id = $1;', [id])).rows[0];
      const result = await query(
        `UPDATE bus_work_sessions
         SET session_code = $1, session_name = $2, session_type = $3, unit_id = $4, vendor_code = $5,
             start_time = $6, end_time = $7, cross_midnight = $8, requires_passenger_count = $9,
             route_description = $10, is_active = $11, updated_at = NOW()
         WHERE id = $12 RETURNING *;`,
        [
          session_code.trim().toUpperCase(), session_name.trim(), type,
          unit_id ? Number(unit_id) : null, vendor_code ? String(vendor_code).toUpperCase() : null,
          start_time, end_time, isCrossMidnight, requires_passenger_count !== false,
          route_description || null, is_active !== false, id
        ]
      );
      await writeBusAudit(req, { category: 'MASTER_DATA', action: 'UPDATE_SESSION', entityType: 'bus_work_sessions', entityId: session_code, beforeData: before, afterData: result.rows[0] });
      return res.json({ ok: true, data: result.rows[0] });
    } else {
      const result = await query(
        `INSERT INTO bus_work_sessions (session_code, session_name, session_type, unit_id, vendor_code, start_time, end_time, cross_midnight, requires_passenger_count, route_description, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *;`,
        [
          session_code.trim().toUpperCase(), session_name.trim(), type,
          unit_id ? Number(unit_id) : null, vendor_code ? String(vendor_code).toUpperCase() : null,
          start_time, end_time, isCrossMidnight, requires_passenger_count !== false,
          route_description || null, is_active !== false
        ]
      );
      await writeBusAudit(req, { category: 'MASTER_DATA', action: 'CREATE_SESSION', entityType: 'bus_work_sessions', entityId: session_code, afterData: result.rows[0] });
      return res.json({ ok: true, data: result.rows[0] });
    }
  }));

  app.delete('/api/bus/sessions/:id', authenticateToken, handle(async (req, res) => {
    const before = (await query('SELECT * FROM bus_work_sessions WHERE id = $1;', [req.params.id])).rows[0];
    await query('DELETE FROM bus_work_sessions WHERE id = $1;', [req.params.id]);
    await writeBusAudit(req, { category: 'MASTER_DATA', action: 'DELETE_SESSION', entityType: 'bus_work_sessions', entityId: req.params.id, beforeData: before });
    res.json({ ok: true });
  }));

  // ====================================================================
  // 9. OPERASIONAL DRIVER BUS PWA: CLOCK IN, CLOCK OUT, FUEL, REVISI
  // ====================================================================

  // Helper Upload Base64 Photo if needed
  async function resolvePhotoUrl(photoInput, prefix = 'odo') {
    if (!photoInput) return null;
    if (typeof photoInput === 'string' && (photoInput.startsWith('/uploads/') || photoInput.startsWith('http'))) {
      return photoInput;
    }
    if (typeof photoInput === 'string' && photoInput.includes('base64,')) {
      const parts = photoInput.split('base64,');
      const mime = parts[0].replace('data:', '').replace(';', '') || 'image/jpeg';
      const ext = mime.includes('png') ? 'png' : mime.includes('pdf') ? 'pdf' : 'jpg';
      const buffer = Buffer.from(parts[1], 'base64');
      const uploaded = await uploadDirectToDrive(buffer, `${prefix}_${Date.now()}.${ext}`, 'BusMonitoring', mime);
      return uploaded.fileUrl;
    }
    return photoInput;
  }

  // 9A. CLOCK IN PER SESI (DENGAN VALIDASI GEOFENCE, KM AWAL, FOTO ODOMETER, ANTI-DUPLIKAT)
  app.post('/api/bus/trips/clock-in', authenticateToken, handle(async (req, res) => {
    const {
      client_submission_id,
      operational_date,
      unit_id,
      session_id,
      km_start,
      photo_odo_start,
      latitude,
      longitude,
      accuracy_m,
      client_suspicious_flags,
      driver_notes
    } = req.body || {};

    const submissionId = client_submission_id || `CI-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

    // Pencegahan submit berulang (Idempotency Check)
    const existing = (await query('SELECT *, operational_date::text as operational_date FROM bus_trip_logs WHERE client_submission_id = $1;', [submissionId])).rows[0];
    if (existing) {
      return res.json({ ok: true, idempotent: true, data: existing, message: 'Data Clock In sudah tercatat sebelumnya (idempotent).' });
    }

    if (!unit_id || km_start === undefined || km_start === '') {
      return res.status(400).json({ ok: false, error: 'Unit Bus dan KM Awal wajib diisi.' });
    }

    const photoUrl = await resolvePhotoUrl(photo_odo_start, 'odo_start');
    if (!photoUrl) {
      return res.status(400).json({ ok: false, error: 'Foto Odometer Awal wajib diambil dari kamera.' });
    }

    // Validasi Unit & Geofence Location
    const unit = (await query(
      `SELECT u.*,
              ci.name as ci_loc_name, ci.latitude as ci_lat, ci.longitude as ci_lng, ci.radius_meters as ci_radius
       FROM bus_units u
       LEFT JOIN bus_geofence_locations ci ON u.clock_in_location_id = ci.id
       WHERE u.id = $1;`,
      [unit_id]
    )).rows[0];

    if (!unit) return res.status(404).json({ ok: false, error: 'Unit Bus tidak ditemukan.' });

    // Validasi kesesuaian vendor driver dengan unit
    const driverAcc = (await query('SELECT * FROM bus_accounts WHERE UPPER(nik) = UPPER($1) LIMIT 1;', [req.user.nik])).rows[0];
    const driverVendor = driverAcc?.vendor_code || req.user?.vendor_code || unit.vendor_code;
    if (driverVendor && driverVendor !== 'ALL' && driverVendor !== unit.vendor_code) {
      return res.status(403).json({ ok: false, error: `Anda terdaftar pada vendor ${driverVendor} dan tidak diizinkan menggunakan unit vendor ${unit.vendor_code}.` });
    }

    // Ambil info sesi
    const session = session_id
      ? (await query('SELECT * FROM bus_work_sessions WHERE id = $1;', [session_id])).rows[0]
      : null;

    // Hitung jarak Geofencing Clock In
    const suspiciousFlags = Array.isArray(client_suspicious_flags) ? [...client_suspicious_flags] : [];
    let distanceM = null;
    let withinRadius = true;

    if (unit.ci_lat !== null && unit.ci_lat !== undefined && latitude !== undefined && longitude !== undefined) {
      distanceM = calculateDistanceMeters(latitude, longitude, unit.ci_lat, unit.ci_lng);
      const allowedRadius = Number(unit.ci_radius) || 200;
      if (distanceM !== null && distanceM > allowedRadius) {
        withinRadius = false;
        suspiciousFlags.push(`CLOCK_IN_OUTSIDE_GEOFENCE (${distanceM}m > radius ${allowedRadius}m di ${unit.ci_loc_name})`);
      }
    } else if (latitude === undefined || latitude === null) {
      withinRadius = false;
      suspiciousFlags.push('CLOCK_IN_NO_GPS_COORDINATES');
    }

    if (Number(accuracy_m) > 250) {
      suspiciousFlags.push(`LOW_GPS_ACCURACY_CI (${Math.round(Number(accuracy_m))}m)`);
    }

    // Deteksi KM Awal mencurigakan dibanding odometer terakhir unit
    const kmStartNum = Number(km_start);
    const lastUnitOdo = Number(unit.last_odometer_km) || 0;
    let isSuspiciousKm = false;
    if (lastUnitOdo > 0 && kmStartNum < lastUnitOdo) {
      isSuspiciousKm = true;
      suspiciousFlags.push(`KM_START_LOWER_THAN_LAST_UNIT_ODO (${kmStartNum} < ${lastUnitOdo})`);
    } else if (lastUnitOdo > 0 && (kmStartNum - lastUnitOdo) > 500) {
      isSuspiciousKm = true;
      suspiciousFlags.push(`KM_START_GAP_TOO_LARGE (+${(kmStartNum - lastUnitOdo).toFixed(1)} KM dari odo terakhir)`);
    }

    const isSuspiciousLocation = !withinRadius || suspiciousFlags.some(f => f.includes('GPS') || f.includes('GEOFENCE') || f.includes('MOCK'));
    const opDate = operational_date || new Date().toISOString().slice(0, 10);

    const result = await query(
      `INSERT INTO bus_trip_logs (
        client_submission_id, operational_date, driver_id, driver_nik, driver_name, vendor_code,
        unit_id, unit_code, plate_number, session_id, session_code, session_name, session_type, cross_midnight,
        clock_in_at, clock_in_lat, clock_in_lng, clock_in_accuracy_m, clock_in_location_id, clock_in_location_name,
        clock_in_distance_m, clock_in_within_radius, km_start, photo_odo_start_url, driver_notes,
        is_suspicious_location, is_suspicious_km, suspicious_flags, suspicious_resolution_status,
        trip_status, approval_status
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12, $13, $14,
        NOW(), $15, $16, $17, $18, $19,
        $20, $21, $22, $23, $24,
        $25, $26, $27, $28,
        'CLOCKED_IN', 'PENDING'
      ) RETURNING *, operational_date::text as operational_date;`,
      [
        submissionId, opDate, driverAcc?.id || null, req.user.nik, req.user.name, unit.vendor_code,
        unit.id, unit.unit_code, unit.plate_number,
        session?.id || null, session?.session_code || 'SES-CUSTOM', session?.session_name || 'Sesi Operasional',
        session?.session_type || 'PAGI', Boolean(session?.cross_midnight),
        latitude ?? null, longitude ?? null, accuracy_m ?? null,
        unit.clock_in_location_id || null, unit.ci_loc_name || 'Titik Clock In',
        distanceM, withinRadius, kmStartNum, photoUrl, driver_notes || null,
        isSuspiciousLocation, isSuspiciousKm, JSON.stringify(suspiciousFlags),
        (isSuspiciousLocation || isSuspiciousKm) ? 'OPEN' : 'NONE'
      ]
    );

    if (kmStartNum > lastUnitOdo) {
      await query('UPDATE bus_units SET last_odometer_km = $1, updated_at = NOW() WHERE id = $2;', [kmStartNum, unit.id]);
    }

    await writeBusAudit(req, {
      category: 'TRANSACTION',
      action: 'DRIVER_CLOCK_IN',
      entityType: 'bus_trip_logs',
      entityId: result.rows[0].id,
      afterData: { unit_code: unit.unit_code, session: session?.session_code, km_start: kmStartNum, withinRadius, suspiciousFlags }
    });

    res.json({ ok: true, data: result.rows[0] });
  }));

  // 9B. CLOCK OUT PER SESI (VALIDASI GEOFENCE, KM AKHIR, FOTO ODO AKHIR, JUMLAH PENUMPANG)
  app.post('/api/bus/trips/:id/clock-out', authenticateToken, handle(async (req, res) => {
    const tripId = req.params.id;
    const {
      km_end,
      photo_odo_end,
      passenger_count,
      latitude,
      longitude,
      accuracy_m,
      client_suspicious_flags,
      driver_notes
    } = req.body || {};

    const trip = (await query('SELECT *, operational_date::text as operational_date FROM bus_trip_logs WHERE id = $1;', [tripId])).rows[0];
    if (!trip) return res.status(404).json({ ok: false, error: 'Data sesi perjalanan tidak ditemukan.' });

    // Idempotent jika sudah COMPLETED dan nilai sama
    if (trip.trip_status === 'COMPLETED' && Number(trip.km_end) === Number(km_end)) {
      return res.json({ ok: true, idempotent: true, data: trip });
    }

    if (km_end === undefined || km_end === '') {
      return res.status(400).json({ ok: false, error: 'KM Akhir wajib diisi saat Clock Out.' });
    }

    const photoUrl = await resolvePhotoUrl(photo_odo_end, 'odo_end') || trip.photo_odo_end_url;
    if (!photoUrl) {
      return res.status(400).json({ ok: false, error: 'Foto Odometer Akhir wajib diambil dari kamera.' });
    }

    const unit = (await query(
      `SELECT u.*,
              co.name as co_loc_name, co.latitude as co_lat, co.longitude as co_lng, co.radius_meters as co_radius
       FROM bus_units u
       LEFT JOIN bus_geofence_locations co ON u.clock_out_location_id = co.id
       WHERE u.id = $1;`,
      [trip.unit_id]
    )).rows[0];

    const existingFlags = Array.isArray(trip.suspicious_flags) ? [...trip.suspicious_flags] : [];
    if (Array.isArray(client_suspicious_flags)) {
      client_suspicious_flags.forEach(f => { if (!existingFlags.includes(f)) existingFlags.push(f); });
    }

    let distanceM = null;
    let withinRadius = true;
    if (unit?.co_lat !== null && unit?.co_lat !== undefined && latitude !== undefined && longitude !== undefined) {
      distanceM = calculateDistanceMeters(latitude, longitude, unit.co_lat, unit.co_lng);
      const allowedRadius = Number(unit.co_radius) || 200;
      if (distanceM !== null && distanceM > allowedRadius) {
        withinRadius = false;
        existingFlags.push(`CLOCK_OUT_OUTSIDE_GEOFENCE (${distanceM}m > radius ${allowedRadius}m di ${unit.co_loc_name})`);
      }
    } else if (latitude === undefined || latitude === null) {
      withinRadius = false;
      existingFlags.push('CLOCK_OUT_NO_GPS_COORDINATES');
    }

    const kmStartNum = Number(trip.km_start) || 0;
    const kmEndNum = Number(km_end);
    const kmTotal = Math.round((kmEndNum - kmStartNum) * 10) / 10;

    let isSuspiciousKm = Boolean(trip.is_suspicious_km);
    if (kmEndNum < kmStartNum) {
      return res.status(400).json({ ok: false, error: `KM Akhir (${kmEndNum}) tidak boleh lebih kecil dari KM Awal (${kmStartNum}).` });
    }
    if (kmTotal > 350) {
      isSuspiciousKm = true;
      existingFlags.push(`HIGH_TRIP_DISTANCE (${kmTotal} KM dalam 1 sesi)`);
    } else if (kmTotal === 0) {
      isSuspiciousKm = true;
      existingFlags.push('ZERO_TRIP_DISTANCE (KM Akhir sama dengan KM Awal)');
    }

    const isSuspiciousLocation = Boolean(trip.is_suspicious_location) || !withinRadius || existingFlags.some(f => f.includes('GEOFENCE') || f.includes('GPS'));
    const resolutionStatus = (isSuspiciousLocation || isSuspiciousKm)
      ? (trip.suspicious_resolution_status === 'CLEARED' ? 'CLEARED' : 'OPEN')
      : 'NONE';

    const result = await query(
      `UPDATE bus_trip_logs
       SET clock_out_at = COALESCE(clock_out_at, NOW()),
           clock_out_lat = $1,
           clock_out_lng = $2,
           clock_out_accuracy_m = $3,
           clock_out_location_id = $4,
           clock_out_location_name = $5,
           clock_out_distance_m = $6,
           clock_out_within_radius = $7,
           km_end = $8,
           km_total = $9,
           photo_odo_end_url = $10,
           passenger_count = $11,
           driver_notes = COALESCE($12, driver_notes),
           is_suspicious_location = $13,
           is_suspicious_km = $14,
           suspicious_flags = $15,
           suspicious_resolution_status = $16,
           trip_status = 'COMPLETED',
           updated_at = NOW()
       WHERE id = $17
       RETURNING *, operational_date::text as operational_date;`,
      [
        latitude ?? null, longitude ?? null, accuracy_m ?? null,
        unit?.clock_out_location_id || null, unit?.co_loc_name || 'Titik Clock Out',
        distanceM, withinRadius, kmEndNum, kmTotal, photoUrl,
        Math.max(0, parseInt(passenger_count, 10) || 0),
        driver_notes || null,
        isSuspiciousLocation, isSuspiciousKm, JSON.stringify(existingFlags),
        resolutionStatus, tripId
      ]
    );

    if (unit && kmEndNum > Number(unit.last_odometer_km || 0)) {
      await query('UPDATE bus_units SET last_odometer_km = $1, updated_at = NOW() WHERE id = $2;', [kmEndNum, unit.id]);
    }

    await writeBusAudit(req, {
      category: 'TRANSACTION',
      action: 'DRIVER_CLOCK_OUT',
      entityType: 'bus_trip_logs',
      entityId: tripId,
      afterData: { unit_code: trip.unit_code, km_end: kmEndNum, km_total: kmTotal, passenger_count, withinRadius }
    });

    res.json({ ok: true, data: result.rows[0] });
  }));

  // 9C-PUBLIC. SUBMIT OCR FUEL RECEIPT (NO LOGIN PWA)
  app.post('/api/public/fuel-ocr/submit', handle(async (req, res) => {
    const b = req.body || {};
    const submissionId = b.client_submission_id || `FUEL-OCR-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const existing = (await query('SELECT *, operational_date::text as operational_date FROM bus_fuel_logs WHERE client_submission_id = $1;', [submissionId])).rows[0];
    if (existing) {
      return res.json({ ok: true, idempotent: true, data: existing });
    }

    const litersNum = Number(b.liters);
    if (!Number.isFinite(litersNum) || litersNum <= 0) {
      return res.status(400).json({ ok: false, error: 'Jumlah Isi (Liter) wajib diisi dan lebih dari 0.' });
    }

    const receiptUrl = await resolvePhotoUrl(b.receipt_photo, 'fuel_receipt');
    if (!receiptUrl) {
      return res.status(400).json({ ok: false, error: 'Foto nota fuel wajib disertakan.' });
    }

    const hullNo = String(b.hull_no || '').trim().toUpperCase();
    let matchedUnit = null;
    if (hullNo) {
      matchedUnit = (await query(
        `SELECT * FROM bus_units WHERE UPPER(unit_code) = $1 OR UPPER(plate_number) = $1 LIMIT 1;`,
        [hullNo]
      )).rows[0] || null;
    }

    const hmAfter = b.hm_after !== null && b.hm_after !== undefined && b.hm_after !== '' ? Number(b.hm_after) : null;
    const hmBefore = b.hm_before !== null && b.hm_before !== undefined && b.hm_before !== '' ? Number(b.hm_before) : null;
    const hmDiff = b.hm_diff !== null && b.hm_diff !== undefined && b.hm_diff !== '' ? Number(b.hm_diff) : (hmAfter !== null && hmBefore !== null ? hmAfter - hmBefore : null);
    const fmStart = b.flowmeter_start !== null && b.flowmeter_start !== undefined && b.flowmeter_start !== '' ? Number(b.flowmeter_start) : null;
    const fmEnd = b.flowmeter_end !== null && b.flowmeter_end !== undefined && b.flowmeter_end !== '' ? Number(b.flowmeter_end) : null;
    const fmDiff = b.flowmeter_diff !== null && b.flowmeter_diff !== undefined && b.flowmeter_diff !== '' ? Number(b.flowmeter_diff) : litersNum;
    const avgCons = b.avg_consumption !== null && b.avg_consumption !== undefined && b.avg_consumption !== '' ? Number(b.avg_consumption) : null;
    const opDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.operational_date || ''))
      ? String(b.operational_date)
      : new Date().toISOString().slice(0, 10);

    const odoVal = hmAfter ?? (b.odometer_km ? Number(b.odometer_km) : 0);
    const driverName = String(b.driver_name_receipt || b.driver_name || 'Driver').trim();
    const unitCode = matchedUnit?.unit_code || hullNo || 'UNKNOWN';

    const result = await query(
      `INSERT INTO bus_fuel_logs (
        client_submission_id, operational_date, driver_id, driver_nik, driver_name, vendor_code,
        unit_id, unit_code, plate_number, odometer_km, liters, amount_idr,
        is_full_tank, station_name, receipt_photo_url, driver_notes,
        is_suspicious, suspicious_flags, suspicious_resolution_status, approval_status,
        receipt_no, maintank_unit, hull_no, hm_before, hm_after, hm_diff,
        flowmeter_start, flowmeter_end, flowmeter_diff, avg_consumption,
        time_in, time_out, duration, fuelman_name, driver_name_receipt, department,
        ocr_confidence, ocr_raw_text
      ) VALUES (
        $1, $2, NULL, $3, $4, $5,
        $6, $7, $8, $9, $10, 0,
        FALSE, $11, $12, $13,
        FALSE, '[]'::jsonb, 'NONE', 'PENDING',
        $14, $15, $16, $17, $18, $19,
        $20, $21, $22, $23,
        $24, $25, $26, $27, $28, $29,
        $30, $31
      ) RETURNING *, operational_date::text as operational_date;`,
      [
        submissionId, opDate, b.driver_nik || '-', driverName, matchedUnit?.vendor_code || 'PT. TDK',
        matchedUnit?.id || null, unitCode, matchedUnit?.plate_number || null, odoVal, litersNum,
        b.maintank_unit || 'MAINTANK', receiptUrl, b.notes || null,
        b.receipt_no || null, b.maintank_unit || null, hullNo || null, hmBefore, hmAfter, hmDiff,
        fmStart, fmEnd, fmDiff, avgCons,
        b.time_in || null, b.time_out || null, b.duration || null,
        b.fuelman_name || null, driverName, b.department || 'HRGA',
        b.ocr_confidence ? Number(b.ocr_confidence) : null, b.ocr_raw_text || null
      ]
    );

    res.json({ ok: true, data: result.rows[0] });
  }));

  // 9C. PENCATATAN PENGISIAN FUEL (TERMASUK OCR MAINTANK)
  app.post('/api/bus/fuel', authenticateToken, handle(async (req, res) => {
    const {
      client_submission_id,
      operational_date,
      unit_id,
      trip_log_id,
      odometer_km,
      liters,
      amount_idr,
      is_full_tank,
      station_name,
      receipt_photo,
      berita_acara_file,
      latitude,
      longitude,
      accuracy_m,
      driver_notes,
      receipt_no,
      maintank_unit,
      hull_no,
      hm_before,
      hm_after,
      hm_diff,
      flowmeter_start,
      flowmeter_end,
      flowmeter_diff,
      avg_consumption,
      time_in,
      time_out,
      duration,
      fuelman_name,
      driver_name_receipt,
      department,
      ocr_confidence,
      ocr_raw_text
    } = req.body || {};

    const submissionId = client_submission_id || `FUEL-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const existing = (await query('SELECT *, operational_date::text as operational_date FROM bus_fuel_logs WHERE client_submission_id = $1;', [submissionId])).rows[0];
    if (existing) {
      return res.json({ ok: true, idempotent: true, data: existing, message: 'Data pengisian fuel sudah tercatat (idempotent).' });
    }

    if (!liters || Number(liters) <= 0) {
      return res.status(400).json({ ok: false, error: 'Jumlah Liter wajib diisi.' });
    }

    const receiptUrl = await resolvePhotoUrl(receipt_photo, 'fuel_receipt');
    if (!receiptUrl) {
      return res.status(400).json({ ok: false, error: 'Foto Nota Fuel wajib diambil/diunggah.' });
    }

    const fullTank = Boolean(is_full_tank);
    const baUrl = await resolvePhotoUrl(berita_acara_file, 'berita_acara_fuel');

    let unit = null;
    if (unit_id) {
      unit = (await query('SELECT * FROM bus_units WHERE id = $1;', [unit_id])).rows[0] || null;
    }
    if (!unit && hull_no) {
      unit = (await query('SELECT * FROM bus_units WHERE UPPER(unit_code) = UPPER($1) OR UPPER(plate_number) = UPPER($1) LIMIT 1;', [String(hull_no).trim()])).rows[0] || null;
    }

    const driverAcc = (await query('SELECT * FROM bus_accounts WHERE UPPER(nik) = UPPER($1) LIMIT 1;', [req.user.nik])).rows[0];

    const flags = [];
    const litersNum = Number(liters);
    const odoNum = Number(odometer_km ?? hm_after ?? 0);
    const amountNum = Number(amount_idr ?? 0);
    const tankCap = Number(unit?.tank_capacity_liters) || 250;

    if (litersNum > tankCap * 1.1) {
      flags.push(`FUEL_EXCEEDS_TANK_CAPACITY (${litersNum} L > kapasitas ${tankCap} L)`);
    }
    if (unit?.last_odometer_km && odoNum > 0 && odoNum < Number(unit.last_odometer_km) - 50) {
      flags.push(`FUEL_ODO_LOWER_THAN_UNIT_ODO (${odoNum} KM < ${unit.last_odometer_km} KM)`);
    }

    const isSuspicious = flags.length > 0;
    const opDate = operational_date || new Date().toISOString().slice(0, 10);
    const unitCode = unit?.unit_code || (hull_no ? String(hull_no).trim().toUpperCase() : 'UNKNOWN');

    const result = await query(
      `INSERT INTO bus_fuel_logs (
        client_submission_id, operational_date, driver_id, driver_nik, driver_name, vendor_code,
        unit_id, unit_code, plate_number, trip_log_id, odometer_km, liters, amount_idr,
        is_full_tank, station_name, receipt_photo_url, berita_acara_url,
        fill_lat, fill_lng, fill_accuracy_m, driver_notes,
        is_suspicious, suspicious_flags, suspicious_resolution_status, approval_status,
        receipt_no, maintank_unit, hull_no, hm_before, hm_after, hm_diff,
        flowmeter_start, flowmeter_end, flowmeter_diff, avg_consumption,
        time_in, time_out, duration, fuelman_name, driver_name_receipt, department,
        ocr_confidence, ocr_raw_text
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12, $13,
        $14, $15, $16, $17,
        $18, $19, $20, $21,
        $22, $23, $24, 'PENDING',
        $25, $26, $27, $28, $29, $30,
        $31, $32, $33, $34,
        $35, $36, $37, $38, $39, $40,
        $41, $42
      ) RETURNING *, operational_date::text as operational_date;`,
      [
        submissionId, opDate, driverAcc?.id || null, req.user.nik, driver_name_receipt || req.user.name, unit?.vendor_code || driverAcc?.vendor_code || 'PT. TDK',
        unit?.id || null, unitCode, unit?.plate_number || null, trip_log_id ? Number(trip_log_id) : null,
        odoNum, litersNum, amountNum,
        fullTank, station_name || maintank_unit || 'MAINTANK', receiptUrl, baUrl,
        latitude ?? null, longitude ?? null, accuracy_m ?? null, driver_notes || null,
        isSuspicious, JSON.stringify(flags), isSuspicious ? 'OPEN' : 'NONE',
        receipt_no || null, maintank_unit || null, hull_no ? String(hull_no).trim().toUpperCase() : null,
        hm_before !== undefined && hm_before !== '' && hm_before !== null ? Number(hm_before) : null,
        hm_after !== undefined && hm_after !== '' && hm_after !== null ? Number(hm_after) : null,
        hm_diff !== undefined && hm_diff !== '' && hm_diff !== null ? Number(hm_diff) : null,
        flowmeter_start !== undefined && flowmeter_start !== '' && flowmeter_start !== null ? Number(flowmeter_start) : null,
        flowmeter_end !== undefined && flowmeter_end !== '' && flowmeter_end !== null ? Number(flowmeter_end) : null,
        flowmeter_diff !== undefined && flowmeter_diff !== '' && flowmeter_diff !== null ? Number(flowmeter_diff) : null,
        avg_consumption !== undefined && avg_consumption !== '' && avg_consumption !== null ? Number(avg_consumption) : null,
        time_in || null, time_out || null, duration || null,
        fuelman_name || null, driver_name_receipt || null, department || 'HRGA',
        ocr_confidence ? Number(ocr_confidence) : null, ocr_raw_text || null
      ]
    );

    await writeBusAudit(req, {
      category: 'TRANSACTION',
      action: 'CREATE_FUEL_LOG',
      entityType: 'bus_fuel_logs',
      entityId: result.rows[0].id,
      afterData: { unit_code: unitCode, hull_no, receipt_no, odometer_km: odoNum, liters: litersNum }
    });

    res.json({ ok: true, data: result.rows[0] });
  }));

  // 9D. MEMPERBAIKI DATA YANG DIKEMBALIKAN ADMIN (REVISI OLEH DRIVER)
  app.put('/api/bus/trips/:id/revise', authenticateToken, handle(async (req, res) => {
    const tripId = req.params.id;
    const { km_start, km_end, passenger_count, photo_odo_start, photo_odo_end, driver_notes } = req.body || {};

    const before = (await query('SELECT * FROM bus_trip_logs WHERE id = $1;', [tripId])).rows[0];
    if (!before) return res.status(404).json({ ok: false, error: 'Log perjalanan tidak ditemukan.' });

    const newKmStart = km_start !== undefined ? Number(km_start) : Number(before.km_start);
    const newKmEnd = km_end !== undefined && km_end !== '' ? Number(km_end) : (before.km_end !== null ? Number(before.km_end) : null);
    if (newKmEnd !== null && newKmEnd < newKmStart) {
      return res.status(400).json({ ok: false, error: 'KM Akhir tidak boleh lebih kecil dari KM Awal.' });
    }
    const newKmTotal = newKmEnd !== null ? Math.round((newKmEnd - newKmStart) * 10) / 10 : before.km_total;
    const startPhoto = (await resolvePhotoUrl(photo_odo_start, 'odo_start_rev')) || before.photo_odo_start_url;
    const endPhoto = (await resolvePhotoUrl(photo_odo_end, 'odo_end_rev')) || before.photo_odo_end_url;

    const result = await query(
      `UPDATE bus_trip_logs
       SET km_start = $1,
           km_end = $2,
           km_total = $3,
           passenger_count = COALESCE($4, passenger_count),
           photo_odo_start_url = $5,
           photo_odo_end_url = $6,
           driver_notes = COALESCE($7, driver_notes),
           approval_status = 'PENDING',
           revision_count = revision_count + 1,
           last_revised_at = NOW(),
           updated_at = NOW()
       WHERE id = $8
       RETURNING *, operational_date::text as operational_date;`,
      [
        newKmStart, newKmEnd, newKmTotal,
        passenger_count !== undefined ? Number(passenger_count) : null,
        startPhoto, endPhoto, driver_notes || null, tripId
      ]
    );

    await writeBusAudit(req, {
      category: 'TRANSACTION',
      action: 'DRIVER_REVISE_TRIP',
      entityType: 'bus_trip_logs',
      entityId: tripId,
      beforeData: { km_start: before.km_start, km_end: before.km_end, passenger_count: before.passenger_count, approval_status: before.approval_status },
      afterData: { km_start: newKmStart, km_end: newKmEnd, passenger_count: result.rows[0].passenger_count, approval_status: 'PENDING' }
    });

    res.json({ ok: true, data: result.rows[0] });
  }));

  app.put('/api/bus/fuel/:id/revise', authenticateToken, handle(async (req, res) => {
    const fuelId = req.params.id;
    const { odometer_km, liters, amount_idr, is_full_tank, receipt_photo, berita_acara_file, driver_notes } = req.body || {};

    const before = (await query('SELECT * FROM bus_fuel_logs WHERE id = $1;', [fuelId])).rows[0];
    if (!before) return res.status(404).json({ ok: false, error: 'Log fuel tidak ditemukan.' });

    const fullTank = is_full_tank !== undefined ? Boolean(is_full_tank) : before.is_full_tank;
    const receiptUrl = (await resolvePhotoUrl(receipt_photo, 'fuel_receipt_rev')) || before.receipt_photo_url;
    const baUrl = (await resolvePhotoUrl(berita_acara_file, 'berita_acara_rev')) || before.berita_acara_url;

    if (fullTank && !baUrl) {
      return res.status(400).json({ ok: false, error: 'Berita Acara wajib diunggah untuk pengisian Full Tank.' });
    }

    const result = await query(
      `UPDATE bus_fuel_logs
       SET odometer_km = COALESCE($1, odometer_km),
           liters = COALESCE($2, liters),
           amount_idr = COALESCE($3, amount_idr),
           is_full_tank = $4,
           receipt_photo_url = $5,
           berita_acara_url = $6,
           driver_notes = COALESCE($7, driver_notes),
           approval_status = 'PENDING',
           revision_count = revision_count + 1,
           last_revised_at = NOW(),
           updated_at = NOW()
       WHERE id = $8
       RETURNING *, operational_date::text as operational_date;`,
      [
        odometer_km !== undefined ? Number(odometer_km) : null,
        liters !== undefined ? Number(liters) : null,
        amount_idr !== undefined ? Number(amount_idr) : null,
        fullTank, receiptUrl, baUrl, driver_notes || null, fuelId
      ]
    );

    await writeBusAudit(req, {
      category: 'TRANSACTION',
      action: 'DRIVER_REVISE_FUEL',
      entityType: 'bus_fuel_logs',
      entityId: fuelId,
      beforeData: { odometer_km: before.odometer_km, liters: before.liters, amount_idr: before.amount_idr },
      afterData: { odometer_km: result.rows[0].odometer_km, liters: result.rows[0].liters, amount_idr: result.rows[0].amount_idr }
    });

    res.json({ ok: true, data: result.rows[0] });
  }));

  // ====================================================================
  // 10. APPROVAL HARIAN, PERSETUJUAN/REVISI/PENOLAKAN & PENANGANAN DATA MENCURIGAKAN
  // ====================================================================
  app.post('/api/bus/approvals/item', authenticateToken, handle(async (req, res) => {
    const { item_type, item_id, status, notes } = req.body || {};
    if (!['TRIP', 'FUEL'].includes(item_type) || !item_id || !['APPROVED', 'REVISION_REQUIRED', 'REJECTED', 'PENDING'].includes(status)) {
      return res.status(400).json({ ok: false, error: 'Tipe item, ID, dan status approval wajib valid.' });
    }
    if ((status === 'REVISION_REQUIRED' || status === 'REJECTED') && (!notes || !String(notes).trim())) {
      return res.status(400).json({ ok: false, error: 'Catatan alasan revisi atau penolakan wajib diisi!' });
    }

    const table = item_type === 'TRIP' ? 'bus_trip_logs' : 'bus_fuel_logs';
    const before = (await query(`SELECT * FROM ${table} WHERE id = $1;`, [item_id])).rows[0];
    if (!before) return res.status(404).json({ ok: false, error: 'Data operasional tidak ditemukan.' });

    const result = await query(
      `UPDATE ${table}
       SET approval_status = $1,
           approval_notes = $2,
           approved_by = $3,
           approved_at = NOW(),
           updated_at = NOW()
       WHERE id = $4
       RETURNING *, operational_date::text as operational_date;`,
      [status, notes || null, req.user?.name || req.user?.nik || 'Admin GA', item_id]
    );

    await writeBusAudit(req, {
      category: 'APPROVAL',
      action: `${item_type}_${status}`,
      entityType: table,
      entityId: item_id,
      beforeData: { approval_status: before.approval_status, approval_notes: before.approval_notes },
      afterData: { approval_status: status, approval_notes: notes }
    });

    res.json({ ok: true, data: result.rows[0] });
  }));

  // Approval Harian Per Unit dan Tanggal (Batch Daily Unit Approval)
  app.post('/api/bus/approvals/daily', authenticateToken, handle(async (req, res) => {
    const { operational_date, unit_id, status, notes } = req.body || {};
    if (!operational_date || !unit_id || !['APPROVED', 'REVISION_REQUIRED', 'REJECTED'].includes(status)) {
      return res.status(400).json({ ok: false, error: 'Tanggal, Unit Bus, dan Status Approval Harian wajib dipilih.' });
    }
    if ((status === 'REVISION_REQUIRED' || status === 'REJECTED') && (!notes || !String(notes).trim())) {
      return res.status(400).json({ ok: false, error: 'Catatan alasan revisi atau penolakan harian wajib diisi!' });
    }

    const unit = (await query('SELECT * FROM bus_units WHERE id = $1;', [unit_id])).rows[0];
    if (!unit) return res.status(404).json({ ok: false, error: 'Unit tidak ditemukan.' });

    const actor = req.user?.name || req.user?.nik || 'Admin GA';

    // Update semua trip & fuel unit tersebut pada tanggal terkait
    await query(
      `UPDATE bus_trip_logs
       SET approval_status = $1, approval_notes = COALESCE($2, approval_notes), approved_by = $3, approved_at = NOW(), updated_at = NOW()
       WHERE operational_date = $4::date AND unit_id = $5;`,
      [status, notes || null, actor, operational_date, unit.id]
    );
    await query(
      `UPDATE bus_fuel_logs
       SET approval_status = $1, approval_notes = COALESCE($2, approval_notes), approved_by = $3, approved_at = NOW(), updated_at = NOW()
       WHERE operational_date = $4::date AND unit_id = $5;`,
      [status, notes || null, actor, operational_date, unit.id]
    );

    // Hitung agregat harian
    const tripAgg = (await query(
      `SELECT COUNT(*)::int as total_trips,
              COALESCE(SUM(km_total), 0)::numeric(12,1) as total_km,
              COALESCE(SUM(passenger_count), 0)::int as total_passengers
       FROM bus_trip_logs
       WHERE operational_date = $1::date AND unit_id = $2;`,
      [operational_date, unit.id]
    )).rows[0];

    const fuelAgg = (await query(
      `SELECT COALESCE(SUM(liters), 0)::numeric(10,2) as total_liters,
              COALESCE(SUM(amount_idr), 0)::numeric(15,2) as total_amount
       FROM bus_fuel_logs
       WHERE operational_date = $1::date AND unit_id = $2;`,
      [operational_date, unit.id]
    )).rows[0];

    const dailyRes = await query(
      `INSERT INTO bus_daily_approvals (
        operational_date, unit_id, unit_code, vendor_code, status, notes,
        total_trips, total_km, total_passengers, total_fuel_liters, total_fuel_amount,
        approved_by, approved_by_role, approved_at, updated_at
      ) VALUES ($1::date, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())
      ON CONFLICT (operational_date, unit_id) DO UPDATE
      SET status = EXCLUDED.status,
          notes = EXCLUDED.notes,
          total_trips = EXCLUDED.total_trips,
          total_km = EXCLUDED.total_km,
          total_passengers = EXCLUDED.total_passengers,
          total_fuel_liters = EXCLUDED.total_fuel_liters,
          total_fuel_amount = EXCLUDED.total_fuel_amount,
          approved_by = EXCLUDED.approved_by,
          approved_by_role = EXCLUDED.approved_by_role,
          approved_at = NOW(),
          updated_at = NOW()
      RETURNING *, operational_date::text as operational_date;`,
      [
        operational_date, unit.id, unit.unit_code, unit.vendor_code, status, notes || null,
        tripAgg.total_trips, tripAgg.total_km, tripAgg.total_passengers,
        fuelAgg.total_liters, fuelAgg.total_amount,
        actor, req.user?.role || 'admin'
      ]
    );

    await writeBusAudit(req, {
      category: 'APPROVAL',
      action: `DAILY_UNIT_${status}`,
      entityType: 'bus_daily_approvals',
      entityId: `${operational_date}:${unit.unit_code}`,
      afterData: dailyRes.rows[0]
    });

    res.json({ ok: true, data: dailyRes.rows[0] });
  }));

  // Penanganan Data Lokasi atau KM yang Mencurigakan
  app.post('/api/bus/suspicious/resolve', authenticateToken, handle(async (req, res) => {
    const { item_type, item_id, resolution_status, resolution_notes } = req.body || {};
    if (!['TRIP', 'FUEL'].includes(item_type) || !item_id || !['CLEARED', 'CONFIRMED_VIOLATION', 'OPEN'].includes(resolution_status)) {
      return res.status(400).json({ ok: false, error: 'Parameter resolusi data mencurigakan tidak lengkap.' });
    }

    const actor = req.user?.name || req.user?.nik || 'Admin GA';
    if (item_type === 'TRIP') {
      const result = await query(
        `UPDATE bus_trip_logs
         SET suspicious_resolution_status = $1,
             suspicious_resolution_notes = $2,
             suspicious_resolved_by = $3,
             suspicious_resolved_at = NOW(),
             updated_at = NOW()
         WHERE id = $4
         RETURNING *, operational_date::text as operational_date;`,
        [resolution_status, resolution_notes || null, actor, item_id]
      );
      await writeBusAudit(req, {
        category: 'SUSPICIOUS',
        action: `RESOLVE_TRIP_${resolution_status}`,
        entityType: 'bus_trip_logs',
        entityId: item_id,
        afterData: { resolution_status, resolution_notes }
      });
      return res.json({ ok: true, data: result.rows[0] });
    } else {
      const result = await query(
        `UPDATE bus_fuel_logs
         SET suspicious_resolution_status = $1,
             suspicious_resolution_notes = $2,
             updated_at = NOW()
         WHERE id = $3
         RETURNING *, operational_date::text as operational_date;`,
        [resolution_status, resolution_notes || null, item_id]
      );
      await writeBusAudit(req, {
        category: 'SUSPICIOUS',
        action: `RESOLVE_FUEL_${resolution_status}`,
        entityType: 'bus_fuel_logs',
        entityId: item_id,
        afterData: { resolution_status, resolution_notes }
      });
      return res.json({ ok: true, data: result.rows[0] });
    }
  }));

  // ====================================================================
  // 11. PENGATURAN RETENSI DAN ARSIP DATA
  // ====================================================================
  app.put('/api/bus/retention', authenticateToken, handle(async (req, res) => {
    const {
      active_retention_days,
      photo_retention_days,
      audit_retention_days,
      auto_archive_enabled,
      archive_only_approved
    } = req.body || {};

    const result = await query(
      `UPDATE bus_retention_settings
       SET active_retention_days = COALESCE($1, active_retention_days),
           photo_retention_days = COALESCE($2, photo_retention_days),
           audit_retention_days = COALESCE($3, audit_retention_days),
           auto_archive_enabled = COALESCE($4, auto_archive_enabled),
           archive_only_approved = COALESCE($5, archive_only_approved),
           updated_at = NOW()
       WHERE id = 1
       RETURNING *;`,
      [
        Number(active_retention_days) || 180,
        Number(photo_retention_days) || 90,
        Number(audit_retention_days) || 365,
        auto_archive_enabled !== undefined ? Boolean(auto_archive_enabled) : true,
        archive_only_approved !== undefined ? Boolean(archive_only_approved) : true
      ]
    );

    await writeBusAudit(req, {
      category: 'RETENTION',
      action: 'UPDATE_RETENTION_POLICY',
      entityType: 'bus_retention_settings',
      entityId: '1',
      afterData: result.rows[0]
    });

    res.json({ ok: true, data: result.rows[0] });
  }));

  app.post('/api/bus/retention/execute', authenticateToken, handle(async (req, res) => {
    const { cutoff_date, unarchive } = req.body || {};
    const settings = (await query('SELECT * FROM bus_retention_settings WHERE id = 1;')).rows[0];
    const days = Number(settings?.active_retention_days) || 180;

    if (unarchive) {
      const tRes = await query('UPDATE bus_trip_logs SET is_archived = FALSE, updated_at = NOW() WHERE is_archived = TRUE RETURNING id;');
      const fRes = await query('UPDATE bus_fuel_logs SET is_archived = FALSE, updated_at = NOW() WHERE is_archived = TRUE RETURNING id;');
      await writeBusAudit(req, {
        category: 'RETENTION',
        action: 'RESTORE_ARCHIVED_DATA',
        entityType: 'bus_retention_settings',
        entityId: '1',
        afterData: { restored_trips: tRes.rowCount, restored_fuel: fRes.rowCount }
      });
      return res.json({ ok: true, restoredTrips: tRes.rowCount, restoredFuel: fRes.rowCount });
    }

    const onlyApproved = settings?.archive_only_approved !== false;
    let tripArc;
    let fuelArc;
    if (cutoff_date) {
      tripArc = await query(
        `UPDATE bus_trip_logs
         SET is_archived = TRUE, updated_at = NOW()
         WHERE is_archived = FALSE AND operational_date < $1::date
           AND ($2::boolean = FALSE OR approval_status = 'APPROVED')
         RETURNING id;`,
        [cutoff_date, onlyApproved]
      );
      fuelArc = await query(
        `UPDATE bus_fuel_logs
         SET is_archived = TRUE, updated_at = NOW()
         WHERE is_archived = FALSE AND operational_date < $1::date
           AND ($2::boolean = FALSE OR approval_status = 'APPROVED')
         RETURNING id;`,
        [cutoff_date, onlyApproved]
      );
    } else {
      tripArc = await query(
        `UPDATE bus_trip_logs
         SET is_archived = TRUE, updated_at = NOW()
         WHERE is_archived = FALSE AND operational_date < (CURRENT_DATE - ($1::int || ' days')::interval)
           AND ($2::boolean = FALSE OR approval_status = 'APPROVED')
         RETURNING id;`,
        [days, onlyApproved]
      );
      fuelArc = await query(
        `UPDATE bus_fuel_logs
         SET is_archived = TRUE, updated_at = NOW()
         WHERE is_archived = FALSE AND operational_date < (CURRENT_DATE - ($1::int || ' days')::interval)
           AND ($2::boolean = FALSE OR approval_status = 'APPROVED')
         RETURNING id;`,
        [days, onlyApproved]
      );
    }

    const totalArchived = (tripArc.rowCount || 0) + (fuelArc.rowCount || 0);
    const updatedSettings = await query(
      `UPDATE bus_retention_settings
       SET last_archived_at = NOW(),
           last_archived_by = $1,
           last_archived_count = $2,
           updated_at = NOW()
       WHERE id = 1
       RETURNING *;`,
      [req.user?.name || req.user?.nik || 'Admin GA', totalArchived]
    );

    await writeBusAudit(req, {
      category: 'RETENTION',
      action: 'EXECUTE_DATA_ARCHIVING',
      entityType: 'bus_retention_settings',
      entityId: '1',
      afterData: { archived_trips: tripArc.rowCount, archived_fuel: fuelArc.rowCount, total: totalArchived }
    });

    res.json({
      ok: true,
      archivedTrips: tripArc.rowCount,
      archivedFuel: fuelArc.rowCount,
      totalArchived,
      retention: updatedSettings.rows[0]
    });
  }));

  // ====================================================================
  // 14. STANDALONE FUEL MANAGEMENT CRUD (MAINTANK OCR & MANUAL)
  // ====================================================================
  app.get('/api/fuel-logs', authenticateToken, handle(async (req, res) => {
    await ensureBusMonitoring();
    const startDate = String(req.query.start_date || '').slice(0, 10);
    const endDate = String(req.query.end_date || '').slice(0, 10);
    const maintank = String(req.query.maintank || '').trim();
    const hullNo = String(req.query.hull_no || '').trim().toUpperCase();

    const params = [];
    const clauses = ['COALESCE(is_archived, FALSE) = FALSE'];

    if (/^\d{4}-\d{2}-\d{2}$/.test(startDate) && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      params.push(startDate, endDate);
      clauses.push(`operational_date BETWEEN $${params.length - 1} AND $${params.length}`);
    }
    if (maintank && maintank !== 'all') {
      params.push(maintank);
      clauses.push(`COALESCE(maintank_unit, station_name) = $${params.length}`);
    }
    if (hullNo && hullNo !== 'ALL') {
      params.push(hullNo);
      clauses.push(`UPPER(COALESCE(hull_no, unit_code)) = $${params.length}`);
    }

    const result = await query(
      `SELECT *, operational_date::text as operational_date
       FROM bus_fuel_logs
       WHERE ${clauses.join(' AND ')}
       ORDER BY operational_date DESC, id DESC;`,
      params
    );
    res.json({ ok: true, data: result.rows });
  }));

  app.post('/api/fuel-logs', authenticateToken, handle(async (req, res) => {
    await ensureBusMonitoring();
    const b = req.body || {};
    const litersNum = Number(b.liters);
    if (!Number.isFinite(litersNum) || litersNum <= 0) {
      return res.status(400).json({ ok: false, error: 'Jumlah Isi (Liter) wajib diisi dan lebih dari 0.' });
    }
    const hullNo = String(b.hull_no || b.unit_code || '').trim().toUpperCase();
    if (!hullNo) {
      return res.status(400).json({ ok: false, error: 'No Lambung wajib diisi.' });
    }
    const opDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.operational_date || ''))
      ? String(b.operational_date)
      : new Date().toISOString().slice(0, 10);

    const receiptUrl = b.receipt_photo ? await resolvePhotoUrl(b.receipt_photo, 'fuel_receipt') : '';
    const hmBefore = b.hm_before !== '' && b.hm_before !== null && b.hm_before !== undefined ? Number(b.hm_before) : null;
    const hmAfter = b.hm_after !== '' && b.hm_after !== null && b.hm_after !== undefined ? Number(b.hm_after) : null;
    const hmDiff = b.hm_diff !== '' && b.hm_diff !== null && b.hm_diff !== undefined
      ? Number(b.hm_diff)
      : (hmBefore !== null && hmAfter !== null ? hmAfter - hmBefore : null);
    const fmStart = b.flowmeter_start !== '' && b.flowmeter_start !== null && b.flowmeter_start !== undefined ? Number(b.flowmeter_start) : null;
    const fmEnd = b.flowmeter_end !== '' && b.flowmeter_end !== null && b.flowmeter_end !== undefined ? Number(b.flowmeter_end) : null;
    const fmDiff = b.flowmeter_diff !== '' && b.flowmeter_diff !== null && b.flowmeter_diff !== undefined ? Number(b.flowmeter_diff) : litersNum;
    const avgCons = b.avg_consumption !== '' && b.avg_consumption !== null && b.avg_consumption !== undefined ? Number(b.avg_consumption) : null;
    const driverName = String(b.driver_name_receipt || b.driver_name || 'Driver').trim();
    const submissionId = b.client_submission_id || `FUEL-ADM-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

    const result = await query(
      `INSERT INTO bus_fuel_logs (
        client_submission_id, operational_date, driver_nik, driver_name, vendor_code,
        unit_code, odometer_km, liters, amount_idr, is_full_tank, station_name,
        receipt_photo_url, driver_notes, approval_status,
        receipt_no, maintank_unit, hull_no, hm_before, hm_after, hm_diff,
        flowmeter_start, flowmeter_end, flowmeter_diff, avg_consumption,
        time_in, time_out, duration, fuelman_name, driver_name_receipt, department,
        ocr_confidence, ocr_raw_text
      ) VALUES (
        $1, $2, $3, $4, 'PT. TDK',
        $5, $6, $7, 0, FALSE, $8,
        $9, $10, $11,
        $12, $13, $14, $15, $16, $17,
        $18, $19, $20, $21,
        $22, $23, $24, $25, $26, $27,
        $28, $29
      ) RETURNING *, operational_date::text as operational_date;`,
      [
        submissionId, opDate, req.user?.nik || '-', driverName,
        hullNo, hmAfter ?? 0, litersNum, b.maintank_unit || 'MAINTANK',
        receiptUrl, b.notes || b.driver_notes || null, b.approval_status || 'PENDING',
        b.receipt_no || null, b.maintank_unit || null, hullNo, hmBefore, hmAfter, hmDiff,
        fmStart, fmEnd, fmDiff, avgCons,
        b.time_in || null, b.time_out || null, b.duration || null,
        b.fuelman_name || null, driverName, b.department || 'HRGA',
        b.ocr_confidence ? Number(b.ocr_confidence) : null, b.ocr_raw_text || null
      ]
    );
    res.json({ ok: true, data: result.rows[0] });
  }));

  app.put('/api/fuel-logs/:id', authenticateToken, handle(async (req, res) => {
    await ensureBusMonitoring();
    const id = Number(req.params.id);
    const b = req.body || {};
    const existing = (await query('SELECT * FROM bus_fuel_logs WHERE id = $1;', [id])).rows[0];
    if (!existing) return res.status(404).json({ ok: false, error: 'Data fuel tidak ditemukan.' });

    const litersNum = b.liters !== undefined ? Number(b.liters) : Number(existing.liters);
    if (!Number.isFinite(litersNum) || litersNum <= 0) {
      return res.status(400).json({ ok: false, error: 'Jumlah Isi (Liter) wajib lebih dari 0.' });
    }
    const hullNo = String(b.hull_no ?? existing.hull_no ?? existing.unit_code ?? '').trim().toUpperCase();
    const opDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.operational_date || ''))
      ? String(b.operational_date)
      : String(existing.operational_date).slice(0, 10);

    const hmBefore = b.hm_before !== undefined ? (b.hm_before === '' || b.hm_before === null ? null : Number(b.hm_before)) : existing.hm_before;
    const hmAfter = b.hm_after !== undefined ? (b.hm_after === '' || b.hm_after === null ? null : Number(b.hm_after)) : existing.hm_after;
    const hmDiff = b.hm_diff !== undefined ? (b.hm_diff === '' || b.hm_diff === null ? null : Number(b.hm_diff)) : existing.hm_diff;
    const fmStart = b.flowmeter_start !== undefined ? (b.flowmeter_start === '' || b.flowmeter_start === null ? null : Number(b.flowmeter_start)) : existing.flowmeter_start;
    const fmEnd = b.flowmeter_end !== undefined ? (b.flowmeter_end === '' || b.flowmeter_end === null ? null : Number(b.flowmeter_end)) : existing.flowmeter_end;
    const fmDiff = b.flowmeter_diff !== undefined ? (b.flowmeter_diff === '' || b.flowmeter_diff === null ? null : Number(b.flowmeter_diff)) : existing.flowmeter_diff;
    const avgCons = b.avg_consumption !== undefined ? (b.avg_consumption === '' || b.avg_consumption === null ? null : Number(b.avg_consumption)) : existing.avg_consumption;
    const driverName = b.driver_name_receipt !== undefined ? String(b.driver_name_receipt).trim() : (existing.driver_name_receipt || existing.driver_name);
    const receiptUrl = b.receipt_photo ? await resolvePhotoUrl(b.receipt_photo, 'fuel_receipt') : existing.receipt_photo_url;

    const updated = await query(
      `UPDATE bus_fuel_logs
       SET operational_date = $1,
           receipt_no = $2,
           maintank_unit = $3,
           station_name = COALESCE($3, station_name),
           hull_no = $4,
           unit_code = $4,
           hm_before = $5,
           hm_after = $6,
           odometer_km = COALESCE($6, odometer_km),
           hm_diff = $7,
           liters = $8,
           flowmeter_start = $9,
           flowmeter_end = $10,
           flowmeter_diff = $11,
           avg_consumption = $12,
           time_in = $13,
           time_out = $14,
           duration = $15,
           fuelman_name = $16,
           driver_name_receipt = $17,
           driver_name = $17,
           department = $18,
           driver_notes = $19,
           approval_status = $20,
           receipt_photo_url = $21,
           updated_at = NOW()
       WHERE id = $22
       RETURNING *, operational_date::text as operational_date;`,
      [
        opDate,
        b.receipt_no ?? existing.receipt_no,
        b.maintank_unit ?? existing.maintank_unit,
        hullNo,
        hmBefore,
        hmAfter,
        hmDiff,
        litersNum,
        fmStart,
        fmEnd,
        fmDiff,
        avgCons,
        b.time_in ?? existing.time_in,
        b.time_out ?? existing.time_out,
        b.duration ?? existing.duration,
        b.fuelman_name ?? existing.fuelman_name,
        driverName,
        b.department ?? existing.department,
        b.notes ?? b.driver_notes ?? existing.driver_notes,
        b.approval_status ?? existing.approval_status,
        receiptUrl,
        id
      ]
    );
    res.json({ ok: true, data: updated.rows[0] });
  }));

  app.delete('/api/fuel-logs/:id', authenticateToken, handle(async (req, res) => {
    await ensureBusMonitoring();
    const id = Number(req.params.id);
    await query('DELETE FROM bus_fuel_logs WHERE id = $1;', [id]);
    res.json({ ok: true });
  }));
}
