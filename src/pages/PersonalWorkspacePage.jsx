import React, { useState, useEffect, useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import {
  personalWorkspaceApi,
  isExclusiveOwnerUser,
  PERSONAL_OWNER_NIK,
  fileToDataUrl,
} from '../lib/personalWorkspaceApi';
import * as XLSX from 'xlsx';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  CheckSquare, Repeat, BookOpen, Download, Sparkles, Clock, Calendar,
  Plus, Trash2, Edit3, CheckCircle2, Flame, Paperclip, Pin, Star,
  Search, Filter, Play, Pause, RotateCcw, FileText, FileSpreadsheet,
  Lock, ShieldCheck, Tag, ChevronRight, ExternalLink, X, Eye, Save,
  Copy, AlertCircle, Layers
} from 'lucide-react';

const RECURRENCE_OPTIONS = [
  { value: 'NONE', label: 'Sekali Jalan (Non-Repetitif)', badge: 'One-Time' },
  { value: 'DAILY', label: 'Setiap Hari (Harian)', badge: 'Setiap Hari' },
  { value: 'WEEKLY', label: 'Seminggu Sekali (Mingguan)', badge: 'Seminggu' },
  { value: 'BIWEEKLY', label: 'Setiap 2 Minggu (Bi-Weekly)', badge: 'Setiap 2 Minggu' },
  { value: 'MONTHLY', label: 'Setiap 1 Bulan (Bulanan)', badge: 'Setiap 1 Bulan' },
  { value: 'SPECIFIC_DATE', label: 'Tanggal Tertentu (Kalender Spesifik)', badge: 'Tanggal Tertentu' },
];

const CATEGORIES = [
  'Operasional GA',
  'Mess & BHP',
  'Bus & Transport',
  'Invoice & Finance',
  'Kontrak & Vendor',
  'Katering & Food Index',
  'Executive & Strategis',
];

const PRIORITIES = [
  { value: 'URGENT', label: 'Urgent / Kritis', color: 'bg-rose-100 text-rose-700 border-rose-200' },
  { value: 'HIGH', label: 'Tinggi (High)', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  { value: 'MEDIUM', label: 'Menengah (Medium)', color: 'bg-sky-100 text-sky-700 border-sky-200' },
  { value: 'LOW', label: 'Rendah (Low)', color: 'bg-slate-100 text-slate-700 border-slate-200' },
];

const JOURNAL_TEMPLATES = [
  {
    name: 'Briefing & Pengawasan Harian GA',
    title: 'Laporan Pengawasan Operasional Harian GA Core',
    category: 'Operasional GA',
    description:
      '1. Ringkasan Operasional Hari Ini:\n- \n\n2. Pemeriksaan Mess, BHP & Katering:\n- \n\n3. Pengawasan Bus & Fuel (PT. TDK / PT. AMP):\n- \n\n4. Tindak Lanjut & Catatan Besok:\n- ',
    tags: 'Daily-Briefing, Operasional, GA-Core',
  },
  {
    name: 'Audit & Rekonsiliasi Stok / BHP',
    title: 'Jurnal Audit Fisik & Rekonsiliasi BHP Mess',
    category: 'Mess & BHP',
    description:
      '1. Site yang Diperiksa: LBCT / IDMG / SPCT\n2. Kesesuaian Stok Sistem vs Fisik:\n- \n3. Temuan Selisih / Anomali Pemakaian:\n- \n4. Rekomendasi Forecast Siklus Berikutnya:\n- ',
    tags: 'BHP, Stock-Opname, Audit',
  },
  {
    name: 'Evaluasi Vendor & SLA Kontrak',
    title: 'Evaluasi Kinerja Vendor & Review SLA',
    category: 'Kontrak & Vendor',
    description:
      '1. Nama Vendor / Mitra:\n2. Evaluasi Pencapaian SLA & Temuan Lapangan:\n- \n3. Keputusan & Berita Acara:\n- ',
    tags: 'Vendor, SLA, Evaluasi',
  },
];

export default function PersonalWorkspacePage() {
  const { user } = useAuth();
  const isOwner = isExclusiveOwnerUser(user);

  const [activeTab, setActiveTab] = useState('command'); // 'command' | 'tasks' | 'journal' | 'download'
  const [loading, setLoading] = useState(true);
  const [store, setStore] = useState({
    tasks: [],
    journals: [],
    notes: { scratchpad_text: '', focus_goal_today: '', pomodoro_completed_today: 0 },
  });

  // Filters
  const [taskFilterRecurrence, setTaskFilterRecurrence] = useState('ALL');
  const [taskFilterStatus, setTaskFilterStatus] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick Add To-Do
  const [quickTitle, setQuickTitle] = useState('');
  const [quickRecurrence, setQuickRecurrence] = useState('NONE');

  // Full Task Form Modal / Drawer
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskForm, setTaskForm] = useState({
    id: null,
    title: '',
    description: '',
    category: 'Operasional GA',
    priority: 'HIGH',
    status: 'TODO',
    is_pinned: false,
    is_recurring: false,
    recurrence_type: 'DAILY',
    dayOfWeek: 1,
    dayOfMonth: new Date().getDate(),
    specificDatesText: new Date().toISOString().slice(0, 10),
    due_date: new Date().toISOString().slice(0, 10),
    checklistText: '',
    tagsText: 'Operasional, GA',
  });

  // Complete Task Modal (with 1-Click Auto-Journal QoL)
  const [completeModal, setCompleteModal] = useState(null);

  // Journal Form State (with Auto-save Draft QoL)
  const [journalForm, setJournalForm] = useState(() => {
    try {
      const draft = localStorage.getItem('pw_journal_draft_0262210037');
      if (draft) return JSON.parse(draft);
    } catch {}
    return {
      id: null,
      journal_date: new Date().toISOString().slice(0, 10),
      title: '',
      description: '',
      category: 'Operasional GA',
      mood: 'Productive',
      tagsText: 'Harian, GA-Core',
      attachments: [],
      is_pinned: false,
      is_highlight: false,
    };
  });
  const [savingJournal, setSavingJournal] = useState(false);

  // Range Download Center State (From Date -> To Date)
  const [exportRange, setExportRange] = useState(() => {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const today = now.toISOString().slice(0, 10);
    return { startDate: firstDay, endDate: today };
  });
  const [rangeData, setRangeData] = useState({ journals: [], tasks: [], attachments: [] });
  const [loadingRange, setLoadingRange] = useState(false);

  // Preview Attachment Modal
  const [previewAttachment, setPreviewAttachment] = useState(null);

  // Micro-Feature QoL: Pomodoro Focus Timer (25 menit fokus)
  const [timerSeconds, setTimerSeconds] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  // Scratchpad Debounce Save
  const [scratchpad, setScratchpad] = useState('');
  const [focusGoal, setFocusGoal] = useState('');
  const scratchpadTimerRef = useRef(null);

  const loadWorkspace = async (silent = false) => {
    if (!isOwner) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const res = await personalWorkspaceApi.getBootstrap();
      if (res.ok && res.data) {
        setStore(res.data);
        setScratchpad(res.data.notes?.scratchpad_text || '');
        setFocusGoal(res.data.notes?.focus_goal_today || '');
      }
    } catch (err) {
      toast.error('Gagal memuat Personal Command Center: ' + err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, [isOwner]);

  // Save Journal Draft to localStorage automatically
  useEffect(() => {
    try {
      if (!journalForm.id) {
        localStorage.setItem('pw_journal_draft_0262210037', JSON.stringify(journalForm));
      }
    } catch {}
  }, [journalForm]);

  // Pomodoro Timer Effect
  useEffect(() => {
    if (!timerRunning) return;
    const interval = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          toast.success('Sesi Fokus 25 Menit Selesai! Istirahat sejenak 5 menit.');
          return 25 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [timerRunning]);

  // Load Range Data when entering Download tab or changing dates
  const fetchRangeMaterials = async (start = exportRange.startDate, end = exportRange.endDate) => {
    if (!isOwner) return;
    setLoadingRange(true);
    try {
      const res = await personalWorkspaceApi.getExportRange(start, end);
      if (res.ok && res.data) {
        setRangeData(res.data);
      }
    } catch (err) {
      toast.error('Gagal mengambil materi rentang tanggal: ' + err.message);
    } finally {
      setLoadingRange(false);
    }
  };

  useEffect(() => {
    if (isOwner && (activeTab === 'download' || activeTab === 'command')) {
      fetchRangeMaterials(exportRange.startDate, exportRange.endDate);
    }
  }, [activeTab, exportRange.startDate, exportRange.endDate, isOwner]);

  // Auto-save scratchpad
  const handleScratchpadChange = (newText, newGoal = focusGoal) => {
    setScratchpad(newText);
    setFocusGoal(newGoal);
    clearTimeout(scratchpadTimerRef.current);
    scratchpadTimerRef.current = setTimeout(async () => {
      try {
        await personalWorkspaceApi.saveNotes({
          scratchpad_text: newText,
          focus_goal_today: newGoal,
        });
      } catch {}
    }, 700);
  };

  // Filtered Tasks
  const filteredTasks = useMemo(() => {
    return (store.tasks || []).filter((t) => {
      if (taskFilterRecurrence !== 'ALL') {
        if (taskFilterRecurrence === 'RECURRING_ONLY' && !t.is_recurring) return false;
        if (taskFilterRecurrence !== 'RECURRING_ONLY' && t.recurrence_type !== taskFilterRecurrence) return false;
      }
      if (taskFilterStatus !== 'ALL' && t.status !== taskFilterStatus) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        return (
          String(t.title || '').toLowerCase().includes(q) ||
          String(t.description || '').toLowerCase().includes(q) ||
          String(t.category || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [store.tasks, taskFilterRecurrence, taskFilterStatus, searchQuery]);

  // Filtered Journals
  const filteredJournals = useMemo(() => {
    return (store.journals || []).filter((j) => {
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        String(j.title || '').toLowerCase().includes(q) ||
        String(j.description || '').toLowerCase().includes(q) ||
        String(j.category || '').toLowerCase().includes(q) ||
        JSON.stringify(j.tags || []).toLowerCase().includes(q)
      );
    });
  }, [store.journals, searchQuery]);

  // Productivity & Streak Stats (30-Day Activity Heatmap)
  const metrics = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const allTasks = store.tasks || [];
    const dueTodayOrOverdue = allTasks.filter(
      (t) => t.status !== 'DONE' && (t.next_due_date || t.due_date || today) <= today
    );
    const recurringTasks = allTasks.filter((t) => t.is_recurring);
    const totalStreak = allTasks.reduce((max, t) => Math.max(max, Number(t.streak_count) || 0), 0);
    const totalAttachments = (store.journals || []).reduce(
      (sum, j) => sum + (Array.isArray(j.attachments) ? j.attachments.length : 0),
      0
    );

    // 14-day activity strip
    const days14 = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dStr = d.toISOString().slice(0, 10);
      const jCount = (store.journals || []).filter((j) => j.journal_date === dStr).length;
      const tCount = allTasks.filter((t) => t.last_completed_date === dStr).length;
      days14.push({ date: dStr, label: dStr.slice(5), count: jCount + tCount, jCount, tCount });
    }

    return {
      today,
      dueTodayCount: dueTodayOrOverdue.length,
      recurringCount: recurringTasks.length,
      journalsCount: store.journals?.length || 0,
      totalStreak,
      totalAttachments,
      days14,
    };
  }, [store.tasks, store.journals]);

  // Quick Add Task Handler
  const handleQuickAddTask = async (e) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    try {
      const isRec = quickRecurrence !== 'NONE';
      await personalWorkspaceApi.saveTask({
        title: quickTitle.trim(),
        category: 'Operasional GA',
        priority: 'HIGH',
        status: 'TODO',
        is_recurring: isRec,
        recurrence_type: quickRecurrence,
        recurrence_config: {},
        due_date: new Date().toISOString().slice(0, 10),
      });
      setQuickTitle('');
      toast.success('To-Do baru berhasil ditambahkan');
      loadWorkspace(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Full Save Task Handler
  const handleSaveTaskModal = async (e) => {
    e.preventDefault();
    if (!taskForm.title.trim()) return toast.warning('Judul pekerjaan wajib diisi');

    const checklistArr = String(taskForm.checklistText || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((text, idx) => ({ id: `chk_${Date.now()}_${idx}`, text, done: false }));

    const tagsArr = String(taskForm.tagsText || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const specificDates = String(taskForm.specificDatesText || '')
      .split(',')
      .map((s) => s.trim())
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));

    const isRec = taskForm.recurrence_type !== 'NONE';

    try {
      await personalWorkspaceApi.saveTask({
        id: taskForm.id,
        title: taskForm.title,
        description: taskForm.description,
        category: taskForm.category,
        priority: taskForm.priority,
        status: taskForm.status,
        is_pinned: taskForm.is_pinned,
        is_recurring: isRec,
        recurrence_type: taskForm.recurrence_type,
        recurrence_config: {
          dayOfWeek: Number(taskForm.dayOfWeek),
          dayOfMonth: Number(taskForm.dayOfMonth),
          specificDate: specificDates[0] || taskForm.due_date,
          specificDates,
        },
        due_date:
          taskForm.recurrence_type === 'SPECIFIC_DATE' && specificDates[0]
            ? specificDates[0]
            : taskForm.due_date,
        checklist: checklistArr,
        tags: tagsArr,
      });
      toast.success(taskForm.id ? 'Pekerjaan berhasil diperbarui' : 'Pekerjaan repetitif / To-Do berhasil disimpan');
      setTaskModalOpen(false);
      loadWorkspace(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Complete Task & Advance Recurring Cycle
  const handleConfirmCompleteTask = async (e) => {
    e.preventDefault();
    if (!completeModal) return;
    try {
      const res = await personalWorkspaceApi.completeTask(completeModal.task.id, {
        note: completeModal.note,
        create_journal_entry: completeModal.createJournal,
      });
      if (completeModal.task.is_recurring) {
        toast.success(`Selesai! Siklus repetitif dijadwalkan otomatis ke tanggal ${res.data.next_due_date}`);
      } else {
        toast.success('To-Do ditandai selesai!');
      }
      if (res.createdJournal) {
        toast.info('Otomatis tercatat ke dalam Jurnal Harian Anda');
      }
      setCompleteModal(null);
      loadWorkspace(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Toggle Sub-checklist Item inside a Task
  const handleToggleChecklistItem = async (task, itemId) => {
    const updatedChecklist = (task.checklist || []).map((c) =>
      c.id === itemId ? { ...c, done: !c.done } : c
    );
    try {
      await personalWorkspaceApi.quickPatchTask(task.id, { checklist: updatedChecklist });
      loadWorkspace(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Add Attachment Files to Journal Form
  const handleAddJournalFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const added = [];
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        toast.error(`Ukuran ${file.name} melebihi batas 5 MB`);
        continue;
      }
      const dataUrl = await fileToDataUrl(file);
      added.push({
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fileName: file.name,
        fileType: file.type || 'application/octet-stream',
        fileSize: file.size,
        fileData: dataUrl,
      });
    }
    setJournalForm((prev) => ({
      ...prev,
      attachments: [...(prev.attachments || []), ...added],
    }));
    toast.success(`${added.length} lampiran siap diunggah bersama jurnal`);
  };

  // Save Daily Journal Entry
  const handleSaveJournal = async (e) => {
    e.preventDefault();
    if (!journalForm.title.trim() || !journalForm.description.trim()) {
      return toast.warning('Judul dan Deskripsi Jurnal Harian wajib diisi');
    }
    setSavingJournal(true);
    try {
      const tagsArr = String(journalForm.tagsText || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      await personalWorkspaceApi.saveJournal({
        id: journalForm.id,
        journal_date: journalForm.journal_date,
        title: journalForm.title,
        description: journalForm.description,
        category: journalForm.category,
        mood: journalForm.mood,
        tags: tagsArr,
        attachments: journalForm.attachments,
        is_pinned: journalForm.is_pinned,
        is_highlight: journalForm.is_highlight,
      });

      toast.success(journalForm.id ? 'Jurnal harian berhasil diperbarui!' : 'Jurnal harian & lampiran berhasil disimpan!');
      localStorage.removeItem('pw_journal_draft_0262210037');
      setJournalForm({
        id: null,
        journal_date: new Date().toISOString().slice(0, 10),
        title: '',
        description: '',
        category: 'Operasional GA',
        mood: 'Productive',
        tagsText: 'Harian, GA-Core',
        attachments: [],
        is_pinned: false,
        is_highlight: false,
      });
      loadWorkspace(true);
      fetchRangeMaterials();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingJournal(false);
    }
  };

  // ====================================================================
  // DOWNLOAD MATERI BERDASARKAN RANGE TANGGAL (PDF, EXCEL, MARKDOWN, LAMPIRAN)
  // ====================================================================

  // 1. Download Materi Kompilasi sebagai Dokumen PDF Resmi
  const handleDownloadPdfRange = async () => {
    try {
      const pdfDoc = await PDFDocument.create();
      const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

      let page = pdfDoc.addPage([595.28, 841.89]); // A4 Portrait
      const { width, height } = page.getSize();
      let y = height - 50;

      const ensureSpace = (needed = 40) => {
        if (y < needed + 40) {
          page = pdfDoc.addPage([595.28, 841.89]);
          y = height - 50;
        }
      };

      // Header Banner
      page.drawText('KOMPILASI MATERI JURNAL HARIAN & PEKERJAAN EKSEKUTIF', {
        x: 45,
        y,
        size: 13,
        font: fontBold,
        color: rgb(0.05, 0.28, 0.55),
      });
      y -= 18;
      page.drawText(`Pemilik Workspace: Ahmad Tajali (NIK: ${PERSONAL_OWNER_NIK})`, {
        x: 45,
        y,
        size: 10,
        font: fontBold,
        color: rgb(0.2, 0.2, 0.2),
      });
      y -= 15;
      page.drawText(`Periode Rentang Materi: ${exportRange.startDate} s/d ${exportRange.endDate}`, {
        x: 45,
        y,
        size: 9.5,
        font: fontReg,
        color: rgb(0.35, 0.35, 0.35),
      });
      y -= 15;
      page.drawText(
        `Ringkasan: ${rangeData.journals.length} Jurnal Harian | ${rangeData.tasks.length} Tugas & Pekerjaan Repetitif | ${rangeData.attachments.length} Berkas Lampiran`,
        { x: 45, y, size: 9, font: fontReg, color: rgb(0.1, 0.45, 0.3) }
      );
      y -= 25;

      // Section 1: Jurnal Harian
      page.drawText('BAGIAN I — JURNAL HARIAN & CATATAN MATERI', {
        x: 45,
        y,
        size: 11,
        font: fontBold,
        color: rgb(0.05, 0.28, 0.55),
      });
      y -= 18;

      if (rangeData.journals.length === 0) {
        page.drawText('Tidak ada entri jurnal pada rentang tanggal ini.', {
          x: 45,
          y,
          size: 9.5,
          font: fontReg,
          color: rgb(0.5, 0.5, 0.5),
        });
        y -= 20;
      } else {
        for (const [idx, j] of rangeData.journals.entries()) {
          ensureSpace(70);
          page.drawText(`${idx + 1}. [${j.journal_date}] ${j.title} (${j.category})`, {
            x: 45,
            y,
            size: 10,
            font: fontBold,
            color: rgb(0.1, 0.1, 0.1),
          });
          y -= 14;

          const lines = String(j.description || '')
            .replace(/\r/g, '')
            .split('\n');
          for (const rawLine of lines) {
            // Word wrap at ~88 chars
            const chunks = rawLine.match(/.{1,88}(\s|$)/g) || [rawLine];
            for (const chunk of chunks) {
              ensureSpace(20);
              page.drawText(chunk.trim(), {
                x: 55,
                y,
                size: 9,
                font: fontReg,
                color: rgb(0.25, 0.25, 0.25),
              });
              y -= 12;
            }
          }

          if (Array.isArray(j.attachments) && j.attachments.length > 0) {
            ensureSpace(20);
            const attNames = j.attachments.map((a) => `${a.fileName} (${a.fileUrl})`).join(', ');
            page.drawText(`Lampiran (${j.attachments.length}): ${attNames.slice(0, 95)}`, {
              x: 55,
              y,
              size: 8.5,
              font: fontBold,
              color: rgb(0.05, 0.4, 0.65),
            });
            y -= 14;
          }
          y -= 8;
        }
      }

      // Section 2: To-Do List & Pekerjaan Repetitif
      ensureSpace(60);
      y -= 10;
      page.drawText('BAGIAN II — TO-DO LIST & REALISASI PEKERJAAN REPETITIF', {
        x: 45,
        y,
        size: 11,
        font: fontBold,
        color: rgb(0.05, 0.28, 0.55),
      });
      y -= 18;

      for (const [idx, t] of rangeData.tasks.entries()) {
        ensureSpace(40);
        const recLabel = t.is_recurring ? `[REPETITIF: ${t.recurrence_type}]` : '[ONE-TIME]';
        page.drawText(
          `${idx + 1}. ${recLabel} ${t.title} — Status: ${t.status} (Jadwal: ${t.next_due_date || t.due_date || '-'})`,
          {
            x: 45,
            y,
            size: 9.5,
            font: fontBold,
            color: rgb(0.15, 0.15, 0.15),
          }
        );
        y -= 13;
        if (t.description) {
          page.drawText(String(t.description).slice(0, 95), {
            x: 55,
            y,
            size: 8.5,
            font: fontReg,
            color: rgb(0.35, 0.35, 0.35),
          });
          y -= 12;
        }
        y -= 5;
      }

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Materi_Jurnal_Tugas_${PERSONAL_OWNER_NIK}_${exportRange.startDate}_sd_${exportRange.endDate}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Buku Materi PDF rentang tanggal berhasil diunduh!');
    } catch (err) {
      toast.error('Gagal membuat PDF: ' + err.message);
    }
  };

  // 2. Download Materi sebagai Workbook Excel Lengkap (3 Sheet)
  const handleDownloadExcelRange = () => {
    const wb = XLSX.utils.book_new();

    const journalRows = rangeData.journals.map((j, i) => ({
      No: i + 1,
      Tanggal: j.journal_date,
      Judul_Jurnal: j.title,
      Kategori: j.category,
      Deskripsi_Materi: j.description,
      Tags: Array.isArray(j.tags) ? j.tags.join(', ') : '',
      Jumlah_Lampiran: Array.isArray(j.attachments) ? j.attachments.length : 0,
      Daftar_Lampiran: Array.isArray(j.attachments)
        ? j.attachments.map((a) => `${a.fileName} (${window.location.origin}${a.fileUrl})`).join(' | ')
        : '',
    }));

    const taskRows = rangeData.tasks.map((t, i) => ({
      No: i + 1,
      Judul_Pekerjaan: t.title,
      Kategori: t.category,
      Prioritas: t.priority,
      Status: t.status,
      Tipe_Repetitif: t.is_recurring ? t.recurrence_type : 'NON-REPETITIF',
      Jatuh_Tempo_Berikutnya: t.next_due_date || t.due_date || '-',
      Terakhir_Selesai: t.last_completed_date || '-',
      Total_Selesai: t.total_completed_count || 0,
      Streak: t.streak_count || 0,
      Deskripsi: t.description || '',
    }));

    const attachmentRows = rangeData.attachments.map((a, i) => ({
      No: i + 1,
      Tanggal_Jurnal: a.journalDate,
      Judul_Jurnal: a.journalTitle,
      Nama_Berkas: a.fileName,
      Tipe_Berkas: a.fileType,
      Ukuran_KB: Math.round((Number(a.fileSize) || 0) / 1024),
      Link_Download: a.fileUrl?.startsWith('http') ? a.fileUrl : `${window.location.origin}${a.fileUrl}`,
    }));

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(journalRows), 'Jurnal Harian');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(taskRows), 'To-Do & Kerjaan Repetitif');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(attachmentRows), 'Indeks Lampiran Materi');

    XLSX.writeFile(
      wb,
      `Rekap_Materi_${PERSONAL_OWNER_NIK}_${exportRange.startDate}_sd_${exportRange.endDate}.xlsx`
    );
    toast.success('Rekap Materi Excel (.xlsx) berhasil diunduh!');
  };

  // 3. Download Semua Berkas Lampiran pada Rentang Tanggal Sekaligus
  const handleDownloadAllAttachmentsInRange = () => {
    if (!rangeData.attachments.length) {
      return toast.warning('Tidak ada file lampiran pada rentang tanggal yang dipilih.');
    }
    rangeData.attachments.forEach((att, idx) => {
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = att.fileUrl;
        a.download = `${att.journalDate}_${att.fileName || `Lampiran_${idx + 1}`}`;
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }, idx * 350);
    });
    toast.success(`Mengunduh ${rangeData.attachments.length} berkas lampiran dari rentang tanggal...`);
  };

  // Preset Range Helper
  const applyRangePreset = (preset) => {
    const now = new Date();
    const end = now.toISOString().slice(0, 10);
    let start = end;
    if (preset === 'TODAY') {
      start = end;
    } else if (preset === '7D') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      start = d.toISOString().slice(0, 10);
    } else if (preset === '14D') {
      const d = new Date(now);
      d.setDate(d.getDate() - 13);
      start = d.toISOString().slice(0, 10);
    } else if (preset === 'THIS_MONTH') {
      start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    } else if (preset === 'ALL_YEAR') {
      start = `${now.getFullYear()}-01-01`;
    }
    setExportRange({ startDate: start, endDate: end });
  };

  // Strict UI Lock if logged-in user is NOT 0262210037
  if (!isOwner) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[var(--card)] border border-rose-500/30 rounded-2xl p-8 text-center space-y-4 shadow-xl">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-600 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-[var(--foreground)]">
            Workspace Pribadi Terkunci (Exclusive Access)
          </h1>
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
            Fitur <strong>Command Center, Kerjaan Repetitif & Jurnal Harian</strong> ini hanya diizinkan untuk 1 pengguna eksklusif dengan NIK Login <code>0262210037</code>.
          </p>
        </div>
      </div>
    );
  }

  const formatTimer = (sec) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const renderRecurrenceBadge = (t) => {
    if (!t.is_recurring || t.recurrence_type === 'NONE') {
      return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">Sekali Jalan</span>;
    }
    const map = {
      DAILY: { text: 'Setiap Hari', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
      WEEKLY: { text: 'Seminggu Sekali', cls: 'bg-sky-100 text-sky-700 border-sky-200' },
      BIWEEKLY: { text: 'Setiap 2 Minggu', cls: 'bg-indigo-100 text-indigo-700 border-indigo-200' },
      MONTHLY: { text: 'Setiap 1 Bulan', cls: 'bg-purple-100 text-purple-700 border-purple-200' },
      SPECIFIC_DATE: { text: `Tanggal Tertentu (${t.next_due_date || t.due_date})`, cls: 'bg-amber-100 text-amber-700 border-amber-200' },
    };
    const item = map[t.recurrence_type] || { text: t.recurrence_type, cls: 'bg-sky-100 text-sky-700' };
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${item.cls}`}>
        <Repeat className="w-3 h-3" /> {item.text}
      </span>
    );
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Top Executive Header */}
      <div className="bg-gradient-to-r from-slate-900 via-sky-950 to-slate-900 text-white rounded-3xl p-6 md:p-7 shadow-xl border border-sky-500/20 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-300 border border-sky-400/30">
              <ShieldCheck className="w-3.5 h-3.5" /> Exclusive Workspace • NIK {PERSONAL_OWNER_NIK}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30">
              <Flame className="w-3.5 h-3.5" /> Best Streak: {metrics.totalStreak}x Siklus
            </span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold font-display tracking-tight">
            Personal Command Center & Jurnal Harian
          </h1>
          <p className="text-xs md:text-sm text-slate-300 max-w-2xl">
            Ruang kerja pribadi <strong>{user?.name || 'Ahmad Tajali'}</strong> — Kelola To-Do List, jadwal kerjaan repetitif otomatis (Harian, Mingguan, 2 Mingguan, Bulanan, Tanggal Tertentu), Jurnal Harian berlampiran, serta unduh kompilasi materi berdasarkan rentang tanggal.
          </p>
        </div>

        {/* Micro-Feature QoL: Built-in Focus Pomodoro Timer & 14-Day Consistency Strip */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 bg-slate-950/70 border border-slate-800 p-4 rounded-2xl shrink-0">
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400 block">
              Focus Pomodoro Timer
            </span>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-mono font-bold text-white">{formatTimer(timerSeconds)}</span>
              <button
                onClick={() => setTimerRunning(!timerRunning)}
                className="p-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold"
                title={timerRunning ? 'Pause' : 'Mulai Fokus 25 Menit'}
              >
                {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                onClick={() => { setTimerRunning(false); setTimerSeconds(25 * 60); }}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
                title="Reset Timer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="border-t sm:border-t-0 sm:border-l border-slate-800 pt-3 sm:pt-0 sm:pl-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block mb-1.5">
              Konsistensi 14 Hari Terakhir
            </span>
            <div className="flex items-center gap-1">
              {metrics.days14.map((d) => (
                <div
                  key={d.date}
                  title={`${d.date}: ${d.jCount} Jurnal, ${d.tCount} Tugas Selesai`}
                  className={`w-3.5 h-6 rounded-sm transition-all ${
                    d.count >= 3
                      ? 'bg-emerald-400'
                      : d.count >= 1
                      ? 'bg-emerald-600/70'
                      : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-[var(--muted-foreground)]">
            <span>TARGET HARI INI / JATUH TEMPO</span>
            <CheckSquare className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-bold text-[var(--foreground)] mt-1.5">{metrics.dueTodayCount} Tugas</div>
          <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">Perlu diselesaikan pada siklus ini</p>
        </div>

        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-[var(--muted-foreground)]">
            <span>KERJAAN REPETITIF AKTIF</span>
            <Repeat className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-[var(--foreground)] mt-1.5">{metrics.recurringCount} Rutinitas</div>
          <p className="text-[11px] text-sky-600 font-semibold mt-0.5">Harian, Mingguan, 2 Minggu, Bulanan & Tanggal</p>
        </div>

        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-[var(--muted-foreground)]">
            <span>TOTAL JURNAL HARIAN</span>
            <BookOpen className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-[var(--foreground)] mt-1.5">{metrics.journalsCount} Entri</div>
          <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">Tersimpan dengan riwayat tanggal</p>
        </div>

        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-[var(--muted-foreground)]">
            <span>TOTAL BERKAS LAMPIRAN</span>
            <Paperclip className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-[var(--foreground)] mt-1.5">{metrics.totalAttachments} Berkas</div>
          <p className="text-[11px] text-amber-600 font-semibold mt-0.5">Siap diunduh per rentang tanggal</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            { id: 'command', label: 'Overview & Fokus Hari Ini', icon: Sparkles },
            { id: 'tasks', label: 'To-Do & Kerjaan Repetitif', icon: Repeat },
            { id: 'journal', label: 'Jurnal Harian & Lampiran', icon: BookOpen },
            { id: 'download', label: 'Download Materi (Range Tanggal)', icon: Download },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                  active
                    ? 'bg-[var(--primary)] text-white border-[var(--primary)] shadow-sm'
                    : 'bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-[var(--muted-foreground)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari tugas, jurnal, tag..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--card)] border border-[var(--border)] rounded-xl outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <button
            onClick={() => {
              setTaskForm({
                id: null,
                title: '',
                description: '',
                category: 'Operasional GA',
                priority: 'HIGH',
                status: 'TODO',
                is_pinned: false,
                is_recurring: true,
                recurrence_type: 'DAILY',
                dayOfWeek: 1,
                dayOfMonth: new Date().getDate(),
                specificDatesText: new Date().toISOString().slice(0, 10),
                due_date: new Date().toISOString().slice(0, 10),
                checklistText: '',
                tagsText: 'Operasional, Repetitif',
              });
              setTaskModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shrink-0 shadow-sm"
          >
            <Plus className="w-4 h-4" /> Buat Tugas / Repetitif
          </button>
        </div>
      </div>

      {/* ============================================================
          TAB 1: COMMAND CENTER OVERVIEW (TODAY'S FOCUS, QUICK ADD, SCRATCHPAD, QUICK JOURNAL)
      ============================================================ */}
      {activeTab === 'command' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Columns: Quick Add + Active Repetitive & Due Tasks */}
          <div className="lg:col-span-2 space-y-6">
            {/* Quick Add Bar */}
            <form
              onSubmit={handleQuickAddTask}
              className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row items-center gap-3"
            >
              <input
                type="text"
                placeholder="Tambah cepat To-Do atau pekerjaan repetitif..."
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                className="flex-1 w-full px-3.5 py-2.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none focus:ring-2 focus:ring-sky-500"
              />
              <select
                value={quickRecurrence}
                onChange={(e) => setQuickRecurrence(e.target.value)}
                className="w-full sm:w-52 px-3 py-2.5 text-xs font-bold bg-[var(--background)] border border-[var(--border)] rounded-xl"
              >
                {RECURRENCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              <button
                type="submit"
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[var(--primary)] text-white text-xs font-bold shrink-0"
              >
                + Tambah Cepat
              </button>
            </form>

            {/* Daftar Tugas & Kerjaan Repetitif Prioritas */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-[var(--foreground)]">
                    Agenda To-Do & Kerjaan Repetitif Aktif
                  </h2>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Klik <strong>Selesaikan Siklus</strong> untuk menuntaskan tugas & menjadwalkan ulang otomatis sesuai siklusnya
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab('tasks')}
                  className="text-xs font-bold text-sky-600 hover:underline flex items-center gap-1"
                >
                  Lihat Semua ({store.tasks.length}) <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-3">
                {filteredTasks.slice(0, 8).map((t) => {
                  const isOverdue = t.status !== 'DONE' && (t.next_due_date || t.due_date) < metrics.today;
                  const isToday = (t.next_due_date || t.due_date) === metrics.today;
                  return (
                    <div
                      key={t.id}
                      className={`p-4 rounded-2xl border transition-all ${
                        t.status === 'DONE'
                          ? 'bg-[var(--muted)]/40 border-[var(--border)] opacity-70'
                          : isOverdue
                          ? 'bg-rose-50/40 border-rose-200'
                          : 'bg-[var(--background)] border-[var(--border)] hover:border-sky-500/40'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1.5 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {t.is_pinned && <Pin className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />}
                            {renderRecurrenceBadge(t)}
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[var(--muted)] text-[var(--foreground)]">
                              {t.category}
                            </span>
                            {isOverdue && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">
                                TERLEWAT ({t.next_due_date})
                              </span>
                            )}
                            {isToday && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white">
                                JADWAL HARI INI
                              </span>
                            )}
                            {t.streak_count > 0 && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                                🔥 Streak {t.streak_count}x
                              </span>
                            )}
                          </div>

                          <h3 className={`font-bold text-sm ${t.status === 'DONE' ? 'line-through text-[var(--muted-foreground)]' : 'text-[var(--foreground)]'}`}>
                            {t.title}
                          </h3>
                          {t.description && (
                            <p className="text-xs text-[var(--muted-foreground)]">{t.description}</p>
                          )}

                          {/* Interactive Sub-Checklist */}
                          {Array.isArray(t.checklist) && t.checklist.length > 0 && (
                            <div className="pt-2 space-y-1">
                              {t.checklist.map((chk) => (
                                <label
                                  key={chk.id}
                                  className="flex items-center gap-2 text-xs cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                                >
                                  <input
                                    type="checkbox"
                                    checked={Boolean(chk.done)}
                                    onChange={() => handleToggleChecklistItem(t, chk.id)}
                                    className="rounded accent-sky-600"
                                  />
                                  <span className={chk.done ? 'line-through opacity-60' : ''}>{chk.text}</span>
                                </label>
                              ))}
                            </div>
                          )}

                          <div className="text-[11px] text-[var(--muted-foreground)] pt-1 flex flex-wrap items-center gap-3">
                            <span>Jadwal Siklus: <strong>{t.next_due_date || t.due_date || '-'}</strong></span>
                            {t.last_completed_date && (
                              <span>Terakhir Selesai: <strong>{t.last_completed_date}</strong> ({t.total_completed_count}x)</span>
                            )}
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-end gap-2 shrink-0">
                          <button
                            onClick={() =>
                              setCompleteModal({
                                task: t,
                                note: '',
                                createJournal: true,
                              })
                            }
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {t.is_recurring ? 'Selesaikan Siklus' : 'Tandai Selesai'}
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => {
                                const cfg = t.recurrence_config || {};
                                setTaskForm({
                                  id: t.id,
                                  title: t.title,
                                  description: t.description || '',
                                  category: t.category || 'Operasional GA',
                                  priority: t.priority || 'HIGH',
                                  status: t.status || 'TODO',
                                  is_pinned: Boolean(t.is_pinned),
                                  is_recurring: Boolean(t.is_recurring),
                                  recurrence_type: t.recurrence_type || 'NONE',
                                  dayOfWeek: cfg.dayOfWeek ?? 1,
                                  dayOfMonth: cfg.dayOfMonth ?? 1,
                                  specificDatesText: Array.isArray(cfg.specificDates)
                                    ? cfg.specificDates.join(', ')
                                    : cfg.specificDate || t.next_due_date || '',
                                  due_date: t.next_due_date || t.due_date || metrics.today,
                                  checklistText: Array.isArray(t.checklist)
                                    ? t.checklist.map((c) => c.text).join('\n')
                                    : '',
                                  tagsText: Array.isArray(t.tags) ? t.tags.join(', ') : '',
                                });
                                setTaskModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg bg-[var(--muted)] hover:bg-[var(--border)] text-xs"
                              title="Edit Pekerjaan"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={async () => {
                                await personalWorkspaceApi.quickPatchTask(t.id, { is_pinned: !t.is_pinned });
                                loadWorkspace(true);
                              }}
                              className="p-1.5 rounded-lg bg-[var(--muted)] hover:bg-[var(--border)] text-xs"
                              title="Pin Prioritas"
                            >
                              <Pin className={`w-3.5 h-3.5 ${t.is_pinned ? 'text-amber-500 fill-amber-500' : ''}`} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Daily Focus Goal, Auto-Saved Scratchpad & Recent Journals */}
          <div className="space-y-6">
            {/* Micro-Feature QoL: Auto-saving Executive Scratchpad & Focus Goal */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  Fokus Utama & Scratchpad Kilat
                </h3>
                <span className="text-[10px] text-emerald-600 font-semibold">Auto-save Aktif</span>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--muted-foreground)] mb-1">
                  Target Fokus Hari Ini
                </label>
                <input
                  type="text"
                  value={focusGoal}
                  onChange={(e) => handleScratchpadChange(scratchpad, e.target.value)}
                  placeholder="Apa 1 hal terpenting hari ini?"
                  className="w-full px-3 py-2 text-xs font-semibold bg-[var(--background)] border border-[var(--border)] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--muted-foreground)] mb-1">
                  Scratchpad / Memo Cepat (Tersimpan Otomatis)
                </label>
                <textarea
                  rows={6}
                  value={scratchpad}
                  onChange={(e) => handleScratchpadChange(e.target.value, focusGoal)}
                  placeholder="Tulis nomor telepon, ide cepat, draft WA, atau pengingat singkat di sini..."
                  className="w-full px-3 py-2.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono leading-relaxed"
                />
              </div>
            </div>

            {/* Entri Jurnal Harian Terbaru */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-sky-600" />
                  Jurnal Harian Terbaru
                </h3>
                <button
                  onClick={() => setActiveTab('journal')}
                  className="text-xs font-bold text-sky-600 hover:underline"
                >
                  + Tulis Jurnal
                </button>
              </div>

              <div className="space-y-2.5">
                {(store.journals || []).slice(0, 4).map((j) => (
                  <div key={j.id} className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-sky-600">{j.journal_date}</span>
                      <span className="px-2 py-0.5 rounded bg-[var(--muted)] font-semibold">{j.category}</span>
                    </div>
                    <div className="font-bold text-xs text-[var(--foreground)]">{j.title}</div>
                    <p className="text-[11px] text-[var(--muted-foreground)] line-clamp-2">{j.description}</p>
                    {Array.isArray(j.attachments) && j.attachments.length > 0 && (
                      <div className="text-[11px] text-amber-600 font-semibold flex items-center gap-1 pt-0.5">
                        <Paperclip className="w-3 h-3" /> {j.attachments.length} Lampiran
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 2: MANAJEMEN TO-DO LIST & KERJAAN REPETITIF LENGKAP
      ============================================================ */}
      {activeTab === 'tasks' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'ALL', label: 'Semua Pekerjaan' },
                { id: 'DAILY', label: 'Setiap Hari' },
                { id: 'WEEKLY', label: 'Seminggu' },
                { id: 'BIWEEKLY', label: 'Setiap 2 Minggu' },
                { id: 'MONTHLY', label: 'Setiap 1 Bulan' },
                { id: 'SPECIFIC_DATE', label: 'Tanggal Tertentu' },
                { id: 'NONE', label: 'Non-Repetitif' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setTaskFilterRecurrence(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    taskFilterRecurrence === f.id
                      ? 'bg-[var(--primary)] text-white'
                      : 'bg-[var(--muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <select
              value={taskFilterStatus}
              onChange={(e) => setTaskFilterStatus(e.target.value)}
              className="px-3 py-1.5 text-xs font-bold bg-[var(--background)] border border-[var(--border)] rounded-xl"
            >
              <option value="ALL">Semua Status</option>
              <option value="TODO">Belum Selesai (TODO)</option>
              <option value="IN_PROGRESS">Sedang Dikerjakan</option>
              <option value="DONE">Selesai (One-Time)</option>
            </select>
          </div>

          {/* Tasks List */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredTasks.map((t) => (
              <div key={t.id} className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {renderRecurrenceBadge(t)}
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[var(--muted)]">
                        {t.category}
                      </span>
                    </div>
                    <span className="text-xs font-mono font-bold text-sky-600">
                      Jadwal: {t.next_due_date || t.due_date}
                    </span>
                  </div>

                  <h3 className="font-bold text-base text-[var(--foreground)]">{t.title}</h3>
                  {t.description && <p className="text-xs text-[var(--muted-foreground)]">{t.description}</p>}

                  {Array.isArray(t.checklist) && t.checklist.length > 0 && (
                    <div className="p-3 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-1.5">
                      <div className="text-[10px] font-bold uppercase text-[var(--muted-foreground)]">
                        Sub-Checklist Pekerjaan
                      </div>
                      {t.checklist.map((chk) => (
                        <label key={chk.id} className="flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(chk.done)}
                            onChange={() => handleToggleChecklistItem(t, chk.id)}
                            className="rounded accent-sky-600"
                          />
                          <span className={chk.done ? 'line-through opacity-60' : ''}>{chk.text}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
                  <div className="text-[11px] text-[var(--muted-foreground)]">
                    Diselesaikan: <strong>{t.total_completed_count || 0}x</strong> • Streak: <strong>{t.streak_count || 0}x</strong>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setCompleteModal({ task: t, note: '', createJournal: true })}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      Selesaikan
                    </button>
                    <button
                      onClick={() => {
                        const cfg = t.recurrence_config || {};
                        setTaskForm({
                          id: t.id,
                          title: t.title,
                          description: t.description || '',
                          category: t.category || 'Operasional GA',
                          priority: t.priority || 'HIGH',
                          status: t.status || 'TODO',
                          is_pinned: Boolean(t.is_pinned),
                          is_recurring: Boolean(t.is_recurring),
                          recurrence_type: t.recurrence_type || 'NONE',
                          dayOfWeek: cfg.dayOfWeek ?? 1,
                          dayOfMonth: cfg.dayOfMonth ?? 1,
                          specificDatesText: Array.isArray(cfg.specificDates)
                            ? cfg.specificDates.join(', ')
                            : cfg.specificDate || t.next_due_date || '',
                          due_date: t.next_due_date || t.due_date || metrics.today,
                          checklistText: Array.isArray(t.checklist) ? t.checklist.map((c) => c.text).join('\n') : '',
                          tagsText: Array.isArray(t.tags) ? t.tags.join(', ') : '',
                        });
                        setTaskModalOpen(true);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-[var(--muted)] text-xs font-semibold"
                    >
                      Edit
                    </button>
                    <button
                      onClick={async () => {
                        if (window.confirm(`Hapus pekerjaan "${t.title}"?`)) {
                          await personalWorkspaceApi.deleteTask(t.id);
                          loadWorkspace(true);
                        }
                      }}
                      className="p-1.5 rounded-xl bg-rose-50 text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 3: JURNAL HARIAN (JUDUL, DESKRIPSI, MULTI-LAMPIRAN & TEMPLATE CEPAT)
      ============================================================ */}
      {activeTab === 'journal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Form Input Jurnal Harian (5 Cols) */}
          <div className="lg:col-span-5 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[var(--foreground)]">
                {journalForm.id ? 'Edit Jurnal Harian' : 'Tulis Jurnal Harian Baru'}
              </h2>
              {journalForm.id && (
                <button
                  onClick={() =>
                    setJournalForm({
                      id: null,
                      journal_date: new Date().toISOString().slice(0, 10),
                      title: '',
                      description: '',
                      category: 'Operasional GA',
                      mood: 'Productive',
                      tagsText: 'Harian, GA-Core',
                      attachments: [],
                      is_pinned: false,
                      is_highlight: false,
                    })
                  }
                  className="text-xs text-rose-600 font-bold"
                >
                  Batal Edit
                </button>
              )}
            </div>

            {/* Micro-Feature QoL: 1-Click Quick Templates */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-[var(--muted-foreground)] block">
                Template Cepat Jurnal Operasional (1-Klik):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {JOURNAL_TEMPLATES.map((tpl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setJournalForm((prev) => ({
                        ...prev,
                        title: tpl.title,
                        category: tpl.category,
                        description: tpl.description,
                        tagsText: tpl.tags,
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 border border-sky-500/20 text-[11px] font-bold"
                  >
                    + {tpl.name}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveJournal} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Tanggal Jurnal</label>
                  <input
                    type="date"
                    value={journalForm.journal_date}
                    onChange={(e) => setJournalForm({ ...journalForm, journal_date: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Kategori Materi</label>
                  <select
                    value={journalForm.category}
                    onChange={(e) => setJournalForm({ ...journalForm, category: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-semibold"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Judul Jurnal Harian</label>
                <input
                  type="text"
                  placeholder="Contoh: Evaluasi Operasional Bus & Rekonsiliasi BHP Mess..."
                  value={journalForm.title}
                  onChange={(e) => setJournalForm({ ...journalForm, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-[var(--background)] border border-[var(--border)] rounded-xl font-bold"
                  required
                />
              </div>

              <div>
                <label className="block font-bold mb-1">Deskripsi & Catatan Materi Lengkap</label>
                <textarea
                  rows={7}
                  placeholder="Tuliskan rincian pekerjaan, hasil rapat, temuan lapangan, atau materi penting hari ini..."
                  value={journalForm.description}
                  onChange={(e) => setJournalForm({ ...journalForm, description: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-[var(--background)] border border-[var(--border)] rounded-xl leading-relaxed"
                  required
                />
              </div>

              <div>
                <label className="block font-bold mb-1">Tag / Kata Kunci (Pisahkan dengan koma)</label>
                <input
                  type="text"
                  value={journalForm.tagsText}
                  onChange={(e) => setJournalForm({ ...journalForm, tagsText: e.target.value })}
                  placeholder="Bus, BHP, Invoice, Penting"
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                />
              </div>

              {/* Multi-Attachment Uploader */}
              <div className="space-y-2">
                <label className="block font-bold">Lampiran Berkas / Foto / Dokumen (PDF, JPG, PNG, XLSX)</label>
                <label className="flex flex-col items-center justify-center p-4 rounded-xl border-2 border-dashed border-[var(--border)] bg-[var(--background)] hover:border-sky-500 cursor-pointer">
                  <Paperclip className="w-5 h-5 text-sky-600 mb-1" />
                  <span className="font-bold text-[var(--foreground)]">Klik untuk Tambah Lampiran Materi</span>
                  <span className="text-[10px] text-[var(--muted-foreground)]">Bisa pilih beberapa file sekaligus (Maks 5MB/file)</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx"
                    onChange={handleAddJournalFiles}
                    className="hidden"
                  />
                </label>

                {Array.isArray(journalForm.attachments) && journalForm.attachments.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {journalForm.attachments.map((att, idx) => (
                      <div
                        key={att.id || idx}
                        className="px-3 py-2 rounded-lg bg-[var(--muted)] flex items-center justify-between text-xs"
                      >
                        <span className="truncate font-semibold max-w-[220px]">{att.fileName}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setJournalForm((prev) => ({
                              ...prev,
                              attachments: prev.attachments.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-rose-600 font-bold"
                        >
                          Hapus
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={journalForm.is_pinned}
                    onChange={(e) => setJournalForm({ ...journalForm, is_pinned: e.target.checked })}
                  />
                  <span>Pin di Atas</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={journalForm.is_highlight}
                    onChange={(e) => setJournalForm({ ...journalForm, is_highlight: e.target.checked })}
                  />
                  <span>Highlight Penting</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={savingJournal}
                className="w-full py-3 rounded-xl bg-[var(--primary)] hover:opacity-95 text-white font-bold text-xs shadow-sm"
              >
                {savingJournal ? 'Menyimpan Jurnal & Mengunggah Lampiran...' : 'Simpan Jurnal Harian'}
              </button>
            </form>
          </div>

          {/* Timeline Daftar Jurnal Harian (7 Cols) */}
          <div className="lg:col-span-7 space-y-4">
            {filteredJournals.map((j) => (
              <div
                key={j.id}
                className={`bg-[var(--card)] border rounded-2xl p-6 shadow-sm space-y-3 ${
                  j.is_highlight ? 'border-amber-400/60' : 'border-[var(--border)]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-sky-500/10 text-sky-700 font-mono font-bold text-xs">
                      {j.journal_date}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-[var(--muted)] text-xs font-bold">
                      {j.category}
                    </span>
                    {j.is_pinned && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                        ★ PINNED
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() =>
                        setJournalForm({
                          id: j.id,
                          journal_date: j.journal_date,
                          title: j.title,
                          description: j.description,
                          category: j.category || 'Operasional GA',
                          mood: j.mood || 'Productive',
                          tagsText: Array.isArray(j.tags) ? j.tags.join(', ') : '',
                          attachments: Array.isArray(j.attachments) ? j.attachments : [],
                          is_pinned: Boolean(j.is_pinned),
                          is_highlight: Boolean(j.is_highlight),
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-[var(--muted)] hover:bg-[var(--border)] text-xs font-semibold"
                    >
                      Edit
                    </button>
                    <button
                      onClick={async () => {
                        if (window.confirm(`Hapus jurnal "${j.title}"?`)) {
                          await personalWorkspaceApi.deleteJournal(j.id);
                          loadWorkspace(true);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 text-xs font-semibold"
                    >
                      Hapus
                    </button>
                  </div>
                </div>

                <h3 className="text-lg font-bold text-[var(--foreground)]">{j.title}</h3>
                <p className="text-xs text-[var(--foreground)]/90 whitespace-pre-line leading-relaxed">
                  {j.description}
                </p>

                {Array.isArray(j.tags) && j.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {j.tags.map((tag, i) => (
                      <span key={i} className="px-2 py-0.5 rounded-md bg-[var(--muted)] text-[10px] font-semibold text-[var(--muted-foreground)]">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                {/* Daftar Lampiran pada Jurnal */}
                {Array.isArray(j.attachments) && j.attachments.length > 0 && (
                  <div className="pt-3 border-t border-[var(--border)] space-y-2">
                    <span className="text-[11px] font-bold text-[var(--muted-foreground)] block">
                      Lampiran Materi ({j.attachments.length} berkas):
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {j.attachments.map((att, idx) => (
                        <div
                          key={att.id || idx}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs"
                        >
                          <Paperclip className="w-3.5 h-3.5 text-sky-600" />
                          <span className="font-semibold truncate max-w-[180px]">{att.fileName}</span>
                          <button
                            onClick={() => setPreviewAttachment(att)}
                            className="text-sky-600 font-bold hover:underline"
                          >
                            Lihat
                          </button>
                          <a
                            href={att.fileUrl}
                            download={att.fileName}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-600 font-bold hover:underline"
                          >
                            Unduh
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 4: PUSAT UNDUH MATERI BERDASARKAN RENTANG TANGGAL (DARI KAPAN KE KAPAN)
      ============================================================ */}
      {activeTab === 'download' && (
        <div className="space-y-6">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-[var(--foreground)]">
                  Pusat Unduh Materi & Kompilasi Jurnal (Rentang Tanggal)
                </h2>
                <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                  Atur rentang tanggal (dari kapan ke kapan) untuk mengunduh seluruh materi jurnal harian, daftar pekerjaan repetitif, dan berkas lampiran.
                </p>
              </div>

              {/* Preset Cepat Rentang Tanggal */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'TODAY', label: 'Hari Ini' },
                  { id: '7D', label: '7 Hari Terakhir' },
                  { id: '14D', label: '14 Hari Terakhir' },
                  { id: 'THIS_MONTH', label: 'Bulan Ini' },
                  { id: 'ALL_YEAR', label: 'Tahun Ini' },
                ].map((p) => (
                  <button
                    key={p.id}
                    onClick={() => applyRangePreset(p.id)}
                    className="px-3 py-1.5 rounded-xl bg-[var(--muted)] hover:bg-[var(--border)] text-xs font-bold"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Pemilih Tanggal Dari Kapan Ke Kapan + Tombol Download */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end bg-[var(--background)] p-4 rounded-2xl border border-[var(--border)]">
              <div className="md:col-span-3">
                <label className="block text-xs font-bold mb-1">Dari Tanggal (Start Date)</label>
                <input
                  type="date"
                  value={exportRange.startDate}
                  onChange={(e) => setExportRange({ ...exportRange, startDate: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs font-bold bg-[var(--card)] border border-[var(--border)] rounded-xl"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-bold mb-1">Sampai Tanggal (End Date)</label>
                <input
                  type="date"
                  value={exportRange.endDate}
                  onChange={(e) => setExportRange({ ...exportRange, endDate: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs font-bold bg-[var(--card)] border border-[var(--border)] rounded-xl"
                />
              </div>

              <div className="md:col-span-6 flex flex-wrap items-center gap-2.5">
                <button
                  onClick={handleDownloadPdfRange}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm"
                >
                  <FileText className="w-4 h-4" />
                  Download Buku Materi (PDF)
                </button>
                <button
                  onClick={handleDownloadExcelRange}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Download Rekap (Excel)
                </button>
                <button
                  onClick={handleDownloadAllAttachmentsInRange}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  Unduh Semua Lampiran ({rangeData.attachments.length})
                </button>
              </div>
            </div>

            {/* Pratinjau Materi dalam Rentang Tanggal */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
              <div className="space-y-3">
                <h3 className="font-bold text-sm text-[var(--foreground)]">
                  Materi Jurnal Harian dalam Rentang ({rangeData.journals.length} Entri)
                </h3>
                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  {rangeData.journals.length === 0 ? (
                    <p className="text-xs text-[var(--muted-foreground)] py-8 text-center border border-dashed rounded-xl">
                      Tidak ada jurnal pada rentang tanggal {exportRange.startDate} s/d {exportRange.endDate}.
                    </p>
                  ) : (
                    rangeData.journals.map((j) => (
                      <div key={j.id} className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-1 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sky-600">{j.journal_date}</span>
                          <span className="px-2 py-0.5 rounded bg-[var(--muted)] text-[10px] font-bold">{j.category}</span>
                        </div>
                        <div className="font-bold text-[var(--foreground)]">{j.title}</div>
                        <p className="text-[var(--muted-foreground)] line-clamp-3 whitespace-pre-line">{j.description}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="font-bold text-sm text-[var(--foreground)]">
                  Daftar Berkas Lampiran dalam Rentang ({rangeData.attachments.length} Berkas)
                </h3>
                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {rangeData.attachments.length === 0 ? (
                    <p className="text-xs text-[var(--muted-foreground)] py-8 text-center border border-dashed rounded-xl">
                      Tidak ada berkas lampiran pada rentang tanggal ini.
                    </p>
                  ) : (
                    rangeData.attachments.map((att, i) => (
                      <div key={i} className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between text-xs">
                        <div>
                          <div className="font-bold text-[var(--foreground)]">{att.fileName}</div>
                          <div className="text-[11px] text-[var(--muted-foreground)]">
                            Jurnal: {att.journalDate} — {att.journalTitle}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setPreviewAttachment(att)}
                            className="px-2.5 py-1 rounded bg-sky-50 text-sky-700 font-bold"
                          >
                            Preview
                          </button>
                          <a
                            href={att.fileUrl}
                            download={att.fileName}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold"
                          >
                            Download
                          </a>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL TAMBAH / EDIT PEKERJAAN & PENGATURAN REPETITIF
      ============================================================ */}
      {taskModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-[var(--foreground)]">
                {taskForm.id ? 'Edit Pekerjaan / Rutinitas' : 'Buat To-Do / Pekerjaan Repetitif'}
              </h3>
              <button onClick={() => setTaskModalOpen(false)} className="p-1 rounded hover:bg-[var(--muted)]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTaskModal} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold mb-1">Judul Pekerjaan</label>
                <input
                  type="text"
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  placeholder="Contoh: Pemeriksaan Harian Approval Bus & Fuel..."
                  className="w-full px-3.5 py-2.5 bg-[var(--background)] border border-[var(--border)] rounded-xl font-bold"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Kategori</label>
                  <select
                    value={taskForm.category}
                    onChange={(e) => setTaskForm({ ...taskForm, category: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Prioritas</label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-bold"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Pengaturan Siklus Repetitif */}
              <div className="p-3.5 rounded-xl bg-sky-500/5 border border-sky-500/20 space-y-3">
                <div>
                  <label className="block font-bold text-sky-700 mb-1">
                    Pengaturan Siklus Kerjaan Repetitif
                  </label>
                  <select
                    value={taskForm.recurrence_type}
                    onChange={(e) =>
                      setTaskForm({
                        ...taskForm,
                        recurrence_type: e.target.value,
                        is_recurring: e.target.value !== 'NONE',
                      })
                    }
                    className="w-full px-3 py-2.5 bg-[var(--card)] border border-[var(--border)] rounded-xl font-bold"
                  >
                    {RECURRENCE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {taskForm.recurrence_type === 'WEEKLY' && (
                  <div>
                    <label className="block font-bold mb-1">Pilih Hari Eksekusi Mingguan</label>
                    <select
                      value={taskForm.dayOfWeek}
                      onChange={(e) => setTaskForm({ ...taskForm, dayOfWeek: e.target.value })}
                      className="w-full px-3 py-2 bg-[var(--card)] border border-[var(--border)] rounded-xl"
                    >
                      <option value={1}>Senin</option>
                      <option value={2}>Selasa</option>
                      <option value={3}>Rabu</option>
                      <option value={4}>Kamis</option>
                      <option value={5}>Jumat</option>
                      <option value={6}>Sabtu</option>
                      <option value={0}>Minggu</option>
                    </select>
                  </div>
                )}

                {taskForm.recurrence_type === 'MONTHLY' && (
                  <div>
                    <label className="block font-bold mb-1">Tanggal Setiap Bulan (1 - 31)</label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={taskForm.dayOfMonth}
                      onChange={(e) => setTaskForm({ ...taskForm, dayOfMonth: e.target.value })}
                      className="w-full px-3 py-2 bg-[var(--card)] border border-[var(--border)] rounded-xl"
                    />
                  </div>
                )}

                {taskForm.recurrence_type === 'SPECIFIC_DATE' && (
                  <div>
                    <label className="block font-bold mb-1">
                      Daftar Tanggal Tertentu (Format YYYY-MM-DD, pisahkan koma jika lebih dari 1)
                    </label>
                    <input
                      type="text"
                      value={taskForm.specificDatesText}
                      onChange={(e) => setTaskForm({ ...taskForm, specificDatesText: e.target.value })}
                      placeholder="2026-12-15, 2027-01-15"
                      className="w-full px-3 py-2 bg-[var(--card)] border border-[var(--border)] rounded-xl font-mono"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-bold mb-1">Tanggal Jatuh Tempo Awal / Berikutnya</label>
                  <input
                    type="date"
                    value={taskForm.due_date}
                    onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--card)] border border-[var(--border)] rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Deskripsi / SOP Singkat Pekerjaan</label>
                <textarea
                  rows={2}
                  value={taskForm.description}
                  onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">Sub-Checklist Langkah Kerja (1 baris = 1 langkah)</label>
                <textarea
                  rows={3}
                  value={taskForm.checklistText}
                  onChange={(e) => setTaskForm({ ...taskForm, checklistText: e.target.value })}
                  placeholder={"Cek laporan KM harian\nVerifikasi Berita Acara Full Tank"}
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTaskModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[var(--border)] font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[var(--primary)] text-white font-bold"
                >
                  Simpan Pekerjaan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL SELESAIKAN PEKERJAAN + 1-CLICK AUTO-JOURNAL
      ============================================================ */}
      {completeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="font-bold text-base text-[var(--foreground)]">
              Konfirmasi Penyelesaian Pekerjaan
            </h3>
            <div className="p-3 rounded-xl bg-[var(--muted)] text-xs space-y-1">
              <div className="font-bold">{completeModal.task.title}</div>
              {completeModal.task.is_recurring && (
                <div className="text-sky-600 font-semibold">
                  Siklus Repetitif ({completeModal.task.recurrence_type}): Otomatis dijadwalkan ke siklus berikutnya setelah disimpan.
                </div>
              )}
            </div>

            <form onSubmit={handleConfirmCompleteTask} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold mb-1">Catatan Hasil Penyelesaian</label>
                <textarea
                  rows={3}
                  value={completeModal.note}
                  onChange={(e) => setCompleteModal({ ...completeModal, note: e.target.value })}
                  placeholder="Hasil pelaksanaan / catatan singkat..."
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                />
              </div>

              <label className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 cursor-pointer">
                <input
                  type="checkbox"
                  checked={completeModal.createJournal}
                  onChange={(e) => setCompleteModal({ ...completeModal, createJournal: e.target.checked })}
                  className="rounded accent-emerald-600"
                />
                <span className="font-bold text-emerald-700">
                  Otomatis catat penyelesaian ini ke dalam Jurnal Harian hari ini
                </span>
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCompleteModal(null)}
                  className="px-4 py-2 rounded-xl border border-[var(--border)] font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white font-bold"
                >
                  Selesaikan Sekarang
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL PREVIEW LAMPIRAN JURNAL
      ============================================================ */}
      {previewAttachment && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
              <h3 className="font-bold text-sm text-[var(--foreground)]">{previewAttachment.fileName}</h3>
              <button onClick={() => setPreviewAttachment(null)} className="p-1 rounded hover:bg-[var(--muted)]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 bg-slate-950 flex items-center justify-center max-h-[75vh] overflow-auto">
              {String(previewAttachment.fileUrl).endsWith('.pdf') ||
              String(previewAttachment.fileType).includes('pdf') ? (
                <iframe
                  src={previewAttachment.fileUrl}
                  title={previewAttachment.fileName}
                  className="w-full h-[65vh] bg-white rounded"
                />
              ) : (
                <img
                  src={previewAttachment.fileUrl}
                  alt={previewAttachment.fileName}
                  className="max-h-[65vh] rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
