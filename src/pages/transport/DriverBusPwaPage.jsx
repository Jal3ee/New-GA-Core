import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { toast } from 'sonner';
import {
  busApi,
  savePwaSession,
  clearPwaSession,
  getPwaUser,
  getBusAuthToken,
  haversineDistanceMeters,
  compressImageFileToBase64,
} from '../../lib/busApi';
import {
  Bus, Fuel, MapPin, Camera, CheckCircle2, AlertTriangle, Wifi, WifiOff,
  RefreshCw, LogOut, User, Clock, Navigation, ShieldAlert, FileText,
  Upload, Edit3, Check, X, Lock, Smartphone, Gauge, Users, ChevronRight
} from 'lucide-react';

const OFFLINE_QUEUE_KEY = 'gacore_driver_bus_offline_queue_v1';
const DRAFT_FORM_KEY = 'gacore_driver_bus_active_draft_v1';
const SUBMITTED_IDS_KEY = 'gacore_driver_bus_submitted_ids_v1';

function loadOfflineQueue() {
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveOfflineQueue(list) {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(list));
  } catch (e) {
    console.warn('Offline queue storage warning:', e);
  }
}

function getSubmittedIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem(SUBMITTED_IDS_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

function markSubmittedId(id) {
  try {
    const set = getSubmittedIds();
    set.add(id);
    const arr = Array.from(set).slice(-200);
    localStorage.setItem(SUBMITTED_IDS_KEY, JSON.stringify(arr));
  } catch {}
}

export default function DriverBusPwaPage() {
  // PWA Auth State
  const [driver, setDriver] = useState(() => getPwaUser());
  const [nikInput, setNikInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Navigation Tabs inside Driver Bus PWA
  const [activeTab, setActiveTab] = useState('session'); // 'session' | 'fuel' | 'revision' | 'history' | 'profile'

  // Network & Offline Sync State
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [offlineQueue, setOfflineQueue] = useState(() => loadOfflineQueue());
  const [syncing, setSyncing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // GPS & Suspicious Location Detection State
  const [gps, setGps] = useState({
    lat: null,
    lng: null,
    accuracy: null,
    speed: null,
    timestamp: null,
    loading: false,
    error: null,
    suspiciousFlags: [],
  });
  const prevGpsRef = useRef(null);

  // Backend Data Store
  const [store, setStore] = useState({
    vendors: [],
    units: [],
    assignments: [],
    sessions: [],
    tripLogs: [],
    fuelLogs: [],
    locations: [],
  });

  // Active Selected Unit & Session
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState('');

  // Clock In / Clock Out Form Draft (Persisted automatically when offline)
  const [tripForm, setTripForm] = useState(() => {
    try {
      const saved = localStorage.getItem(DRAFT_FORM_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      operational_date: new Date().toISOString().slice(0, 10),
      km_start: '',
      photo_odo_start: '',
      km_end: '',
      photo_odo_end: '',
      passenger_count: '',
      driver_notes: '',
    };
  });

  // Fuel Form Draft
  const [fuelForm, setFuelForm] = useState({
    operational_date: new Date().toISOString().slice(0, 10),
    odometer_km: '',
    liters: '',
    amount_idr: '',
    is_full_tank: false,
    station_name: 'Solar Industri / Fuel Station Site',
    receipt_photo: '',
    berita_acara_file: '',
    driver_notes: '',
  });

  // Revision Modal for fixing returned items from Admin
  const [reviseModal, setReviseModal] = useState(null);

  // Register Service Worker for Standalone Driver Bus PWA
  useEffect(() => {
    document.title = 'Driver Bus PWA — Operasional & Fuel';
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw-driver-bus.js').catch(() => {});
    }
  }, []);

  // Save draft to localStorage automatically so nothing is lost on internet disconnect
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_FORM_KEY, JSON.stringify(tripForm));
    } catch {}
  }, [tripForm]);

  // Acquire & Validate GPS + Suspicious Location Detection
  const refreshGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGps((prev) => ({ ...prev, error: 'Perangkat tidak mendukung GPS Geolocation' }));
      return;
    }
    setGps((prev) => ({ ...prev, loading: true, error: null }));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed } = pos.coords;
        const now = pos.timestamp || Date.now();
        const flags = [];

        // 1. Deteksi akurasi GPS mencurigakan (terlalu tidak akurat > 250m atau tepat 0m indikasi fake GPS)
        if (accuracy > 250) {
          flags.push(`LOW_GPS_ACCURACY (${Math.round(accuracy)}m)`);
        }
        if (accuracy === 0) {
          flags.push('SUSPICIOUS_ZERO_GPS_ACCURACY (Indikasi Mock GPS)');
        }

        // 2. Deteksi lompatan kecepatan teleportasi dari titik GPS sebelumnya (> 160 km/jam)
        if (prevGpsRef.current && prevGpsRef.current.lat) {
          const distM = haversineDistanceMeters(prevGpsRef.current.lat, prevGpsRef.current.lng, latitude, longitude);
          const dtSec = Math.max(1, (now - prevGpsRef.current.timestamp) / 1000);
          const speedKmh = (distM / dtSec) * 3.6;
          if (distM > 500 && speedKmh > 160) {
            flags.push(`GPS_TELEPORT_DETECTED (${Math.round(distM)}m dalam ${Math.round(dtSec)}s)`);
          }
        }

        prevGpsRef.current = { lat: latitude, lng: longitude, timestamp: now };
        setGps({
          lat: Number(latitude.toFixed(6)),
          lng: Number(longitude.toFixed(6)),
          accuracy: Math.round(accuracy),
          speed: speed ? Math.round(speed * 3.6) : 0,
          timestamp: now,
          loading: false,
          error: null,
          suspiciousFlags: flags,
        });
      },
      (err) => {
        setGps((prev) => ({
          ...prev,
          loading: false,
          error: `Gagal membaca GPS (${err.message}). Pastikan izin lokasi aktif.`,
          suspiciousFlags: ['GPS_PERMISSION_OR_SIGNAL_ERROR'],
        }));
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }, []);

  // Fetch Bootstrap Data for Driver's Vendor
  const fetchDriverBootstrap = useCallback(async () => {
    if (!driver || !getBusAuthToken(true)) return;
    try {
      const res = await busApi.getBootstrap({
        vendor: driver.vendor_code || 'ALL',
        preferPwa: true,
      });
      if (res.ok && res.data) {
        setStore(res.data);
        localStorage.setItem('gacore_driver_bus_cache_v1', JSON.stringify(res.data));
      }
    } catch (err) {
      // Fallback load from localStorage cache when offline
      try {
        const cached = localStorage.getItem('gacore_driver_bus_cache_v1');
        if (cached) setStore(JSON.parse(cached));
      } catch {}
    }
  }, [driver]);

  useEffect(() => {
    if (driver) {
      fetchDriverBootstrap();
      refreshGps();
    }
  }, [driver, fetchDriverBootstrap, refreshGps]);

  // Synchronize Offline Queue when connection returns
  const syncOfflineDrafts = useCallback(async () => {
    const queue = loadOfflineQueue();
    if (!queue.length || !navigator.onLine || syncing) return;
    setSyncing(true);
    const remaining = [];
    let successCount = 0;

    for (const item of queue) {
      try {
        if (item.action === 'CLOCK_IN') {
          await busApi.clockIn(item.payload, true);
        } else if (item.action === 'CLOCK_OUT') {
          await busApi.clockOut(item.tripId, item.payload, true);
        } else if (item.action === 'FUEL') {
          await busApi.submitFuel(item.payload, true);
        }
        markSubmittedId(item.id);
        successCount++;
      } catch (err) {
        // Keep in queue if network error; drop if 400 validation error after notifying
        if (!err.status || err.status >= 500) {
          remaining.push(item);
        } else {
          toast.error(`Sinkronisasi item gagal (${err.message})`);
        }
      }
    }

    saveOfflineQueue(remaining);
    setOfflineQueue(remaining);
    setSyncing(false);

    if (successCount > 0) {
      toast.success(`${successCount} draft offline berhasil disinkronkan ke server GA Core!`);
      fetchDriverBootstrap();
    }
  }, [syncing, fetchDriverBootstrap]);

  // Online / Offline Event Listeners
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      toast.success('Koneksi internet kembali aktif. Menyinkronkan data...');
      syncOfflineDrafts();
    };
    const handleOffline = () => {
      setIsOnline(false);
      toast.warning('Koneksi terputus. Mode Draft Offline diaktifkan otomatis.');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineDrafts]);

  // Filter Units allowed for this Driver from the SAME VENDOR
  const allowedUnits = useMemo(() => {
    if (!driver) return [];
    const vCode = driver.vendor_code;
    const allVendorUnits = (store.units || []).filter(
      (u) => u.status === 'Active' && (!vCode || vCode === 'ALL' || u.vendor_code === vCode)
    );
    const myAssignments = (store.assignments || []).filter(
      (a) => String(a.driver_nik || '').toUpperCase() === String(driver.nik || '').toUpperCase()
    );
    if (myAssignments.length > 0) {
      const assignedIds = new Set(myAssignments.map((a) => a.unit_id));
      const matched = allVendorUnits.filter((u) => assignedIds.has(u.id));
      if (matched.length > 0) return matched;
    }
    return allVendorUnits;
  }, [store.units, store.assignments, driver]);

  // Auto-select Primary Unit
  useEffect(() => {
    if (!selectedUnitId && allowedUnits.length > 0) {
      const myPri = (store.assignments || []).find(
        (a) => String(a.driver_nik || '').toUpperCase() === String(driver?.nik || '').toUpperCase() && a.is_primary
      );
      if (myPri && allowedUnits.some((u) => u.id === myPri.unit_id)) {
        setSelectedUnitId(String(myPri.unit_id));
      } else {
        setSelectedUnitId(String(allowedUnits[0].id));
      }
    }
  }, [allowedUnits, store.assignments, driver, selectedUnitId]);

  const currentUnit = useMemo(
    () => allowedUnits.find((u) => String(u.id) === String(selectedUnitId)) || null,
    [allowedUnits, selectedUnitId]
  );

  // Available Work Sessions for Selected Unit / Vendor
  const availableSessions = useMemo(() => {
    if (!currentUnit) return store.sessions || [];
    return (store.sessions || []).filter(
      (s) =>
        s.is_active !== false &&
        (!s.vendor_code || s.vendor_code === currentUnit.vendor_code) &&
        (!s.unit_id || Number(s.unit_id) === Number(currentUnit.id))
    );
  }, [store.sessions, currentUnit]);

  useEffect(() => {
    if (!selectedSessionId && availableSessions.length > 0) {
      setSelectedSessionId(String(availableSessions[0].id));
    }
  }, [availableSessions, selectedSessionId]);

  const currentSession = useMemo(
    () => availableSessions.find((s) => String(s.id) === String(selectedSessionId)) || null,
    [availableSessions, selectedSessionId]
  );

  // Personal Trip & Fuel History of this Driver
  const myTrips = useMemo(() => {
    if (!driver) return [];
    return (store.tripLogs || []).filter(
      (t) => String(t.driver_nik || '').toUpperCase() === String(driver.nik || '').toUpperCase()
    );
  }, [store.tripLogs, driver]);

  const myFuels = useMemo(() => {
    if (!driver) return [];
    return (store.fuelLogs || []).filter(
      (f) => String(f.driver_nik || '').toUpperCase() === String(driver.nik || '').toUpperCase()
    );
  }, [store.fuelLogs, driver]);

  // Active Clocked-In Trip for this Driver
  const activeOpenTrip = useMemo(
    () => myTrips.find((t) => t.trip_status === 'CLOCKED_IN') || null,
    [myTrips]
  );

  // Items returned by Admin needing revision
  const myRevisionItems = useMemo(() => {
    const revTrips = myTrips
      .filter((t) => t.approval_status === 'REVISION_REQUIRED' || t.approval_status === 'REJECTED')
      .map((t) => ({ itemType: 'TRIP', ...t }));
    const revFuels = myFuels
      .filter((f) => f.approval_status === 'REVISION_REQUIRED' || f.approval_status === 'REJECTED')
      .map((f) => ({ itemType: 'FUEL', ...f }));
    return [...revTrips, ...revFuels];
  }, [myTrips, myFuels]);

  // Real-time Geofence Validation Calculation for Selected Unit
  const geofenceCheck = useMemo(() => {
    if (!currentUnit || gps.lat === null || gps.lng === null) {
      return { ciDistance: null, ciValid: false, coDistance: null, coValid: false };
    }
    const ciDist =
      currentUnit.clock_in_lat != null
        ? haversineDistanceMeters(gps.lat, gps.lng, currentUnit.clock_in_lat, currentUnit.clock_in_lng)
        : 0;
    const ciRad = Number(currentUnit.clock_in_radius_m) || 250;

    const coDist =
      currentUnit.clock_out_lat != null
        ? haversineDistanceMeters(gps.lat, gps.lng, currentUnit.clock_out_lat, currentUnit.clock_out_lng)
        : 0;
    const coRad = Number(currentUnit.clock_out_radius_m) || 250;

    return {
      ciDistance: ciDist,
      ciRadius: ciRad,
      ciLocationName: currentUnit.clock_in_location_name || 'Titik Clock In',
      ciValid: ciDist !== null ? ciDist <= ciRad : true,
      coDistance: coDist,
      coRadius: coRad,
      coLocationName: currentUnit.clock_out_location_name || 'Titik Clock Out',
      coValid: coDist !== null ? coDist <= coRad : true,
    };
  }, [currentUnit, gps.lat, gps.lng]);

  // Login Handler (NIK & Password)
  const handleLogin = async (e) => {
    e.preventDefault();
    if (!nikInput.trim() || !passwordInput) {
      return toast.warning('Masukkan NIK dan Password Anda');
    }
    setAuthLoading(true);
    try {
      const res = await busApi.loginDriverPwa(nikInput.trim(), passwordInput);
      if (res.ok && res.token) {
        savePwaSession(res.token, res.data);
        setDriver(res.data);
        toast.success(`Selamat bertugas, ${res.data.name} (${res.data.vendor_name})`);
      }
    } catch (err) {
      toast.error(err.message || 'Gagal login Driver Bus PWA');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    clearPwaSession();
    setDriver(null);
    setNikInput('');
    setPasswordInput('');
  };

  // Camera File Input Handler
  const handlePhotoCapture = async (e, targetSetter) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await compressImageFileToBase64(file);
      targetSetter(base64);
      toast.success('Foto berhasil diambil & dikompresi');
    } catch (err) {
      toast.error('Gagal memproses foto kamera');
    }
  };

  // CLOCK IN SUBMIT (WITH DUPLICATE PREVENTION & OFFLINE DRAFT QUEUE)
  const handleClockIn = async (e) => {
    e.preventDefault();
    if (submitting) return; // Pencegahan submit berulang (double-tap guard)
    if (!currentUnit) return toast.warning('Pilih unit bus aktif dari vendor Anda');
    if (!tripForm.km_start) return toast.warning('Masukkan KM Awal odometer');
    if (!tripForm.photo_odo_start) return toast.warning('Ambil foto odometer awal dari kamera');

    const dedupKey = `CI_${driver.nik}_${currentUnit.id}_${selectedSessionId}_${tripForm.operational_date}_${tripForm.km_start}`;
    if (getSubmittedIds().has(dedupKey)) {
      return toast.warning('Data Clock In sesi ini sudah pernah dikirim (pencegahan submit berulang).');
    }

    const clientFlags = [...(gps.suspiciousFlags || [])];
    if (!geofenceCheck.ciValid && geofenceCheck.ciDistance !== null) {
      clientFlags.push(`OUTSIDE_CI_RADIUS (${geofenceCheck.ciDistance}m > ${geofenceCheck.ciRadius}m)`);
    }

    const payload = {
      client_submission_id: dedupKey,
      operational_date: tripForm.operational_date,
      unit_id: currentUnit.id,
      session_id: currentSession?.id || null,
      km_start: Number(tripForm.km_start),
      photo_odo_start: tripForm.photo_odo_start,
      latitude: gps.lat,
      longitude: gps.lng,
      accuracy_m: gps.accuracy,
      client_suspicious_flags: clientFlags,
      driver_notes: tripForm.driver_notes,
    };

    setSubmitting(true);
    try {
      if (!navigator.onLine) {
        const q = [...loadOfflineQueue(), { id: dedupKey, action: 'CLOCK_IN', payload, createdAt: new Date().toISOString() }];
        saveOfflineQueue(q);
        setOfflineQueue(q);
        markSubmittedId(dedupKey);
        toast.info('Internet terputus: Clock In disimpan ke Draft Offline & akan disinkronkan otomatis saat online.');
        return;
      }

      await busApi.clockIn(payload, true);
      markSubmittedId(dedupKey);
      toast.success('Clock In berhasil tercatat!');
      setTripForm((prev) => ({ ...prev, photo_odo_start: '' }));
      fetchDriverBootstrap();
    } catch (err) {
      if (!navigator.onLine || err.message?.includes('Failed to fetch')) {
        const q = [...loadOfflineQueue(), { id: dedupKey, action: 'CLOCK_IN', payload, createdAt: new Date().toISOString() }];
        saveOfflineQueue(q);
        setOfflineQueue(q);
        toast.info('Disimpan ke Draft Offline karena gangguan jaringan.');
      } else {
        toast.error(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // CLOCK OUT SUBMIT
  const handleClockOut = async (e) => {
    e.preventDefault();
    if (submitting || !activeOpenTrip) return;
    if (!tripForm.km_end) return toast.warning('Masukkan KM Akhir odometer');
    if (Number(tripForm.km_end) < Number(activeOpenTrip.km_start)) {
      return toast.error(`KM Akhir (${tripForm.km_end}) tidak boleh kurang dari KM Awal (${activeOpenTrip.km_start})`);
    }
    if (!tripForm.photo_odo_end) return toast.warning('Ambil foto odometer akhir dari kamera');
    if (tripForm.passenger_count === '') return toast.warning('Masukkan jumlah penumpang pada sesi ini');

    const dedupKey = `CO_${activeOpenTrip.id}_${tripForm.km_end}`;
    if (getSubmittedIds().has(dedupKey)) {
      return toast.warning('Clock Out sesi ini sudah dikirim sebelumnya.');
    }

    const clientFlags = [...(gps.suspiciousFlags || [])];
    if (!geofenceCheck.coValid && geofenceCheck.coDistance !== null) {
      clientFlags.push(`OUTSIDE_CO_RADIUS (${geofenceCheck.coDistance}m > ${geofenceCheck.coRadius}m)`);
    }

    const payload = {
      km_end: Number(tripForm.km_end),
      photo_odo_end: tripForm.photo_odo_end,
      passenger_count: Number(tripForm.passenger_count),
      latitude: gps.lat,
      longitude: gps.lng,
      accuracy_m: gps.accuracy,
      client_suspicious_flags: clientFlags,
      driver_notes: tripForm.driver_notes,
    };

    setSubmitting(true);
    try {
      if (!navigator.onLine) {
        const q = [...loadOfflineQueue(), { id: dedupKey, action: 'CLOCK_OUT', tripId: activeOpenTrip.id, payload, createdAt: new Date().toISOString() }];
        saveOfflineQueue(q);
        setOfflineQueue(q);
        markSubmittedId(dedupKey);
        toast.info('Internet terputus: Clock Out disimpan di Draft Offline.');
        return;
      }

      await busApi.clockOut(activeOpenTrip.id, payload, true);
      markSubmittedId(dedupKey);
      toast.success('Clock Out & Jumlah Penumpang berhasil disimpan!');
      setTripForm({
        operational_date: new Date().toISOString().slice(0, 10),
        km_start: tripForm.km_end,
        photo_odo_start: '',
        km_end: '',
        photo_odo_end: '',
        passenger_count: '',
        driver_notes: '',
      });
      fetchDriverBootstrap();
    } catch (err) {
      if (!navigator.onLine || err.message?.includes('Failed to fetch')) {
        const q = [...loadOfflineQueue(), { id: dedupKey, action: 'CLOCK_OUT', tripId: activeOpenTrip.id, payload, createdAt: new Date().toISOString() }];
        saveOfflineQueue(q);
        setOfflineQueue(q);
        toast.info('Clock Out disimpan ke Draft Offline.');
      } else {
        toast.error(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // SUBMIT PENGISIAN FUEL
  const handleFuelSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!currentUnit) return toast.warning('Pilih unit bus aktif');
    if (!fuelForm.odometer_km || !fuelForm.liters || !fuelForm.amount_idr) {
      return toast.warning('KM Odometer, Jumlah Liter, dan Nominal Fuel wajib diisi');
    }
    if (!fuelForm.receipt_photo) {
      return toast.warning('Foto Struk Fuel wajib diambil dari kamera');
    }
    if (fuelForm.is_full_tank && !fuelForm.berita_acara_file) {
      return toast.error('Wajib Upload Berita Acara saat status pengisian Full Tank dicentang!');
    }

    const dedupKey = `FUEL_${driver.nik}_${currentUnit.id}_${fuelForm.operational_date}_${fuelForm.odometer_km}_${fuelForm.liters}`;
    if (getSubmittedIds().has(dedupKey)) {
      return toast.warning('Data pengisian fuel ini sudah dikirim sebelumnya.');
    }

    const payload = {
      client_submission_id: dedupKey,
      operational_date: fuelForm.operational_date,
      unit_id: currentUnit.id,
      trip_log_id: activeOpenTrip?.id || null,
      odometer_km: Number(fuelForm.odometer_km),
      liters: Number(fuelForm.liters),
      amount_idr: Number(fuelForm.amount_idr),
      is_full_tank: Boolean(fuelForm.is_full_tank),
      station_name: fuelForm.station_name,
      receipt_photo: fuelForm.receipt_photo,
      berita_acara_file: fuelForm.berita_acara_file,
      latitude: gps.lat,
      longitude: gps.lng,
      accuracy_m: gps.accuracy,
      driver_notes: fuelForm.driver_notes,
    };

    setSubmitting(true);
    try {
      if (!navigator.onLine) {
        const q = [...loadOfflineQueue(), { id: dedupKey, action: 'FUEL', payload, createdAt: new Date().toISOString() }];
        saveOfflineQueue(q);
        setOfflineQueue(q);
        markSubmittedId(dedupKey);
        toast.info('Internet terputus: Pencatatan Fuel disimpan di Draft Offline.');
        return;
      }

      await busApi.submitFuel(payload, true);
      markSubmittedId(dedupKey);
      toast.success('Data pengisian Fuel Bus berhasil dikirim!');
      setFuelForm({
        operational_date: new Date().toISOString().slice(0, 10),
        odometer_km: '',
        liters: '',
        amount_idr: '',
        is_full_tank: false,
        station_name: 'Solar Industri / Fuel Station Site',
        receipt_photo: '',
        berita_acara_file: '',
        driver_notes: '',
      });
      fetchDriverBootstrap();
    } catch (err) {
      if (!navigator.onLine || err.message?.includes('Failed to fetch')) {
        const q = [...loadOfflineQueue(), { id: dedupKey, action: 'FUEL', payload, createdAt: new Date().toISOString() }];
        saveOfflineQueue(q);
        setOfflineQueue(q);
        toast.info('Disimpan di Draft Offline karena sinyal terputus.');
      } else {
        toast.error(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // SUBMIT PERBAIKAN DATA YANG DIKEMBALIKAN ADMIN
  const handleRevisionSubmit = async (e) => {
    e.preventDefault();
    if (!reviseModal || submitting) return;
    setSubmitting(true);
    try {
      if (reviseModal.itemType === 'TRIP') {
        await busApi.reviseTrip(reviseModal.id, {
          km_start: reviseModal.km_start,
          km_end: reviseModal.km_end,
          passenger_count: reviseModal.passenger_count,
          photo_odo_start: reviseModal.new_photo_start || undefined,
          photo_odo_end: reviseModal.new_photo_end || undefined,
          driver_notes: reviseModal.driver_notes,
        }, true);
      } else {
        await busApi.reviseFuel(reviseModal.id, {
          odometer_km: reviseModal.odometer_km,
          liters: reviseModal.liters,
          amount_idr: reviseModal.amount_idr,
          is_full_tank: reviseModal.is_full_tank,
          receipt_photo: reviseModal.new_receipt_photo || undefined,
          berita_acara_file: reviseModal.new_ba_file || undefined,
          driver_notes: reviseModal.driver_notes,
        }, true);
      }
      toast.success('Perbaikan data berhasil dikirim kembali ke Admin GA Core!');
      setReviseModal(null);
      fetchDriverBootstrap();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // ====================================================================
  // LOGIN SCREEN (STANDALONE MOBILE PWA)
  // ====================================================================
  if (!driver) {
    return (
      <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex flex-col justify-center items-center p-5">
        <div className="w-full max-w-sm bg-[var(--card)] border border-[var(--border)] rounded-3xl p-7 shadow-2xl space-y-6">
          <div className="text-center space-y-2">
            <div className="w-16 h-16 rounded-2xl bg-[var(--primary)]/10 border border-[var(--primary)]/25 flex items-center justify-center mx-auto">
              <Bus className="w-9 h-9 text-[var(--primary)]" />
            </div>
            <span className="inline-block px-3 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest bg-[var(--primary)]/10 text-[var(--primary)]">
              Standalone Mobile PWA
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--foreground)] font-display">Driver Bus PWA</h1>
            <p className="text-xs text-[var(--muted-foreground)]">
              Sistem Operasional Bus & Fuel PT. TDK dan PT. AMP — Terintegrasi GA Core
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[var(--foreground)] mb-1.5">NIK Driver / Supervisor</label>
              <input
                type="text"
                value={nikInput}
                onChange={(e) => setNikInput(e.target.value)}
                placeholder="Contoh: DRV-TDK-01 atau DRV-AMP-01"
                className="w-full px-4 py-3 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm text-[var(--foreground)] focus:border-[var(--primary)] outline-none font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--foreground)] mb-1.5">Password</label>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm text-[var(--foreground)] focus:border-[var(--primary)] outline-none"
                required
              />
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3.5 rounded-xl bg-[var(--primary)] hover:opacity-95 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-sm transition-all active:scale-98"
            >
              {authLoading ? 'Memverifikasi...' : 'Masuk Aplikasi Driver PWA'}
            </button>
          </form>

          {/* Quick Demo Credentials Helper */}
          <div className="p-3.5 rounded-2xl bg-[var(--muted)]/50 border border-[var(--border)] text-[11px] text-[var(--muted-foreground)] space-y-1.5">
            <div className="font-bold text-[var(--foreground)]">Akun Demo Driver Vendor:</div>
            <div className="flex justify-between">
              <span>• Driver PT. TDK: <code className="text-[var(--primary)]">DRV-TDK-01</code></span>
              <span>Pass: <code className="text-[var(--primary)]">Bus12345</code></span>
            </div>
            <div className="flex justify-between">
              <span>• Driver PT. AMP: <code className="text-[var(--primary)]">DRV-AMP-01</code></span>
              <span>Pass: <code className="text-[var(--primary)]">Bus12345</code></span>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => { setNikInput('DRV-TDK-01'); setPasswordInput('Bus12345'); }}
                className="flex-1 py-1.5 rounded-lg bg-[var(--muted)] hover:bg-[var(--border)] text-[var(--primary)] font-bold"
              >
                Isi Driver TDK
              </button>
              <button
                type="button"
                onClick={() => { setNikInput('DRV-AMP-01'); setPasswordInput('Bus12345'); }}
                className="flex-1 py-1.5 rounded-lg bg-[var(--muted)] hover:bg-[var(--border)] text-[var(--primary)] font-bold"
              >
                Isi Driver AMP
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ====================================================================
  // AUTHENTICATED MOBILE PWA SHELL
  // ====================================================================
  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] flex flex-col max-w-md mx-auto border-x border-[var(--border)] shadow-2xl pb-24">
      {/* Top Status App Bar */}
      <header className="sticky top-0 z-30 bg-[var(--card)]/95 backdrop-blur-md border-b border-[var(--border)] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--primary)]/10 border border-[var(--primary)]/30 flex items-center justify-center text-[var(--primary)] font-bold">
            <Bus className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm text-[var(--foreground)] truncate max-w-[140px]">{driver.name}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${driver.vendor_code === 'TDK' ? 'bg-indigo-500/20 text-indigo-700 border border-indigo-500/30' : 'bg-teal-500/20 text-[var(--primary)] border border-teal-500/30'}`}>
                PT. {driver.vendor_code}
              </span>
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)] font-mono">NIK: {driver.nik}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isOnline ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 border border-emerald-500/30">
              <Wifi className="w-3 h-3" /> Online
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-700 border border-amber-500/40">
              <WifiOff className="w-3 h-3" /> Offline Draft
            </span>
          )}
          <button
            onClick={() => { fetchDriverBootstrap(); refreshGps(); syncOfflineDrafts(); }}
            className="p-2 rounded-xl bg-[var(--muted)] text-[var(--foreground)] hover:bg-[var(--border)]"
            title="Sinkronisasi & Refresh GPS"
          >
            <RefreshCw className={`w-4 h-4 ${syncing || gps.loading ? 'animate-spin text-[var(--primary)]' : ''}`} />
          </button>
        </div>
      </header>

      {/* Offline Queue Synchronization Banner */}
      {offlineQueue.length > 0 && (
        <div className="mx-4 mt-3 p-3 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-between">
          <div className="text-xs text-amber-200">
            <strong>{offlineQueue.length} Draft Tersimpan Offline</strong>
            <div className="text-[11px] text-amber-700/80">Menunggu koneksi untuk sinkron otomatis</div>
          </div>
          <button
            onClick={syncOfflineDrafts}
            disabled={!isOnline || syncing}
            className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-bold disabled:opacity-40"
          >
            {syncing ? 'Sinkron...' : 'Sinkronkan'}
          </button>
        </div>
      )}

      {/* Active Unit Selector (Same Vendor Only) & GPS Bar */}
      <div className="px-4 pt-3 space-y-2.5">
        <div className="p-3.5 rounded-2xl bg-[var(--card)] border border-[var(--border)] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
              Unit Bus Aktif (Vendor PT. {driver.vendor_code})
            </span>
            <span className="text-[11px] text-[var(--primary)] font-mono">
              Odo: {currentUnit ? `${Number(currentUnit.last_odometer_km || 0).toLocaleString('id-ID')} KM` : '-'}
            </span>
          </div>
          <select
            value={selectedUnitId}
            onChange={(e) => setSelectedUnitId(e.target.value)}
            disabled={Boolean(activeOpenTrip)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs font-bold text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
          >
            {allowedUnits.map((u) => (
              <option key={u.id} value={u.id}>
                {u.unit_code} • {u.plate_number} ({u.unit_name})
              </option>
            ))}
          </select>

          {/* GPS & Geofencing Status Bar */}
          <div className="p-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-2">
              <Navigation className={`w-4 h-4 ${gps.lat ? 'text-emerald-700' : 'text-rose-600'}`} />
              <div>
                {gps.lat ? (
                  <>
                    <div className="font-mono text-[var(--foreground)]">
                      {gps.lat}, {gps.lng} (±{gps.accuracy}m)
                    </div>
                    <div className="text-[var(--muted-foreground)]">
                      {activeOpenTrip
                        ? `Jarak ke ${geofenceCheck.coLocationName}: ${geofenceCheck.coDistance ?? '?'}m (Radius ${geofenceCheck.coRadius}m)`
                        : `Jarak ke ${geofenceCheck.ciLocationName}: ${geofenceCheck.ciDistance ?? '?'}m (Radius ${geofenceCheck.ciRadius}m)`}
                    </div>
                  </>
                ) : (
                  <span className="text-amber-700">{gps.error || 'Mencari titik koordinat GPS...'}</span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={refreshGps}
              className="px-2.5 py-1 rounded-lg bg-[var(--muted)] text-[var(--primary)] font-bold"
            >
              Cek GPS
            </button>
          </div>

          {gps.suspiciousFlags?.length > 0 && (
            <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-[11px] text-rose-600 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>Deteksi Lokasi Mencurigakan: {gps.suspiciousFlags.join(', ')} (Ditinjau GA Core)</span>
            </div>
          )}
        </div>
      </div>

      {/* Main Content Body */}
      <main className="flex-1 px-4 pt-3 space-y-4">
        {/* ============================================================
            TAB 1: SESI KERJA, CLOCK IN & CLOCK OUT, ODOMETER & PENUMPANG
        ============================================================ */}
        {activeTab === 'session' && (
          <div className="space-y-4">
            {!activeOpenTrip ? (
              /* FORM CLOCK IN PER SESI */
              <form onSubmit={handleClockIn} className="p-4 rounded-2xl bg-[var(--card)] border border-[var(--border)] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--primary)]/10 text-[var(--primary)]">
                      MULAI SESI PERJALANAN
                    </span>
                    <h2 className="text-base font-bold text-[var(--foreground)] mt-1">Clock In Sesi Kerja</h2>
                  </div>
                  <div className={`px-2.5 py-1 rounded-xl text-[11px] font-bold ${geofenceCheck.ciValid ? 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-600 border border-rose-500/30'}`}>
                    {geofenceCheck.ciValid ? '✓ Dalam Radius Geofence' : '⚠ Di Luar Geofence'}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--foreground)] mb-1">Tanggal Operasional</label>
                  <input
                    type="date"
                    value={tripForm.operational_date}
                    onChange={(e) => setTripForm({ ...tripForm, operational_date: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--foreground)] mb-1">
                    Pilih Sesi Kerja Tersedia (Pagi / Sore / Custom / Lintas Malam)
                  </label>
                  <select
                    value={selectedSessionId}
                    onChange={(e) => setSelectedSessionId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs font-bold text-[var(--foreground)]"
                  >
                    {availableSessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        [{s.session_type}] {s.session_name} ({s.start_time} - {s.end_time}) {s.cross_midnight ? '• Lintas Malam' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--foreground)] mb-1">
                    Input KM Awal Odometer
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder={`Odo terakhir unit: ${currentUnit?.last_odometer_km || 0} KM`}
                    value={tripForm.km_start}
                    onChange={(e) => setTripForm({ ...tripForm, km_start: e.target.value })}
                    className="w-full px-3.5 py-3 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono font-bold text-[var(--foreground)]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--foreground)] mb-1.5">
                    Ambil Foto Odometer Awal dari Kamera
                  </label>
                  <label className="flex flex-col items-center justify-center p-4 rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] cursor-pointer transition-colors">
                    {tripForm.photo_odo_start ? (
                      <div className="space-y-2 text-center">
                        <img src={tripForm.photo_odo_start} alt="Odometer Awal" className="max-h-40 rounded-xl mx-auto object-cover" />
                        <span className="text-xs text-emerald-700 font-bold block">✓ Foto Odometer Awal Tersimpan (Ketuk untuk ganti)</span>
                      </div>
                    ) : (
                      <div className="text-center space-y-1 py-2">
                        <Camera className="w-8 h-8 text-[var(--primary)] mx-auto" />
                        <span className="text-xs font-bold text-[var(--foreground)] block">Buka Kamera & Foto Odometer Awal</span>
                        <span className="text-[10px] text-[var(--muted-foreground)] block">Otomatis tersimpan di draft jika sinyal putus</span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => handlePhotoCapture(e, (val) => setTripForm((prev) => ({ ...prev, photo_odo_start: val })))}
                      className="hidden"
                    />
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--foreground)] mb-1">Catatan Driver (Opsional)</label>
                  <input
                    type="text"
                    placeholder="Kondisi bus / keterangan rute..."
                    value={tripForm.driver_notes}
                    onChange={(e) => setTripForm({ ...tripForm, driver_notes: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-2xl bg-[var(--primary)] hover:opacity-95 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-sm"
                >
                  {submitting ? 'Memproses Clock In...' : 'Clock In Sesi Sekarang'}
                </button>
              </form>
            ) : (
              /* FORM CLOCK OUT PER SESI */
              <form onSubmit={handleClockOut} className="p-4 rounded-2xl bg-[var(--card)] border border-emerald-500/40 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-700">
                      SESI SEDANG BERJALAN (CLOCKED IN)
                    </span>
                    <h2 className="text-base font-bold text-[var(--foreground)] mt-1">
                      Clock Out — {activeOpenTrip.session_name}
                    </h2>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      Unit: {activeOpenTrip.unit_code} • KM Awal: <strong>{activeOpenTrip.km_start} KM</strong>
                    </p>
                  </div>
                  <div className={`px-2.5 py-1 rounded-xl text-[11px] font-bold ${geofenceCheck.coValid ? 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-600 border border-rose-500/30'}`}>
                    {geofenceCheck.coValid ? '✓ Geofence CO OK' : '⚠ Luar Radius CO'}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--foreground)] mb-1">
                    Input KM Akhir Odometer (Minimal {activeOpenTrip.km_start} KM)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder={`Masukkan KM Akhir (> ${activeOpenTrip.km_start})`}
                    value={tripForm.km_end}
                    onChange={(e) => setTripForm({ ...tripForm, km_end: e.target.value })}
                    className="w-full px-3.5 py-3 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono font-bold text-[var(--foreground)]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--foreground)] mb-1">
                    Input Jumlah Penumpang ({activeOpenTrip.session_type})
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="120"
                    placeholder="Jumlah karyawan/penumpang yang diangkut"
                    value={tripForm.passenger_count}
                    onChange={(e) => setTripForm({ ...tripForm, passenger_count: e.target.value })}
                    className="w-full px-3.5 py-3 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-bold text-[var(--foreground)]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--foreground)] mb-1.5">
                    Ambil Foto Odometer Akhir dari Kamera
                  </label>
                  <label className="flex flex-col items-center justify-center p-4 rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--background)] hover:border-emerald-500 cursor-pointer">
                    {tripForm.photo_odo_end ? (
                      <div className="space-y-2 text-center">
                        <img src={tripForm.photo_odo_end} alt="Odometer Akhir" className="max-h-40 rounded-xl mx-auto object-cover" />
                        <span className="text-xs text-emerald-700 font-bold block">✓ Foto Odometer Akhir Siap</span>
                      </div>
                    ) : (
                      <div className="text-center space-y-1 py-2">
                        <Camera className="w-8 h-8 text-emerald-700 mx-auto" />
                        <span className="text-xs font-bold text-[var(--foreground)] block">Buka Kamera & Foto Odometer Akhir</span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => handlePhotoCapture(e, (val) => setTripForm((prev) => ({ ...prev, photo_odo_end: val })))}
                      className="hidden"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-emerald-500/20"
                >
                  {submitting ? 'Memproses Clock Out...' : 'Selesaikan Sesi & Clock Out'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* ============================================================
            TAB 2: PENCATATAN PENGISIAN FUEL, STRUK & BERITA ACARA FULL TANK
        ============================================================ */}
        {activeTab === 'fuel' && (
          <form onSubmit={handleFuelSubmit} className="p-4 rounded-2xl bg-[var(--card)] border border-[var(--border)] space-y-4">
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-700">
                PENCATATAN BBM / SOLAR BUS
              </span>
              <h2 className="text-base font-bold text-[var(--foreground)] mt-1">Input Pengisian Fuel Bus</h2>
              <p className="text-xs text-[var(--muted-foreground)]">
                Unit Aktif: <strong>{currentUnit?.unit_code}</strong> ({currentUnit?.plate_number})
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[var(--foreground)] mb-1">Tanggal Isi</label>
                <input
                  type="date"
                  value={fuelForm.operational_date}
                  onChange={(e) => setFuelForm({ ...fuelForm, operational_date: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[var(--foreground)] mb-1">KM Saat Pengisian</label>
                <input
                  type="number"
                  step="0.1"
                  placeholder="KM Odometer"
                  value={fuelForm.odometer_km}
                  onChange={(e) => setFuelForm({ ...fuelForm, odometer_km: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs font-mono font-bold text-[var(--foreground)]"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[var(--foreground)] mb-1">Jumlah Liter Solar</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="Contoh: 120.5"
                  value={fuelForm.liters}
                  onChange={(e) => setFuelForm({ ...fuelForm, liters: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs font-bold text-amber-700"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[var(--foreground)] mb-1">Nominal Fuel (Rp)</label>
                <input
                  type="number"
                  placeholder="Contoh: 1850000"
                  value={fuelForm.amount_idr}
                  onChange={(e) => setFuelForm({ ...fuelForm, amount_idr: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs font-mono font-bold text-[var(--foreground)]"
                  required
                />
              </div>
            </div>

            {/* Foto Struk Fuel dari Kamera */}
            <div>
              <label className="block text-xs font-bold text-[var(--foreground)] mb-1.5">
                Mengambil Foto Struk Fuel dari Kamera
              </label>
              <label className="flex flex-col items-center justify-center p-4 rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--background)] hover:border-amber-500 cursor-pointer">
                {fuelForm.receipt_photo ? (
                  <div className="space-y-2 text-center">
                    <img src={fuelForm.receipt_photo} alt="Struk Fuel" className="max-h-36 rounded-xl mx-auto" />
                    <span className="text-xs text-emerald-700 font-bold block">✓ Foto Struk Fuel Tersimpan</span>
                  </div>
                ) : (
                  <div className="text-center space-y-1 py-2">
                    <Camera className="w-7 h-7 text-amber-700 mx-auto" />
                    <span className="text-xs font-bold text-[var(--foreground)] block">Foto Struk / Bukti Dispenser Fuel</span>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => handlePhotoCapture(e, (val) => setFuelForm((prev) => ({ ...prev, receipt_photo: val })))}
                  className="hidden"
                />
              </label>
            </div>

            {/* Centang Status Pengisian Full Tank & Upload Berita Acara */}
            <div className="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] space-y-3">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fuelForm.is_full_tank}
                  onChange={(e) => setFuelForm({ ...fuelForm, is_full_tank: e.target.checked })}
                  className="w-4 h-4 rounded accent-amber-500"
                />
                <span className="text-xs font-bold text-[var(--foreground)]">
                  Centang Status Pengisian FULL TANK
                </span>
              </label>

              {fuelForm.is_full_tank && (
                <div className="pt-2 border-t border-[var(--border)] space-y-2">
                  <label className="block text-xs font-bold text-amber-700">
                    Upload Berita Acara Full Tank (Wajib saat Full Tank)
                  </label>
                  <label className="flex flex-col items-center justify-center p-3.5 rounded-xl border border-dashed border-amber-500/50 bg-amber-500/5 cursor-pointer">
                    {fuelForm.berita_acara_file ? (
                      <span className="text-xs text-emerald-700 font-bold">
                        ✓ Dokumen / Foto Berita Acara Full Tank Siap Dikirim
                      </span>
                    ) : (
                      <div className="text-center space-y-1">
                        <Upload className="w-6 h-6 text-amber-700 mx-auto" />
                        <span className="text-xs font-semibold text-amber-200 block">
                          Foto / Upload Lembar Berita Acara Full Tank
                        </span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      capture="environment"
                      onChange={(e) => handlePhotoCapture(e, (val) => setFuelForm((prev) => ({ ...prev, berita_acara_file: val })))}
                      className="hidden"
                    />
                  </label>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-2xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-amber-500/20"
            >
              {submitting ? 'Menyimpan Data Fuel...' : 'Kirim Pencatatan Fuel Bus'}
            </button>
          </form>
        )}

        {/* ============================================================
            TAB 3: STATUS APPROVAL HARIAN, CATATAN REVISI & PERBAIKAN DATA
        ============================================================ */}
        {activeTab === 'revision' && (
          <div className="space-y-3">
            <div className="p-4 rounded-2xl bg-[var(--card)] border border-[var(--border)]">
              <h2 className="text-base font-bold text-[var(--foreground)]">Status Approval & Catatan Revisi Admin</h2>
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                Periksa catatan revisi atau penolakan dari Admin GA Core dan perbaiki data langsung dari sini.
              </p>
            </div>

            {myRevisionItems.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[var(--card)] border border-[var(--border)] text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
                <div className="text-sm font-bold text-[var(--foreground)]">Tidak Ada Data yang Dikembalikan</div>
                <p className="text-xs text-[var(--muted-foreground)]">Seluruh laporan perjalanan dan fuel Anda aman atau sudah disetujui.</p>
              </div>
            ) : (
              myRevisionItems.map((item) => (
                <div key={`${item.itemType}-${item.id}`} className="p-4 rounded-2xl bg-[var(--card)] border border-amber-500/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-700">
                      {item.itemType === 'TRIP' ? 'REVISI SESI PERJALANAN' : 'REVISI PENGISIAN FUEL'}
                    </span>
                    <span className="text-xs font-bold text-rose-600">{item.approval_status}</span>
                  </div>
                  <div className="text-xs font-bold text-[var(--foreground)]">
                    {item.operational_date} • {item.unit_code}
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                    <strong>Catatan Admin ({item.approved_by || 'GA Core'}):</strong>
                    <div className="mt-0.5">{item.approval_notes || 'Mohon periksa dan perbaiki kembali data ini.'}</div>
                  </div>
                  <button
                    onClick={() => setReviseModal({ ...item })}
                    className="w-full py-2.5 rounded-xl bg-amber-500 text-white font-bold text-xs"
                  >
                    Perbaiki & Kirim Ulang Data
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {/* ============================================================
            TAB 4: RIWAYAT CI, CO, KM, PENUMPANG & FUEL PRIBADI
        ============================================================ */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[var(--card)] border border-[var(--border)] space-y-3">
              <h2 className="text-sm font-bold text-[var(--foreground)]">Riwayat Sesi CI/CO, KM & Penumpang Pribadi</h2>
              {myTrips.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">Belum ada riwayat perjalanan.</p>
              ) : (
                myTrips.map((t) => (
                  <div key={t.id} className="p-3 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[var(--foreground)]">{t.operational_date} • {t.unit_code}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        t.approval_status === 'APPROVED' ? 'bg-emerald-500/20 text-emerald-700' :
                        t.approval_status === 'REVISION_REQUIRED' ? 'bg-amber-500/20 text-amber-700' :
                        t.approval_status === 'REJECTED' ? 'bg-rose-500/20 text-rose-600' : 'bg-[var(--primary)]/10 text-[var(--primary)]'
                      }`}>
                        {t.approval_status}
                      </span>
                    </div>
                    <div className="text-[var(--muted-foreground)]">{t.session_type} — {t.session_name}</div>
                    <div className="font-mono text-[var(--foreground)]">
                      KM: {t.km_start} → {t.km_end ?? 'Aktif'} ({t.km_total ?? 0} KM) • Penumpang: <strong>{t.passenger_count || 0} org</strong>
                    </div>
                    {t.approval_notes && (
                      <div className="text-[11px] text-amber-700 pt-1">Catatan Admin: {t.approval_notes}</div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="p-4 rounded-2xl bg-[var(--card)] border border-[var(--border)] space-y-3">
              <h2 className="text-sm font-bold text-[var(--foreground)]">Riwayat Pengisian Fuel Pribadi</h2>
              {myFuels.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">Belum ada riwayat pengisian fuel.</p>
              ) : (
                myFuels.map((f) => (
                  <div key={f.id} className="p-3 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[var(--foreground)]">{f.operational_date} • {f.unit_code}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-700">
                        {f.approval_status}
                      </span>
                    </div>
                    <div className="font-mono text-[var(--foreground)]">
                      Odo: {f.odometer_km} KM • <strong>{f.liters} Liter</strong> • Rp {Number(f.amount_idr).toLocaleString('id-ID')}
                    </div>
                    {f.is_full_tank && <div className="text-[11px] text-emerald-700 font-bold">✓ Full Tank + Berita Acara</div>}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ============================================================
            TAB 5: PROFIL & VENDOR DRIVER
        ============================================================ */}
        {activeTab === 'profile' && (
          <div className="p-5 rounded-2xl bg-[var(--card)] border border-[var(--border)] space-y-4 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[var(--primary)]/10 border border-[var(--primary)]/30 flex items-center justify-center text-[var(--primary)] font-bold text-lg">
                {driver.name?.charAt(0)}
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--foreground)]">{driver.name}</h2>
                <p className="text-[var(--muted-foreground)] font-mono">NIK: {driver.nik}</p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[var(--border)]">
              <div className="flex justify-between py-1.5">
                <span className="text-[var(--muted-foreground)]">Vendor Terdaftar:</span>
                <span className="font-bold text-[var(--foreground)]">PT. {driver.vendor_code} ({driver.vendor_name})</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[var(--muted-foreground)]">Peran Akses:</span>
                <span className="font-bold uppercase text-[var(--primary)]">{driver.role}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[var(--muted-foreground)]">Nomor SIM:</span>
                <span className="font-mono text-[var(--foreground)]">{driver.license_number || '-'}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[var(--muted-foreground)]">Site Operasional:</span>
                <span className="font-bold text-[var(--foreground)]">{driver.site || 'LBCT'}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[var(--muted-foreground)]">Unit Diizinkan (Vendor Sama):</span>
                <span className="font-bold text-emerald-700">{allowedUnits.map((u) => u.unit_code).join(', ')}</span>
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="w-full py-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-600 font-bold flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" /> Keluar dari Driver Bus PWA
            </button>
          </div>
        )}
      </main>

      {/* MODAL MEMPERBAIKI DATA YANG DIKEMBALIKAN ADMIN */}
      {reviseModal && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-sm w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[var(--foreground)]">Perbaiki Data Operasional</h3>
              <button onClick={() => setReviseModal(null)} className="p-1 text-[var(--muted-foreground)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRevisionSubmit} className="space-y-3">
              {reviseModal.itemType === 'TRIP' ? (
                <>
                  <div>
                    <label className="block font-bold mb-1">KM Awal</label>
                    <input
                      type="number"
                      step="0.1"
                      value={reviseModal.km_start}
                      onChange={(e) => setReviseModal({ ...reviseModal, km_start: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">KM Akhir</label>
                    <input
                      type="number"
                      step="0.1"
                      value={reviseModal.km_end || ''}
                      onChange={(e) => setReviseModal({ ...reviseModal, km_end: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Jumlah Penumpang</label>
                    <input
                      type="number"
                      value={reviseModal.passenger_count || 0}
                      onChange={(e) => setReviseModal({ ...reviseModal, passenger_count: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Foto Ulang Odometer Akhir (Opsional)</label>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => handlePhotoCapture(e, (val) => setReviseModal((prev) => ({ ...prev, new_photo_end: val })))}
                      className="w-full text-[var(--muted-foreground)]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block font-bold mb-1">KM Saat Pengisian Fuel</label>
                    <input
                      type="number"
                      step="0.1"
                      value={reviseModal.odometer_km}
                      onChange={(e) => setReviseModal({ ...reviseModal, odometer_km: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Jumlah Liter</label>
                    <input
                      type="number"
                      step="0.01"
                      value={reviseModal.liters}
                      onChange={(e) => setReviseModal({ ...reviseModal, liters: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Nominal (Rp)</label>
                    <input
                      type="number"
                      value={reviseModal.amount_idr}
                      onChange={(e) => setReviseModal({ ...reviseModal, amount_idr: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Upload Ulang Berita Acara (Jika Full Tank)</label>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      capture="environment"
                      onChange={(e) => handlePhotoCapture(e, (val) => setReviseModal((prev) => ({ ...prev, new_ba_file: val })))}
                      className="w-full text-[var(--muted-foreground)]"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block font-bold mb-1">Catatan Perbaikan ke Admin</label>
                <input
                  type="text"
                  value={reviseModal.driver_notes || ''}
                  onChange={(e) => setReviseModal({ ...reviseModal, driver_notes: e.target.value })}
                  placeholder="Keterangan perbaikan data..."
                  className="w-full px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-emerald-500 text-white font-bold"
              >
                Kirim Perbaikan Data
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Bottom Navigation Bar (Mobile PWA Native Experience) */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 bg-[var(--card)]/95 backdrop-blur-md border-t border-[var(--border)] px-2 py-2 grid grid-cols-5 gap-1">
        <button
          onClick={() => setActiveTab('session')}
          className={`flex flex-col items-center py-1.5 rounded-xl text-[10px] font-bold ${
            activeTab === 'session' ? 'text-[var(--primary)] bg-[var(--primary)]/10' : 'text-[var(--muted-foreground)]'
          }`}
        >
          <Clock className="w-4 h-4 mb-0.5" />
          <span>CI / CO</span>
        </button>

        <button
          onClick={() => setActiveTab('fuel')}
          className={`flex flex-col items-center py-1.5 rounded-xl text-[10px] font-bold ${
            activeTab === 'fuel' ? 'text-amber-700 bg-amber-500/10' : 'text-[var(--muted-foreground)]'
          }`}
        >
          <Fuel className="w-4 h-4 mb-0.5" />
          <span>Isi Fuel</span>
        </button>

        <button
          onClick={() => setActiveTab('revision')}
          className={`flex flex-col items-center py-1.5 rounded-xl text-[10px] font-bold relative ${
            activeTab === 'revision' ? 'text-rose-600 bg-rose-500/10' : 'text-[var(--muted-foreground)]'
          }`}
        >
          <Edit3 className="w-4 h-4 mb-0.5" />
          <span>Approval</span>
          {myRevisionItems.length > 0 && (
            <span className="absolute top-1 right-3 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] flex items-center justify-center">
              {myRevisionItems.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('history')}
          className={`flex flex-col items-center py-1.5 rounded-xl text-[10px] font-bold ${
            activeTab === 'history' ? 'text-emerald-700 bg-emerald-500/10' : 'text-[var(--muted-foreground)]'
          }`}
        >
          <FileText className="w-4 h-4 mb-0.5" />
          <span>Riwayat</span>
        </button>

        <button
          onClick={() => setActiveTab('profile')}
          className={`flex flex-col items-center py-1.5 rounded-xl text-[10px] font-bold ${
            activeTab === 'profile' ? 'text-indigo-600 bg-indigo-500/10' : 'text-[var(--muted-foreground)]'
          }`}
        >
          <User className="w-4 h-4 mb-0.5" />
          <span>Profil</span>
        </button>
      </nav>
    </div>
  );
}
