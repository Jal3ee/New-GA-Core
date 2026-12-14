import React, { useState, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { systemOptionsApi } from '../lib/systemOptionsApi';
import CustomSelect from '../components/ui/CustomSelect';
import {
  Settings, Plus, Trash2, Edit3, Palette, X, Lock,
  Calendar, Utensils, Truck, MapPin, Tag, Sparkles, RefreshCw, Building2, Shirt, Flame
} from 'lucide-react';

const PRESET_GROUPS = [
  {
    key: 'calendar_category',
    label: 'Kategori Calendar',
    desc: 'Pilihan kategori dan warna acara pada Calendar of Event',
    icon: Calendar,
    hasColor: true,
  },
  {
    key: 'catering_vendor',
    label: 'Vendor Catering',
    desc: 'Daftar vendor penyedia jasa katering',
    icon: Utensils,
    hasColor: true,
    defaultMeta: { vendor_category: 'catering' },
    metaFields: [
      { key: 'catering', label: 'Nama Katering', placeholder: 'Contoh: Catering GAS' },
      { key: 'site', label: 'Site', placeholder: 'LBCT / IDMG / SPCT' },
      { key: 'kitchen_type', label: 'Tipe Dapur', placeholder: 'A1 / A2 / A3' },
      { key: 'pic_name', label: 'PIC Vendor', placeholder: 'Nama PIC' },
    ],
  },
  {
    key: 'transport_vendor',
    label: 'Vendor Transport',
    desc: 'Daftar vendor transportasi dan armada bus',
    icon: Truck,
    hasColor: true,
    defaultMeta: { vendor_category: 'transport' },
    metaFields: [
      { key: 'site', label: 'Site', placeholder: 'LBCT / IDMG / SPCT' },
      { key: 'type', label: 'Jenis Layanan', placeholder: 'Bus Operasional / Travel / Maskapai' },
    ],
  },
  {
    key: 'laundry_vendor',
    label: 'Vendor Laundry',
    desc: 'Daftar vendor layanan laundry',
    icon: Shirt,
    hasColor: true,
    defaultMeta: { vendor_category: 'laundry' },
    metaFields: [
      { key: 'site', label: 'Site', placeholder: 'LBCT / IDMG / SPCT' },
      { key: 'pic_name', label: 'PIC Vendor', placeholder: 'Nama PIC' },
    ],
  },
  {
    key: 'gas_gallon_vendor',
    label: 'Vendor Gas & Galon',
    desc: 'Daftar vendor penyedia gas dan air galon',
    icon: Flame,
    hasColor: true,
    defaultMeta: { vendor_category: 'gas_galon' },
    metaFields: [
      { key: 'site', label: 'Site', placeholder: 'LBCT / IDMG / SPCT' },
      { key: 'pic_name', label: 'PIC Vendor', placeholder: 'Nama PIC' },
    ],
  },
  {
    key: 'general_vendor',
    label: 'Vendor Umum',
    desc: 'Daftar vendor umum dan kontraktor',
    icon: Building2,
    hasColor: true,
    defaultMeta: { vendor_category: 'general' },
    metaFields: [
      { key: 'site', label: 'Site', placeholder: 'LBCT / IDMG / SPCT' },
      { key: 'service', label: 'Bidang Jasa', placeholder: 'Maintenance / Sipil / Lainnya' },
    ],
  },
  {
    key: 'site_list',
    label: 'Site',
    desc: 'Daftar lokasi site operasional',
    icon: MapPin,
    hasColor: true,
  },
  {
    key: 'catering_incident_category',
    label: 'Kategori Temuan Katering',
    desc: 'Daftar kategori temuan sidak katering',
    icon: Tag,
    hasColor: true,
  },
  {
    key: 'personal_category',
    label: 'Kategori Workspace & Jurnal',
    desc: 'Daftar kategori papan kanban dan jurnal harian',
    icon: Sparkles,
    hasColor: true,
  },
];

const COLOR_SWATCHES = [
  '#0F5C56', '#0284C7', '#4F46E5', '#D97706',
  '#DC2626', '#059669', '#7C3AED', '#DB2777',
  '#EA580C', '#0891B2', '#65A30D', '#475569',
];

export default function SettingsPage() {
  const { user } = useAuth();
  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';

  const [activeGroup, setActiveGroup] = useState('calendar_category');
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState({
    id: null,
    group_key: 'calendar_category',
    value: '',
    label: '',
    color: '#0F5C56',
    meta: {},
    sort_order: 10,
    is_active: true,
  });

  const [customGroupInput, setCustomGroupInput] = useState('');

  const loadOptions = async () => {
    setLoading(true);
    try {
      const res = await systemOptionsApi.getOptions({ includeInactive: true });
      if (res.ok) {
        setOptions(res.data || []);
      }
    } catch (err) {
      toast.error('Gagal memuat pengaturan sistem: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOptions();
  }, []);

  // Discover any custom groups stored in DB beyond presets
  const allGroups = useMemo(() => {
    const map = new Map(PRESET_GROUPS.map((g) => [g.key, g]));
    options.forEach((opt) => {
      if (!map.has(opt.group_key)) {
        map.set(opt.group_key, {
          key: opt.group_key,
          label: opt.group_key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          desc: 'Grup pilihan kustom sistem',
          icon: Tag,
          hasColor: true,
        });
      }
    });
    return Array.from(map.values());
  }, [options]);

  const currentGroupMeta = useMemo(
    () => allGroups.find((g) => g.key === activeGroup) || PRESET_GROUPS[0],
    [allGroups, activeGroup]
  );

  const groupItems = useMemo(
    () => options.filter((o) => o.group_key === activeGroup),
    [options, activeGroup]
  );

  const resetForm = (targetGroup = activeGroup) => {
    setForm({
      id: null,
      group_key: targetGroup,
      value: '',
      label: '',
      color: COLOR_SWATCHES[groupItems.length % COLOR_SWATCHES.length],
      meta: {},
      sort_order: (groupItems.length + 1) * 10,
      is_active: true,
    });
  };

  const handleSelectGroup = (groupKey) => {
    setActiveGroup(groupKey);
    resetForm(groupKey);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.label.trim()) {
      return toast.warning('Nama / Label pilihan wajib diisi');
    }
    try {
      const mergedMeta = {
        ...(currentGroupMeta.defaultMeta || {}),
        ...(form.meta || {}),
      };
      await systemOptionsApi.saveOption({
        ...form,
        group_key: activeGroup,
        value: form.value.trim() || form.label.trim(),
        meta: mergedMeta,
      });
      toast.success(form.id ? 'Pilihan berhasil diperbarui' : 'Pilihan baru berhasil ditambahkan');
      resetForm(activeGroup);
      loadOptions();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleToggleActive = async (item) => {
    try {
      await systemOptionsApi.saveOption({
        ...item,
        is_active: !item.is_active,
      });
      toast.success(`Status "${item.label}" diubah menjadi ${!item.is_active ? 'Aktif' : 'Nonaktif'}`);
      loadOptions();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Hapus pilihan "${item.label}"?`)) return;
    try {
      await systemOptionsApi.deleteOption(item.id);
      toast.success('Pilihan berhasil dihapus');
      loadOptions();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (!isAdmin) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[var(--card)] border border-rose-500/30 rounded-2xl p-8 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-600 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-[var(--foreground)]">Akses Terbatas</h2>
          <p className="text-xs text-[var(--muted-foreground)]">
            Halaman ini hanya dapat diakses oleh akun Admin.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-[var(--foreground)] flex items-center gap-2.5">
            <Settings className="w-6 h-6 text-[var(--primary)]" />
            Pengaturan Sistem
          </h1>
          <p className="text-xs text-[var(--muted-foreground)] mt-1">
            Kelola daftar kategori, vendor, site, dan pilihan dropdown sistem.
          </p>
        </div>
        <button
          onClick={loadOptions}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)] text-xs font-semibold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar: Group Selector */}
        <div className="lg:col-span-4 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 space-y-2 shadow-2xs">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)] px-2 pb-1">
            Kelompok Pilihan Sistem
          </div>
          {allGroups.map((g) => {
            const Icon = g.icon || Tag;
            const active = activeGroup === g.key;
            const count = options.filter((o) => o.group_key === g.key).length;
            return (
              <button
                key={g.key}
                onClick={() => handleSelectGroup(g.key)}
                className={`w-full flex items-center justify-between p-3 rounded-xl text-left transition-all ${
                  active
                    ? 'bg-[var(--primary)]/10 text-[var(--primary)] border border-[var(--primary)]/30'
                    : 'hover:bg-[var(--muted)] text-[var(--foreground)] border border-transparent'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{g.label}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)] truncate">{g.desc}</div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--background)] border border-[var(--border)] shrink-0">
                  {count}
                </span>
              </button>
            );
          })}

          {/* Create Custom Group */}
          <div className="pt-3 mt-3 border-t border-[var(--border)] space-y-2">
            <label className="block text-[11px] font-bold text-[var(--muted-foreground)] px-1">
              Buat Grup Pilihan Kustom Baru
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={customGroupInput}
                onChange={(e) => setCustomGroupInput(e.target.value)}
                placeholder="mis: kategori_dokumen"
                className="flex-1 px-3 py-1.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-lg"
              />
              <button
                type="button"
                onClick={() => {
                  const key = customGroupInput.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
                  if (!key) return;
                  handleSelectGroup(key);
                  setCustomGroupInput('');
                  toast.info(`Grup "${key}" siap ditambahkan item pertamanya`);
                }}
                className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-bold"
              >
                Buat
              </button>
            </div>
          </div>
        </div>

        {/* Right Panel: Form + Items List */}
        <div className="lg:col-span-8 space-y-5">
          {/* Add / Edit Form */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[var(--foreground)]">
                  {form.id ? `Edit Pilihan — ${currentGroupMeta.label}` : `Tambah Pilihan ke ${currentGroupMeta.label}`}
                </h2>
                <p className="text-xs text-[var(--muted-foreground)]">{currentGroupMeta.desc}</p>
              </div>
              {form.id && (
                <button
                  onClick={() => resetForm(activeGroup)}
                  className="text-xs font-bold text-rose-600 hover:underline flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Batal Edit
                </button>
              )}
            </div>

            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block font-bold mb-1">Nama Tampilan *</label>
                <input
                  type="text"
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder="Contoh: PT. Vendor Baru"
                  className="w-full px-3.5 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-medium"
                  required
                />
              </div>

              <div>
                <label className="block font-bold mb-1">Kode Sistem</label>
                <input
                  type="text"
                  value={form.value}
                  onChange={(e) => setForm({ ...form, value: e.target.value })}
                  placeholder="Otomatis dari nama tampilan jika kosong"
                  className="w-full px-3.5 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono"
                />
              </div>

              {/* Dynamic Meta Fields (e.g. for Catering Vendor, Transport Vendor) */}
              {Array.isArray(currentGroupMeta.metaFields) &&
                currentGroupMeta.metaFields.map((mf) => {
                  if (mf.key === 'site') {
                    const dynamicSites = options
                      .filter((o) => o.group_key === 'site_list' && o.is_active !== false)
                      .map((o) => ({ value: o.value, label: o.label }));
                    const siteOpts = dynamicSites.length > 0
                      ? dynamicSites
                      : ['LBCT', 'IDMG', 'SPCT'].map((s) => ({ value: s, label: s }));
                    return (
                      <div key={mf.key}>
                        <label className="block font-bold mb-1">{mf.label}</label>
                        <CustomSelect
                          value={form.meta?.[mf.key] || ''}
                          onChange={(val) =>
                            setForm({
                              ...form,
                              meta: { ...(form.meta || {}), [mf.key]: val },
                            })
                          }
                          options={siteOpts}
                          placeholder="Pilih Site..."
                        />
                      </div>
                    );
                  }
                  if (mf.key === 'kitchen_type') {
                    return (
                      <div key={mf.key}>
                        <label className="block font-bold mb-1">{mf.label}</label>
                        <CustomSelect
                          value={form.meta?.[mf.key] || 'A1'}
                          onChange={(val) =>
                            setForm({
                              ...form,
                              meta: { ...(form.meta || {}), [mf.key]: val },
                            })
                          }
                          options={[
                            { value: 'A1', label: 'A1 (Maks 59 Poin)' },
                            { value: 'A2', label: 'A2 (Maks 60 Poin)' },
                            { value: 'A3', label: 'A3 (Maks 62 Poin)' },
                          ]}
                          placeholder="Pilih Tipe Dapur..."
                        />
                      </div>
                    );
                  }
                  return (
                    <div key={mf.key}>
                      <label className="block font-bold mb-1">{mf.label}</label>
                      <input
                        type="text"
                        value={form.meta?.[mf.key] || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            meta: { ...(form.meta || {}), [mf.key]: e.target.value },
                          })
                        }
                        placeholder={mf.placeholder}
                        className="w-full px-3.5 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                      />
                    </div>
                  );
                })}

              {/* Color Picker */}
              <div className="sm:col-span-2 space-y-2">
                <label className="block font-bold flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-[var(--primary)]" />
                  Warna Identitas
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="color"
                    value={form.color || '#0F5C56'}
                    onChange={(e) => setForm({ ...form, color: e.target.value })}
                    className="w-9 h-9 rounded-lg border border-[var(--border)] cursor-pointer bg-transparent"
                  />
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setForm({ ...form, color: hex })}
                      className={`w-7 h-7 rounded-full border-2 transition-transform ${
                        form.color?.toUpperCase() === hex.toUpperCase()
                          ? 'border-[var(--foreground)] scale-110'
                          : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                  <span className="text-[11px] font-mono text-[var(--muted-foreground)] ml-2">
                    {form.color}
                  </span>
                </div>
              </div>

              <div className="sm:col-span-2 flex justify-end pt-1">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[var(--primary)] hover:opacity-95 text-white text-xs font-bold shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  {form.id ? 'Simpan Perubahan' : 'Tambahkan Pilihan'}
                </button>
              </div>
            </form>
          </div>

          {/* List of Items in Selected Group */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-2xs space-y-3">
            <h3 className="text-sm font-bold text-[var(--foreground)]">
              Daftar Pilihan Aktif — {currentGroupMeta.label} ({groupItems.length})
            </h3>

            {groupItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--muted-foreground)] border border-dashed border-[var(--border)] rounded-xl">
                Belum ada pilihan pada grup ini.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {groupItems.map((item) => (
                  <div
                    key={item.id}
                    className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                      !item.is_active ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-4 h-4 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: item.color || '#0F5C56' }}
                      />
                      <div>
                        <div className="font-bold text-sm text-[var(--foreground)]">
                          {item.label}
                          {item.value !== item.label && (
                            <span className="ml-2 text-[11px] font-mono text-[var(--muted-foreground)]">
                              ({item.value})
                            </span>
                          )}
                        </div>
                        {item.meta && Object.keys(item.meta).length > 0 && (
                          <div className="text-[11px] text-[var(--muted-foreground)]">
                            {Object.entries(item.meta)
                              .filter(([, v]) => v)
                              .map(([k, v]) => `${k}: ${v}`)
                              .join(' • ')}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleToggleActive(item)}
                        className={`px-2.5 py-1 rounded-lg font-bold text-[11px] border ${
                          item.is_active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {item.is_active ? 'Aktif' : 'Nonaktif'}
                      </button>
                      <button
                        onClick={() =>
                          setForm({
                            id: item.id,
                            group_key: item.group_key,
                            value: item.value,
                            label: item.label,
                            color: item.color || '#0F5C56',
                            meta: item.meta || {},
                            sort_order: item.sort_order || 10,
                            is_active: item.is_active !== false,
                          })
                        }
                        className="p-1.5 rounded-lg bg-[var(--muted)] hover:bg-[var(--border)]"
                        title="Edit"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(item)}
                        className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100"
                        title="Hapus"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
