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
  CheckSquare, Repeat, BookOpen, Download, Sparkles, Clock, Calendar as CalendarIcon,
  Plus, Trash2, Edit3, CheckCircle2, Flame, Paperclip, Pin,
  Search, Play, Pause, RotateCcw, FileText, FileSpreadsheet,
  Lock, ShieldCheck, ChevronLeft, ChevronRight, X, Archive,
  Kanban, ArrowRight, ArrowLeft, Layers, Check
} from 'lucide-react';

const RECURRENCE_OPTIONS = [
  { value: 'NONE', label: 'Sekali Jalan (Non-Repetitif)', badge: 'One-Time' },
  { value: 'DAILY', label: 'Setiap Hari (Harian)', badge: 'Setiap Hari' },
  { value: 'WEEKLY', label: 'Seminggu Sekali (Hari Tertentu)', badge: 'Seminggu' },
  { value: 'BIWEEKLY', label: 'Setiap 2 Minggu (Bi-Weekly)', badge: 'Setiap 2 Minggu' },
  { value: 'MONTHLY', label: 'Setiap 1 Bulan (Tanggal Bulanan)', badge: 'Setiap 1 Bulan' },
  { value: 'SPECIFIC_DATE', label: 'Tanggal Tertentu (Kalender Spesifik)', badge: 'Tanggal Tertentu' },
];

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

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

/**
 * Cek apakah sebuah task dijadwalkan muncul pada tanggal tertentu (YYYY-MM-DD)
 * Digunakan untuk Calendar Overview & proyeksi otomatis pekerjaan repetitif
 */
function isTaskScheduledOnDate(task, dateStr) {
  if (!task || !dateStr) return false;
  const effDue = task.next_due_date || task.due_date;
  if (effDue === dateStr) return true;
  if (task.last_completed_date === dateStr) return true;
  if (Array.isArray(task.completion_history) && task.completion_history.some((h) => h.date === dateStr)) {
    return true;
  }

  if (!task.is_recurring || !task.recurrence_type || task.recurrence_type === 'NONE') {
    return effDue === dateStr;
  }

  const targetDate = new Date(`${dateStr}T00:00:00Z`);
  const anchorStr = effDue || new Date().toISOString().slice(0, 10);
  const anchorDate = new Date(`${anchorStr}T00:00:00Z`);
  if (targetDate < anchorDate) return false;

  const diffDays = Math.round((targetDate - anchorDate) / (1000 * 60 * 60 * 24));
  const type = String(task.recurrence_type).toUpperCase();
  const cfg = task.recurrence_config || {};

  if (type === 'DAILY') return diffDays >= 0;
  if (type === 'WEEKLY') {
    if (cfg.dayOfWeek !== undefined && cfg.dayOfWeek !== '') {
      return targetDate.getUTCDay() === Number(cfg.dayOfWeek);
    }
    return diffDays % 7 === 0;
  }
  if (type === 'BIWEEKLY') return diffDays % 14 === 0;
  if (type === 'MONTHLY') {
    const dom = Number(cfg.dayOfMonth) || anchorDate.getUTCDate();
    return targetDate.getUTCDate() === dom;
  }
  if (type === 'SPECIFIC_DATE') {
    const list = Array.isArray(cfg.specificDates) ? cfg.specificDates : [];
    return list.includes(dateStr) || cfg.specificDate === dateStr;
  }
  return false;
}

/**
 * Cek apakah sebuah task sudah jatuh hari/tanggalnya untuk otomatis masuk ke Kanban Aktif
 */
function isTaskActiveInKanban(task, todayStr) {
  if (!task) return false;
  if (task.status === 'DONE' && !task.is_recurring) return false;
  const effDue = task.next_due_date || task.due_date || todayStr;
  // Masuk ke Kanban aktif jika sudah tiba pada hari/tanggalnya (<= hari ini) atau sedang dikerjakan (IN_PROGRESS)
  return effDue <= todayStr || task.status === 'IN_PROGRESS';
}

export default function PersonalWorkspacePage() {
  const { user } = useAuth();
  const isOwner = isExclusiveOwnerUser(user);

  // Main Tabs:
  // 1. 'kanban'   -> Main Management Kanban (Otomatis masuk saat tiba hari/tanggal/repetitif, selesai -> masuk Arsip Harian)
  // 2. 'calendar' -> Kalendar Jurnal & Overview Semua Task (Klik tanggal untuk lihat/isi jurnal & semua task)
  // 3. 'archive'  -> Archive Harian & Pencatatan Sistem Detail
  // 4. 'download' -> Download Materi Berdasarkan Rentang Tanggal
  const [activeTab, setActiveTab] = useState('kanban');
  const [loading, setLoading] = useState(true);
  const [store, setStore] = useState({
    tasks: [],
    journals: [],
    notes: { scratchpad_text: '', focus_goal_today: '', pomodoro_completed_today: 0 },
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [draggedTask, setDraggedTask] = useState(null);

  // Calendar State (Month & Selected Date for Overview + Daily Journal + Archive)
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Quick Add To-Do / Repetitive
  const [quickTitle, setQuickTitle] = useState('');
  const [quickRecurrence, setQuickRecurrence] = useState('NONE');
  const [quickDueDate, setQuickDueDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Full Task Modal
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
    dayOfWeek: new Date().getDay(),
    dayOfMonth: new Date().getDate(),
    specificDatesText: new Date().toISOString().slice(0, 10),
    due_date: new Date().toISOString().slice(0, 10),
    checklistText: '',
    tagsText: 'Operasional, GA',
  });

  // System-Assisted Completion & Daily Archive Modal (Triggered when moving to Selesai / Archive)
  const [completeModal, setCompleteModal] = useState(null);

  // Journal Form State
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

  // Range Download Center State
  const [exportRange, setExportRange] = useState(() => {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const today = now.toISOString().slice(0, 10);
    return { startDate: firstDay, endDate: today };
  });
  const [rangeData, setRangeData] = useState({ journals: [], tasks: [], attachments: [] });

  // Preview Attachment Modal
  const [previewAttachment, setPreviewAttachment] = useState(null);

  // Pomodoro Timer
  const [timerSeconds, setTimerSeconds] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  // Scratchpad
  const [scratchpad, setScratchpad] = useState('');
  const [focusGoal, setFocusGoal] = useState('');
  const scratchpadTimerRef = useRef(null);

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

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
      toast.error('Gagal memuat Personal Workspace: ' + err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, [isOwner]);

  useEffect(() => {
    try {
      if (!journalForm.id) {
        localStorage.setItem('pw_journal_draft_0262210037', JSON.stringify(journalForm));
      }
    } catch {}
  }, [journalForm]);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          toast.success('Sesi Fokus 25 Menit Selesai!');
          return 25 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [timerRunning]);

  const fetchRangeMaterials = async (start = exportRange.startDate, end = exportRange.endDate) => {
    if (!isOwner) return;
    try {
      const res = await personalWorkspaceApi.getExportRange(start, end);
      if (res.ok && res.data) {
        setRangeData(res.data);
      }
    } catch (err) {
      toast.error('Gagal mengambil materi rentang tanggal: ' + err.message);
    }
  };

  useEffect(() => {
    if (isOwner && activeTab === 'download') {
      fetchRangeMaterials(exportRange.startDate, exportRange.endDate);
    }
  }, [activeTab, exportRange.startDate, exportRange.endDate, isOwner]);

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

  // ====================================================================
  // KANBAN BOARD COLUMNS & AUTOMATIC SCHEDULING LOGIC
  // ====================================================================
  const kanbanData = useMemo(() => {
    const all = (store.tasks || []).filter((t) => {
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        String(t.title || '').toLowerCase().includes(q) ||
        String(t.description || '').toLowerCase().includes(q) ||
        String(t.category || '').toLowerCase().includes(q)
      );
    });

    // 1. Terjadwal / Menunggu Hari & Tanggal (Scheduled Queue: due_date > hari ini & status == TODO)
    const scheduledFuture = all.filter(
      (t) => t.status !== 'DONE' && t.status !== 'IN_PROGRESS' && (t.next_due_date || t.due_date || todayStr) > todayStr
    );

    // 2. Kolom Kanban 1: Antrian Aktif Hari Ini (TODO & sudah masuk hari/tanggalnya <= hari ini)
    const activeTodo = all.filter(
      (t) => t.status === 'TODO' && (t.next_due_date || t.due_date || todayStr) <= todayStr
    );

    // 3. Kolom Kanban 2: Sedang Dikerjakan (IN_PROGRESS)
    const inProgress = all.filter((t) => t.status === 'IN_PROGRESS');

    // 4. Kolom Kanban 3: Selesai & Masuk Archive Harian (Diselesaikan pada tanggal terpilih / hari ini)
    // Menggabungkan one-time task yang DONE hari ini, repetitive task yang selesai hari ini, serta jurnal arsip otomatis hari ini
    const archivedLogsToday = [];
    all.forEach((t) => {
      const hist = Array.isArray(t.completion_history) ? t.completion_history : [];
      hist.forEach((h) => {
        if (h.date === selectedDate) {
          archivedLogsToday.push({
            taskId: t.id,
            title: t.title,
            category: t.category,
            priority: t.priority,
            is_recurring: t.is_recurring,
            recurrence_type: t.recurrence_type,
            next_due_date: t.next_due_date,
            streak_count: t.streak_count,
            completed_at: h.completed_at,
            date: h.date,
            note: h.note,
            checklist: t.checklist || [],
          });
        }
      });
      if (t.status === 'DONE' && t.last_completed_date === selectedDate && !hist.some((h) => h.date === selectedDate)) {
        archivedLogsToday.push({
          taskId: t.id,
          title: t.title,
          category: t.category,
          priority: t.priority,
          is_recurring: t.is_recurring,
          recurrence_type: t.recurrence_type,
          next_due_date: t.next_due_date,
          streak_count: t.streak_count,
          completed_at: t.updated_at,
          date: selectedDate,
          note: 'Terselesaikan & masuk arsip harian.',
          checklist: t.checklist || [],
        });
      }
    });

    return {
      scheduledFuture,
      activeTodo,
      inProgress,
      archivedLogsToday,
    };
  }, [store.tasks, searchQuery, todayStr, selectedDate]);

  // Semua Riwayat Arsip Harian Terkelompok per Tanggal
  const dailyArchivesByDate = useMemo(() => {
    const map = new Map();
    (store.tasks || []).forEach((t) => {
      const hist = Array.isArray(t.completion_history) ? t.completion_history : [];
      hist.forEach((h) => {
        const d = h.date || todayStr;
        const list = map.get(d) || [];
        list.push({
          type: 'TASK_ARCHIVE',
          id: `${t.id}_${h.completed_at}`,
          taskId: t.id,
          date: d,
          completed_at: h.completed_at,
          title: t.title,
          category: t.category,
          priority: t.priority,
          is_recurring: t.is_recurring,
          recurrence_type: t.recurrence_type,
          next_due_date: t.next_due_date,
          note: h.note,
        });
        map.set(d, list);
      });
    });

    (store.journals || []).forEach((j) => {
      const d = j.journal_date || todayStr;
      const list = map.get(d) || [];
      list.push({
        type: 'JOURNAL_ENTRY',
        id: `j_${j.id}`,
        journalId: j.id,
        date: d,
        completed_at: j.created_at,
        title: j.title,
        category: j.category,
        description: j.description,
        attachments: j.attachments || [],
        tags: j.tags || [],
      });
      map.set(d, list);
    });

    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, items]) => ({ date, items }));
  }, [store.tasks, store.journals, todayStr]);

  // ====================================================================
  // CALENDAR GRID GENERATOR (UNTUK OVERVIEW SEMUA TASK & JURNAL HARIAN)
  // ====================================================================
  const calendarGrid = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    const startOffset = firstDayOfMonth.getDay(); // 0 (Sun) - 6 (Sat)
    const totalDays = lastDayOfMonth.getDate();

    const cells = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push(null);
    }

    for (let day = 1; day <= totalDays; day++) {
      const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const tasksOnDay = (store.tasks || []).filter((t) => isTaskScheduledOnDate(t, dStr));
      const journalsOnDay = (store.journals || []).filter((j) => j.journal_date === dStr);
      const completedOnDay = (store.tasks || []).filter(
        (t) =>
          t.last_completed_date === dStr ||
          (Array.isArray(t.completion_history) && t.completion_history.some((h) => h.date === dStr))
      );

      cells.push({
        day,
        dateStr: dStr,
        isToday: dStr === todayStr,
        isSelected: dStr === selectedDate,
        tasks: tasksOnDay,
        journals: journalsOnDay,
        completedCount: completedOnDay.length,
      });
    }

    return {
      monthLabel: firstDayOfMonth.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }),
      cells,
    };
  }, [calendarMonth, store.tasks, store.journals, todayStr, selectedDate]);

  // ====================================================================
  // SYSTEM-ASSISTED AUTO DETAILED RECORD GENERATOR
  // ====================================================================
  const openSystemAssistedArchiveModal = (task) => {
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const doneSteps = (task.checklist || []).filter((c) => c.done).map((c) => `✓ ${c.text}`);
    const pendingSteps = (task.checklist || []).filter((c) => !c.done).map((c) => `✓ ${c.text} (Diselesaikan)`);
    const allStepsText = [...doneSteps, ...pendingSteps].join('\n');

    const autoSystemSummary = [
      `[PENCATATAN SISTEM OTOMATIS — ${todayStr} Pukul ${nowTime} WITA]`,
      `• Pekerjaan: ${task.title}`,
      `• Kategori & Prioritas: ${task.category || 'Operasional GA'} (${task.priority || 'HIGH'})`,
      task.is_recurring
        ? `• Tipe Jadwal: Kerjaan Repetitif (${task.recurrence_type}) — Streak ke-${(Number(task.streak_count) || 0) + 1}`
        : `• Tipe Jadwal: Tugas Terjadwal (${task.due_date || todayStr})`,
      allStepsText ? `• Rincian Checklist Terverifikasi:\n${allStepsText}` : null,
      `• Evaluasi & Catatan Pelaksanaan: Pekerjaan telah dituntaskan sesuai SOP dan diarsipkan ke dalam Archive Harian.`,
    ]
      .filter(Boolean)
      .join('\n');

    setCompleteModal({
      task,
      note: autoSystemSummary,
      createJournal: true,
    });
  };

  // Move Task between Kanban Columns
  const handleMoveKanbanStatus = async (task, targetStatus) => {
    if (targetStatus === 'DONE') {
      openSystemAssistedArchiveModal(task);
      return;
    }
    try {
      await personalWorkspaceApi.quickPatchTask(task.id, { status: targetStatus });
      toast.success(
        targetStatus === 'IN_PROGRESS'
          ? `"${task.title}" dipindahkan ke Sedang Dikerjakan`
          : `"${task.title}" dikembalikan ke Antrian To-Do`
      );
      loadWorkspace(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Pull a future scheduled task into today's active Kanban immediately
  const handlePullToKanbanToday = async (task) => {
    try {
      await personalWorkspaceApi.saveTask({
        ...task,
        due_date: todayStr,
        status: 'TODO',
      });
      toast.success(`"${task.title}" dimasukkan ke Kanban Aktif Hari Ini`);
      loadWorkspace(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Quick Add Task Handler
  const handleQuickAddTask = async (e) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    try {
      const isRec = quickRecurrence !== 'NONE';
      const dueDateObj = new Date(`${quickDueDate || todayStr}T00:00:00Z`);
      await personalWorkspaceApi.saveTask({
        title: quickTitle.trim(),
        category: 'Operasional GA',
        priority: 'HIGH',
        status: 'TODO',
        is_recurring: isRec,
        recurrence_type: quickRecurrence,
        recurrence_config: {
          dayOfWeek: dueDateObj.getUTCDay(),
          dayOfMonth: dueDateObj.getUTCDate(),
          specificDate: quickDueDate || todayStr,
          specificDates: [quickDueDate || todayStr],
        },
        due_date: quickDueDate || todayStr,
      });
      setQuickTitle('');
      toast.success(
        (quickDueDate || todayStr) <= todayStr
          ? 'Tugas berhasil dibuat & langsung masuk ke Kanban Aktif!'
          : `Tugas dijadwalkan untuk ${quickDueDate} & akan otomatis masuk ke Kanban saat tiba harinya.`
      );
      loadWorkspace(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Full Save Task Modal Handler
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
      toast.success(
        taskForm.id
          ? 'Pengaturan jadwal & tugas berhasil diperbarui'
          : 'Tugas terjadwal / repetitif berhasil disimpan'
      );
      setTaskModalOpen(false);
      loadWorkspace(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Confirm Complete Task -> Move to Daily Archive & Advance Next Recurring Schedule
  const handleConfirmCompleteTask = async (e) => {
    e.preventDefault();
    if (!completeModal) return;
    try {
      const res = await personalWorkspaceApi.completeTask(completeModal.task.id, {
        note: completeModal.note,
        create_journal_entry: completeModal.createJournal,
        completion_date: selectedDate || todayStr,
      });
      if (completeModal.task.is_recurring) {
        toast.success(
          `Masuk Archive Harian! Siklus repetitif berikutnya otomatis dijadwalkan ke ${res.data.next_due_date}`
        );
      } else {
        toast.success('Tugas selesai & berhasil masuk ke Archive Harian dengan pencatatan detail!');
      }
      setCompleteModal(null);
      loadWorkspace(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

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
    toast.success(`${added.length} lampiran siap disimpan bersama jurnal`);
  };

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

      toast.success('Jurnal harian & lampiran berhasil disimpan ke Kalendar & Archive!');
      localStorage.removeItem('pw_journal_draft_0262210037');
      setJournalForm({
        id: null,
        journal_date: selectedDate || todayStr,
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
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingJournal(false);
    }
  };

  // ====================================================================
  // DOWNLOAD MATERI BERDASARKAN RENTANG TANGGAL (PDF, EXCEL, LAMPIRAN)
  // ====================================================================
  const handleDownloadPdfRange = async () => {
    try {
      const pdfDoc = await PDFDocument.create();
      const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);

      let page = pdfDoc.addPage([595.28, 841.89]);
      const { height } = page.getSize();
      let y = height - 50;

      const ensureSpace = (needed = 40) => {
        if (y < needed + 40) {
          page = pdfDoc.addPage([595.28, 841.89]);
          y = height - 50;
        }
      };

      page.drawText('KOMPILASI MATERI JURNAL HARIAN, KANBAN & ARCHIVE PEKERJAAN', {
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
      y -= 25;

      page.drawText('BAGIAN I — JURNAL HARIAN & ARCHIVE PENCATATAN SISTEM', {
        x: 45,
        y,
        size: 11,
        font: fontBold,
        color: rgb(0.05, 0.28, 0.55),
      });
      y -= 18;

      if (rangeData.journals.length === 0) {
        page.drawText('Tidak ada entri jurnal/archive pada rentang tanggal ini.', {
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
          y -= 8;
        }
      }

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Materi_Jurnal_Archive_${PERSONAL_OWNER_NIK}_${exportRange.startDate}_sd_${exportRange.endDate}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Buku Materi PDF rentang tanggal berhasil diunduh!');
    } catch (err) {
      toast.error('Gagal membuat PDF: ' + err.message);
    }
  };

  const handleDownloadExcelRange = () => {
    const wb = XLSX.utils.book_new();
    const journalRows = rangeData.journals.map((j, i) => ({
      No: i + 1,
      Tanggal: j.journal_date,
      Judul_Jurnal_Archive: j.title,
      Kategori: j.category,
      Deskripsi_Detail: j.description,
      Jumlah_Lampiran: Array.isArray(j.attachments) ? j.attachments.length : 0,
    }));
    const taskRows = rangeData.tasks.map((t, i) => ({
      No: i + 1,
      Judul_Pekerjaan: t.title,
      Kategori: t.category,
      Prioritas: t.priority,
      Status_Kanban: t.status,
      Tipe_Repetitif: t.is_recurring ? t.recurrence_type : 'NON-REPETITIF',
      Jadwal_Berikutnya: t.next_due_date || t.due_date || '-',
      Terakhir_Selesai: t.last_completed_date || '-',
      Total_Selesai: t.total_completed_count || 0,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(journalRows), 'Jurnal & Archive Harian');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(taskRows), 'Kanban & Repetitif Task');
    XLSX.writeFile(wb, `Rekap_Materi_${PERSONAL_OWNER_NIK}_${exportRange.startDate}_sd_${exportRange.endDate}.xlsx`);
    toast.success('Rekap Materi Excel (.xlsx) berhasil diunduh!');
  };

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
    toast.success(`Mengunduh ${rangeData.attachments.length} berkas lampiran...`);
  };

  const applyRangePreset = (preset) => {
    const now = new Date();
    const end = now.toISOString().slice(0, 10);
    let start = end;
    if (preset === '7D') {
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
            Fitur <strong>Kanban Task, Kalendar Jurnal & Archive Harian</strong> ini dikunci khusus untuk NIK Login <code>0262210037</code>.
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
      return (
        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
          Tanggal ({t.next_due_date || t.due_date || todayStr})
        </span>
      );
    }
    const cfg = t.recurrence_config || {};
    const map = {
      DAILY: { text: 'Setiap Hari', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
      WEEKLY: {
        text: `Setiap Minggu (${DAY_NAMES_ID[Number(cfg.dayOfWeek) || 1]})`,
        cls: 'bg-sky-100 text-sky-700 border-sky-200',
      },
      BIWEEKLY: { text: 'Setiap 2 Minggu', cls: 'bg-indigo-100 text-indigo-700 border-indigo-200' },
      MONTHLY: {
        text: `Setiap Bulan (Tgl ${cfg.dayOfMonth || 1})`,
        cls: 'bg-purple-100 text-purple-700 border-purple-200',
      },
      SPECIFIC_DATE: {
        text: `Tanggal Tertentu (${t.next_due_date || t.due_date})`,
        cls: 'bg-amber-100 text-amber-700 border-amber-200',
      },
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
      {/* Executive Header */}
      <div className="bg-gradient-to-r from-slate-900 via-sky-950 to-slate-900 text-white rounded-3xl p-6 shadow-xl border border-sky-500/20 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-300 border border-sky-400/30">
              <ShieldCheck className="w-3.5 h-3.5" /> Exclusive Workspace • NIK {PERSONAL_OWNER_NIK}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
              Auto-Kanban Scheduler Aktif
            </span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold font-display tracking-tight">
            Kanban Task Management, Kalendar Jurnal & Archive Harian
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl">
            Setiap tugas yang diatur pada <strong>hari, tanggal, atau siklus repetitif</strong> akan otomatis masuk ke kolom Kanban saat tiba waktunya. Saat dipindahkan ke <strong>Selesai</strong>, sistem membantu mencatat detail pelaksanaannya ke dalam <strong>Archive Harian</strong>.
          </p>
        </div>

        {/* Pomodoro Focus Timer */}
        <div className="flex items-center gap-4 bg-slate-950/70 border border-slate-800 p-4 rounded-2xl shrink-0">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400 block">
              Focus Pomodoro
            </span>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-2xl font-mono font-bold text-white">{formatTimer(timerSeconds)}</span>
              <button
                onClick={() => setTimerRunning(!timerRunning)}
                className="p-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold"
              >
                {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                onClick={() => { setTimerRunning(false); setTimerSeconds(25 * 60); }}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            {
              id: 'kanban',
              label: `Main Kanban Board (${kanbanData.activeTodo.length + kanbanData.inProgress.length})`,
              icon: Kanban,
            },
            {
              id: 'calendar',
              label: 'Kalendar Jurnal & Overview Semua Task',
              icon: CalendarIcon,
            },
            {
              id: 'archive',
              label: `Archive Harian & Pencatatan Detail (${dailyArchivesByDate.length} Hari)`,
              icon: Archive,
            },
            {
              id: 'download',
              label: 'Download Materi (Range Tanggal)',
              icon: Download,
            },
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
          <div className="relative flex-1 sm:w-60">
            <Search className="w-4 h-4 text-[var(--muted-foreground)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari task, jurnal, arsip..."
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
                dayOfWeek: new Date().getDay(),
                dayOfMonth: new Date().getDate(),
                specificDatesText: selectedDate || todayStr,
                due_date: selectedDate || todayStr,
                checklistText: '',
                tagsText: 'Operasional, Repetitif',
              });
              setTaskModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shrink-0 shadow-sm"
          >
            <Plus className="w-4 h-4" /> Setting Task & Jadwal Baru
          </button>
        </div>
      </div>

      {/* ============================================================
          TAB 1: MAIN MANAGEMENT KANBAN BOARD + AUTO-QUEUE DARI TANGGAL / HARI / REPETITIF
      ============================================================ */}
      {activeTab === 'kanban' && (
        <div className="space-y-6">
          {/* Quick Task & Schedule Creator Bar */}
          <form
            onSubmit={handleQuickAddTask}
            className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
          >
            <div className="md:col-span-5">
              <input
                type="text"
                placeholder="Ketik judul task baru (otomatis masuk Kanban sesuai tanggal/repetitif)..."
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-[var(--background)] border border-[var(--border)] rounded-xl outline-none focus:ring-2 focus:ring-sky-500 font-semibold"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={quickRecurrence}
                onChange={(e) => setQuickRecurrence(e.target.value)}
                className="w-full px-3 py-2.5 text-xs font-bold bg-[var(--background)] border border-[var(--border)] rounded-xl"
              >
                {RECURRENCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <input
                type="date"
                value={quickDueDate}
                onChange={(e) => setQuickDueDate(e.target.value)}
                title="Setting Tanggal Masuk Kanban"
                className="w-full px-3 py-2.5 text-xs font-bold bg-[var(--background)] border border-[var(--border)] rounded-xl"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-xl bg-[var(--primary)] hover:opacity-95 text-white text-xs font-bold"
              >
                + Masuk Jadwal
              </button>
            </div>
          </form>

          {/* 3-Column Kanban Board */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* COLUMN 1: BELUM SELESAI / ANTRIAN AKTIF HARI INI (TODO) */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedTask && draggedTask.status !== 'TODO') {
                  handleMoveKanbanStatus(draggedTask, 'TODO');
                  setDraggedTask(null);
                }
              }}
              className="bg-[var(--card)] border-2 border-sky-500/25 rounded-2xl p-4 flex flex-col h-full min-h-[540px] shadow-sm"
            >
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-sky-500" />
                  <div>
                    <h2 className="font-bold text-sm text-[var(--foreground)]">
                      1. Antrian Kanban Hari Ini (To-Do)
                    </h2>
                    <p className="text-[11px] text-[var(--muted-foreground)]">
                      Otomatis masuk saat tiba hari / tanggal / siklus repetitif
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-sky-500/10 text-sky-700">
                  {kanbanData.activeTodo.length}
                </span>
              </div>

              <div className="space-y-3 flex-1">
                {kanbanData.activeTodo.length === 0 ? (
                  <div className="text-center py-14 border border-dashed border-[var(--border)] rounded-xl text-xs text-[var(--muted-foreground)]">
                    Tidak ada antrian To-Do yang belum dimulai hari ini.
                  </div>
                ) : (
                  kanbanData.activeTodo.map((t) => {
                    const isOverdue = (t.next_due_date || t.due_date || todayStr) < todayStr;
                    return (
                      <div
                        key={t.id}
                        draggable
                        onDragStart={() => setDraggedTask(t)}
                        className={`p-4 rounded-xl border bg-[var(--background)] shadow-sm space-y-2.5 cursor-grab active:cursor-grabbing transition-all hover:border-sky-500 ${
                          isOverdue ? 'border-rose-300 bg-rose-50/30' : 'border-[var(--border)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          {renderRecurrenceBadge(t)}
                          <div className="flex items-center gap-1">
                            {isOverdue && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">
                                Terlewat ({t.next_due_date})
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[var(--muted)]">
                              {t.category}
                            </span>
                          </div>
                        </div>

                        <h3 className="font-bold text-sm text-[var(--foreground)] leading-snug">{t.title}</h3>
                        {t.description && (
                          <p className="text-xs text-[var(--muted-foreground)] line-clamp-2">{t.description}</p>
                        )}

                        {Array.isArray(t.checklist) && t.checklist.length > 0 && (
                          <div className="p-2.5 rounded-lg bg-[var(--card)] border border-[var(--border)] space-y-1">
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

                        <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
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
                                  due_date: t.next_due_date || t.due_date || todayStr,
                                  checklistText: Array.isArray(t.checklist)
                                    ? t.checklist.map((c) => c.text).join('\n')
                                    : '',
                                  tagsText: Array.isArray(t.tags) ? t.tags.join(', ') : '',
                                });
                                setTaskModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg bg-[var(--muted)] hover:bg-[var(--border)] text-xs"
                              title="Edit Jadwal / Task"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={async () => {
                                if (window.confirm(`Hapus task "${t.title}"?`)) {
                                  await personalWorkspaceApi.deleteTask(t.id);
                                  loadWorkspace(true);
                                }
                              }}
                              className="p-1.5 rounded-lg bg-rose-50 text-rose-600 text-xs"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleMoveKanbanStatus(t, 'IN_PROGRESS')}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1"
                            >
                              Kerjakan <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => openSystemAssistedArchiveModal(t)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1"
                              title="Langsung Selesaikan & Masuk Archive Harian"
                            >
                              <Check className="w-3.5 h-3.5" /> Selesai
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* COLUMN 2: SEDANG DIKERJAKAN (IN_PROGRESS) */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedTask && draggedTask.status !== 'IN_PROGRESS') {
                  handleMoveKanbanStatus(draggedTask, 'IN_PROGRESS');
                  setDraggedTask(null);
                }
              }}
              className="bg-[var(--card)] border-2 border-amber-500/30 rounded-2xl p-4 flex flex-col h-full min-h-[540px] shadow-sm"
            >
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-amber-500 animate-pulse" />
                  <div>
                    <h2 className="font-bold text-sm text-[var(--foreground)]">
                      2. Sedang Dikerjakan (In Progress)
                    </h2>
                    <p className="text-[11px] text-[var(--muted-foreground)]">
                      Task yang sedang dieksekusi sebelum masuk Archive Harian
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-700">
                  {kanbanData.inProgress.length}
                </span>
              </div>

              <div className="space-y-3 flex-1">
                {kanbanData.inProgress.length === 0 ? (
                  <div className="text-center py-14 border border-dashed border-[var(--border)] rounded-xl text-xs text-[var(--muted-foreground)]">
                    Geser atau klik tombol <strong>Kerjakan</strong> pada kartu To-Do untuk mulai fokus mengerjakan.
                  </div>
                ) : (
                  kanbanData.inProgress.map((t) => (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={() => setDraggedTask(t)}
                      className="p-4 rounded-xl border-2 border-amber-400/50 bg-[var(--background)] shadow-sm space-y-2.5 cursor-grab"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        {renderRecurrenceBadge(t)}
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                          IN PROGRESS
                        </span>
                      </div>

                      <h3 className="font-bold text-sm text-[var(--foreground)]">{t.title}</h3>
                      {t.description && (
                        <p className="text-xs text-[var(--muted-foreground)]">{t.description}</p>
                      )}

                      {Array.isArray(t.checklist) && t.checklist.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-[var(--card)] border border-[var(--border)] space-y-1">
                          {t.checklist.map((chk) => (
                            <label key={chk.id} className="flex items-center gap-2 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(chk.done)}
                                onChange={() => handleToggleChecklistItem(t, chk.id)}
                                className="rounded accent-amber-600"
                              />
                              <span className={chk.done ? 'line-through opacity-60' : ''}>{chk.text}</span>
                            </label>
                          ))}
                        </div>
                      )}

                      <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
                        <button
                          onClick={() => handleMoveKanbanStatus(t, 'TODO')}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--muted)] hover:bg-[var(--border)] text-xs font-semibold flex items-center gap-1"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" /> Kembali To-Do
                        </button>
                        <button
                          onClick={() => openSystemAssistedArchiveModal(t)}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                        >
                          <CheckCircle2 className="w-4 h-4" /> Selesai & Masuk Archive
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* COLUMN 3: SELESAI -> MASUK ARCHIVE HARIAN DENGAN PENCATATAN DETAIL SISTEM */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedTask) {
                  openSystemAssistedArchiveModal(draggedTask);
                  setDraggedTask(null);
                }
              }}
              className="bg-[var(--card)] border-2 border-emerald-500/30 rounded-2xl p-4 flex flex-col h-full min-h-[540px] shadow-sm"
            >
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-emerald-500" />
                  <div>
                    <h2 className="font-bold text-sm text-[var(--foreground)]">
                      3. Selesai & Archive Harian ({selectedDate})
                    </h2>
                    <p className="text-[11px] text-[var(--muted-foreground)]">
                      Tercatat detail dibantu sistem & otomatis mengatur siklus berikutnya
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-700">
                  {kanbanData.archivedLogsToday.length}
                </span>
              </div>

              <div className="space-y-3 flex-1 max-h-[560px] overflow-y-auto pr-1">
                {kanbanData.archivedLogsToday.length === 0 ? (
                  <div className="text-center py-14 border border-dashed border-[var(--border)] rounded-xl text-xs text-[var(--muted-foreground)]">
                    Belum ada task yang masuk Archive Harian pada tanggal <strong>{selectedDate}</strong>.
                  </div>
                ) : (
                  kanbanData.archivedLogsToday.map((arc, i) => (
                    <div
                      key={i}
                      className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                          ✓ ARCHIVED ({arc.date})
                        </span>
                        <span className="text-[11px] font-mono text-[var(--muted-foreground)]">
                          {arc.completed_at
                            ? new Date(arc.completed_at).toLocaleTimeString('id-ID', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : ''}
                        </span>
                      </div>

                      <h4 className="font-bold text-sm text-[var(--foreground)]">{arc.title}</h4>

                      {arc.is_recurring && (
                        <div className="text-[11px] text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-lg font-semibold">
                          ↻ Siklus Repetitif ({arc.recurrence_type}) telah dijadwalkan kembali untuk{' '}
                          <strong>{arc.next_due_date}</strong> (Streak: {arc.streak_count}x)
                        </div>
                      )}

                      <div className="p-2.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] text-[var(--muted-foreground)] whitespace-pre-line font-mono">
                        {arc.note}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Antrian Task Terjadwal Mendatang (Yang akan otomatis masuk ke Kanban saat hari/tanggalnya tiba) */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-indigo-600" />
                  Daftar Task Terjadwal & Siklus Repetitif Mendatang ({kanbanData.scheduledFuture.length} Task)
                </h3>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Task di bawah ini sudah di-setting tanggal/harinya dan akan <strong>otomatis masuk ke kolom 1 Kanban</strong> tepat saat tanggal jatuh temponya tiba.
                </p>
              </div>
            </div>

            {kanbanData.scheduledFuture.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">
                Semua task terjadwal sudah masuk ke papan Kanban aktif hari ini.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {kanbanData.scheduledFuture.map((t) => (
                  <div
                    key={t.id}
                    className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] flex flex-col justify-between gap-2.5 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        {renderRecurrenceBadge(t)}
                        <span className="font-mono font-bold text-indigo-600">
                          {t.next_due_date || t.due_date}
                        </span>
                      </div>
                      <div className="font-bold text-[var(--foreground)]">{t.title}</div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                      <span className="text-[11px] text-[var(--muted-foreground)]">{t.category}</span>
                      <button
                        onClick={() => handlePullToKanbanToday(t)}
                        className="px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 font-bold text-[11px]"
                      >
                        Tarik ke Kanban Hari Ini
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 2: KALENDAR JURNAL & OVERVIEW SEMUA TASK (INTERACTIVE MONTHLY CALENDAR)
      ============================================================ */}
      {activeTab === 'calendar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Interactive Monthly Calendar Overview (7 Cols) */}
          <div className="lg:col-span-7 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[var(--foreground)] capitalize">
                  Kalendar Overview Task & Jurnal — {calendarGrid.monthLabel}
                </h2>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Klik tanggal mana saja untuk melihat semua task (termasuk proyeksi repetitif), archive selesai, atau mengisi Jurnal Harian pada tanggal tersebut.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() =>
                    setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))
                  }
                  className="p-2 rounded-xl border border-[var(--border)] hover:bg-[var(--muted)]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    const now = new Date();
                    setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                    setSelectedDate(todayStr);
                    setJournalForm((prev) => ({ ...prev, journal_date: todayStr }));
                  }}
                  className="px-3 py-1.5 rounded-xl border border-[var(--border)] text-xs font-bold hover:bg-[var(--muted)]"
                >
                  Hari Ini
                </button>
                <button
                  onClick={() =>
                    setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))
                  }
                  className="p-2 rounded-xl border border-[var(--border)] hover:bg-[var(--muted)]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Day Headers */}
            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-[var(--muted-foreground)] uppercase">
              {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((d) => (
                <div key={d} className="py-1.5">{d}</div>
              ))}
            </div>

            {/* Calendar Days Grid */}
            <div className="grid grid-cols-7 gap-1.5">
              {calendarGrid.cells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} className="h-24 rounded-xl bg-[var(--muted)]/20" />;
                }
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => {
                      setSelectedDate(cell.dateStr);
                      setJournalForm((prev) => ({ ...prev, journal_date: cell.dateStr }));
                    }}
                    className={`h-24 p-2 rounded-xl border text-left flex flex-col justify-between transition-all overflow-hidden ${
                      cell.isSelected
                        ? 'border-2 border-sky-600 bg-sky-500/10 shadow-sm'
                        : cell.isToday
                        ? 'border-emerald-500/60 bg-emerald-500/5'
                        : 'border-[var(--border)] bg-[var(--background)] hover:border-sky-400'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-bold ${
                          cell.isToday
                            ? 'px-1.5 py-0.5 rounded-md bg-emerald-600 text-white'
                            : 'text-[var(--foreground)]'
                        }`}
                      >
                        {cell.day}
                      </span>
                      <div className="flex items-center gap-1">
                        {cell.journals.length > 0 && (
                          <span className="w-2 h-2 rounded-full bg-amber-500" title="Ada Jurnal Harian" />
                        )}
                        {cell.completedCount > 0 && (
                          <span className="w-2 h-2 rounded-full bg-emerald-500" title="Ada Task Selesai" />
                        )}
                      </div>
                    </div>

                    <div className="space-y-0.5 w-full overflow-hidden">
                      {cell.tasks.slice(0, 2).map((t) => (
                        <div
                          key={t.id}
                          className="px-1.5 py-0.5 rounded text-[9px] font-semibold truncate bg-sky-500/15 text-sky-800 dark:text-sky-300"
                        >
                          {t.title}
                        </div>
                      ))}
                      {cell.tasks.length > 2 && (
                        <div className="text-[9px] font-bold text-[var(--muted-foreground)] pl-1">
                          +{cell.tasks.length - 2} task lainnya
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Panel (5 Cols): Detail Tanggal Terpilih (Overview Task Tanggal Itu + Form Jurnal Harian) */}
          <div className="lg:col-span-5 space-y-5">
            {/* Overview Semua Task pada Tanggal Terpilih */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase text-sky-600">
                    DETAIL TANGGAL KALENDAR
                  </span>
                  <h3 className="text-base font-bold text-[var(--foreground)]">
                    Overview Task & Jadwal — {selectedDate}
                  </h3>
                </div>
                <button
                  onClick={() => {
                    const d = new Date(`${selectedDate}T00:00:00Z`);
                    setTaskForm({
                      id: null,
                      title: '',
                      description: '',
                      category: 'Operasional GA',
                      priority: 'HIGH',
                      status: 'TODO',
                      is_pinned: false,
                      is_recurring: false,
                      recurrence_type: 'NONE',
                      dayOfWeek: d.getUTCDay(),
                      dayOfMonth: d.getUTCDate(),
                      specificDatesText: selectedDate,
                      due_date: selectedDate,
                      checklistText: '',
                      tagsText: 'Terjadwal',
                    });
                    setTaskModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold"
                >
                  + Task di Tgl Ini
                </button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {(store.tasks || [])
                  .filter((t) => isTaskScheduledOnDate(t, selectedDate))
                  .map((t) => (
                    <div
                      key={t.id}
                      className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          {renderRecurrenceBadge(t)}
                          <span className="font-bold text-[var(--foreground)]">{t.title}</span>
                        </div>
                        <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                          Kategori: {t.category} • Status Kanban: <strong>{t.status}</strong>
                        </div>
                      </div>
                      <button
                        onClick={() => openSystemAssistedArchiveModal(t)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold shrink-0"
                      >
                        Selesai
                      </button>
                    </div>
                  ))}
              </div>
            </div>

            {/* Form Jurnal Harian pada Tanggal Terpilih */}
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-sm space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base text-[var(--foreground)]">
                  Isi Jurnal Harian & Lampiran ({journalForm.journal_date})
                </h3>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {JOURNAL_TEMPLATES.map((tpl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setJournalForm((prev) => ({
                        ...prev,
                        journal_date: selectedDate,
                        title: tpl.title,
                        category: tpl.category,
                        description: tpl.description,
                        tagsText: tpl.tags,
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-sky-500/10 text-sky-700 text-[11px] font-bold"
                  >
                    + {tpl.name}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSaveJournal} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="date"
                    value={journalForm.journal_date}
                    onChange={(e) => {
                      setJournalForm({ ...journalForm, journal_date: e.target.value });
                      setSelectedDate(e.target.value);
                    }}
                    className="px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-bold"
                    required
                  />
                  <select
                    value={journalForm.category}
                    onChange={(e) => setJournalForm({ ...journalForm, category: e.target.value })}
                    className="px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-semibold"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <input
                  type="text"
                  placeholder="Judul Jurnal Harian..."
                  value={journalForm.title}
                  onChange={(e) => setJournalForm({ ...journalForm, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-[var(--background)] border border-[var(--border)] rounded-xl font-bold"
                  required
                />

                <textarea
                  rows={5}
                  placeholder="Deskripsi materi, catatan harian, atau evaluasi..."
                  value={journalForm.description}
                  onChange={(e) => setJournalForm({ ...journalForm, description: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                  required
                />

                <label className="flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] hover:border-sky-500 cursor-pointer">
                  <Paperclip className="w-4 h-4 text-sky-600" />
                  <span className="font-bold">Tambah Lampiran File / Foto</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx"
                    onChange={handleAddJournalFiles}
                    className="hidden"
                  />
                </label>

                {Array.isArray(journalForm.attachments) && journalForm.attachments.length > 0 && (
                  <div className="space-y-1">
                    {journalForm.attachments.map((att, idx) => (
                      <div key={idx} className="px-2.5 py-1.5 rounded bg-[var(--muted)] flex justify-between">
                        <span className="truncate max-w-[200px]">{att.fileName}</span>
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

                <button
                  type="submit"
                  disabled={savingJournal}
                  className="w-full py-2.5 rounded-xl bg-[var(--primary)] text-white font-bold"
                >
                  {savingJournal ? 'Menyimpan...' : 'Simpan Jurnal ke Kalendar & Archive'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 3: ARCHIVE HARIAN & PENCATATAN DETAIL DIBANTU SISTEM
      ============================================================ */}
      {activeTab === 'archive' && (
        <div className="space-y-5">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[var(--foreground)] flex items-center gap-2">
              <Archive className="w-5 h-5 text-emerald-600" />
              Buku Archive Harian (Task Selesai & Jurnal Terarsip Otomatis)
            </h2>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
              Setiap pekerjaan Kanban yang selesai beserta Jurnal Harian dikelompokkan per tanggal dengan pencatatan waktu, rincian checklist, dan siklus repetitif berikutnya secara otomatis.
            </p>
          </div>

          {dailyArchivesByDate.length === 0 ? (
            <div className="text-center py-16 bg-[var(--card)] border border-[var(--border)] rounded-2xl text-xs text-[var(--muted-foreground)]">
              Belum ada arsip harian.
            </div>
          ) : (
            dailyArchivesByDate.map((group) => (
              <div
                key={group.date}
                className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="px-3 py-1 rounded-xl bg-emerald-500/10 text-emerald-700 font-mono font-bold text-sm">
                      {group.date}
                    </span>
                    <span className="text-xs font-bold text-[var(--muted-foreground)]">
                      {group.items.length} Pencatatan Terarsip
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  {group.items.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              item.type === 'TASK_ARCHIVE'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {item.type === 'TASK_ARCHIVE' ? '✓ KANBAN TASK SELESAI' : '📖 JURNAL HARIAN'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[var(--muted)] font-semibold text-[10px]">
                            {item.category}
                          </span>
                          <h4 className="font-bold text-sm text-[var(--foreground)]">{item.title}</h4>
                        </div>
                        {item.journalId && (
                          <button
                            onClick={async () => {
                              if (window.confirm('Hapus catatan arsip jurnal ini?')) {
                                await personalWorkspaceApi.deleteJournal(item.journalId);
                                loadWorkspace(true);
                              }
                            }}
                            className="text-rose-600 font-bold text-[11px]"
                          >
                            Hapus
                          </button>
                        )}
                      </div>

                      <div className="p-3 rounded-lg bg-[var(--card)] border border-[var(--border)] whitespace-pre-line font-mono text-[11px] text-[var(--foreground)]/90 leading-relaxed">
                        {item.note || item.description}
                      </div>

                      {Array.isArray(item.attachments) && item.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {item.attachments.map((att, idx) => (
                            <div
                              key={idx}
                              className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[var(--muted)] text-xs"
                            >
                              <Paperclip className="w-3 h-3 text-sky-600" />
                              <span className="font-semibold">{att.fileName}</span>
                              <button
                                onClick={() => setPreviewAttachment(att)}
                                className="text-sky-600 font-bold"
                              >
                                Lihat
                              </button>
                              <a
                                href={att.fileUrl}
                                download={att.fileName}
                                target="_blank"
                                rel="noreferrer"
                                className="text-emerald-600 font-bold"
                              >
                                Unduh
                              </a>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ============================================================
          TAB 4: DOWNLOAD MATERI BERDASARKAN RENTANG TANGGAL
      ============================================================ */}
      {activeTab === 'download' && (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-[var(--foreground)]">
                Pusat Unduh Materi, Jurnal & Archive Harian (Rentang Tanggal)
              </h2>
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                Pilih rentang tanggal (dari kapan ke kapan) untuk mengunduh kompilasi jurnal, pencatatan archive harian, dan seluruh berkas lampiran.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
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

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end bg-[var(--background)] p-4 rounded-2xl border border-[var(--border)]">
            <div className="md:col-span-3">
              <label className="block text-xs font-bold mb-1">Dari Tanggal</label>
              <input
                type="date"
                value={exportRange.startDate}
                onChange={(e) => setExportRange({ ...exportRange, startDate: e.target.value })}
                className="w-full px-3.5 py-2.5 text-xs font-bold bg-[var(--card)] border border-[var(--border)] rounded-xl"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-bold mb-1">Sampai Tanggal</label>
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
        </div>
      )}

      {/* ============================================================
          MODAL SETTING TASK, TANGGAL / HARI & SIKLUS REPETITIF
      ============================================================ */}
      {taskModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-[var(--foreground)]">
                {taskForm.id ? 'Edit Pengaturan Task & Jadwal Kanban' : 'Setting Task, Tanggal/Hari & Repetitif'}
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

              <div className="p-3.5 rounded-xl bg-sky-500/5 border border-sky-500/20 space-y-3">
                <div>
                  <label className="block font-bold text-sky-700 mb-1">
                    Pengaturan Jadwal Masuk Kanban (Hari / Tanggal / Siklus Repetitif)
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
                    <label className="block font-bold mb-1">Setting Hari Masuk Kanban Otomatis</label>
                    <select
                      value={taskForm.dayOfWeek}
                      onChange={(e) => setTaskForm({ ...taskForm, dayOfWeek: e.target.value })}
                      className="w-full px-3 py-2 bg-[var(--card)] border border-[var(--border)] rounded-xl"
                    >
                      <option value={1}>Setiap Hari Senin</option>
                      <option value={2}>Setiap Hari Selasa</option>
                      <option value={3}>Setiap Hari Rabu</option>
                      <option value={4}>Setiap Hari Kamis</option>
                      <option value={5}>Setiap Hari Jumat</option>
                      <option value={6}>Setiap Hari Sabtu</option>
                      <option value={0}>Setiap Hari Minggu</option>
                    </select>
                  </div>
                )}

                {taskForm.recurrence_type === 'MONTHLY' && (
                  <div>
                    <label className="block font-bold mb-1">Setting Tanggal Setiap Bulan (1 - 31)</label>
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
                      Daftar Tanggal Tertentu (Format YYYY-MM-DD, pisahkan koma)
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
                  <label className="block font-bold mb-1">
                    Tanggal Aktif Masuk Kanban (Otomatis aktif di Kanban pada tanggal ini)
                  </label>
                  <input
                    type="date"
                    value={taskForm.due_date}
                    onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--card)] border border-[var(--border)] rounded-xl font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Deskripsi / SOP Singkat</label>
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
                  Simpan Pengaturan Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL SELESAIKAN TASK -> MASUK ARCHIVE HARIAN DENGAN PENCATATAN DETAIL SISTEM
      ============================================================ */}
      {completeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[var(--foreground)] flex items-center gap-2">
                <Archive className="w-5 h-5 text-emerald-600" />
                Pencatatan Detail Sistem & Arsip Harian
              </h3>
              <button onClick={() => setCompleteModal(null)} className="p-1 rounded hover:bg-[var(--muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--muted-foreground)]">
              Sistem telah menyusun draf pencatatan penyelesaian secara detail di bawah ini. Anda dapat menambahkan keterangan tambahan sebelum dimasukkan ke <strong>Archive Harian</strong>.
            </p>

            <form onSubmit={handleConfirmCompleteTask} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold mb-1">
                  Catatan Detail Archive Harian (Dibantu Otomatis oleh Sistem)
                </label>
                <textarea
                  rows={7}
                  value={completeModal.note}
                  onChange={(e) => setCompleteModal({ ...completeModal, note: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono text-[11px] leading-relaxed"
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
                  Simpan juga pencatatan detail ini ke dalam Kalendar Jurnal Harian ({selectedDate})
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
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  Simpan ke Archive Harian
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PREVIEW LAMPIRAN */}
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
