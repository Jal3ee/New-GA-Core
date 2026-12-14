import React, { useState, useEffect, useMemo } from 'react';
import { api as gasClient } from '../../lib/gasClient';
import { useGlobalLoading } from '../../context/LoadingContext';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { Activity, Clock, FileText, DollarSign, ArrowRight, BarChart3, AlertCircle, Building2, Store, Utensils, Shirt, Flame, Truck, ExternalLink, Calendar } from 'lucide-react';
import { differenceInHours, subDays } from 'date-fns';
import CustomSelect from '../../components/ui/CustomSelect';
import { systemOptionsApi } from '../../lib/systemOptionsApi';

const REKAP_TABS = [
  { key: 'Catering', label: 'Catering', icon: Utensils, groupKey: 'catering_vendor' },
  { key: 'Laundry', label: 'Laundry', icon: Shirt, groupKey: 'laundry_vendor' },
  { key: 'Gas & Galon', label: 'Gas & Galon', icon: Flame, groupKey: 'gas_gallon_vendor' },
  { key: 'Transport', label: 'Transport', icon: Truck, groupKey: 'transport_vendor' },
];

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export default function InvoiceDashboardPage() {
  const [invoices, setInvoices] = useState([]);
  const [sysOptions, setSysOptions] = useState([]);
  const [rekapTab, setRekapTab] = useState('Catering');
  const [rekapYear, setRekapYear] = useState('2026');
  const [rekapSite, setRekapSite] = useState('LBCT');
  const [rekapVendor, setRekapVendor] = useState('');
  const { showLoading, hideLoading } = useGlobalLoading();

  useEffect(() => {
    const fetchInvoices = async () => {
      showLoading();
      try {
        const [invRes, optRes] = await Promise.allSettled([
          gasClient.getInvoices(),
          systemOptionsApi.getOptions()
        ]);
        if (invRes.status === 'fulfilled' && invRes.value?.ok) {
          setInvoices(invRes.value.data || []);
        } else if (invRes.status === 'fulfilled') {
          toast.error(invRes.value?.message || 'Gagal memuat data');
        }
        if (optRes.status === 'fulfilled' && optRes.value?.ok) {
          setSysOptions(optRes.value.data || []);
        }
      } catch (e) {
        toast.error('Terjadi kesalahan jaringan');
      } finally {
        hideLoading();
      }
    };
    fetchInvoices();
  }, []);

  // Utility to parse 'Rp 1.000.000' to 1000000
  const parseNilai = (str) => {
    if (!str) return 0;
    const numStr = String(str).replace(/\D/g, '');
    const parsed = parseInt(numStr, 10);
    return isNaN(parsed) ? 0 : parsed;
  };

  const formatCurrency = (val) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);
  };

  const formatLeadTime = (hours) => {
    if (hours < 24) return `${hours} Jam`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0 ? `${days} Hari ${remHours} Jam` : `${days} Hari`;
  };

  const parseDate = (d) => {
    if (!d) return null;
    const date = new Date(d);
    return isNaN(date.getTime()) ? null : date;
  };

  // Metrics Calculations
  const metrics = useMemo(() => {
    let totalNilai = 0;
    let totalPaid = 0;
    let openCount = 0;
    let paidCount = 0;
    let overSLA = 0; // arbitrary metric: lead time > 7 days

    const leadTimes = {
      'Admin GA': [],
      'GA GL': [],
      'GA SPV': [],
      'GA Sect Head': [],
      'GA Dept Head': [],
      'Site Manager': [],
      'Accounting': [],
      'FA GL': []
    };

    const vendorsMap = {};
    const sitesMap = {};

    const trackingKeys = [
      { key: 'tgl_berkas', label: 'Diserahkan' },
      { key: 'tracking_admin_ga', label: 'Admin GA' },
      { key: 'tracking_ga_gl', label: 'GA GL' },
      { key: 'tracking_ga_spv', label: 'GA SPV' },
      { key: 'tracking_ga_sect_head', label: 'GA Sect Head' },
      { key: 'tracking_ga_dept_head', label: 'GA Dept Head' },
      { key: 'tracking_site_manager', label: 'Site Manager' },
      { key: 'tracking_accounting', label: 'Accounting' },
      { key: 'tracking_fa_gl', label: 'FA GL' },
    ];

    let totalTotalHours = 0;
    let completedLeadTimes = 0;

    const dataToProcess = invoices || [];

    dataToProcess.forEach(inv => {
      const val = parseNilai(inv.nilai);
      totalNilai += val;
      
      if (inv.status_pembayaran?.toLowerCase() === 'paid') {
        paidCount++;
        totalPaid += val;
      } else {
        openCount++;
      }

      const v = inv.vendor || 'Unknown Vendor';
      const s = inv.site || 'Unknown Site';

      if (!vendorsMap[v]) vendorsMap[v] = { vendor: v, count: 0, totalValue: 0 };
      vendorsMap[v].count += 1;
      vendorsMap[v].totalValue += val;

      if (!sitesMap[s]) sitesMap[s] = { site: s, count: 0, totalValue: 0 };
      sitesMap[s].count += 1;
      sitesMap[s].totalValue += val;

      // Calculate Lead Times per stage
      let lastValidDate = parseDate(inv.tgl_berkas);
      let invTotalHours = 0;

      for (let i = 1; i < trackingKeys.length; i++) {
        const stage = trackingKeys[i];
        const currentDate = parseDate(inv[stage.key]);
        if (currentDate && lastValidDate) {
          const hours = differenceInHours(currentDate, lastValidDate);
          if (hours >= 0) {
            leadTimes[stage.label].push(hours);
            invTotalHours += hours;
          }
        }
        if (currentDate) {
          lastValidDate = currentDate;
        }
      }

      if (invTotalHours > 0) {
        totalTotalHours += invTotalHours;
        completedLeadTimes++;
        if (invTotalHours > 168) overSLA++; // 168 hours = 7 days
      }
    });

    // Averages per stage
    const avgLeadTimes = Object.keys(leadTimes).map(stage => {
      const arr = leadTimes[stage];
      const avg = arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;
      return { stage, avg };
    });

    // Find the max avg for scaling the bar chart
    const maxAvg = Math.max(...avgLeadTimes.map(l => l.avg), 1);
    const overallAvgLeadTime = completedLeadTimes ? Math.round(totalTotalHours / completedLeadTimes) : 0;

    const topVendors = Object.values(vendorsMap).sort((a, b) => b.totalValue - a.totalValue);
    const topSites = Object.values(sitesMap).sort((a, b) => b.totalValue - a.totalValue);

    const maxVendorVal = Math.max(...topVendors.map(v => v.totalValue), 1);
    const maxSiteVal = Math.max(...topSites.map(s => s.totalValue), 1);

    return {
      totalNilai,
      totalPaid,
      openCount,
      paidCount,
      totalInvoices: dataToProcess.length,
      avgLeadTimes,
      maxAvg,
      overallAvgLeadTime,
      overSLA,
      topVendors,
      topSites,
      maxVendorVal,
      maxSiteVal
    };
  }, [invoices]);

  // Classify an invoice into Catering / Laundry / Gas & Galon / Transport / Umum
  const inferInvoiceCategory = (inv) => {
    const explicit = String(inv.category || '').trim().toLowerCase();
    if (explicit === 'catering') return 'Catering';
    if (explicit === 'laundry') return 'Laundry';
    if (explicit === 'gas & galon' || explicit === 'gas_galon') return 'Gas & Galon';
    if (explicit === 'transport') return 'Transport';

    const vName = String(inv.vendor || inv.vendor_name || '').trim().toLowerCase();
    const matchedOpt = sysOptions.find(
      (o) => String(o.label || '').toLowerCase() === vName || String(o.value || '').toLowerCase() === vName
    );
    if (matchedOpt) {
      if (matchedOpt.group_key === 'catering_vendor' || matchedOpt.meta?.vendor_category === 'catering') return 'Catering';
      if (matchedOpt.group_key === 'laundry_vendor' || matchedOpt.meta?.vendor_category === 'laundry') return 'Laundry';
      if (matchedOpt.group_key === 'gas_gallon_vendor' || matchedOpt.meta?.vendor_category === 'gas_galon') return 'Gas & Galon';
      if (matchedOpt.group_key === 'transport_vendor' || matchedOpt.meta?.vendor_category === 'transport') return 'Transport';
    }
    if (/(gas\s*&?\s*galon)/i.test(vName)) return 'Gas & Galon';
    if (/(laundry)/i.test(vName)) return 'Laundry';
    if (/(gemoy|moms ainun|sandaga|ila miawa|catering)/i.test(vName)) return 'Catering';
    if (/(trans duta|akbar makmur|serasi auto|trac|tdk|amp)/i.test(vName)) return 'Transport';
    return 'Umum';
  };

  const rekapSiteOptions = useMemo(() => {
    const sites = sysOptions
      .filter((o) => o.group_key === 'site_list' && o.is_active !== false)
      .map((o) => ({ value: o.value, label: o.label }));
    return sites.length > 0 ? sites : ['LBCT', 'IDMG', 'SPCT'].map((s) => ({ value: s, label: s }));
  }, [sysOptions]);

  const rekapYearOptions = useMemo(() => {
    const currentY = new Date().getFullYear();
    const years = new Set([currentY - 1, currentY, currentY + 1]);
    invoices.forEach((inv) => {
      const d = parseDate(inv.periode_start || inv.tgl_berkas || inv.invoice_date || inv.created_at);
      if (d) years.add(d.getFullYear());
    });
    return Array.from(years)
      .sort((a, b) => b - a)
      .map((y) => ({ value: String(y), label: String(y) }));
  }, [invoices]);

  const rekapVendorOptions = useMemo(() => {
    const activeTabObj = REKAP_TABS.find((t) => t.key === rekapTab);
    const map = new Map();
    invoices.forEach((inv) => {
      if (inferInvoiceCategory(inv) !== rekapTab) return;
      if (String(inv.site || '').toUpperCase() !== rekapSite.toUpperCase()) return;
      const v = String(inv.vendor || inv.vendor_name || '').trim();
      if (v && !map.has(v.toLowerCase())) {
        map.set(v.toLowerCase(), { value: v, label: v });
      }
    });
    sysOptions
      .filter((o) => o.group_key === activeTabObj?.groupKey && o.is_active !== false)
      .forEach((o) => {
        if (!o.meta?.site || String(o.meta.site).toUpperCase() === rekapSite.toUpperCase()) {
          if (!map.has(o.label.toLowerCase())) {
            map.set(o.label.toLowerCase(), { value: o.label, label: o.label });
          }
        }
      });
    return Array.from(map.values());
  }, [sysOptions, invoices, rekapTab, rekapSite]);

  useEffect(() => {
    if (rekapVendorOptions.length === 0) {
      if (rekapVendor !== '') setRekapVendor('');
      return;
    }
    const exists = rekapVendorOptions.some((v) => v.value.toLowerCase() === rekapVendor.toLowerCase());
    if (!exists) {
      setRekapVendor(rekapVendorOptions[0].value);
    }
  }, [rekapVendorOptions, rekapVendor]);

  const rekapRows = useMemo(() => {
    const yearNum = Number(rekapYear) || new Date().getFullYear();
    const filtered = invoices.filter((inv) => {
      if (inferInvoiceCategory(inv) !== rekapTab) return false;
      if (String(inv.site || '').toUpperCase() !== rekapSite.toUpperCase()) return false;
      if (!rekapVendor || String(inv.vendor || inv.vendor_name || '').toLowerCase() !== rekapVendor.toLowerCase()) return false;
      const d = parseDate(inv.periode_start || inv.tgl_berkas || inv.invoice_date || inv.created_at);
      if (!d || d.getFullYear() !== yearNum) return false;
      return true;
    });

    const rows = [];
    let totalQty = 0;
    let totalNominal = 0;
    let totalPbjt = 0;

    MONTH_NAMES.forEach((monthName, mIdx) => {
      const monthInvs = filtered.filter((inv) => {
        const d = parseDate(inv.periode_start || inv.tgl_berkas || inv.invoice_date || inv.created_at);
        return d && d.getMonth() === mIdx;
      });
      if (monthInvs.length === 0) {
        rows.push({
          key: `empty-${mIdx}`,
          monthLabel: `${monthName} ${yearNum}`,
          empty: true,
        });
      } else {
        monthInvs.forEach((inv, idx) => {
          const nominal = parseNilai(inv.nilai ?? inv.amount);
          const qty = Number(inv.qty || 0);
          const pbjt = Number(inv.pbjt_amount || 0);
          totalQty += qty;
          totalNominal += nominal;
          totalPbjt += pbjt;
          const periodLabel = inv.periode_start && inv.periode_end
            ? `${inv.periode_start} s/d ${inv.periode_end}`
            : (inv.period || inv.tgl_berkas || '-');
          rows.push({
            key: `inv-${inv.id || mIdx}-${idx}`,
            monthLabel: `${monthName} ${yearNum}`,
            periodLabel,
            vendor: inv.vendor || inv.vendor_name || '-',
            site: inv.site || '-',
            qty,
            nominal,
            pbjt,
            file_url: inv.file_url || '',
            file_name: inv.file_name || 'Buka File',
            empty: false,
          });
        });
      }
    });

    return { rows, totalQty, totalNominal, totalPbjt };
  }, [invoices, rekapTab, rekapYear, rekapSite, rekapVendor, sysOptions]);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)] tracking-tight font-display">Dashboard Invoices</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-1">Analitik lead time, nilai tagihan, dan rekap invoice.</p>
        </div>
      </div>

      {/* Top Metrics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} 
          className="bg-[var(--card)] p-5 rounded-2xl border border-[var(--border)] shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-[var(--muted-foreground)]">Total Invoices</p>
            <div className="p-2 bg-blue-50 text-blue-600 rounded-lg"><FileText className="w-5 h-5" /></div>
          </div>
          <div className="mt-4">
            <h3 className="text-3xl font-bold text-[var(--foreground)]">{metrics.totalInvoices}</h3>
            <p className="text-sm text-green-600 mt-1 font-medium">{metrics.openCount} Open / {metrics.paidCount} Paid</p>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} 
          className="bg-[var(--card)] p-5 rounded-2xl border border-[var(--border)] shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-[var(--muted-foreground)]">Total Nilai Tagihan</p>
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><DollarSign className="w-5 h-5" /></div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-bold text-[var(--foreground)]">{formatCurrency(metrics.totalNilai)}</h3>
            <p className="text-sm text-[var(--muted-foreground)] mt-1 font-medium truncate">Terbayar: {formatCurrency(metrics.totalPaid)}</p>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} 
          className="bg-[var(--card)] p-5 rounded-2xl border border-[var(--border)] shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-[var(--muted-foreground)]">Rata-rata Lead Time Total</p>
            <div className="p-2 bg-purple-50 text-purple-600 rounded-lg"><Clock className="w-5 h-5" /></div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-bold text-[var(--foreground)]">{formatLeadTime(metrics.overallAvgLeadTime)}</h3>
            <p className="text-sm text-[var(--muted-foreground)] mt-1 font-medium">Dari diserahkan hingga FA GL</p>
          </div>
        </motion.div>
        
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }} 
          className="bg-[var(--card)] p-5 rounded-2xl border border-[var(--border)] shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-[var(--muted-foreground)]">Over SLA (&gt;7 Hari)</p>
            <div className="p-2 bg-ruby-50 text-ruby-600 rounded-lg"><AlertCircle className="w-5 h-5" /></div>
          </div>
          <div className="mt-4">
            <h3 className="text-3xl font-bold text-[var(--foreground)]">{metrics.overSLA}</h3>
            <p className="text-sm text-[var(--muted-foreground)] mt-1 font-medium">Invoice melampaui batas waktu</p>
          </div>
        </motion.div>
      </div>

      {/* Main Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Lead Time Breakdown */}
        <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.5 }} 
          className="bg-[var(--card)] p-6 rounded-2xl border border-[var(--border)] shadow-sm lg:col-span-2">
          <div className="flex items-center space-x-2 mb-6">
            <Activity className="w-5 h-5 text-[var(--primary)]" />
            <h2 className="text-lg font-bold text-[var(--foreground)]">Lead Time Antar Proses</h2>
          </div>
          
          <div className="space-y-5">
            {metrics.avgLeadTimes.map((item, idx) => {
              const widthPerc = Math.max((item.avg / metrics.maxAvg) * 100, 1); // Min 1% to show bar
              return (
                <div key={idx} className="relative">
                  <div className="flex justify-between items-end mb-1">
                    <span className="text-sm font-medium text-[var(--foreground)] flex items-center">
                       {idx > 0 && <ArrowRight className="w-3 h-3 mx-1 text-gray-400" />} {item.stage}
                    </span>
                    <span className="text-sm font-semibold text-[var(--muted-foreground)]">{formatLeadTime(item.avg)}</span>
                  </div>
                  <div className="h-4 bg-gray-100 rounded-full overflow-hidden flex">
                    <motion.div 
                      initial={{ width: 0 }}
                      animate={{ width: `${widthPerc}%` }}
                      transition={{ duration: 1, ease: "easeOut" }}
                      className="bg-[var(--primary)] h-full rounded-full"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>

        {/* Status Distribusi */}
        <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.6 }} 
          className="bg-[var(--card)] p-6 rounded-2xl border border-[var(--border)] shadow-sm">
          <div className="flex items-center space-x-2 mb-6">
            <BarChart3 className="w-5 h-5 text-teal-600" />
            <h2 className="text-lg font-bold text-[var(--foreground)]">Distribusi Status</h2>
          </div>

          <div className="space-y-6">
            <div>
              <div className="flex justify-between mb-2">
                <span className="text-sm font-medium text-gray-700">Open</span>
                <span className="text-sm font-bold text-gray-900">{metrics.openCount}</span>
              </div>
              <div className="h-3 w-full bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full bg-amber-400 rounded-full" style={{ width: `${metrics.totalInvoices ? (metrics.openCount / metrics.totalInvoices) * 100 : 0}%` }} />
              </div>
            </div>

            <div>
              <div className="flex justify-between mb-2">
                <span className="text-sm font-medium text-gray-700">Paid</span>
                <span className="text-sm font-bold text-gray-900">{metrics.paidCount}</span>
              </div>
              <div className="h-3 w-full bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${metrics.totalInvoices ? (metrics.paidCount / metrics.totalInvoices) * 100 : 0}%` }} />
              </div>
            </div>
          </div>
          
          <div className="mt-8 p-4 bg-gray-50 rounded-xl border border-gray-100">
            <h4 className="text-sm font-semibold text-gray-800 mb-2">Insight Singkat</h4>
            <ul className="text-xs text-gray-600 space-y-2">
              <li className="flex items-start">
                <div className="w-1.5 h-1.5 rounded-full bg-[var(--primary)] mt-1 mr-2 shrink-0" />
                Rata-rata waktu proses terlama ada di tahap <strong>{metrics.avgLeadTimes.length > 0 ? metrics.avgLeadTimes.reduce((prev, curr) => (prev.avg > curr.avg) ? prev : curr).stage : '-'}</strong>.
              </li>
              <li className="flex items-start">
                <div className="w-1.5 h-1.5 rounded-full bg-ruby-500 mt-1 mr-2 shrink-0" />
                <strong>{((metrics.paidCount / (metrics.totalInvoices || 1)) * 100).toFixed(1)}%</strong> invoice telah terbayarkan.
              </li>
            </ul>
          </div>
        </motion.div>

      </div>

      {/* Rekap Invoice per Kategori */}
      <div className="bg-[var(--card)] p-6 rounded-2xl border border-[var(--border)] shadow-sm space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
          <div>
            <h2 className="text-lg font-bold text-[var(--foreground)] font-display">Rekap Invoice</h2>
            <p className="text-xs text-[var(--muted-foreground)]">Rekap tagihan tahunan per kategori layanan</p>
          </div>
          <div className="inline-flex flex-wrap bg-[var(--muted)] p-1 rounded-full border border-[var(--border)]">
            {REKAP_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = rekapTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setRekapTab(tab.key);
                  }}
                  className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
                    active
                      ? 'bg-[var(--card)] text-[var(--foreground)] shadow-sm'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Filters: Site (3 opsi langsung), Tahun, Vendor */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-[var(--muted-foreground)] mb-1">Site</label>
            <div className="grid grid-cols-3 bg-[var(--muted)] p-1 rounded-full border border-[var(--border)]">
              {rekapSiteOptions.map((s) => {
                const active = rekapSite.toUpperCase() === s.value.toUpperCase();
                return (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => setRekapSite(s.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all text-center ${
                      active
                        ? 'bg-[var(--card)] text-[var(--foreground)] shadow-sm'
                        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[var(--muted-foreground)] mb-1">Tahun</label>
            <CustomSelect
              value={rekapYear}
              onChange={setRekapYear}
              options={rekapYearOptions}
              icon={Calendar}
              searchPlaceholder="Cari tahun..."
            />
          </div>
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-[var(--muted-foreground)] mb-1">Vendor</label>
            <CustomSelect
              value={rekapVendor}
              onChange={setRekapVendor}
              options={rekapVendorOptions}
              placeholder="Belum ada vendor pada site ini"
              searchPlaceholder="Cari vendor..."
            />
          </div>
        </div>

        {/* Rekap Table */}
        <div className="overflow-x-auto border border-[var(--border)] rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-[var(--muted)]/50 text-[var(--muted-foreground)] font-bold uppercase tracking-wider border-b border-[var(--border)]">
              <tr>
                <th className="px-4 py-3">Bulan</th>
                <th className="px-4 py-3">Periode</th>
                {rekapTab === 'Catering' && <th className="px-4 py-3 text-right">Total QTY</th>}
                {rekapTab === 'Laundry' && <th className="px-4 py-3 text-right">Total QTY (Kg)</th>}
                {rekapTab === 'Gas & Galon' && <th className="px-4 py-3 text-right">Total QTY (Pcs)</th>}
                <th className="px-4 py-3 text-right">
                  {rekapTab === 'Laundry' || rekapTab === 'Gas & Galon' ? 'Total Nominal' : 'Nominal'}
                </th>
                {rekapTab === 'Catering' && <th className="px-4 py-3 text-right">PBJT (10%)</th>}
                <th className="px-4 py-3 text-center">File Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rekapRows.rows.map((row) => (
                <tr key={row.key} className={row.empty ? 'text-[var(--muted-foreground)]/60 bg-[var(--background)]/40' : 'hover:bg-[var(--muted)]/20'}>
                  <td className="px-4 py-2.5 font-semibold whitespace-nowrap">{row.monthLabel}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap">{row.empty ? '—' : row.periodLabel}</td>
                  {['Catering', 'Laundry', 'Gas & Galon'].includes(rekapTab) && (
                    <td className="px-4 py-2.5 text-right font-mono">
                      {row.empty ? '—' : row.qty.toLocaleString('id-ID')}
                    </td>
                  )}
                  <td className="px-4 py-2.5 text-right font-mono font-semibold">
                    {row.empty ? '—' : formatCurrency(row.nominal)}
                  </td>
                  {rekapTab === 'Catering' && (
                    <td className="px-4 py-2.5 text-right font-mono">
                      {row.empty ? '—' : formatCurrency(row.pbjt)}
                    </td>
                  )}
                  <td className="px-4 py-2.5 text-center whitespace-nowrap">
                    {!row.empty && row.file_url ? (
                      <a
                        href={row.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--primary)]/10 text-[var(--primary)] hover:bg-[var(--primary)]/20 font-semibold transition-colors"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Buka File
                      </a>
                    ) : (
                      <span className="text-[var(--muted-foreground)]">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-[var(--muted)]/40 font-bold border-t-2 border-[var(--border)]">
              <tr>
                <td colSpan={2} className="px-4 py-3 text-right">Total ({rekapYear})</td>
                {['Catering', 'Laundry', 'Gas & Galon'].includes(rekapTab) && (
                  <td className="px-4 py-3 text-right font-mono">
                    {rekapRows.totalQty.toLocaleString('id-ID')}
                  </td>
                )}
                <td className="px-4 py-3 text-right font-mono text-[var(--primary)]">
                  {formatCurrency(rekapRows.totalNominal)}
                </td>
                {rekapTab === 'Catering' && (
                  <td className="px-4 py-3 text-right font-mono text-[var(--primary)]">
                    {formatCurrency(rekapRows.totalPbjt)}
                  </td>
                )}
                <td className="px-4 py-3" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Vendors and Sites Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-10">
        
        {/* Top Vendors */}
        <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7 }}
          className="bg-[var(--card)] p-6 rounded-2xl border border-[var(--border)] shadow-sm">
          <div className="flex items-center space-x-2 mb-6">
            <Store className="w-5 h-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-[var(--foreground)]">Sebaran Tagihan per Vendor</h2>
          </div>
          <div className="space-y-4 max-h-80 overflow-y-auto pr-2 custom-scrollbar">
            {metrics.topVendors.length > 0 ? metrics.topVendors.map((v, i) => {
              const perc = Math.max((v.totalValue / metrics.maxVendorVal) * 100, 2);
              return (
                <div key={i} className="relative">
                  <div className="flex justify-between mb-1">
                    <span className="text-sm font-medium text-gray-800 truncate pr-4">{v.vendor} <span className="text-gray-400 font-normal ml-1">({v.count} inv)</span></span>
                    <span className="text-sm font-semibold text-gray-700 whitespace-nowrap">{formatCurrency(v.totalValue)}</span>
                  </div>
                  <div className="h-2.5 w-full bg-gray-100 rounded-full overflow-hidden">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${perc}%` }} transition={{ duration: 1, delay: 0.2 + (i * 0.1) }}
                      className="h-full bg-indigo-500 rounded-full" />
                  </div>
                </div>
              );
            }) : (
              <div className="text-center py-10 text-gray-400 text-sm">Belum ada data vendor</div>
            )}
          </div>
        </motion.div>

        {/* Top Sites */}
        <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8 }}
          className="bg-[var(--card)] p-6 rounded-2xl border border-[var(--border)] shadow-sm">
          <div className="flex items-center space-x-2 mb-6">
            <Building2 className="w-5 h-5 text-sky-600" />
            <h2 className="text-lg font-bold text-[var(--foreground)]">Distribusi Tagihan per Site</h2>
          </div>
          <div className="space-y-4">
            {metrics.topSites.length > 0 ? metrics.topSites.map((s, i) => {
              const perc = Math.max((s.totalValue / metrics.maxSiteVal) * 100, 2);
              return (
                <div key={i} className="relative">
                  <div className="flex justify-between mb-1">
                    <span className="text-sm font-medium text-gray-800">{s.site} <span className="text-gray-400 font-normal ml-1">({s.count} inv)</span></span>
                    <span className="text-sm font-semibold text-gray-700 whitespace-nowrap">{formatCurrency(s.totalValue)}</span>
                  </div>
                  <div className="h-2.5 w-full bg-gray-100 rounded-full overflow-hidden">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${perc}%` }} transition={{ duration: 1, delay: 0.3 + (i * 0.1) }}
                      className="h-full bg-sky-500 rounded-full" />
                  </div>
                </div>
              );
            }) : (
              <div className="text-center py-10 text-gray-400 text-sm">Belum ada data site</div>
            )}
          </div>
        </motion.div>

      </div>
    </div>
  );
}
