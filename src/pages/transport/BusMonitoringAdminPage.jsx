import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { busApi } from '../../lib/busApi';
import * as XLSX from 'xlsx';
import {
  Bus, Fuel, ShieldAlert, CheckCircle2, Clock, MapPin, Users, Building2,
  Calendar, FileText, Camera, AlertTriangle, RefreshCw, Plus, Trash2, Edit3,
  Download, Search, Filter, Eye, Check, X, RotateCcw, Archive, Shield,
  Smartphone, ExternalLink, Navigation, Gauge, Layers, Lock
} from 'lucide-react';

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: Bus },
  { id: 'history', label: 'Riwayat', icon: Clock },
  { id: 'approval', label: 'Approval', icon: CheckCircle2 },
  { id: 'suspicious', label: 'Anomali', icon: ShieldAlert },
  { id: 'master', label: 'Master Data', icon: Building2 },
  { id: 'schedule', label: 'Sesi & Geofence', icon: MapPin },
  { id: 'reports', label: 'Laporan', icon: FileText },
  { id: 'audit', label: 'Audit & Retensi', icon: Shield },
];

export default function BusMonitoringAdminPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [selectedVendor, setSelectedVendor] = useState('ALL');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  // Store state from backend
  const [store, setStore] = useState({
    vendors: [],
    locations: [],
    units: [],
    accounts: [],
    assignments: [],
    sessions: [],
    tripLogs: [],
    fuelLogs: [],
    dailyApprovals: [],
    retention: {},
    auditLogs: [],
  });

  // Preview Media Modal (Odometer, Struk Fuel, Berita Acara)
  const [mediaModal, setMediaModal] = useState(null);

  // Approval / Revision Modal
  const [approvalModal, setApprovalModal] = useState(null);

  // Daily Batch Approval Form
  const [dailyForm, setDailyForm] = useState({
    operational_date: new Date().toISOString().slice(0, 10),
    unit_id: '',
    status: 'APPROVED',
    notes: ''
  });

  // Master Data Forms
  const [vendorForm, setVendorForm] = useState({ id: null, code: '', name: '', pic_name: '', pic_phone: '', address: '', site: 'LBCT' });
  const [accountForm, setAccountForm] = useState({ id: null, nik: '', name: '', phone: '', role: 'driver_bus', vendor_code: 'TDK', license_number: '', license_expiry: '', site: 'LBCT', password: '' });
  const [unitForm, setUnitForm] = useState({ id: null, unit_code: '', plate_number: '', unit_name: '', vendor_code: 'TDK', capacity: 45, site: 'LBCT', clock_in_location_id: '', clock_out_location_id: '', last_odometer_km: 0, tank_capacity_liters: 250, status: 'Active', notes: '' });
  const [assignForm, setAssignForm] = useState({ driver_id: '', unit_id: '', is_primary: true });
  const [sessionForm, setSessionForm] = useState({ id: null, session_code: '', session_name: '', session_type: 'PAGI', unit_id: '', vendor_code: 'TDK', start_time: '05:30', end_time: '08:30', cross_midnight: false, requires_passenger_count: true, route_description: '' });
  const [locationForm, setLocationForm] = useState({ id: null, code: '', name: '', site: 'LBCT', location_type: 'BOTH', latitude: -3.316694, longitude: 114.590111, radius_meters: 250, notes: '' });
  const [retentionForm, setRetentionForm] = useState({ active_retention_days: 180, photo_retention_days: 90, audit_retention_days: 365, auto_archive_enabled: true, archive_only_approved: true });

  const userVendorLock = useMemo(() => {
    const v = String(user?.vendor_code || 'ALL').toUpperCase();
    const r = String(user?.role || '').toLowerCase();
    if (r === 'admin' || r === 'ga_admin' || r === 'ga_gl' || v === 'ALL') return null;
    return v;
  }, [user]);

  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await busApi.getBootstrap({
        vendor: userVendorLock || selectedVendor,
        includeArchived
      });
      if (res.ok && res.data) {
        setStore(res.data);
        if (res.data.retention) {
          setRetentionForm({
            active_retention_days: res.data.retention.active_retention_days || 180,
            photo_retention_days: res.data.retention.photo_retention_days || 90,
            audit_retention_days: res.data.retention.audit_retention_days || 365,
            auto_archive_enabled: res.data.retention.auto_archive_enabled !== false,
            archive_only_approved: res.data.retention.archive_only_approved !== false,
          });
        }
      }
    } catch (err) {
      toast.error('Gagal memuat data pengawasan bus: ' + err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(() => loadData(true), 20000);
    return () => clearInterval(interval);
  }, [selectedVendor, includeArchived]);

  // Filtered Trip Logs & Fuel Logs
  const filteredTrips = useMemo(() => {
    return (store.tripLogs || []).filter((t) => {
      if (selectedVendor !== 'ALL' && t.vendor_code !== selectedVendor) return false;
      if (dateFilter && t.operational_date !== dateFilter) return false;
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        return (
          String(t.unit_code || '').toLowerCase().includes(q) ||
          String(t.driver_name || '').toLowerCase().includes(q) ||
          String(t.driver_nik || '').toLowerCase().includes(q) ||
          String(t.session_name || '').toLowerCase().includes(q) ||
          String(t.plate_number || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [store.tripLogs, selectedVendor, dateFilter, searchTerm]);

  const filteredFuels = useMemo(() => {
    return (store.fuelLogs || []).filter((f) => {
      if (selectedVendor !== 'ALL' && f.vendor_code !== selectedVendor) return false;
      if (dateFilter && f.operational_date !== dateFilter) return false;
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        return (
          String(f.unit_code || '').toLowerCase().includes(q) ||
          String(f.driver_name || '').toLowerCase().includes(q) ||
          String(f.station_name || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [store.fuelLogs, selectedVendor, dateFilter, searchTerm]);

  // Dashboard Summary Metrics
  const summary = useMemo(() => {
    const activeUnits = (store.units || []).filter((u) => u.status === 'Active' && (selectedVendor === 'ALL' || u.vendor_code === selectedVendor));
    const activeClockedIn = filteredTrips.filter((t) => t.trip_status === 'CLOCKED_IN');
    const totalKm = filteredTrips.reduce((acc, t) => acc + (Number(t.km_total) || 0), 0);
    const totalPassengers = filteredTrips.reduce((acc, t) => acc + (Number(t.passenger_count) || 0), 0);
    const totalFuelLiters = filteredFuels.reduce((acc, f) => acc + (Number(f.liters) || 0), 0);
    const totalFuelIdr = filteredFuels.reduce((acc, f) => acc + (Number(f.amount_idr) || 0), 0);
    const pendingApprovals =
      filteredTrips.filter((t) => t.approval_status === 'PENDING').length +
      filteredFuels.filter((f) => f.approval_status === 'PENDING').length;
    const suspiciousOpen =
      filteredTrips.filter((t) => (t.is_suspicious_location || t.is_suspicious_km) && t.suspicious_resolution_status !== 'CLEARED').length +
      filteredFuels.filter((f) => f.is_suspicious && f.suspicious_resolution_status !== 'CLEARED').length;

    return {
      activeUnitsCount: activeUnits.length,
      totalUnitsCount: store.units?.length || 0,
      activeClockedInCount: activeClockedIn.length,
      totalTripsCount: filteredTrips.length,
      totalKm: Math.round(totalKm * 10) / 10,
      totalPassengers,
      totalFuelLiters: Math.round(totalFuelLiters * 100) / 100,
      totalFuelIdr,
      pendingApprovals,
      suspiciousOpen,
    };
  }, [store.units, filteredTrips, filteredFuels, selectedVendor]);

  // Handlers for Approval / Revision / Reject
  const handleItemDecision = async (e) => {
    e.preventDefault();
    if (!approvalModal) return;
    try {
      await busApi.approveItem({
        item_type: approvalModal.type,
        item_id: approvalModal.item.id,
        status: approvalModal.status,
        notes: approvalModal.notes,
      });
      toast.success(`Status operasional berhasil diperbarui ke ${approvalModal.status}`);
      setApprovalModal(null);
      loadData(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDailyUnitApproval = async (e) => {
    e.preventDefault();
    if (!dailyForm.unit_id || !dailyForm.operational_date) {
      return toast.warning('Pilih Tanggal dan Unit Bus terlebih dahulu');
    }
    try {
      await busApi.approveDailyUnit(dailyForm);
      toast.success('Approval Harian Per Unit & Tanggal berhasil disimpan');
      setDailyForm((prev) => ({ ...prev, notes: '' }));
      loadData(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleResolveSuspicious = async (itemType, itemId, resolutionStatus) => {
    const notes = window.prompt(
      resolutionStatus === 'CLEARED'
        ? 'Masukkan catatan verifikasi mengapa anomali ini dinyatakan Aman / Cleared:'
        : 'Masukkan catatan tindak lanjut temuan pelanggaran lokasi/KM:'
    );
    if (notes === null) return;
    try {
      await busApi.resolveSuspicious({
        item_type: itemType,
        item_id: itemId,
        resolution_status: resolutionStatus,
        resolution_notes: notes,
      });
      toast.success(`Data mencurigakan ditandai sebagai ${resolutionStatus}`);
      loadData(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Master Data Submitters
  const handleSaveVendor = async (e) => {
    e.preventDefault();
    try {
      await busApi.saveVendor(vendorForm);
      toast.success('Data vendor berhasil disimpan');
      setVendorForm({ id: null, code: '', name: '', pic_name: '', pic_phone: '', address: '', site: 'LBCT' });
      loadData(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveAccount = async (e) => {
    e.preventDefault();
    try {
      await busApi.saveAccount(accountForm);
      toast.success('Akun Supervisor/Driver berhasil disimpan');
      setAccountForm({ id: null, nik: '', name: '', phone: '', role: 'driver_bus', vendor_code: 'TDK', license_number: '', license_expiry: '', site: 'LBCT', password: '' });
      loadData(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveUnit = async (e) => {
    e.preventDefault();
    try {
      await busApi.saveUnit(unitForm);
      toast.success('Unit Bus berhasil disimpan');
      setUnitForm({ id: null, unit_code: '', plate_number: '', unit_name: '', vendor_code: 'TDK', capacity: 45, site: 'LBCT', clock_in_location_id: '', clock_out_location_id: '', last_odometer_km: 0, tank_capacity_liters: 250, status: 'Active', notes: '' });
      loadData(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleAssignDriverUnit = async (e) => {
    e.preventDefault();
    try {
      await busApi.assignDriverUnit(assignForm);
      toast.success('Pengaturan hak pakai unit driver sesuai vendor berhasil disimpan');
      setAssignForm({ driver_id: '', unit_id: '', is_primary: true });
      loadData(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveSession = async (e) => {
    e.preventDefault();
    try {
      await busApi.saveSession(sessionForm);
      toast.success('Jadwal sesi kerja unit berhasil disimpan');
      setSessionForm({ id: null, session_code: '', session_name: '', session_type: 'PAGI', unit_id: '', vendor_code: 'TDK', start_time: '05:30', end_time: '08:30', cross_midnight: false, requires_passenger_count: true, route_description: '' });
      loadData(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveLocation = async (e) => {
    e.preventDefault();
    try {
      await busApi.saveLocation(locationForm);
      toast.success('Titik lokasi & radius geofencing berhasil disimpan');
      setLocationForm({ id: null, code: '', name: '', site: 'LBCT', location_type: 'BOTH', latitude: -3.316694, longitude: 114.590111, radius_meters: 250, notes: '' });
      loadData(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Report Aggregations
  const reports = useMemo(() => {
    // 1. Laporan KM Harian per Unit
    const kmByDateUnitMap = new Map();
    filteredTrips.forEach((t) => {
      const key = `${t.operational_date}_${t.unit_code}`;
      const cur = kmByDateUnitMap.get(key) || {
        operational_date: t.operational_date,
        unit_code: t.unit_code,
        plate_number: t.plate_number,
        vendor_code: t.vendor_code,
        sessions_count: 0,
        min_km_start: Number(t.km_start) || 0,
        max_km_end: Number(t.km_end) || Number(t.km_start) || 0,
        total_km: 0,
        total_passengers: 0,
      };
      cur.sessions_count += 1;
      cur.min_km_start = Math.min(cur.min_km_start, Number(t.km_start) || cur.min_km_start);
      if (t.km_end) cur.max_km_end = Math.max(cur.max_km_end, Number(t.km_end));
      cur.total_km = Math.round((cur.total_km + (Number(t.km_total) || 0)) * 10) / 10;
      cur.total_passengers += Number(t.passenger_count) || 0;
      kmByDateUnitMap.set(key, cur);
    });

    // 2. Laporan Jumlah Penumpang per Sesi, Unit, dan Vendor
    const paxBySessionMap = new Map();
    filteredTrips.forEach((t) => {
      const key = `${t.vendor_code}_${t.unit_code}_${t.session_type}_${t.session_name}`;
      const cur = paxBySessionMap.get(key) || {
        vendor_code: t.vendor_code,
        unit_code: t.unit_code,
        session_type: t.session_type,
        session_name: t.session_name,
        trips_count: 0,
        total_passengers: 0,
        avg_passengers: 0,
      };
      cur.trips_count += 1;
      cur.total_passengers += Number(t.passenger_count) || 0;
      cur.avg_passengers = Math.round((cur.total_passengers / cur.trips_count) * 10) / 10;
      paxBySessionMap.set(key, cur);
    });

    // 3. Laporan Pemakaian Fuel per Unit dan Vendor
    const fuelByUnitMap = new Map();
    filteredFuels.forEach((f) => {
      const key = `${f.vendor_code}_${f.unit_code}`;
      const cur = fuelByUnitMap.get(key) || {
        vendor_code: f.vendor_code,
        unit_code: f.unit_code,
        plate_number: f.plate_number,
        fill_count: 0,
        full_tank_count: 0,
        total_liters: 0,
        total_amount_idr: 0,
      };
      cur.fill_count += 1;
      if (f.is_full_tank) cur.full_tank_count += 1;
      cur.total_liters = Math.round((cur.total_liters + (Number(f.liters) || 0)) * 100) / 100;
      cur.total_amount_idr += Number(f.amount_idr) || 0;
      fuelByUnitMap.set(key, cur);
    });

    // 4. Laporan Status Approval
    const approvalStats = {
      APPROVED: filteredTrips.filter((t) => t.approval_status === 'APPROVED').length + filteredFuels.filter((f) => f.approval_status === 'APPROVED').length,
      PENDING: filteredTrips.filter((t) => t.approval_status === 'PENDING').length + filteredFuels.filter((f) => f.approval_status === 'PENDING').length,
      REVISION_REQUIRED: filteredTrips.filter((t) => t.approval_status === 'REVISION_REQUIRED').length + filteredFuels.filter((f) => f.approval_status === 'REVISION_REQUIRED').length,
      REJECTED: filteredTrips.filter((t) => t.approval_status === 'REJECTED').length + filteredFuels.filter((f) => f.approval_status === 'REJECTED').length,
    };

    return {
      kmDailyList: Array.from(kmByDateUnitMap.values()),
      paxSessionList: Array.from(paxBySessionMap.values()),
      fuelUnitList: Array.from(fuelByUnitMap.values()),
      approvalStats,
    };
  }, [filteredTrips, filteredFuels]);

  const exportToExcel = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(reports.kmDailyList), 'Laporan KM Harian Unit');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(reports.paxSessionList), 'Laporan Penumpang Sesi');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(reports.fuelUnitList), 'Laporan Fuel Unit Vendor');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredTrips), 'Raw Log CI CO KM');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredFuels), 'Raw Log Fuel Bus');
    XLSX.writeFile(wb, `Laporan_Pengawasan_Bus_Fuel_${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success('Laporan Excel berhasil diunduh');
  };

  const renderStatusBadge = (status) => {
    const s = String(status || 'PENDING').toUpperCase();
    if (s === 'APPROVED') return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">APPROVED</span>;
    if (s === 'REVISION_REQUIRED') return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-700 border border-amber-200">REVISI</span>;
    if (s === 'REJECTED') return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-700 border border-rose-200">DITOLAK</span>;
    return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-100 text-sky-700 border border-sky-200">MENUNGGU</span>;
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-[var(--foreground)] tracking-tight font-display">
              Pengawasan Bus & Fuel
            </h1>
            {userVendorLock && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/10 text-amber-600 border border-amber-500/20 inline-flex items-center gap-1">
                <Lock className="w-3 h-3" /> PT. {userVendorLock}
              </span>
            )}
          </div>
          <p className="text-sm text-[var(--muted-foreground)] mt-1">
            Monitoring armada PT. TDK & PT. AMP, geofencing, odometer, penumpang, fuel, dan approval harian
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Vendor Filter */}
          {!userVendorLock && (
            <div className="inline-flex items-center bg-[var(--muted)] p-1 rounded-full border border-[var(--border)]">
              {['ALL', 'TDK', 'AMP'].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSelectedVendor(v)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
                    selectedVendor === v
                      ? 'bg-[var(--card)] text-[var(--foreground)] shadow-sm'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {v === 'ALL' ? 'Semua' : `PT. ${v}`}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => loadData()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)] text-xs font-semibold text-[var(--foreground)] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <Link
            to="/driver-bus-pwa"
            target="_blank"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--primary)] hover:opacity-95 text-white text-xs font-bold shadow-sm transition-all active:scale-95"
          >
            <Smartphone className="w-4 h-4" />
            Driver Bus PWA
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 bg-[var(--muted)] p-1 rounded-2xl border border-[var(--border)]">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                active
                  ? 'bg-[var(--card)] text-[var(--foreground)] shadow-sm'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {t.id === 'approval' && summary.pendingApprovals > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-amber-500 text-white">
                  {summary.pendingApprovals}
                </span>
              )}
              {t.id === 'suspicious' && summary.suspiciousOpen > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-rose-500 text-white">
                  {summary.suspiciousOpen}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Global Search & Date Filter Bar */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-[var(--muted-foreground)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari unit, nopol, driver, sesi, SPBU..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-end">
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--muted-foreground)] font-medium">Tanggal:</span>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg outline-none"
            />
            {dateFilter && (
              <button onClick={() => setDateFilter('')} className="text-xs text-rose-600 font-semibold hover:underline">
                Reset
              </button>
            )}
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)] cursor-pointer">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-[var(--border)]"
            />
            Tampilkan Arsip
          </label>
          <button
            onClick={exportToExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {/* ============================================================
          TAB 1: DASHBOARD RINGKASAN & AKTIVITAS DRIVER REAL-TIME
      ============================================================ */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--muted-foreground)] uppercase">Unit Bus Aktif</span>
                <Bus className="w-5 h-5 text-sky-600" />
              </div>
              <div className="text-2xl font-bold text-[var(--foreground)] mt-2">
                {summary.activeUnitsCount} <span className="text-sm font-normal text-[var(--muted-foreground)]">/ {summary.totalUnitsCount} Unit</span>
              </div>
              <p className="text-xs text-emerald-600 font-semibold mt-1">
                {summary.activeClockedInCount} Unit sedang beroperasi (Clocked In)
              </p>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--muted-foreground)] uppercase">Total KM & Sesi</span>
                <Gauge className="w-5 h-5 text-indigo-600" />
              </div>
              <div className="text-2xl font-bold text-[var(--foreground)] mt-2">
                {summary.totalKm.toLocaleString('id-ID')} <span className="text-sm font-normal">KM</span>
              </div>
              <p className="text-xs text-[var(--muted-foreground)] mt-1">
                Dari {summary.totalTripsCount} sesi Clock In/Out tercatat
              </p>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--muted-foreground)] uppercase">Total Penumpang</span>
                <Users className="w-5 h-5 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-[var(--foreground)] mt-2">
                {summary.totalPassengers.toLocaleString('id-ID')} <span className="text-sm font-normal">Orang</span>
              </div>
              <p className="text-xs text-[var(--muted-foreground)] mt-1">
                Akumulasi sesi Pagi, Sore & Custom
              </p>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--muted-foreground)] uppercase">Pemakaian Fuel</span>
                <Fuel className="w-5 h-5 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-[var(--foreground)] mt-2">
                {summary.totalFuelLiters.toLocaleString('id-ID')} <span className="text-sm font-normal">Liter</span>
              </div>
              <p className="text-xs text-amber-600 font-semibold mt-1">
                Rp {summary.totalFuelIdr.toLocaleString('id-ID')}
              </p>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--muted-foreground)] uppercase">Approval & Anomali</span>
                <ShieldAlert className="w-5 h-5 text-rose-600" />
              </div>
              <div className="text-2xl font-bold text-[var(--foreground)] mt-2">
                {summary.pendingApprovals} <span className="text-sm font-normal text-[var(--muted-foreground)]">Pending</span>
              </div>
              <p className="text-xs text-rose-600 font-semibold mt-1">
                {summary.suspiciousOpen} Data Lokasi/KM Mencurigakan
              </p>
            </div>
          </div>

          {/* Real-Time Driver Activity & Active Fleet Status */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Daftar Aktivitas Driver Secara Real-Time */}
            <div className="lg:col-span-2 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-lg font-bold text-[var(--foreground)] flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                    Daftar Aktivitas Driver Secara Real-Time
                  </h2>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Pantauan langsung sesi Clock In, Clock Out, Odometer, Penumpang & Geofencing
                  </p>
                </div>
                <span className="text-xs font-mono text-[var(--muted-foreground)]">Auto-sync 20s</span>
              </div>

              {filteredTrips.length === 0 ? (
                <div className="text-center py-12 border border-dashed border-[var(--border)] rounded-xl">
                  <Bus className="w-10 h-10 text-[var(--muted-foreground)] mx-auto mb-2 opacity-40" />
                  <p className="text-sm text-[var(--muted-foreground)]">Belum ada aktivitas perjalanan driver yang tercatat.</p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1 custom-scrollbar">
                  {filteredTrips.slice(0, 20).map((t) => (
                    <div
                      key={t.id}
                      className="p-4 rounded-xl border border-[var(--border)] bg-[var(--background)] flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-sky-500/40 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${t.vendor_code === 'TDK' ? 'bg-indigo-100 text-indigo-700' : 'bg-teal-100 text-teal-700'}`}>
                            PT. {t.vendor_code}
                          </span>
                          <span className="font-bold text-sm text-[var(--foreground)]">
                            {t.unit_code} ({t.plate_number})
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded bg-[var(--muted)] font-semibold">
                            {t.session_type} — {t.session_name}
                          </span>
                          {t.cross_midnight && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-purple-100 text-purple-700 font-bold">
                              LINTAS TENGAH MALAM
                            </span>
                          )}
                          {t.trip_status === 'CLOCKED_IN' ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500 text-white font-bold">
                              SEDANG JALAN (CLOCKED IN)
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold">
                              SELESAI (CLOCKED OUT)
                            </span>
                          )}
                          {renderStatusBadge(t.approval_status)}
                        </div>

                        <p className="text-xs text-[var(--muted-foreground)]">
                          Driver: <strong className="text-[var(--foreground)]">{t.driver_name}</strong> ({t.driver_nik}) • Tanggal: <strong>{t.operational_date}</strong>
                        </p>

                        <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                          <span>
                            <strong>CI:</strong> {new Date(t.clock_in_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} ({t.km_start} KM)
                            {t.clock_in_within_radius ? (
                              <span className="ml-1 text-emerald-600 font-semibold">✓ Geofence OK</span>
                            ) : (
                              <span className="ml-1 text-rose-600 font-semibold">⚠ Di Luar Radius ({t.clock_in_distance_m ?? '?'}m)</span>
                            )}
                          </span>
                          {t.clock_out_at && (
                            <span>
                              <strong>CO:</strong> {new Date(t.clock_out_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} ({t.km_end} KM • <strong>+{t.km_total} KM</strong>)
                            </span>
                          )}
                          <span>
                            <strong>Penumpang:</strong> {t.passenger_count || 0} org
                          </span>
                        </div>

                        {(t.is_suspicious_location || t.is_suspicious_km) && (
                          <div className="text-[11px] text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1 mt-1.5 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Flag Mencurigakan: {Array.isArray(t.suspicious_flags) ? t.suspicious_flags.join(' | ') : 'Lokasi / KM tidak wajar'}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {t.photo_odo_start_url && (
                          <button
                            onClick={() => setMediaModal({ title: `Foto Odometer Awal — ${t.unit_code}`, url: t.photo_odo_start_url, meta: `KM Awal: ${t.km_start} KM • Driver: ${t.driver_name}` })}
                            className="px-2.5 py-1.5 rounded-lg bg-[var(--muted)] hover:bg-[var(--border)] text-xs font-semibold flex items-center gap-1"
                          >
                            <Camera className="w-3.5 h-3.5 text-sky-600" /> Odo Awal
                          </button>
                        )}
                        {t.photo_odo_end_url && (
                          <button
                            onClick={() => setMediaModal({ title: `Foto Odometer Akhir — ${t.unit_code}`, url: t.photo_odo_end_url, meta: `KM Akhir: ${t.km_end} KM (+${t.km_total} KM)` })}
                            className="px-2.5 py-1.5 rounded-lg bg-[var(--muted)] hover:bg-[var(--border)] text-xs font-semibold flex items-center gap-1"
                          >
                            <Camera className="w-3.5 h-3.5 text-emerald-600" /> Odo Akhir
                          </button>
                        )}
                        <button
                          onClick={() => setApprovalModal({ type: 'TRIP', item: t, status: 'APPROVED', notes: t.approval_notes || '' })}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
                        >
                          Review
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Status Armada per Vendor (PT. TDK & PT. AMP) */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-bold text-[var(--foreground)]">Status Unit Bus per Vendor</h2>
              <div className="space-y-3">
                {(store.units || [])
                  .filter((u) => selectedVendor === 'ALL' || u.vendor_code === selectedVendor)
                  .map((u) => {
                    const activeTrip = (store.tripLogs || []).find((t) => t.unit_id === u.id && t.trip_status === 'CLOCKED_IN');
                    return (
                      <div key={u.id} className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sm text-[var(--foreground)]">{u.unit_code}</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${u.vendor_code === 'TDK' ? 'bg-indigo-100 text-indigo-700' : 'bg-teal-100 text-teal-700'}`}>
                            PT. {u.vendor_code}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          {u.plate_number} • {u.unit_name}
                        </p>
                        <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--border)]">
                          <span>Odo Terakhir: <strong>{Number(u.last_odometer_km || 0).toLocaleString('id-ID')} KM</strong></span>
                          {activeTrip ? (
                            <span className="text-emerald-600 font-bold">On-Trip ({activeTrip.driver_name})</span>
                          ) : (
                            <span className="text-[var(--muted-foreground)]">Standby Pool</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 2: RIWAYAT CI, CO, KM, PENUMPANG, DAN FUEL + FOTO
      ============================================================ */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          {/* Tabel Riwayat Sesi Perjalanan (CI, CO, KM, Penumpang, Foto Odometer) */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[var(--foreground)] mb-4">
              Riwayat Clock In, Clock Out, Odometer (KM), dan Penumpang
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)] uppercase">
                    <th className="py-3 px-3">Tanggal & Sesi</th>
                    <th className="py-3 px-3">Vendor & Unit</th>
                    <th className="py-3 px-3">Driver</th>
                    <th className="py-3 px-3">Clock In & Geofence</th>
                    <th className="py-3 px-3">Clock Out & Geofence</th>
                    <th className="py-3 px-3">KM Awal / Akhir / Total</th>
                    <th className="py-3 px-3">Penumpang</th>
                    <th className="py-3 px-3">Foto Odometer</th>
                    <th className="py-3 px-3">Status Approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredTrips.map((t) => (
                    <tr key={t.id} className="hover:bg-[var(--muted)]/40">
                      <td className="py-3 px-3">
                        <div className="font-bold text-[var(--foreground)]">{t.operational_date}</div>
                        <div className="text-[var(--muted-foreground)]">{t.session_type} ({t.session_name})</div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold">PT. {t.vendor_code}</span>
                        <div>{t.unit_code} • {t.plate_number}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold">{t.driver_name}</div>
                        <div className="text-[var(--muted-foreground)]">{t.driver_nik}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div>{new Date(t.clock_in_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</div>
                        <div className={t.clock_in_within_radius ? 'text-emerald-600' : 'text-rose-600 font-semibold'}>
                          {t.clock_in_location_name} ({t.clock_in_distance_m ?? 0}m)
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        {t.clock_out_at ? (
                          <>
                            <div>{new Date(t.clock_out_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</div>
                            <div className={t.clock_out_within_radius ? 'text-emerald-600' : 'text-rose-600 font-semibold'}>
                              {t.clock_out_location_name} ({t.clock_out_distance_m ?? 0}m)
                            </div>
                          </>
                        ) : (
                          <span className="text-amber-600 font-semibold">Masih Berjalan</span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono">
                        <div>Awal: {t.km_start}</div>
                        <div>Akhir: {t.km_end ?? '-'}</div>
                        <div className="font-bold text-sky-600">Total: {t.km_total ?? 0} KM</div>
                      </td>
                      <td className="py-3 px-3 font-bold">{t.passenger_count || 0} org</td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          {t.photo_odo_start_url && (
                            <button
                              onClick={() => setMediaModal({ title: `Odometer Awal — ${t.unit_code}`, url: t.photo_odo_start_url, meta: `KM Awal: ${t.km_start}` })}
                              className="px-2 py-1 rounded bg-sky-50 text-sky-700 border border-sky-200 font-semibold hover:bg-sky-100"
                            >
                              Odo CI
                            </button>
                          )}
                          {t.photo_odo_end_url && (
                            <button
                              onClick={() => setMediaModal({ title: `Odometer Akhir — ${t.unit_code}`, url: t.photo_odo_end_url, meta: `KM Akhir: ${t.km_end}` })}
                              className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold hover:bg-emerald-100"
                            >
                              Odo CO
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="space-y-1">
                          {renderStatusBadge(t.approval_status)}
                          {t.approval_notes && (
                            <div className="text-[11px] text-[var(--muted-foreground)] max-w-[180px] truncate" title={t.approval_notes}>
                              Catatan: {t.approval_notes}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tabel Riwayat Pengisian Fuel, Foto Struk Fuel & Berita Acara */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[var(--foreground)] mb-4">
              Riwayat Pengisian Fuel Bus, Tampilan Foto Struk Fuel & Berita Acara Full Tank
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)] uppercase">
                    <th className="py-3 px-3">Tanggal & No Nota</th>
                    <th className="py-3 px-3">Maintank & No Lambung</th>
                    <th className="py-3 px-3">HM (Sblm → Terkini)</th>
                    <th className="py-3 px-3">Liter & Flowmeter</th>
                    <th className="py-3 px-3">Fuelman & Driver</th>
                    <th className="py-3 px-3">Nota Fuel</th>
                    <th className="py-3 px-3">Approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredFuels.map((f) => (
                    <tr key={f.id} className="hover:bg-[var(--muted)]/40">
                      <td className="py-3 px-3">
                        <div className="font-bold font-mono">{f.operational_date}</div>
                        <div className="text-[11px] font-mono text-[var(--primary)]">{f.receipt_no || '-'}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold">{f.hull_no || f.unit_code}</div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {f.maintank_unit || f.station_name || '-'}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono">
                        {f.hm_before !== null && f.hm_before !== undefined ? (
                          <div>
                            <span className="font-bold">{Number(f.hm_before).toLocaleString('id-ID')}</span>
                            {' → '}
                            <span className="font-bold">{Number(f.hm_after || f.odometer_km).toLocaleString('id-ID')}</span>
                            {f.hm_diff !== null && (
                              <div className="text-[11px] text-[var(--muted-foreground)]">Selisih: {f.hm_diff}</div>
                            )}
                          </div>
                        ) : (
                          <span className="font-bold">{Number(f.odometer_km || 0).toLocaleString('id-ID')}</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-amber-600">
                          {f.liters} Liter {f.avg_consumption ? `(${f.avg_consumption} km/L)` : ''}
                        </div>
                        {f.flowmeter_start && (
                          <div className="text-[11px] font-mono text-[var(--muted-foreground)]">
                            FM: {f.flowmeter_start} → {f.flowmeter_end}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold">{f.driver_name_receipt || f.driver_name}</div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          Fuelman: {f.fuelman_name || '-'}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {f.receipt_photo_url && (
                            <button
                              onClick={() => setMediaModal({ title: `Nota Fuel — ${f.hull_no || f.unit_code}`, url: f.receipt_photo_url, meta: `${f.receipt_no || ''} • ${f.liters} Liter` })}
                              className="px-2.5 py-1 rounded bg-amber-50 text-amber-700 border border-amber-200 font-semibold hover:bg-amber-100"
                            >
                              Lihat Nota
                            </button>
                          )}
                          {f.berita_acara_url && (
                            <button
                              onClick={() => setMediaModal({ title: `Berita Acara — ${f.unit_code}`, url: f.berita_acara_url, meta: `Driver: ${f.driver_name} • Tanggal: ${f.operational_date}` })}
                              className="px-2.5 py-1 rounded bg-purple-50 text-purple-700 border border-purple-200 font-semibold hover:bg-purple-100"
                            >
                              Berita Acara
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          {renderStatusBadge(f.approval_status)}
                          <button
                            onClick={() => setApprovalModal({ type: 'FUEL', item: f, status: 'APPROVED', notes: f.approval_notes || '' })}
                            className="px-2.5 py-1 rounded bg-sky-600 text-white font-bold hover:bg-sky-700"
                          >
                            Verifikasi
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 3: APPROVAL DATA OPERASIONAL DRIVER
      ============================================================ */}
      {activeTab === 'approval' && (() => {
        const queueItems = [
          ...filteredTrips.map((t) => ({
            uid: `trip-${t.id}`,
            type: 'TRIP',
            item: t,
            date: t.operational_date,
            unit_code: t.unit_code,
            vendor_code: t.vendor_code,
            driver_name: t.driver_name,
            driver_nik: t.driver_nik,
            status: t.approval_status || 'PENDING',
            notes: t.approval_notes || '',
            summary: `${t.session_name || '-'} • ${t.km_start} → ${t.km_end ?? '?'} (${t.km_total ?? 0} KM) • ${t.passenger_count ?? 0} pax`,
          })),
          ...filteredFuels.map((f) => ({
            uid: `fuel-${f.id}`,
            type: 'FUEL',
            item: f,
            date: f.operational_date,
            unit_code: f.unit_code,
            vendor_code: f.vendor_code,
            driver_name: f.driver_name,
            driver_nik: f.driver_nik,
            status: f.approval_status || 'PENDING',
            notes: f.approval_notes || '',
            summary: `Odo ${f.odometer_km} KM • ${f.liters} L • Rp ${Number(f.amount_idr || 0).toLocaleString('id-ID')}${f.is_full_tank ? ' • Full Tank' : ''}`,
          })),
        ].sort((a, b) => {
          const rank = (s) => (s === 'PENDING' ? 0 : s === 'REVISION_REQUIRED' ? 1 : 2);
          const diff = rank(a.status) - rank(b.status);
          if (diff !== 0) return diff;
          return String(b.date || '').localeCompare(String(a.date || ''));
        });

        return (
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[var(--foreground)] font-display">
                  Approval Data Operasional
                </h2>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Klik baris pengajuan driver untuk melihat detail lengkap dan melakukan Approve, Revisi, atau Reject.
                </p>
              </div>
              <span className="text-xs font-semibold text-[var(--muted-foreground)]">
                Total: {queueItems.length} pengajuan ({queueItems.filter((x) => x.status === 'PENDING').length} menunggu)
              </span>
            </div>

            <div className="overflow-x-auto border border-[var(--border)] rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[var(--muted)]/50 text-[var(--muted-foreground)] font-bold uppercase tracking-wider border-b border-[var(--border)]">
                  <tr>
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4">Tipe</th>
                    <th className="py-3 px-4">Unit & Vendor</th>
                    <th className="py-3 px-4">Driver</th>
                    <th className="py-3 px-4">Ringkasan Data</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {queueItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-[var(--muted-foreground)]">
                        Belum ada data pengajuan dari driver.
                      </td>
                    </tr>
                  ) : (
                    queueItems.map((row) => (
                      <tr
                        key={row.uid}
                        onClick={() => setApprovalModal({ type: row.type, item: row.item, status: row.status === 'PENDING' ? 'APPROVED' : row.status, notes: row.notes })}
                        className="hover:bg-[var(--muted)]/40 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-bold whitespace-nowrap">{row.date}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${row.type === 'TRIP' ? 'bg-sky-100 text-sky-700' : 'bg-amber-100 text-amber-700'}`}>
                            {row.type === 'TRIP' ? 'TRIP SESI' : 'FUEL BUS'}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-semibold">
                          {row.unit_code} <span className="text-[var(--muted-foreground)] font-normal">(PT. {row.vendor_code})</span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">{row.driver_name}</td>
                        <td className="py-3 px-4">
                          <div>{row.summary}</div>
                          {row.notes && (
                            <div className="text-[11px] text-amber-700 mt-0.5">Catatan: {row.notes}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">{renderStatusBadge(row.status)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* ============================================================
          TAB 4: PENANGANAN DATA LOKASI ATAU KM YANG MENCURIGAKAN
      ============================================================ */}
      {activeTab === 'suspicious' && (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[var(--foreground)] flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-rose-600" />
              Penanganan Data Lokasi Geofencing atau KM Odometer yang Mencurigakan
            </h2>
            <p className="text-xs text-[var(--muted-foreground)]">
              Sistem secara otomatis mendeteksi Clock In/Out di luar radius geofence, akurasi GPS tidak wajar, lompatan KM odometer, atau liter pengisian fuel melebihi kapasitas tangki.
            </p>
          </div>

          <div className="space-y-3">
            {filteredTrips
              .filter((t) => t.is_suspicious_location || t.is_suspicious_km)
              .map((t) => (
                <div key={`sus-trip-${t.id}`} className="p-4 rounded-xl border border-rose-200 bg-rose-50/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                        ANOMALI TRIP / GEOFENCE / KM
                      </span>
                      <span className="font-bold text-sm">
                        {t.operational_date} • {t.unit_code} (PT. {t.vendor_code})
                      </span>
                      <span className="px-2 py-0.5 rounded text-xs font-bold bg-white border">
                        Status Tinjauan: {t.suspicious_resolution_status}
                      </span>
                    </div>
                    <p className="text-xs">
                      Driver: <strong>{t.driver_name}</strong> ({t.driver_nik}) • KM Awal: {t.km_start} → KM Akhir: {t.km_end ?? '-'}
                    </p>
                    <div className="text-xs text-rose-700 font-semibold">
                      Detail Temuan: {Array.isArray(t.suspicious_flags) ? t.suspicious_flags.join(' • ') : 'Indikasi anomali lokasi/KM'}
                    </div>
                    {t.suspicious_resolution_notes && (
                      <p className="text-xs text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200">
                        Hasil Tinjauan ({t.suspicious_resolved_by}): {t.suspicious_resolution_notes}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleResolveSuspicious('TRIP', t.id, 'CLEARED')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      Tandai Aman (Cleared)
                    </button>
                    <button
                      onClick={() => handleResolveSuspicious('TRIP', t.id, 'CONFIRMED_VIOLATION')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                    >
                      Konfirmasi Pelanggaran
                    </button>
                    <button
                      onClick={() => setApprovalModal({ type: 'TRIP', item: t, status: 'REVISION_REQUIRED', notes: 'Mohon perbaiki data KM/Odometer karena terdeteksi tidak wajar.' })}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                    >
                      Minta Revisi Driver
                    </button>
                  </div>
                </div>
              ))}

            {filteredFuels
              .filter((f) => f.is_suspicious)
              .map((f) => (
                <div key={`sus-fuel-${f.id}`} className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-amber-600 text-white text-[10px] font-bold">
                        ANOMALI PENGISIAN FUEL
                      </span>
                      <span className="font-bold text-sm">
                        {f.operational_date} • {f.unit_code} (PT. {f.vendor_code})
                      </span>
                      <span className="px-2 py-0.5 rounded text-xs font-bold bg-white border">
                        Status: {f.suspicious_resolution_status}
                      </span>
                    </div>
                    <p className="text-xs">
                      Driver: <strong>{f.driver_name}</strong> • Pengisian: <strong>{f.liters} Liter</strong> pada Odo {f.odometer_km} KM
                    </p>
                    <div className="text-xs text-amber-800 font-semibold">
                      Detail Temuan: {Array.isArray(f.suspicious_flags) ? f.suspicious_flags.join(' • ') : 'Volume fuel mencurigakan'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleResolveSuspicious('FUEL', f.id, 'CLEARED')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      Tandai Aman (Cleared)
                    </button>
                    <button
                      onClick={() => handleResolveSuspicious('FUEL', f.id, 'CONFIRMED_VIOLATION')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                    >
                      Konfirmasi Pelanggaran
                    </button>
                  </div>
                </div>
              ))}

            {filteredTrips.filter((t) => t.is_suspicious_location || t.is_suspicious_km).length === 0 &&
              filteredFuels.filter((f) => f.is_suspicious).length === 0 && (
                <div className="text-center py-12 text-sm text-[var(--muted-foreground)]">
                  Tidak ada data lokasi atau KM mencurigakan saat ini.
                </div>
              )}
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 5: MASTER VENDOR (TDK & AMP), UNIT BUS, AKUN SUPERVISOR/DRIVER & ASSIGNMENT
      ============================================================ */}
      {activeTab === 'master' && (
        <div className="space-y-8">
          {/* Row 1: Manajemen Vendor PT. TDK & PT. AMP + Manajemen Unit Bus */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Manajemen Vendor PT. TDK & PT. AMP */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-bold text-[var(--foreground)]">Manajemen Vendor (PT. TDK & PT. AMP)</h2>
              <form onSubmit={handleSaveVendor} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Kode Vendor (mis: TDK / AMP)"
                  value={vendorForm.code}
                  onChange={(e) => setVendorForm({ ...vendorForm, code: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  required
                />
                <input
                  type="text"
                  placeholder="Nama Perusahaan (PT. TDK / PT. AMP)"
                  value={vendorForm.name}
                  onChange={(e) => setVendorForm({ ...vendorForm, name: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  required
                />
                <input
                  type="text"
                  placeholder="Nama Koordinator / PIC Vendor"
                  value={vendorForm.pic_name}
                  onChange={(e) => setVendorForm({ ...vendorForm, pic_name: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                />
                <input
                  type="text"
                  placeholder="No. Telepon / WA PIC"
                  value={vendorForm.pic_phone}
                  onChange={(e) => setVendorForm({ ...vendorForm, pic_phone: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                />
                <button type="submit" className="sm:col-span-2 py-2 bg-[var(--primary)] text-white text-xs font-bold rounded-lg">
                  {vendorForm.id ? 'Update Vendor' : 'Simpan Vendor'}
                </button>
              </form>

              <div className="space-y-2 pt-2">
                {(store.vendors || []).map((v) => (
                  <div key={v.id} className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-sm">{v.name} ({v.code})</span>
                      <div className="text-[var(--muted-foreground)]">PIC: {v.pic_name || '-'} • Telp: {v.pic_phone || '-'}</div>
                    </div>
                    <button
                      onClick={() => setVendorForm(v)}
                      className="px-2.5 py-1 rounded bg-[var(--muted)] hover:bg-[var(--border)] font-semibold"
                    >
                      Edit
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Manajemen Unit Bus Berdasarkan Vendor & Pengaturan Lokasi CI/CO per Unit */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-bold text-[var(--foreground)]">
                Manajemen Unit Bus Berdasarkan Vendor & Lokasi CI/CO
              </h2>
              <form onSubmit={handleSaveUnit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Kode Unit (mis: BUS-TDK-03)"
                  value={unitForm.unit_code}
                  onChange={(e) => setUnitForm({ ...unitForm, unit_code: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  required
                />
                <input
                  type="text"
                  placeholder="Nomor Polisi (mis: DA 7015 TDK)"
                  value={unitForm.plate_number}
                  onChange={(e) => setUnitForm({ ...unitForm, plate_number: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  required
                />
                <input
                  type="text"
                  placeholder="Nama / Tipe Bus"
                  value={unitForm.unit_name}
                  onChange={(e) => setUnitForm({ ...unitForm, unit_name: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  required
                />
                <select
                  value={unitForm.vendor_code}
                  onChange={(e) => setUnitForm({ ...unitForm, vendor_code: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg font-bold"
                >
                  {(store.vendors || []).map((v) => (
                    <option key={v.code} value={v.code}>{v.name} ({v.code})</option>
                  ))}
                </select>
                <select
                  value={unitForm.clock_in_location_id}
                  onChange={(e) => setUnitForm({ ...unitForm, clock_in_location_id: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                >
                  <option value="">-- Lokasi Geofence Clock In --</option>
                  {(store.locations || []).map((l) => (
                    <option key={l.id} value={l.id}>{l.name} (Radius {l.radius_meters}m)</option>
                  ))}
                </select>
                <select
                  value={unitForm.clock_out_location_id}
                  onChange={(e) => setUnitForm({ ...unitForm, clock_out_location_id: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                >
                  <option value="">-- Lokasi Geofence Clock Out --</option>
                  {(store.locations || []).map((l) => (
                    <option key={l.id} value={l.id}>{l.name} (Radius {l.radius_meters}m)</option>
                  ))}
                </select>
                <input
                  type="number"
                  placeholder="KM Odometer Awal/Terakhir"
                  value={unitForm.last_odometer_km}
                  onChange={(e) => setUnitForm({ ...unitForm, last_odometer_km: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                />
                <input
                  type="number"
                  placeholder="Kapasitas Tangki Solar (Liter)"
                  value={unitForm.tank_capacity_liters}
                  onChange={(e) => setUnitForm({ ...unitForm, tank_capacity_liters: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                />
                <button type="submit" className="sm:col-span-2 py-2 bg-[var(--primary)] text-white text-xs font-bold rounded-lg">
                  {unitForm.id ? 'Update Unit Bus' : 'Tambah Unit Bus'}
                </button>
              </form>

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {(store.units || []).map((u) => (
                  <div key={u.id} className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold">[PT. {u.vendor_code}] {u.unit_code} — {u.plate_number}</div>
                      <div className="text-[var(--muted-foreground)]">
                        {u.unit_name} • CI: {u.clock_in_location_name || '-'} • CO: {u.clock_out_location_name || '-'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setUnitForm({
                          ...u,
                          clock_in_location_id: u.clock_in_location_id || '',
                          clock_out_location_id: u.clock_out_location_id || '',
                        })}
                        className="px-2 py-1 rounded bg-[var(--muted)] font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        onClick={async () => {
                          if (window.confirm(`Hapus unit ${u.unit_code}?`)) {
                            await busApi.deleteUnit(u.id);
                            loadData(true);
                          }
                        }}
                        className="px-2 py-1 rounded bg-rose-50 text-rose-600 font-semibold"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Row 2: Manajemen Akun Supervisor & Driver Berdasarkan Vendor + Pengaturan Unit yang Dapat Digunakan Driver */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Manajemen Akun Supervisor & Driver */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-bold text-[var(--foreground)]">
                Manajemen Akun Supervisor & Driver Berdasarkan Vendor
              </h2>
              <form onSubmit={handleSaveAccount} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="NIK Login (mis: DRV-TDK-03)"
                  value={accountForm.nik}
                  onChange={(e) => setAccountForm({ ...accountForm, nik: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  required
                />
                <input
                  type="text"
                  placeholder="Nama Lengkap"
                  value={accountForm.name}
                  onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  required
                />
                <select
                  value={accountForm.role}
                  onChange={(e) => setAccountForm({ ...accountForm, role: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg font-bold"
                >
                  <option value="driver_bus">Driver Bus (PWA)</option>
                  <option value="supervisor_bus">Supervisor Bus Vendor</option>
                </select>
                <select
                  value={accountForm.vendor_code}
                  onChange={(e) => setAccountForm({ ...accountForm, vendor_code: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg font-bold"
                >
                  {(store.vendors || []).map((v) => (
                    <option key={v.code} value={v.code}>{v.name} ({v.code})</option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="No. HP / WhatsApp"
                  value={accountForm.phone}
                  onChange={(e) => setAccountForm({ ...accountForm, phone: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                />
                <input
                  type="text"
                  placeholder="No. SIM B1/B2 Umum (Driver)"
                  value={accountForm.license_number}
                  onChange={(e) => setAccountForm({ ...accountForm, license_number: e.target.value })}
                  className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                />
                <input
                  type="password"
                  placeholder={accountForm.id ? 'Password Baru (kosongkan jika tetap)' : 'Password Login (default: Bus12345)'}
                  value={accountForm.password}
                  onChange={(e) => setAccountForm({ ...accountForm, password: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                />
                <button type="submit" className="sm:col-span-2 py-2 bg-[var(--primary)] text-white text-xs font-bold rounded-lg">
                  {accountForm.id ? 'Update Akun' : 'Buat Akun Supervisor / Driver'}
                </button>
              </form>

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {(store.accounts || []).map((a) => (
                  <div key={a.id} className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold">
                        [{a.role === 'supervisor_bus' ? 'SUPERVISOR' : 'DRIVER'}] {a.name} ({a.nik})
                      </div>
                      <div className="text-[var(--muted-foreground)]">
                        Vendor: <strong>PT. {a.vendor_code}</strong> • Telp: {a.phone || '-'} {a.license_number ? `• SIM: ${a.license_number}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setAccountForm({ ...a, password: '' })}
                        className="px-2 py-1 rounded bg-[var(--muted)] font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        onClick={async () => {
                          if (window.confirm(`Hapus akun ${a.name}?`)) {
                            await busApi.deleteAccount(a.id);
                            loadData(true);
                          }
                        }}
                        className="px-2 py-1 rounded bg-rose-50 text-rose-600 font-semibold"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Pengaturan Unit yang Dapat Digunakan Driver Sesuai Vendor */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-bold text-[var(--foreground)]">
                Pengaturan Unit yang Dapat Digunakan Driver Sesuai Vendor
              </h2>
              <p className="text-xs text-[var(--muted-foreground)]">
                Sistem memvalidasi bahwa Driver PT. TDK hanya dapat dipasangkan ke unit bus PT. TDK, dan Driver PT. AMP hanya ke unit bus PT. AMP.
              </p>
              <form onSubmit={handleAssignDriverUnit} className="space-y-3">
                <select
                  value={assignForm.driver_id}
                  onChange={(e) => setAssignForm({ ...assignForm, driver_id: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  required
                >
                  <option value="">-- Pilih Driver Bus --</option>
                  {(store.accounts || [])
                    .filter((a) => a.role === 'driver_bus')
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        [PT. {d.vendor_code}] {d.name} ({d.nik})
                      </option>
                    ))}
                </select>

                <select
                  value={assignForm.unit_id}
                  onChange={(e) => setAssignForm({ ...assignForm, unit_id: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  required
                >
                  <option value="">-- Pilih Unit Bus (Vendor yang Sama) --</option>
                  {(store.units || []).map((u) => (
                    <option key={u.id} value={u.id}>
                      [PT. {u.vendor_code}] {u.unit_code} — {u.plate_number}
                    </option>
                  ))}
                </select>

                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assignForm.is_primary}
                    onChange={(e) => setAssignForm({ ...assignForm, is_primary: e.target.checked })}
                  />
                  Jadikan Unit Utama (Default saat Driver Login PWA)
                </label>

                <button type="submit" className="w-full py-2 bg-[var(--primary)] text-white text-xs font-bold rounded-lg">
                  Simpan Otorisasi Unit Driver
                </button>
              </form>

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1 pt-2">
                {(store.assignments || []).map((asg) => (
                  <div key={asg.id} className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold">[PT. {asg.vendor_code}] {asg.driver_name} ({asg.driver_nik})</span>
                      <div className="text-[var(--muted-foreground)]">
                        Unit Diizinkan: <strong>{asg.unit_code}</strong> ({asg.plate_number}) {asg.is_primary ? '• ★ Unit Utama' : ''}
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        await busApi.removeDriverUnit(asg.id);
                        loadData(true);
                      }}
                      className="px-2 py-1 rounded bg-rose-50 text-rose-600 font-semibold"
                    >
                      Cabut
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 6: JADWAL SESI KERJA UNIT (PAGI, SORE, CUSTOM, LINTAS TENGAH MALAM) & GEOFENCE
      ============================================================ */}
      {activeTab === 'schedule' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Pengaturan Jadwal Sesi Kerja Unit (Pagi, Sore, Custom, Lintas Tengah Malam) */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-[var(--foreground)]">
              Pengaturan Jadwal Sesi Kerja Unit (Pagi, Sore, Custom & Lintas Tengah Malam)
            </h2>
            <form onSubmit={handleSaveSession} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Kode Sesi (mis: SES-PAGI-01)"
                value={sessionForm.session_code}
                onChange={(e) => setSessionForm({ ...sessionForm, session_code: e.target.value })}
                className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                required
              />
              <input
                type="text"
                placeholder="Nama Sesi Kerja"
                value={sessionForm.session_name}
                onChange={(e) => setSessionForm({ ...sessionForm, session_name: e.target.value })}
                className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                required
              />
              <select
                value={sessionForm.session_type}
                onChange={(e) => setSessionForm({
                  ...sessionForm,
                  session_type: e.target.value,
                  cross_midnight: e.target.value === 'MIDNIGHT' ? true : sessionForm.cross_midnight
                })}
                className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg font-bold"
              >
                <option value="PAGI">Sesi Pagi</option>
                <option value="SORE">Sesi Sore</option>
                <option value="CUSTOM">Sesi Custom</option>
                <option value="MIDNIGHT">Sesi Lintas Tengah Malam</option>
              </select>
              <select
                value={sessionForm.vendor_code}
                onChange={(e) => setSessionForm({ ...sessionForm, vendor_code: e.target.value })}
                className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
              >
                <option value="TDK">PT. TDK</option>
                <option value="AMP">PT. AMP</option>
              </select>
              <select
                value={sessionForm.unit_id}
                onChange={(e) => setSessionForm({ ...sessionForm, unit_id: e.target.value })}
                className="sm:col-span-2 px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
              >
                <option value="">-- Berlaku untuk Semua Unit Vendor Terkait (Atau Pilih 1 Unit Spesifik) --</option>
                {(store.units || []).map((u) => (
                  <option key={u.id} value={u.id}>[PT. {u.vendor_code}] {u.unit_code} — {u.plate_number}</option>
                ))}
              </select>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Jam Mulai Sesi</label>
                <input
                  type="time"
                  value={sessionForm.start_time}
                  onChange={(e) => setSessionForm({ ...sessionForm, start_time: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Jam Selesai Sesi</label>
                <input
                  type="time"
                  value={sessionForm.end_time}
                  onChange={(e) => setSessionForm({ ...sessionForm, end_time: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  required
                />
              </div>
              <input
                type="text"
                placeholder="Rute Perjalanan (mis: Mess LBCT -> Jetty Port)"
                value={sessionForm.route_description}
                onChange={(e) => setSessionForm({ ...sessionForm, route_description: e.target.value })}
                className="sm:col-span-2 px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
              />
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={sessionForm.cross_midnight}
                  onChange={(e) => setSessionForm({ ...sessionForm, cross_midnight: e.target.checked })}
                />
                Sesi Lintas Tengah Malam (Clock Out di hari berikutnya)
              </label>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={sessionForm.requires_passenger_count}
                  onChange={(e) => setSessionForm({ ...sessionForm, requires_passenger_count: e.target.checked })}
                />
                Wajib Input Jumlah Penumpang
              </label>
              <button type="submit" className="sm:col-span-2 py-2 bg-[var(--primary)] text-white text-xs font-bold rounded-lg">
                {sessionForm.id ? 'Update Jadwal Sesi' : 'Simpan Jadwal Sesi Kerja'}
              </button>
            </form>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {(store.sessions || []).map((s) => (
                <div key={s.id} className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-700 font-bold text-[10px]">{s.session_type}</span>
                      <span className="font-bold">[PT. {s.vendor_code || 'ALL'}] {s.session_name} ({s.session_code})</span>
                      {s.cross_midnight && <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-bold">Lintas Malam</span>}
                    </div>
                    <div className="text-[var(--muted-foreground)] mt-0.5">
                      Jam: <strong>{s.start_time} - {s.end_time}</strong> • Unit: {s.unit_code || 'Semua Unit Vendor'} • Rute: {s.route_description || '-'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => setSessionForm({ ...s, unit_id: s.unit_id || '' })} className="px-2 py-1 rounded bg-[var(--muted)] font-semibold">Edit</button>
                    <button
                      onClick={async () => {
                        await busApi.deleteSession(s.id);
                        loadData(true);
                      }}
                      className="px-2 py-1 rounded bg-rose-50 text-rose-600 font-semibold"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Pengaturan Lokasi Clock In & Clock Out + Radius Geofencing per Lokasi */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-[var(--foreground)]">
              Pengaturan Titik Lokasi Clock In/Out & Radius Geofencing
            </h2>
            <form onSubmit={handleSaveLocation} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Kode Lokasi (mis: LOC-GATE-01)"
                value={locationForm.code}
                onChange={(e) => setLocationForm({ ...locationForm, code: e.target.value })}
                className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                required
              />
              <input
                type="text"
                placeholder="Nama Lokasi Geofence"
                value={locationForm.name}
                onChange={(e) => setLocationForm({ ...locationForm, name: e.target.value })}
                className="px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                required
              />
              <div>
                <label className="block text-[11px] font-semibold mb-1">Latitude GPS</label>
                <input
                  type="number"
                  step="any"
                  value={locationForm.latitude}
                  onChange={(e) => setLocationForm({ ...locationForm, latitude: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Longitude GPS</label>
                <input
                  type="number"
                  step="any"
                  value={locationForm.longitude}
                  onChange={(e) => setLocationForm({ ...locationForm, longitude: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Radius Geofencing (Meter)</label>
                <input
                  type="number"
                  value={locationForm.radius_meters}
                  onChange={(e) => setLocationForm({ ...locationForm, radius_meters: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg font-bold"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Peruntukan Titik</label>
                <select
                  value={locationForm.location_type}
                  onChange={(e) => setLocationForm({ ...locationForm, location_type: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
                >
                  <option value="BOTH">Clock In & Clock Out</option>
                  <option value="CLOCK_IN">Khusus Clock In</option>
                  <option value="CLOCK_OUT">Khusus Clock Out</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition((pos) => {
                      setLocationForm((prev) => ({
                        ...prev,
                        latitude: Number(pos.coords.latitude.toFixed(6)),
                        longitude: Number(pos.coords.longitude.toFixed(6)),
                      }));
                      toast.success('Koordinat GPS saat ini berhasil diambil');
                    });
                  }
                }}
                className="py-2 px-3 rounded-lg border border-sky-300 bg-sky-50 text-sky-700 text-xs font-bold"
              >
                Gunakan Koordinat GPS Saat Ini
              </button>
              <button type="submit" className="py-2 bg-[var(--primary)] text-white text-xs font-bold rounded-lg">
                {locationForm.id ? 'Update Lokasi Geofence' : 'Simpan Lokasi Geofence'}
              </button>
            </form>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {(store.locations || []).map((loc) => (
                <div key={loc.id} className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold">{loc.name} ({loc.code})</div>
                    <div className="text-[var(--muted-foreground)] font-mono">
                      Lat: {loc.latitude}, Lng: {loc.longitude} • <strong>Radius: {loc.radius_meters} Meter</strong> ({loc.location_type})
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => setLocationForm(loc)} className="px-2 py-1 rounded bg-[var(--muted)] font-semibold">Edit</button>
                    <button
                      onClick={async () => {
                        await busApi.deleteLocation(loc.id);
                        loadData(true);
                      }}
                      className="px-2 py-1 rounded bg-rose-50 text-rose-600 font-semibold"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 7: LAPORAN KM HARIAN, PENUMPANG, FUEL, DAN STATUS APPROVAL
      ============================================================ */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          {/* 4. Laporan Status Approval */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-xs font-bold text-emerald-700">DISETUJUI (APPROVED)</div>
              <div className="text-2xl font-bold text-emerald-900 mt-1">{reports.approvalStats.APPROVED}</div>
            </div>
            <div className="p-4 rounded-xl bg-sky-50 border border-sky-200">
              <div className="text-xs font-bold text-sky-700">MENUNGGU (PENDING)</div>
              <div className="text-2xl font-bold text-sky-900 mt-1">{reports.approvalStats.PENDING}</div>
            </div>
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-xs font-bold text-amber-700">PERLU REVISI DRIVER</div>
              <div className="text-2xl font-bold text-amber-900 mt-1">{reports.approvalStats.REVISION_REQUIRED}</div>
            </div>
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200">
              <div className="text-xs font-bold text-rose-700">DITOLAK (REJECTED)</div>
              <div className="text-2xl font-bold text-rose-900 mt-1">{reports.approvalStats.REJECTED}</div>
            </div>
          </div>

          {/* 1. Laporan KM Harian per Unit */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[var(--foreground)] mb-3">1. Laporan KM Harian per Unit</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)] uppercase">
                    <th className="py-2.5 px-3">Tanggal</th>
                    <th className="py-2.5 px-3">Vendor</th>
                    <th className="py-2.5 px-3">Unit Bus</th>
                    <th className="py-2.5 px-3">Jumlah Sesi</th>
                    <th className="py-2.5 px-3">KM Awal</th>
                    <th className="py-2.5 px-3">KM Akhir</th>
                    <th className="py-2.5 px-3">Total Jarak Tempuh</th>
                    <th className="py-2.5 px-3">Total Penumpang</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {reports.kmDailyList.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-3 font-bold">{row.operational_date}</td>
                      <td className="py-2.5 px-3 font-bold">PT. {row.vendor_code}</td>
                      <td className="py-2.5 px-3">{row.unit_code} ({row.plate_number})</td>
                      <td className="py-2.5 px-3">{row.sessions_count} Sesi</td>
                      <td className="py-2.5 px-3 font-mono">{row.min_km_start} KM</td>
                      <td className="py-2.5 px-3 font-mono">{row.max_km_end} KM</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-sky-600">{row.total_km} KM</td>
                      <td className="py-2.5 px-3 font-bold">{row.total_passengers} org</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 2. Laporan Jumlah Penumpang per Sesi, Unit, dan Vendor */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[var(--foreground)] mb-3">
              2. Laporan Jumlah Penumpang per Sesi, Unit, dan Vendor
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)] uppercase">
                    <th className="py-2.5 px-3">Vendor</th>
                    <th className="py-2.5 px-3">Unit Bus</th>
                    <th className="py-2.5 px-3">Tipe Sesi</th>
                    <th className="py-2.5 px-3">Nama Sesi</th>
                    <th className="py-2.5 px-3">Total Trip</th>
                    <th className="py-2.5 px-3">Total Penumpang</th>
                    <th className="py-2.5 px-3">Rata-Rata / Sesi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {reports.paxSessionList.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-3 font-bold">PT. {row.vendor_code}</td>
                      <td className="py-2.5 px-3 font-semibold">{row.unit_code}</td>
                      <td className="py-2.5 px-3">{row.session_type}</td>
                      <td className="py-2.5 px-3">{row.session_name}</td>
                      <td className="py-2.5 px-3">{row.trips_count}</td>
                      <td className="py-2.5 px-3 font-bold text-emerald-600">{row.total_passengers} org</td>
                      <td className="py-2.5 px-3">{row.avg_passengers} org/trip</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 3. Laporan Pemakaian Fuel per Unit dan Vendor */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[var(--foreground)] mb-3">
              3. Laporan Pemakaian Fuel per Unit dan Vendor
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)] uppercase">
                    <th className="py-2.5 px-3">Vendor</th>
                    <th className="py-2.5 px-3">Unit Bus</th>
                    <th className="py-2.5 px-3">Frekuensi Isi</th>
                    <th className="py-2.5 px-3">Pengisian Full Tank (BA)</th>
                    <th className="py-2.5 px-3">Total Liter Solar</th>
                    <th className="py-2.5 px-3">Total Biaya Fuel (IDR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {reports.fuelUnitList.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-3 font-bold">PT. {row.vendor_code}</td>
                      <td className="py-2.5 px-3 font-semibold">{row.unit_code} ({row.plate_number})</td>
                      <td className="py-2.5 px-3">{row.fill_count} kali</td>
                      <td className="py-2.5 px-3">{row.full_tank_count} kali Full Tank</td>
                      <td className="py-2.5 px-3 font-bold text-amber-600">{row.total_liters} Liter</td>
                      <td className="py-2.5 px-3 font-mono font-bold">Rp {row.total_amount_idr.toLocaleString('id-ID')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 8: AUDIT LOG, PEMBATASAN AKSES (RBAC) & RETENSI / ARSIP DATA
      ============================================================ */}
      {activeTab === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Pengaturan Retensi & Arsip Data + RBAC Matrix */}
          <div className="space-y-6">
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
              <h2 className="text-lg font-bold text-[var(--foreground)] flex items-center gap-2">
                <Archive className="w-5 h-5 text-sky-600" />
                Pengaturan Retensi & Arsip Data
              </h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await busApi.updateRetention(retentionForm);
                  toast.success('Kebijakan retensi & arsip berhasil diperbarui');
                  loadData(true);
                }}
                className="space-y-3 text-xs"
              >
                <div>
                  <label className="block font-bold mb-1">Masa Retensi Data Operasional Aktif (Hari)</label>
                  <input
                    type="number"
                    value={retentionForm.active_retention_days}
                    onChange={(e) => setRetentionForm({ ...retentionForm, active_retention_days: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Masa Retensi Foto Odometer & Struk (Hari)</label>
                  <input
                    type="number"
                    value={retentionForm.photo_retention_days}
                    onChange={(e) => setRetentionForm({ ...retentionForm, photo_retention_days: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Masa Retensi Audit Log (Hari)</label>
                  <input
                    type="number"
                    value={retentionForm.audit_retention_days}
                    onChange={(e) => setRetentionForm({ ...retentionForm, audit_retention_days: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-lg"
                  />
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={retentionForm.archive_only_approved}
                    onChange={(e) => setRetentionForm({ ...retentionForm, archive_only_approved: e.target.checked })}
                  />
                  Hanya arsipkan data yang sudah berstatus APPROVED
                </label>
                <button type="submit" className="w-full py-2 bg-[var(--primary)] text-white font-bold rounded-lg">
                  Simpan Kebijakan Retensi
                </button>
              </form>

              <div className="pt-3 border-t border-[var(--border)] space-y-2">
                <button
                  onClick={async () => {
                    const res = await busApi.executeRetention({});
                    toast.success(`Arsip selesai: ${res.totalArchived || 0} data dipindahkan ke arsip.`);
                    loadData(true);
                  }}
                  className="w-full py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg"
                >
                  Jalankan Pengarsipan Sekarang
                </button>
                <button
                  onClick={async () => {
                    const res = await busApi.executeRetention({ unarchive: true });
                    toast.success(`Pulihkan arsip: ${res.restoredTrips} trip & ${res.restoredFuel} fuel dikembalikan.`);
                    loadData(true);
                  }}
                  className="w-full py-2 border border-[var(--border)] hover:bg-[var(--muted)] text-xs font-semibold rounded-lg"
                >
                  Pulihkan Semua Data Arsip
                </button>
              </div>
            </div>

            {/* Pembatasan Akses Berdasarkan Peran dan Vendor */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-3 text-xs">
              <h3 className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-600" />
                Matriks Pembatasan Akses (Peran & Vendor)
              </h3>
              <div className="space-y-2 text-[var(--muted-foreground)]">
                <div className="p-2.5 rounded-lg bg-[var(--background)] border border-[var(--border)]">
                  <strong className="text-[var(--foreground)]">1. Admin GA Core (ALL Vendor):</strong> Akses penuh master vendor PT. TDK & PT. AMP, geofencing, approval harian, audit log, dan kebijakan retensi.
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--background)] border border-[var(--border)]">
                  <strong className="text-[var(--foreground)]">2. Supervisor Vendor (PT. TDK / PT. AMP):</strong> Hanya dapat melihat unit, driver, jadwal sesi, dan aktivitas operasional pada vendornya sendiri.
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--background)] border border-[var(--border)]">
                  <strong className="text-[var(--foreground)]">3. Driver Bus PWA:</strong> Akses aplikasi terpisah <code>/driver-bus-pwa</code>, hanya dapat memilih unit aktif dari vendor yang sama, CI/CO, fuel, dan memperbaiki revisi miliknya.
                </div>
              </div>
            </div>
          </div>

          {/* Audit Log Perubahan Akun, Master Data, Transaksi & Approval */}
          <div className="lg:col-span-2 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[var(--foreground)] mb-4">
              Audit Log Perubahan Akun, Master Data, Transaksi, dan Approval
            </h2>
            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)] uppercase">
                    <th className="py-2.5 px-3">Waktu</th>
                    <th className="py-2.5 px-3">Pelaku & Role</th>
                    <th className="py-2.5 px-3">Kategori</th>
                    <th className="py-2.5 px-3">Aksi & Entitas</th>
                    <th className="py-2.5 px-3">Rincian Perubahan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {(store.auditLogs || []).map((log) => (
                    <tr key={log.id} className="hover:bg-[var(--muted)]/40">
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold">{log.actor_name} ({log.actor_nik})</div>
                        <div className="text-[var(--muted-foreground)]">{log.actor_role} • Vendor: {log.vendor_scope}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-[var(--muted)] font-bold text-[10px]">
                          {log.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-sky-600">{log.action}</div>
                        <div className="text-[var(--muted-foreground)]">{log.entity_type} #{log.entity_id}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] max-w-xs truncate" title={JSON.stringify(log.after_data || log.before_data)}>
                        {JSON.stringify(log.after_data || log.before_data || {})}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL TAMPILAN FOTO ODOMETER, STRUK FUEL & BERITA ACARA
      ============================================================ */}
      {mediaModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
              <div>
                <h3 className="font-bold text-base text-[var(--foreground)]">{mediaModal.title}</h3>
                <p className="text-xs text-[var(--muted-foreground)]">{mediaModal.meta}</p>
              </div>
              <button
                onClick={() => setMediaModal(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--muted)] text-[var(--muted-foreground)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 bg-slate-950 flex items-center justify-center max-h-[75vh] overflow-auto">
              {String(mediaModal.url).endsWith('.pdf') ? (
                <iframe src={mediaModal.url} title={mediaModal.title} className="w-full h-[60vh] bg-white rounded" />
              ) : (
                <img src={mediaModal.url} alt={mediaModal.title} className="max-h-[65vh] rounded-xl object-contain" />
              )}
            </div>
            <div className="px-6 py-3 bg-[var(--background)] border-t border-[var(--border)] flex justify-end gap-2">
              <a
                href={mediaModal.url}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold"
              >
                Buka Ukuran Penuh
              </a>
              <button
                onClick={() => setMediaModal(null)}
                className="px-4 py-1.5 rounded-lg border border-[var(--border)] text-xs font-bold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL KEPUTUSAN APPROVAL / REVISI / PENOLAKAN
      ============================================================ */}
      {approvalModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div>
                <h3 className="font-bold text-base text-[var(--foreground)] font-display">
                  Detail & Keputusan ({approvalModal.type === 'TRIP' ? 'Sesi Perjalanan' : 'Pengisian Fuel'})
                </h3>
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  {approvalModal.item.operational_date} • {approvalModal.item.unit_code} (PT. {approvalModal.item.vendor_code})
                </p>
              </div>
              <button onClick={() => setApprovalModal(null)} className="p-1.5 rounded-lg hover:bg-[var(--muted)]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-[var(--muted)]/40 border border-[var(--border)] text-xs grid grid-cols-2 gap-2.5">
              <div>
                <span className="text-[var(--muted-foreground)]">Driver:</span>{' '}
                <strong>{approvalModal.item.driver_name}</strong> ({approvalModal.item.driver_nik})
              </div>
              <div>
                <span className="text-[var(--muted-foreground)]">Status Saat Ini:</span>{' '}
                {renderStatusBadge(approvalModal.item.approval_status)}
              </div>
              {approvalModal.type === 'TRIP' ? (
                <>
                  <div><span className="text-[var(--muted-foreground)]">Sesi:</span> <strong>{approvalModal.item.session_name || '-'}</strong></div>
                  <div><span className="text-[var(--muted-foreground)]">Penumpang:</span> <strong>{approvalModal.item.passenger_count ?? 0} org</strong></div>
                  <div><span className="text-[var(--muted-foreground)]">KM Awal → Akhir:</span> <strong>{approvalModal.item.km_start} → {approvalModal.item.km_end ?? '?'}</strong></div>
                  <div><span className="text-[var(--muted-foreground)]">Total Jarak:</span> <strong>{approvalModal.item.km_total ?? 0} KM</strong></div>
                  {approvalModal.item.is_suspicious && (
                    <div className="col-span-2 text-rose-600 font-semibold">
                      Anomali: {approvalModal.item.suspicious_reason || 'Terdeteksi anomali lokasi/KM'}
                    </div>
                  )}
                  {(approvalModal.item.photo_start_url || approvalModal.item.photo_end_url) && (
                    <div className="col-span-2 flex flex-wrap gap-2 pt-1">
                      {approvalModal.item.photo_start_url && (
                        <button
                          type="button"
                          onClick={() => setPhotoModal({ title: 'Foto Odometer Awal', url: approvalModal.item.photo_start_url })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] hover:bg-[var(--muted)] font-semibold"
                        >
                          <Camera className="w-3.5 h-3.5 text-[var(--primary)]" /> Odometer Awal
                        </button>
                      )}
                      {approvalModal.item.photo_end_url && (
                        <button
                          type="button"
                          onClick={() => setPhotoModal({ title: 'Foto Odometer Akhir', url: approvalModal.item.photo_end_url })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] hover:bg-[var(--muted)] font-semibold"
                        >
                          <Camera className="w-3.5 h-3.5 text-[var(--primary)]" /> Odometer Akhir
                        </button>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div><span className="text-[var(--muted-foreground)]">Odometer:</span> <strong>{approvalModal.item.odometer_km} KM</strong></div>
                  <div><span className="text-[var(--muted-foreground)]">Volume Fuel:</span> <strong>{approvalModal.item.liters} Liter</strong></div>
                  <div><span className="text-[var(--muted-foreground)]">Nominal:</span> <strong>Rp {Number(approvalModal.item.amount_idr || 0).toLocaleString('id-ID')}</strong></div>
                  <div><span className="text-[var(--muted-foreground)]">Full Tank:</span> <strong>{approvalModal.item.is_full_tank ? 'Ya' : 'Tidak'}</strong></div>
                  {(approvalModal.item.receipt_photo_url || approvalModal.item.berita_acara_url) && (
                    <div className="col-span-2 flex flex-wrap gap-2 pt-1">
                      {approvalModal.item.receipt_photo_url && (
                        <button
                          type="button"
                          onClick={() => setPhotoModal({ title: 'Foto Struk Fuel', url: approvalModal.item.receipt_photo_url })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] hover:bg-[var(--muted)] font-semibold"
                        >
                          <Camera className="w-3.5 h-3.5 text-[var(--primary)]" /> Struk Fuel
                        </button>
                      )}
                      {approvalModal.item.berita_acara_url && (
                        <button
                          type="button"
                          onClick={() => setPhotoModal({ title: 'Berita Acara Full Tank', url: approvalModal.item.berita_acara_url })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] hover:bg-[var(--muted)] font-semibold"
                        >
                          <FileText className="w-3.5 h-3.5 text-[var(--primary)]" /> Berita Acara
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <form onSubmit={handleItemDecision} className="space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5">Keputusan</label>
                <div className="grid grid-cols-3 bg-[var(--muted)] p-1 rounded-full border border-[var(--border)]">
                  {[
                    { value: 'APPROVED', label: 'Approve' },
                    { value: 'REVISION_REQUIRED', label: 'Revisi' },
                    { value: 'REJECTED', label: 'Reject' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setApprovalModal({ ...approvalModal, status: opt.value })}
                      className={`py-1.5 rounded-full text-xs font-bold transition-all ${
                        approvalModal.status === opt.value
                          ? 'bg-[var(--card)] text-[var(--foreground)] shadow-sm'
                          : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">
                  Catatan Alasan Revisi atau Penolakan (Wajib jika Revisi/Tolak)
                </label>
                <textarea
                  rows={3}
                  value={approvalModal.notes}
                  onChange={(e) => setApprovalModal({ ...approvalModal, notes: e.target.value })}
                  placeholder="Contoh: Foto odometer akhir buram, mohon unggah ulang foto odometer..."
                  className="w-full px-3 py-2 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setApprovalModal(null)}
                  className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-bold"
                >
                  Simpan Keputusan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
