import React, { useState, useEffect, useMemo } from 'react';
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
  Repeat, BookOpen, Download, Clock, Calendar as CalendarIcon,
  Plus, Trash2, Edit3, CheckCircle2, Paperclip,
  Search, FileText, FileSpreadsheet,
  Lock, ChevronLeft, ChevronRight, X, Archive,
  Kanban, ArrowRight, ArrowLeft, Check, MoreHorizontal
} from 'lucide-react';

const RECURRENCE_OPTIONS = [
  { value: 'NONE', label: 'Sekali Jalan', short: '1x' },
  { value: 'DAILY', label: 'Setiap Hari', short: 'Harian' },
  { value: 'WEEKLY', label: 'Setiap Minggu', short: 'Mingguan' },
  { value: 'BIWEEKLY', label: 'Setiap 2 Minggu', short: '2 Mingguan' },
  { value: 'MONTHLY', label: 'Setiap 1 Bulan', short: 'Bulanan' },
  { value: 'SPECIFIC_DATE', label: 'Tanggal Tertentu', short: 'Tgl Tertentu' },
];

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const CATEGORIES = [
  'Operasional GA',
  'Mess & BHP',
  'Bus & Transport',
  'Invoice & Finance',
  'Kontrak & Vendor',
  'Katering & Food Index',
];

const PRIORITIES = [
  { value: 'URGENT', label: 'Urgent', dot: 'bg-rose-500', badge: 'text-rose-700 bg-rose-50 border-rose-200' },
  { value: 'HIGH', label: 'High', dot: 'bg-amber-500', badge: 'text-amber-700 bg-amber-50 border-amber-200' },
  { value: 'MEDIUM', label: 'Medium', dot: 'bg-sky-500', badge: 'text-sky-700 bg-sky-50 border-sky-200' },
  { value: 'LOW', label: 'Low', dot: 'bg-slate-400', badge: 'text-slate-600 bg-slate-50 border-slate-200' },
];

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

export default function PersonalWorkspacePage() {
  const { user } = useAuth();
  const isOwner = isExclusiveOwnerUser(user);

  const [activeTab, setActiveTab] = useState('kanban'); // 'kanban' | 'calendar' | 'archive'
  const [store, setStore] = useState({ tasks: [], journals: [], notes: {} });
  const [searchQuery, setSearchQuery] = useState('');
  const [draggedTask, setDraggedTask] = useState(null);
  const [showUpcomingDrawer, setShowUpcomingDrawer] = useState(false);

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Inline Quick Add State
  const [quickTitle, setQuickTitle] = useState('');
  const [quickRecurrence, setQuickRecurrence] = useState('NONE');
  const [quickDueDate, setQuickDueDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Modal: Task Settings
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskForm, setTaskForm] = useState({
    id: null,
    title: '',
    description: '',
    category: 'Operasional GA',
    priority: 'HIGH',
    status: 'TODO',
    is_recurring: false,
    recurrence_type: 'NONE',
    dayOfWeek: new Date().getDay(),
    dayOfMonth: new Date().getDate(),
    specificDatesText: new Date().toISOString().slice(0, 10),
    due_date: new Date().toISOString().slice(0, 10),
    checklistText: '',
  });

  // Modal: Complete Task -> Archive Harian
  const [completeModal, setCompleteModal] = useState(null);

  // Modal: Export / Download Materi Range
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportRange, setExportRange] = useState(() => {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    return { startDate: firstDay, endDate: now.toISOString().slice(0, 10) };
  });
  const [rangeData, setRangeData] = useState({ journals: [], tasks: [], attachments: [] });

  // Journal Form State
  const [journalModalOpen, setJournalModalOpen] = useState(false);
  const [journalForm, setJournalForm] = useState({
    id: null,
    journal_date: new Date().toISOString().slice(0, 10),
    title: '',
    description: '',
    category: 'Operasional GA',
    attachments: [],
  });
  const [savingJournal, setSavingJournal] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState(null);

  const loadWorkspace = async () => {
    if (!isOwner) return;
    try {
      const res = await personalWorkspaceApi.getBootstrap();
      if (res.ok && res.data) {
        setStore(res.data);
      }
    } catch (err) {
      toast.error('Gagal memuat data: ' + err.message);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, [isOwner]);

  const fetchRangeMaterials = async (start = exportRange.startDate, end = exportRange.endDate) => {
    if (!isOwner) return;
    try {
      const res = await personalWorkspaceApi.getExportRange(start, end);
      if (res.ok && res.data) {
        setRangeData(res.data);
      }
    } catch {}
  };

  useEffect(() => {
    if (isOwner && (exportModalOpen || activeTab === 'archive')) {
      fetchRangeMaterials(exportRange.startDate, exportRange.endDate);
    }
  }, [exportModalOpen, activeTab, exportRange.startDate, exportRange.endDate, isOwner]);

  // ====================================================================
  // KANBAN DATA GROUPING
  // ====================================================================
  const kanban = useMemo(() => {
    const all = (store.tasks || []).filter((t) => {
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        String(t.title || '').toLowerCase().includes(q) ||
        String(t.description || '').toLowerCase().includes(q) ||
        String(t.category || '').toLowerCase().includes(q)
      );
    });

    const todo = all.filter(
      (t) => t.status === 'TODO' && (t.next_due_date || t.due_date || todayStr) <= todayStr
    );
    const inProgress = all.filter((t) => t.status === 'IN_PROGRESS');
    const upcoming = all.filter(
      (t) => t.status !== 'DONE' && t.status !== 'IN_PROGRESS' && (t.next_due_date || t.due_date || todayStr) > todayStr
    );

    const doneToday = [];
    all.forEach((t) => {
      const hist = Array.isArray(t.completion_history) ? t.completion_history : [];
      hist.forEach((h) => {
        if (h.date === todayStr) {
          doneToday.push({
            taskId: t.id,
            title: t.title,
            category: t.category,
            is_recurring: t.is_recurring,
            recurrence_type: t.recurrence_type,
            next_due_date: t.next_due_date,
            completed_at: h.completed_at,
            date: h.date,
            note: h.note,
          });
        }
      });
      if (t.status === 'DONE' && t.last_completed_date === todayStr && !hist.some((h) => h.date === todayStr)) {
        doneToday.push({
          taskId: t.id,
          title: t.title,
          category: t.category,
          is_recurring: t.is_recurring,
          recurrence_type: t.recurrence_type,
          next_due_date: t.next_due_date,
          completed_at: t.updated_at,
          date: todayStr,
          note: 'Diselesaikan & masuk arsip harian.',
        });
      }
    });

    return { todo, inProgress, doneToday, upcoming };
  }, [store.tasks, searchQuery, todayStr]);

  // ====================================================================
  // DAILY ARCHIVES GROUPED BY DATE (TASKS + JOURNALS)
  // ====================================================================
  const dailyArchives = useMemo(() => {
    const map = new Map();

    (store.tasks || []).forEach((t) => {
      const hist = Array.isArray(t.completion_history) ? t.completion_history : [];
      hist.forEach((h) => {
        const d = h.date || todayStr;
        if (d < exportRange.startDate || d > exportRange.endDate) return;
        const list = map.get(d) || [];
        list.push({
          type: 'TASK',
          id: `t_${t.id}_${h.completed_at}`,
          date: d,
          time: h.completed_at
            ? new Date(h.completed_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
            : '',
          title: t.title,
          category: t.category,
          is_recurring: t.is_recurring,
          recurrence_type: t.recurrence_type,
          next_due_date: t.next_due_date,
          content: h.note,
          attachments: [],
        });
        map.set(d, list);
      });
    });

    (store.journals || []).forEach((j) => {
      const d = j.journal_date || todayStr;
      if (d < exportRange.startDate || d > exportRange.endDate) return;
      const list = map.get(d) || [];
      list.push({
        type: 'JOURNAL',
        id: `j_${j.id}`,
        journalId: j.id,
        rawJournal: j,
        date: d,
        time: j.created_at
          ? new Date(j.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
          : '',
        title: j.title,
        category: j.category,
        content: j.description,
        attachments: Array.isArray(j.attachments) ? j.attachments : [],
      });
      map.set(d, list);
    });

    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, items]) => ({ date, items }));
  }, [store.tasks, store.journals, todayStr, exportRange.startDate, exportRange.endDate]);

  // ====================================================================
  // MONTHLY CALENDAR CELLS
  // ====================================================================
  const calendarGrid = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startOffset = firstDay.getDay();
    const totalDays = lastDay.getDate();

    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);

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
      monthLabel: firstDay.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }),
      cells,
    };
  }, [calendarMonth, store.tasks, store.journals, todayStr, selectedDate]);

  // ====================================================================
  // ACTIONS & HANDLERS
  // ====================================================================
  const openSystemArchiveModal = (task) => {
    const nowTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const steps = (task.checklist || []).map((c) => `✓ ${c.text}`).join('\n');
    const autoText = [
      `Diselesaikan pada ${todayStr} pukul ${nowTime} WITA.`,
      task.is_recurring ? `Rutinitas (${task.recurrence_type}) — Siklus ke-${(Number(task.streak_count) || 0) + 1}.` : null,
      steps ? `Checklist:\n${steps}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    setCompleteModal({
      task,
      note: autoText,
      createJournal: true,
    });
  };

  const handleMoveStatus = async (task, targetStatus) => {
    if (targetStatus === 'DONE') {
      openSystemArchiveModal(task);
      return;
    }
    try {
      await personalWorkspaceApi.quickPatchTask(task.id, { status: targetStatus });
      loadWorkspace();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleQuickAdd = async (e) => {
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
          ? 'Task ditambahkan ke To-Do hari ini'
          : `Task dijadwalkan untuk ${quickDueDate} (otomatis masuk Kanban saat tiba tanggalnya)`
      );
      loadWorkspace();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveTaskModal = async (e) => {
    e.preventDefault();
    if (!taskForm.title.trim()) return toast.warning('Judul task wajib diisi');

    const checklistArr = String(taskForm.checklistText || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((text, idx) => ({ id: `chk_${Date.now()}_${idx}`, text, done: false }));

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
      });
      toast.success('Task berhasil disimpan');
      setTaskModalOpen(false);
      loadWorkspace();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleConfirmComplete = async (e) => {
    e.preventDefault();
    if (!completeModal) return;
    try {
      const res = await personalWorkspaceApi.completeTask(completeModal.task.id, {
        note: completeModal.note,
        create_journal_entry: completeModal.createJournal,
        completion_date: todayStr,
      });
      toast.success(
        completeModal.task.is_recurring
          ? `Tersimpan di Archive Harian! Jadwal berikutnya: ${res.data.next_due_date}`
          : 'Selesai & tercatat di Archive Harian'
      );
      setCompleteModal(null);
      loadWorkspace();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleToggleChecklist = async (task, itemId) => {
    const updated = (task.checklist || []).map((c) => (c.id === itemId ? { ...c, done: !c.done } : c));
    try {
      await personalWorkspaceApi.quickPatchTask(task.id, { checklist: updated });
      loadWorkspace();
    } catch {}
  };

  const handleAddJournalFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const added = [];
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        toast.error(`Ukuran ${file.name} melebihi 5 MB`);
        continue;
      }
      const dataUrl = await fileToDataUrl(file);
      added.push({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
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
  };

  const handleSaveJournal = async (e) => {
    e.preventDefault();
    if (!journalForm.title.trim() || !journalForm.description.trim()) {
      return toast.warning('Judul dan deskripsi jurnal wajib diisi');
    }
    setSavingJournal(true);
    try {
      await personalWorkspaceApi.saveJournal({
        id: journalForm.id,
        journal_date: journalForm.journal_date,
        title: journalForm.title,
        description: journalForm.description,
        category: journalForm.category,
        attachments: journalForm.attachments,
      });
      toast.success('Jurnal harian disimpan');
      setJournalModalOpen(false);
      setJournalForm({
        id: null,
        journal_date: selectedDate || todayStr,
        title: '',
        description: '',
        category: 'Operasional GA',
        attachments: [],
      });
      loadWorkspace();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingJournal(false);
    }
  };

  // ====================================================================
  // EXPORT HANDLERS (PDF, EXCEL, ATTACHMENTS)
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

      page.drawText('LAPORAN JURNAL HARIAN & ARCHIVE PEKERJAAN', {
        x: 45,
        y,
        size: 13,
        font: fontBold,
        color: rgb(0.08, 0.12, 0.2),
      });
      y -= 18;
      page.drawText(`NIK: ${PERSONAL_OWNER_NIK}  |  Periode: ${exportRange.startDate} s/d ${exportRange.endDate}`, {
        x: 45,
        y,
        size: 9.5,
        font: fontReg,
        color: rgb(0.35, 0.35, 0.35),
      });
      y -= 24;

      if (rangeData.journals.length === 0) {
        page.drawText('Tidak ada catatan jurnal/archive pada rentang tanggal ini.', {
          x: 45,
          y,
          size: 9.5,
          font: fontReg,
          color: rgb(0.5, 0.5, 0.5),
        });
      } else {
        for (const [idx, j] of rangeData.journals.entries()) {
          ensureSpace(65);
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
              ensureSpace(18);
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
      a.download = `Archive_Jurnal_${exportRange.startDate}_sd_${exportRange.endDate}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('PDF berhasil diunduh');
    } catch (err) {
      toast.error('Gagal mengunduh PDF: ' + err.message);
    }
  };

  const handleDownloadExcelRange = () => {
    const wb = XLSX.utils.book_new();
    const journalRows = rangeData.journals.map((j, i) => ({
      No: i + 1,
      Tanggal: j.journal_date,
      Judul: j.title,
      Kategori: j.category,
      Catatan_Detail: j.description,
      Lampiran: Array.isArray(j.attachments) ? j.attachments.length : 0,
    }));
    const taskRows = rangeData.tasks.map((t, i) => ({
      No: i + 1,
      Judul_Task: t.title,
      Kategori: t.category,
      Status: t.status,
      Siklus: t.is_recurring ? t.recurrence_type : 'Sekali Jalan',
      Jadwal_Berikutnya: t.next_due_date || t.due_date || '-',
      Terakhir_Selesai: t.last_completed_date || '-',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(journalRows), 'Jurnal & Archive');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(taskRows), 'Daftar Task');
    XLSX.writeFile(wb, `Archive_Jurnal_${exportRange.startDate}_sd_${exportRange.endDate}.xlsx`);
    toast.success('Excel berhasil diunduh');
  };

  const handleDownloadAllAttachments = () => {
    if (!rangeData.attachments.length) {
      return toast.warning('Tidak ada lampiran pada rentang tanggal ini');
    }
    rangeData.attachments.forEach((att, idx) => {
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = att.fileUrl;
        a.download = `${att.journalDate}_${att.fileName || `File_${idx + 1}`}`;
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }, idx * 300);
    });
  };

  const openEditTask = (t) => {
    const cfg = t.recurrence_config || {};
    setTaskForm({
      id: t.id,
      title: t.title,
      description: t.description || '',
      category: t.category || 'Operasional GA',
      priority: t.priority || 'HIGH',
      status: t.status || 'TODO',
      is_recurring: Boolean(t.is_recurring),
      recurrence_type: t.recurrence_type || 'NONE',
      dayOfWeek: cfg.dayOfWeek ?? 1,
      dayOfMonth: cfg.dayOfMonth ?? 1,
      specificDatesText: Array.isArray(cfg.specificDates)
        ? cfg.specificDates.join(', ')
        : cfg.specificDate || t.next_due_date || '',
      due_date: t.next_due_date || t.due_date || todayStr,
      checklistText: Array.isArray(t.checklist) ? t.checklist.map((c) => c.text).join('\n') : '',
    });
    setTaskModalOpen(true);
  };

  const renderRecurrenceTag = (t) => {
    if (!t.is_recurring || t.recurrence_type === 'NONE') return null;
    const cfg = t.recurrence_config || {};
    const labelMap = {
      DAILY: 'Harian',
      WEEKLY: `Setiap ${DAY_NAMES_ID[Number(cfg.dayOfWeek) || 1]}`,
      BIWEEKLY: '2 Mingguan',
      MONTHLY: `Tgl ${cfg.dayOfMonth || 1}/bln`,
      SPECIFIC_DATE: 'Tgl Tertentu',
    };
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-sky-50 text-sky-700 border border-sky-200/80">
        <Repeat className="w-3 h-3" />
        {labelMap[t.recurrence_type] || t.recurrence_type}
      </span>
    );
  };

  if (!isOwner) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-[var(--card)] border border-[var(--border)] rounded-2xl p-7 text-center space-y-3 shadow-sm">
          <Lock className="w-8 h-8 text-rose-500 mx-auto" />
          <h2 className="text-base font-bold text-[var(--foreground)]">Akses Terbatas</h2>
          <p className="text-xs text-[var(--muted-foreground)]">
            Halaman ini dikhususkan hanya untuk NIK <code>0262210037</code>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-14">
      {/* ============================================================
          CLEAN MINIMALIST TOP TOOLBAR (NO HEAVY BANNER)
      ============================================================ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
        {/* Segmented Switcher: 3 Clear Modes */}
        <div className="inline-flex p-1 rounded-xl bg-[var(--muted)] border border-[var(--border)] w-fit">
          {[
            {
              id: 'kanban',
              label: 'Papan Kanban',
              count: kanban.todo.length + kanban.inProgress.length,
              icon: Kanban,
            },
            {
              id: 'calendar',
              label: 'Kalendar Overview',
              count: null,
              icon: CalendarIcon,
            },
            {
              id: 'archive',
              label: 'Archive & Jurnal Harian',
              count: kanban.doneToday.length,
              icon: Archive,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                  active
                    ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count !== null && tab.count > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      active ? 'bg-[var(--primary)] text-white' : 'bg-[var(--border)] text-[var(--foreground)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right Actions: Search, Tulis Jurnal, Task Baru, Export Range */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-52">
            <Search className="w-3.5 h-3.5 text-[var(--muted-foreground)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari task atau jurnal..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[var(--card)] border border-[var(--border)] rounded-lg outline-none focus:border-sky-500"
            />
          </div>

          <button
            onClick={() => {
              setJournalForm({
                id: null,
                journal_date: selectedDate || todayStr,
                title: '',
                description: '',
                category: 'Operasional GA',
                attachments: [],
              });
              setJournalModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)] text-xs font-semibold text-[var(--foreground)]"
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-600" />
            <span>+ Jurnal</span>
          </button>

          <button
            onClick={() => {
              setTaskForm({
                id: null,
                title: '',
                description: '',
                category: 'Operasional GA',
                priority: 'HIGH',
                status: 'TODO',
                is_recurring: false,
                recurrence_type: 'NONE',
                dayOfWeek: new Date().getDay(),
                dayOfMonth: new Date().getDate(),
                specificDatesText: todayStr,
                due_date: todayStr,
                checklistText: '',
              });
              setTaskModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--primary)] hover:opacity-95 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Task / Rutinitas</span>
          </button>

          <button
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)] text-xs font-semibold text-[var(--foreground)]"
            title="Download Materi Berdasarkan Rentang Tanggal"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span className="hidden md:inline">Unduh Materi</span>
          </button>
        </div>
      </div>

      {/* ============================================================
          VIEW 1: PAPAN KANBAN (CLEAN, INTUITIVE 3-COLUMN WORKFLOW)
      ============================================================ */}
      {activeTab === 'kanban' && (
        <div className="space-y-4">
          {/* Minimalist Inline Quick-Add Bar */}
          <form
            onSubmit={handleQuickAdd}
            className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-2.5 flex flex-col sm:flex-row items-center gap-2 shadow-2xs"
          >
            <input
              type="text"
              placeholder="Tambah task cepat di sini lalu tekan Enter..."
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              className="flex-1 w-full px-3 py-1.5 text-xs bg-transparent outline-none font-medium text-[var(--foreground)]"
            />
            <div className="flex items-center gap-2 w-full sm:w-auto justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-[var(--border)]">
              <select
                value={quickRecurrence}
                onChange={(e) => setQuickRecurrence(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-[var(--muted)] border border-[var(--border)] rounded-lg font-medium"
                title="Siklus Repetitif"
              >
                {RECURRENCE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <input
                type="date"
                value={quickDueDate}
                onChange={(e) => setQuickDueDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-[var(--muted)] border border-[var(--border)] rounded-lg font-medium"
                title="Tanggal Masuk Kanban"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold shrink-0"
              >
                Tambah
              </button>
            </div>
          </form>

          {/* 3 Clean Kanban Columns */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            {/* COLUMN 1: TO-DO HARI INI */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedTask && draggedTask.status !== 'TODO') {
                  handleMoveStatus(draggedTask, 'TODO');
                  setDraggedTask(null);
                }
              }}
              className="bg-[var(--muted)]/40 border border-[var(--border)] rounded-2xl p-3.5 space-y-3 min-h-[460px]"
            >
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-sky-500" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)]">
                    To-Do Hari Ini
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[var(--card)] border border-[var(--border)]">
                  {kanban.todo.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {kanban.todo.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[var(--muted-foreground)] border border-dashed border-[var(--border)] rounded-xl">
                    Semua antrian hari ini sudah dikerjakan
                  </div>
                ) : (
                  kanban.todo.map((t) => {
                    const isOverdue = (t.next_due_date || t.due_date || todayStr) < todayStr;
                    const pri = PRIORITIES.find((p) => p.value === t.priority) || PRIORITIES[1];
                    const doneChecks = (t.checklist || []).filter((c) => c.done).length;
                    const totalChecks = (t.checklist || []).length;

                    return (
                      <div
                        key={t.id}
                        draggable
                        onDragStart={() => setDraggedTask(t)}
                        className="group bg-[var(--card)] border border-[var(--border)] hover:border-sky-400 rounded-xl p-3.5 shadow-2xs space-y-2.5 transition-all cursor-grab active:cursor-grabbing"
                      >
                        {/* Card Top Meta */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
                              {t.category}
                            </span>
                            {renderRecurrenceTag(t)}
                            {isOverdue && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-600 border border-rose-200">
                                Terlewat ({t.next_due_date})
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100">
                            <button
                              onClick={() => openEditTask(t)}
                              className="p-1 rounded hover:bg-[var(--muted)] text-[var(--muted-foreground)]"
                              title="Edit Task"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={async () => {
                                if (window.confirm(`Hapus "${t.title}"?`)) {
                                  await personalWorkspaceApi.deleteTask(t.id);
                                  loadWorkspace();
                                }
                              }}
                              className="p-1 rounded hover:bg-rose-50 text-[var(--muted-foreground)] hover:text-rose-600"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Title & Description */}
                        <div>
                          <div className="flex items-start gap-2">
                            <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${pri.dot}`} title={pri.label} />
                            <h4 className="text-sm font-semibold text-[var(--foreground)] leading-snug">
                              {t.title}
                            </h4>
                          </div>
                          {t.description && (
                            <p className="text-xs text-[var(--muted-foreground)] mt-1 pl-4 line-clamp-2">
                              {t.description}
                            </p>
                          )}
                        </div>

                        {/* Sub-Checklist */}
                        {totalChecks > 0 && (
                          <div className="pl-4 space-y-1 pt-0.5">
                            {t.checklist.map((chk) => (
                              <label
                                key={chk.id}
                                className="flex items-center gap-2 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(chk.done)}
                                  onChange={() => handleToggleChecklist(t, chk.id)}
                                  className="rounded accent-sky-600"
                                />
                                <span className={chk.done ? 'line-through opacity-60' : ''}>{chk.text}</span>
                              </label>
                            ))}
                          </div>
                        )}

                        {/* Card Footer Actions */}
                        <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[var(--muted-foreground)]">
                            {totalChecks > 0 ? `${doneChecks}/${totalChecks} langkah` : t.next_due_date || todayStr}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleMoveStatus(t, 'IN_PROGRESS')}
                              className="px-2.5 py-1 rounded-lg bg-[var(--muted)] hover:bg-amber-500 hover:text-white text-[var(--foreground)] text-xs font-semibold transition-colors flex items-center gap-1"
                            >
                              Mulai <ArrowRight className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => openSystemArchiveModal(t)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-xs font-semibold transition-colors flex items-center gap-1"
                            >
                              <Check className="w-3 h-3" /> Selesai
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* COLUMN 2: SEDANG DIKERJAKAN (IN PROGRESS) */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedTask && draggedTask.status !== 'IN_PROGRESS') {
                  handleMoveStatus(draggedTask, 'IN_PROGRESS');
                  setDraggedTask(null);
                }
              }}
              className="bg-[var(--muted)]/40 border border-[var(--border)] rounded-2xl p-3.5 space-y-3 min-h-[460px]"
            >
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)]">
                    Sedang Dikerjakan
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[var(--card)] border border-[var(--border)]">
                  {kanban.inProgress.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {kanban.inProgress.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[var(--muted-foreground)] border border-dashed border-[var(--border)] rounded-xl">
                    Klik <strong>Mulai</strong> pada task di kiri saat mulai mengerjakan
                  </div>
                ) : (
                  kanban.inProgress.map((t) => (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={() => setDraggedTask(t)}
                      className="bg-[var(--card)] border-2 border-amber-400/70 rounded-xl p-3.5 shadow-2xs space-y-2.5 cursor-grab"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{t.category}</span>
                          {renderRecurrenceTag(t)}
                        </div>
                        <button
                          onClick={() => openEditTask(t)}
                          className="p-1 rounded hover:bg-[var(--muted)] text-[var(--muted-foreground)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <h4 className="text-sm font-semibold text-[var(--foreground)]">{t.title}</h4>
                      {t.description && (
                        <p className="text-xs text-[var(--muted-foreground)]">{t.description}</p>
                      )}

                      {Array.isArray(t.checklist) && t.checklist.length > 0 && (
                        <div className="space-y-1 pt-1">
                          {t.checklist.map((chk) => (
                            <label key={chk.id} className="flex items-center gap-2 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(chk.done)}
                                onChange={() => handleToggleChecklist(t, chk.id)}
                                className="rounded accent-amber-600"
                              />
                              <span className={chk.done ? 'line-through opacity-60' : ''}>{chk.text}</span>
                            </label>
                          ))}
                        </div>
                      )}

                      <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
                        <button
                          onClick={() => handleMoveStatus(t, 'TODO')}
                          className="px-2.5 py-1 rounded-lg bg-[var(--muted)] text-xs font-medium flex items-center gap-1"
                        >
                          <ArrowLeft className="w-3 h-3" /> Tunda
                        </button>
                        <button
                          onClick={() => openSystemArchiveModal(t)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Selesai & Arsipkan
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* COLUMN 3: SELESAI & MASUK ARCHIVE HARI INI */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedTask) {
                  openSystemArchiveModal(draggedTask);
                  setDraggedTask(null);
                }
              }}
              className="bg-[var(--muted)]/40 border border-[var(--border)] rounded-2xl p-3.5 space-y-3 min-h-[460px]"
            >
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)]">
                    Selesai Hari Ini (Archived)
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[var(--card)] border border-[var(--border)]">
                  {kanban.doneToday.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {kanban.doneToday.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[var(--muted-foreground)] border border-dashed border-[var(--border)] rounded-xl">
                    Task yang selesai hari ini akan tercatat otomatis di sini
                  </div>
                ) : (
                  kanban.doneToday.map((arc, idx) => (
                    <div
                      key={idx}
                      className="bg-[var(--card)] border border-emerald-200/80 rounded-xl p-3.5 space-y-1.5 shadow-2xs"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Selesai
                        </span>
                        <span className="text-[var(--muted-foreground)] font-mono">
                          {arc.completed_at
                            ? new Date(arc.completed_at).toLocaleTimeString('id-ID', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : ''}
                        </span>
                      </div>

                      <h4 className="text-sm font-semibold text-[var(--foreground)]">{arc.title}</h4>

                      {arc.is_recurring && (
                        <div className="text-[11px] text-sky-700 bg-sky-50/80 px-2 py-1 rounded-md">
                          ↻ Jadwal berikutnya otomatis: <strong>{arc.next_due_date}</strong>
                        </div>
                      )}

                      {arc.note && (
                        <p className="text-xs text-[var(--muted-foreground)] whitespace-pre-line line-clamp-3 pt-0.5">
                          {arc.note}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Collapsible Upcoming Scheduled Tasks Bar */}
          {kanban.upcoming.length > 0 && (
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-3.5">
              <button
                type="button"
                onClick={() => setShowUpcomingDrawer(!showUpcomingDrawer)}
                className="w-full flex items-center justify-between text-xs font-semibold text-[var(--foreground)]"
              >
                <span className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-sky-600" />
                  <span>
                    {kanban.upcoming.length} Task Terjadwal Mendatang (Otomatis masuk To-Do saat tanggalnya tiba)
                  </span>
                </span>
                <span className="text-sky-600">{showUpcomingDrawer ? 'Sembunyikan' : 'Lihat Daftar'}</span>
              </button>

              {showUpcomingDrawer && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-3 mt-3 border-t border-[var(--border)]">
                  {kanban.upcoming.map((t) => (
                    <div
                      key={t.id}
                      className="p-3 rounded-lg border border-[var(--border)] bg-[var(--background)] flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--foreground)] truncate">{t.title}</div>
                        <div className="text-[11px] text-[var(--muted-foreground)] flex items-center gap-1.5 mt-0.5">
                          <span>Jadwal: <strong>{t.next_due_date || t.due_date}</strong></span>
                          {renderRecurrenceTag(t)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={async () => {
                            await personalWorkspaceApi.saveTask({ ...t, due_date: todayStr, status: 'TODO' });
                            toast.success('Dimasukkan ke To-Do hari ini');
                            loadWorkspace();
                          }}
                          className="px-2 py-1 rounded bg-sky-50 text-sky-700 font-semibold text-[11px] hover:bg-sky-100"
                        >
                          Kerjakan Hari Ini
                        </button>
                        <button
                          onClick={() => openEditTask(t)}
                          className="p-1 rounded hover:bg-[var(--muted)] text-[var(--muted-foreground)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          VIEW 2: KALENDAR OVERVIEW SEMUA TASK & JURNAL HARIAN
      ============================================================ */}
      {activeTab === 'calendar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Monthly Grid (8 Cols) */}
          <div className="lg:col-span-8 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[var(--foreground)] capitalize">
                {calendarGrid.monthLabel}
              </h2>
              <div className="flex items-center gap-1">
                <button
                  onClick={() =>
                    setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))
                  }
                  className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    const now = new Date();
                    setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                    setSelectedDate(todayStr);
                  }}
                  className="px-3 py-1 rounded-lg border border-[var(--border)] text-xs font-semibold hover:bg-[var(--muted)]"
                >
                  Hari Ini
                </button>
                <button
                  onClick={() =>
                    setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))
                  }
                  className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[var(--muted-foreground)]">
              {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((d) => (
                <div key={d} className="py-1">{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarGrid.cells.map((cell, idx) => {
                if (!cell) return <div key={`e-${idx}`} className="h-24 rounded-xl bg-[var(--muted)]/20" />;
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateStr)}
                    className={`h-24 p-2 rounded-xl border text-left flex flex-col justify-between transition-all overflow-hidden ${
                      cell.isSelected
                        ? 'border-sky-600 ring-2 ring-sky-500/20 bg-sky-50/40'
                        : cell.isToday
                        ? 'border-emerald-500/60 bg-emerald-50/20'
                        : 'border-[var(--border)] bg-[var(--background)] hover:border-sky-300'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-bold ${
                          cell.isToday
                            ? 'w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[11px]'
                            : 'text-[var(--foreground)]'
                        }`}
                      >
                        {cell.day}
                      </span>
                      <div className="flex items-center gap-1">
                        {cell.journals.length > 0 && (
                          <span className="w-1.5 h-1.5 rounded-full bg-sky-500" title="Ada Jurnal" />
                        )}
                        {cell.completedCount > 0 && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Ada Task Selesai" />
                        )}
                      </div>
                    </div>

                    <div className="space-y-0.5 w-full">
                      {cell.tasks.slice(0, 2).map((t) => (
                        <div
                          key={t.id}
                          className="px-1.5 py-0.5 rounded text-[10px] font-medium truncate bg-[var(--muted)] text-[var(--foreground)]"
                        >
                          {t.title}
                        </div>
                      ))}
                      {cell.tasks.length > 2 && (
                        <div className="text-[9px] text-[var(--muted-foreground)] font-semibold pl-1">
                          +{cell.tasks.length - 2} lainnya
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Day Inspector (4 Cols): Agenda Tanggal Terpilih */}
          <div className="lg:col-span-4 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
              <div>
                <div className="text-[11px] font-semibold text-[var(--muted-foreground)]">Agenda Tanggal</div>
                <h3 className="text-base font-bold text-[var(--foreground)]">{selectedDate}</h3>
              </div>
              <div className="flex items-center gap-1.5">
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
                      is_recurring: false,
                      recurrence_type: 'NONE',
                      dayOfWeek: d.getUTCDay(),
                      dayOfMonth: d.getUTCDate(),
                      specificDatesText: selectedDate,
                      due_date: selectedDate,
                      checklistText: '',
                    });
                    setTaskModalOpen(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold"
                >
                  + Task
                </button>
                <button
                  onClick={() => {
                    setJournalForm({
                      id: null,
                      journal_date: selectedDate,
                      title: '',
                      description: '',
                      category: 'Operasional GA',
                      attachments: [],
                    });
                    setJournalModalOpen(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)] text-xs font-semibold"
                >
                  + Jurnal
                </button>
              </div>
            </div>

            {/* Tasks Scheduled on Selected Date */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--muted-foreground)] uppercase tracking-wider">
                Task pada Tanggal Ini
              </div>
              {(store.tasks || []).filter((t) => isTaskScheduledOnDate(t, selectedDate)).length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)] py-3">
                  Tidak ada task yang dijadwalkan pada tanggal ini.
                </p>
              ) : (
                (store.tasks || [])
                  .filter((t) => isTaskScheduledOnDate(t, selectedDate))
                  .map((t) => (
                    <div
                      key={t.id}
                      className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--foreground)]">{t.title}</div>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="text-[11px] text-[var(--muted-foreground)]">{t.category}</span>
                          {renderRecurrenceTag(t)}
                        </div>
                      </div>
                      <button
                        onClick={() => openSystemArchiveModal(t)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold shrink-0 hover:bg-emerald-600 hover:text-white"
                      >
                        Selesai
                      </button>
                    </div>
                  ))
              )}
            </div>

            {/* Journals on Selected Date */}
            <div className="space-y-2 pt-3 border-t border-[var(--border)]">
              <div className="text-xs font-bold text-[var(--muted-foreground)] uppercase tracking-wider">
                Jurnal & Catatan ({selectedDate})
              </div>
              {(store.journals || []).filter((j) => j.journal_date === selectedDate).length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)] py-3">
                  Belum ada catatan jurnal pada tanggal ini.
                </p>
              ) : (
                (store.journals || [])
                  .filter((j) => j.journal_date === selectedDate)
                  .map((j) => (
                    <div
                      key={j.id}
                      className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--foreground)]">{j.title}</span>
                        <button
                          onClick={() => {
                            setJournalForm({
                              id: j.id,
                              journal_date: j.journal_date,
                              title: j.title,
                              description: j.description,
                              category: j.category || 'Operasional GA',
                              attachments: Array.isArray(j.attachments) ? j.attachments : [],
                            });
                            setJournalModalOpen(true);
                          }}
                          className="text-sky-600 font-semibold text-[11px]"
                        >
                          Edit
                        </button>
                      </div>
                      <p className="text-[var(--muted-foreground)] whitespace-pre-line line-clamp-3">
                        {j.description}
                      </p>
                      {Array.isArray(j.attachments) && j.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {j.attachments.map((att, i) => (
                            <button
                              key={i}
                              onClick={() => setPreviewAttachment(att)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--muted)] text-[11px] text-sky-700 font-medium"
                            >
                              <Paperclip className="w-3 h-3" /> {att.fileName}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          VIEW 3: ARCHIVE & JURNAL HARIAN + FILTER RANGE DOWNLOAD
      ============================================================ */}
      {activeTab === 'archive' && (
        <div className="space-y-4">
          {/* Clean Date Range Filter & Export Bar */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[var(--muted-foreground)]">Periode:</span>
              <input
                type="date"
                value={exportRange.startDate}
                onChange={(e) => setExportRange({ ...exportRange, startDate: e.target.value })}
                className="px-2.5 py-1.5 bg-[var(--background)] border border-[var(--border)] rounded-lg font-medium"
              />
              <span className="text-[var(--muted-foreground)]">s/d</span>
              <input
                type="date"
                value={exportRange.endDate}
                onChange={(e) => setExportRange({ ...exportRange, endDate: e.target.value })}
                className="px-2.5 py-1.5 bg-[var(--background)] border border-[var(--border)] rounded-lg font-medium"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleDownloadPdfRange}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
              >
                <FileText className="w-3.5 h-3.5" /> Download PDF
              </button>
              <button
                onClick={handleDownloadExcelRange}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Download Excel
              </button>
              {rangeData.attachments.length > 0 && (
                <button
                  onClick={handleDownloadAllAttachments}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)] text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Lampiran ({rangeData.attachments.length})
                </button>
              )}
            </div>
          </div>

          {/* Daily Timeline Feed */}
          {dailyArchives.length === 0 ? (
            <div className="py-16 text-center bg-[var(--card)] border border-[var(--border)] rounded-2xl text-xs text-[var(--muted-foreground)]">
              Belum ada arsip pekerjaan atau jurnal pada rentang tanggal ini.
            </div>
          ) : (
            <div className="space-y-4">
              {dailyArchives.map((group) => (
                <div
                  key={group.date}
                  className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 space-y-3 shadow-2xs"
                >
                  <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border)]">
                    <span className="text-sm font-bold text-[var(--foreground)]">{group.date}</span>
                    <span className="text-xs text-[var(--muted-foreground)]">{group.items.length} catatan</span>
                  </div>

                  <div className="divide-y divide-[var(--border)]">
                    {group.items.map((item) => (
                      <div key={item.id} className="py-3 first:pt-1 last:pb-1 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                item.type === 'TASK'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-sky-50 text-sky-700 border border-sky-200'
                              }`}
                            >
                              {item.type === 'TASK' ? 'Task Selesai' : 'Jurnal Harian'}
                            </span>
                            <span className="font-semibold text-sm text-[var(--foreground)]">{item.title}</span>
                            <span className="text-[11px] text-[var(--muted-foreground)]">• {item.category}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            {item.time && (
                              <span className="text-[11px] font-mono text-[var(--muted-foreground)]">{item.time}</span>
                            )}
                            {item.journalId && (
                              <>
                                <button
                                  onClick={() => {
                                    const j = item.rawJournal;
                                    setJournalForm({
                                      id: j.id,
                                      journal_date: j.journal_date,
                                      title: j.title,
                                      description: j.description,
                                      category: j.category || 'Operasional GA',
                                      attachments: Array.isArray(j.attachments) ? j.attachments : [],
                                    });
                                    setJournalModalOpen(true);
                                  }}
                                  className="text-sky-600 hover:underline font-medium"
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={async () => {
                                    if (window.confirm('Hapus catatan ini?')) {
                                      await personalWorkspaceApi.deleteJournal(item.journalId);
                                      loadWorkspace();
                                    }
                                  }}
                                  className="text-rose-600 hover:underline font-medium"
                                >
                                  Hapus
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <p className="text-[var(--muted-foreground)] whitespace-pre-line leading-relaxed">
                          {item.content}
                        </p>

                        {item.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {item.attachments.map((att, idx) => (
                              <div
                                key={idx}
                                className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[var(--muted)] text-xs"
                              >
                                <Paperclip className="w-3 h-3 text-sky-600" />
                                <span className="font-medium">{att.fileName}</span>
                                <button
                                  onClick={() => setPreviewAttachment(att)}
                                  className="text-sky-600 font-semibold"
                                >
                                  Lihat
                                </button>
                                <a
                                  href={att.fileUrl}
                                  download={att.fileName}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-emerald-600 font-semibold"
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
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          MODAL 1: SETTING TASK & JADWAL REPETITIF
      ============================================================ */}
      {taskModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[var(--foreground)]">
                {taskForm.id ? 'Edit Task & Jadwal' : 'Task / Rutinitas Baru'}
              </h3>
              <button onClick={() => setTaskModalOpen(false)} className="p-1 rounded hover:bg-[var(--muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTaskModal} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Nama Pekerjaan</label>
                <input
                  type="text"
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  placeholder="Contoh: Verifikasi laporan harian..."
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-medium"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">Kategori</label>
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
                  <label className="block font-semibold mb-1">Prioritas</label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[var(--muted)]/50 border border-[var(--border)] space-y-2.5">
                <div>
                  <label className="block font-semibold mb-1">Jadwal Pengulangan (Otomatis masuk Kanban)</label>
                  <select
                    value={taskForm.recurrence_type}
                    onChange={(e) =>
                      setTaskForm({
                        ...taskForm,
                        recurrence_type: e.target.value,
                        is_recurring: e.target.value !== 'NONE',
                      })
                    }
                    className="w-full px-3 py-2 bg-[var(--card)] border border-[var(--border)] rounded-xl font-semibold"
                  >
                    {RECURRENCE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {taskForm.recurrence_type === 'WEEKLY' && (
                  <div>
                    <label className="block font-semibold mb-1">Setiap Hari</label>
                    <select
                      value={taskForm.dayOfWeek}
                      onChange={(e) => setTaskForm({ ...taskForm, dayOfWeek: e.target.value })}
                      className="w-full px-3 py-2 bg-[var(--card)] border border-[var(--border)] rounded-xl"
                    >
                      {DAY_NAMES_ID.map((name, idx) => (
                        <option key={idx} value={idx}>{name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {taskForm.recurrence_type === 'MONTHLY' && (
                  <div>
                    <label className="block font-semibold mb-1">Setiap Tanggal (1 - 31)</label>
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
                    <label className="block font-semibold mb-1">Tanggal Tertentu (YYYY-MM-DD, pisahkan koma)</label>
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
                  <label className="block font-semibold mb-1">Tanggal Mulai / Jatuh Tempo</label>
                  <input
                    type="date"
                    value={taskForm.due_date}
                    onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--card)] border border-[var(--border)] rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Catatan Singkat (Opsional)</label>
                <textarea
                  rows={2}
                  value={taskForm.description}
                  onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Checklist Langkah (1 baris = 1 item, opsional)</label>
                <textarea
                  rows={3}
                  value={taskForm.checklistText}
                  onChange={(e) => setTaskForm({ ...taskForm, checklistText: e.target.value })}
                  placeholder={"Langkah 1\nLangkah 2"}
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTaskModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[var(--border)] font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[var(--primary)] text-white font-semibold"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL 2: TULIS / EDIT JURNAL HARIAN & LAMPIRAN
      ============================================================ */}
      {journalModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[var(--foreground)]">
                {journalForm.id ? 'Edit Jurnal Harian' : 'Tulis Jurnal Harian'}
              </h3>
              <button onClick={() => setJournalModalOpen(false)} className="p-1 rounded hover:bg-[var(--muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveJournal} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">Tanggal</label>
                  <input
                    type="date"
                    value={journalForm.journal_date}
                    onChange={(e) => setJournalForm({ ...journalForm, journal_date: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kategori</label>
                  <select
                    value={journalForm.category}
                    onChange={(e) => setJournalForm({ ...journalForm, category: e.target.value })}
                    className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Judul</label>
                <input
                  type="text"
                  value={journalForm.title}
                  onChange={(e) => setJournalForm({ ...journalForm, title: e.target.value })}
                  placeholder="Judul catatan jurnal..."
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-medium"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Deskripsi</label>
                <textarea
                  rows={5}
                  value={journalForm.description}
                  onChange={(e) => setJournalForm({ ...journalForm, description: e.target.value })}
                  placeholder="Tulis rincian catatan atau materi..."
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                  required
                />
              </div>

              <div>
                <label className="flex items-center justify-center gap-2 p-2.5 rounded-xl border border-dashed border-[var(--border)] bg-[var(--background)] hover:border-sky-500 cursor-pointer font-semibold">
                  <Paperclip className="w-4 h-4 text-sky-600" />
                  <span>Lampirkan File / Foto</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx"
                    onChange={handleAddJournalFiles}
                    className="hidden"
                  />
                </label>
                {Array.isArray(journalForm.attachments) && journalForm.attachments.length > 0 && (
                  <div className="space-y-1 pt-2">
                    {journalForm.attachments.map((att, idx) => (
                      <div key={idx} className="px-2.5 py-1 rounded bg-[var(--muted)] flex justify-between">
                        <span className="truncate max-w-[220px]">{att.fileName}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setJournalForm((prev) => ({
                              ...prev,
                              attachments: prev.attachments.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-rose-600 font-semibold"
                        >
                          Hapus
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setJournalModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[var(--border)] font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingJournal}
                  className="px-4 py-2 rounded-xl bg-[var(--primary)] text-white font-semibold"
                >
                  {savingJournal ? 'Menyimpan...' : 'Simpan Jurnal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL 3: SELESAIKAN TASK -> MASUK ARCHIVE HARIAN
      ============================================================ */}
      {completeModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-md w-full p-5 shadow-xl space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[var(--foreground)]">
                Selesaikan & Masuk Archive Harian
              </h3>
              <button onClick={() => setCompleteModal(null)} className="p-1 rounded hover:bg-[var(--muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmComplete} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--muted-foreground)] mb-1">
                  Catatan Penyelesaian (Otomatis disusun sistem, bisa Anda sesuaikan)
                </label>
                <textarea
                  rows={5}
                  value={completeModal.note}
                  onChange={(e) => setCompleteModal({ ...completeModal, note: e.target.value })}
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl leading-relaxed"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={completeModal.createJournal}
                  onChange={(e) => setCompleteModal({ ...completeModal, createJournal: e.target.checked })}
                  className="rounded accent-emerald-600"
                />
                <span className="font-medium">Catat juga ke dalam Jurnal Harian hari ini</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCompleteModal(null)}
                  className="px-4 py-2 rounded-xl border border-[var(--border)] font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  Selesai & Arsipkan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================
          MODAL 4: DOWNLOAD MATERI BERDASARKAN RENTANG TANGGAL
      ============================================================ */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[var(--foreground)]">
                Unduh Materi & Archive (Rentang Tanggal)
              </h3>
              <button onClick={() => setExportModalOpen(false)} className="p-1 rounded hover:bg-[var(--muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Dari Tanggal</label>
                <input
                  type="date"
                  value={exportRange.startDate}
                  onChange={(e) => setExportRange({ ...exportRange, startDate: e.target.value })}
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Sampai Tanggal</label>
                <input
                  type="date"
                  value={exportRange.endDate}
                  onChange={(e) => setExportRange({ ...exportRange, endDate: e.target.value })}
                  className="w-full px-3 py-2 bg-[var(--background)] border border-[var(--border)] rounded-xl"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[var(--muted)]/50 text-xs text-[var(--muted-foreground)]">
              Ditemukan <strong>{rangeData.journals.length} Jurnal/Archive</strong> dan{' '}
              <strong>{rangeData.attachments.length} Lampiran</strong> pada periode ini.
            </div>

            <div className="space-y-2 text-xs">
              <button
                onClick={handleDownloadPdfRange}
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold flex items-center justify-center gap-2"
              >
                <FileText className="w-4 h-4" /> Download Buku Materi (PDF)
              </button>
              <button
                onClick={handleDownloadExcelRange}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center justify-center gap-2"
              >
                <FileSpreadsheet className="w-4 h-4" /> Download Rekap (Excel)
              </button>
              {rangeData.attachments.length > 0 && (
                <button
                  onClick={handleDownloadAllAttachments}
                  className="w-full py-2.5 rounded-xl border border-[var(--border)] hover:bg-[var(--muted)] font-semibold flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" /> Unduh Semua Berkas Lampiran ({rangeData.attachments.length})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL PREVIEW LAMPIRAN */}
      {previewAttachment && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)]">
              <h3 className="font-bold text-sm text-[var(--foreground)]">{previewAttachment.fileName}</h3>
              <button onClick={() => setPreviewAttachment(null)} className="p-1 rounded hover:bg-[var(--muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-slate-950 flex items-center justify-center max-h-[75vh] overflow-auto">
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
