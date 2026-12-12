import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { calculatePleResults } from '../shared/grading.ts';
import {
  isAdminOrDirector,
  type AcademicMark,
  type AuthUser,
  type SchoolClass,
  type StaffMember,
  type Student,
  type SubjectAssignment,
  type SubjectItem,
} from '../shared/types.ts';
import { Modal } from './Modal.tsx';
import { SchoolReportHeader } from './SchoolReportHeader.tsx';

type EntryPhase = 'mid_term' | 'end_term' | 'combined';

export type AcademicsMode =
  | 'add-subject'
  | 'assign-subject'
  | 'manage-subjects'
  | 'enter-marks'
  | 'view-marks'
  | 'results-marks'
  | 'p7-marklist'
  | 'others-marklist'
  | 'manage-marks'
  | 'promote'
  | 'export-marks';

interface AcademicsViewProps {
  user: AuthUser;
  initialMode?: AcademicsMode;
  openCreateOnMount?: boolean;
  onConsumeQuickAction?: () => void;
}

export const AcademicsView: React.FC<AcademicsViewProps> = ({
  user,
  initialMode = 'p7-marklist',
  openCreateOnMount = false,
  onConsumeQuickAction,
}) => {
  const canDelete = isAdminOrDirector(user);
  const [mode, setMode] = useState<AcademicsMode>(initialMode);
  const [marks, setMarks] = useState<AcademicMark[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [assignments, setAssignments] = useState<SubjectAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');

  // Mark entry / edit modal & inline form
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AcademicMark | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [entryPhase, setEntryPhase] = useState<EntryPhase>('mid_term');
  const [studentId, setStudentId] = useState('');
  const [termYear, setTermYear] = useState('Term 1 2027');
  const [examName, setExamName] = useState('Term Assessment');
  const [englishScore, setEnglishScore] = useState('32');
  const [mathScore, setMathScore] = useState('34');
  const [scienceScore, setScienceScore] = useState('31');
  const [sstScore, setSstScore] = useState('30');

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'mark'; item: AcademicMark }
    | { kind: 'subject'; item: SubjectItem }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  // Subject form
  const [subCode, setSubCode] = useState('');
  const [subName, setSubName] = useState('');
  const [subIsCore, setSubIsCore] = useState(false);

  // Subject assignment form
  const [assignSubjectId, setAssignSubjectId] = useState('');
  const [assignClassId, setAssignClassId] = useState('');
  const [assignStaffId, setAssignStaffId] = useState('');

  // Promote students form
  const [fromClassId, setFromClassId] = useState('');
  const [targetClassId, setTargetClassId] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [carryForwardBalance, setCarryForwardBalance] = useState(true);
  const [preserveCustomFee, setPreserveCustomFee] = useState(false);
  const [promoting, setPromoting] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (mode === 'p7-marklist') {
        params.set('p7_only', 'true');
      } else if (classFilter) {
        params.set('class_id', classFilter);
      }

      const [marksRes, studRes, clsRes, staffRes, subRes, assignRes] = await Promise.all([
        apiFetch<{ marks: AcademicMark[] }>(`/api/academics?${params.toString()}`),
        apiFetch<{ students: Student[] }>('/api/students?status=Active'),
        apiFetch<{ classes: SchoolClass[] }>('/api/classes'),
        apiFetch<{ staff: StaffMember[] }>('/api/staff?status=Active'),
        apiFetch<{ subjects: SubjectItem[] }>('/api/academics/subjects'),
        apiFetch<{ assignments: SubjectAssignment[] }>('/api/academics/subject-assignments'),
      ]);

      setMarks(marksRes.marks);
      setStudents(studRes.students);
      setClasses(clsRes.classes);
      setStaff(staffRes.staff);
      setSubjects(subRes.subjects);
      setAssignments(assignRes.assignments);

      if (!studentId && studRes.students.length > 0) {
        const p7 = studRes.students.find((s) => s.class_label.startsWith('P7')) ?? studRes.students[0];
        setStudentId(String(p7.id));
      }
      if (!assignSubjectId && subRes.subjects.length > 0) {
        setAssignSubjectId(String(subRes.subjects[0].id));
      }
      if (!assignClassId && clsRes.classes.length > 0) {
        setAssignClassId(String(clsRes.classes[0].id));
      }
      if (!fromClassId && clsRes.classes.length > 0) {
        const p6 = clsRes.classes.find((c) => c.class_name === 'P6') ?? clsRes.classes[0];
        setFromClassId(String(p6.id));
      }
      if (!targetClassId && clsRes.classes.length > 1) {
        const p7 = clsRes.classes.find((c) => c.class_name === 'P7') ?? clsRes.classes[clsRes.classes.length - 1];
        setTargetClassId(String(p7.id));
      }

      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load academic records.');
    } finally {
      setLoading(false);
    }
  }, [search, mode, classFilter, studentId, assignSubjectId, assignClassId, fromClassId, targetClassId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const maxScoreForPhase = entryPhase === 'mid_term' ? 40 : entryPhase === 'end_term' ? 60 : 100;

  const matchedExistingMark =
    editing ??
    marks.find(
      (m) =>
        String(m.student_id) === String(studentId) &&
        m.term_year.trim() === termYear.trim() &&
        m.exam_name.trim().toLowerCase() === examName.trim().toLowerCase()
    ) ??
    null;

  const applyPhaseDefaults = useCallback((record: AcademicMark | null, nextPhase: EntryPhase) => {
    setEntryPhase(nextPhase);
    if (nextPhase === 'mid_term') {
      if (record && record.mid_term_saved) {
        setEnglishScore(String(record.mid_english ?? 0));
        setMathScore(String(record.mid_math ?? 0));
        setScienceScore(String(record.mid_science ?? 0));
        setSstScore(String(record.mid_sst ?? 0));
      } else {
        setEnglishScore(record ? '0' : '32');
        setMathScore(record ? '0' : '34');
        setScienceScore(record ? '0' : '31');
        setSstScore(record ? '0' : '30');
      }
    } else if (nextPhase === 'end_term') {
      if (record && record.end_term_saved) {
        setEnglishScore(String(record.end_english ?? 0));
        setMathScore(String(record.end_math ?? 0));
        setScienceScore(String(record.end_science ?? 0));
        setSstScore(String(record.end_sst ?? 0));
      } else {
        setEnglishScore(record ? '0' : '48');
        setMathScore(record ? '0' : '50');
        setScienceScore(record ? '0' : '46');
        setSstScore(record ? '0' : '45');
      }
    } else if (record) {
      setEnglishScore(String(record.english_score));
      setMathScore(String(record.math_score));
      setScienceScore(String(record.science_score));
      setSstScore(String(record.sst_score));
    } else {
      setEnglishScore('80');
      setMathScore('82');
      setScienceScore('84');
      setSstScore('79');
    }
  }, []);

  const openCreateModal = useCallback(() => {
    setEditing(null);
    const p7Student = students.find((s) => s.class_label.startsWith('P7')) ?? students[0];
    const sid = p7Student ? String(p7Student.id) : '';
    const defaultExam = p7Student?.class_label.startsWith('P7') ? 'PLE Mock 1' : 'Term Assessment';
    setStudentId(sid);
    setTermYear('Term 1 2027');
    setExamName(defaultExam);
    const existing =
      marks.find(
        (m) =>
          String(m.student_id) === sid &&
          m.term_year.trim() === 'Term 1 2027' &&
          m.exam_name.trim().toLowerCase() === defaultExam.toLowerCase()
      ) ?? null;
    const defaultPhase: EntryPhase = existing?.mid_term_saved && !existing?.end_term_saved ? 'end_term' : 'mid_term';
    applyPhaseDefaults(existing, defaultPhase);
    setFormError(null);
    setModalOpen(true);
  }, [students, marks, applyPhaseDefaults]);

  useEffect(() => {
    if (openCreateOnMount && students.length > 0) {
      setMode('enter-marks');
      onConsumeQuickAction?.();
    }
  }, [openCreateOnMount, students.length, onConsumeQuickAction]);

  const openEdit = (m: AcademicMark) => {
    setEditing(m);
    setStudentId(String(m.student_id));
    setTermYear(m.term_year);
    setExamName(m.exam_name);
    const preferredPhase: EntryPhase = m.mid_term_saved && !m.end_term_saved ? 'end_term' : m.mid_term_saved ? 'mid_term' : 'combined';
    applyPhaseDefaults(m, preferredPhase);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveMark = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);
    const vals = [Number(englishScore), Number(mathScore), Number(scienceScore), Number(sstScore)];
    if (vals.some((v) => Number.isNaN(v) || v < 0 || v > maxScoreForPhase)) {
      setFormError(`All scores must be between 0 and ${maxScoreForPhase} for ${entryPhase === 'mid_term' ? 'Mid-Term (/40)' : entryPhase === 'end_term' ? 'End-of-Term (/60)' : 'Combined (/100)'}.`);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        student_id: Number(studentId),
        term_year: termYear,
        exam_name: examName,
        entry_phase: entryPhase,
        english_score: Number(englishScore),
        math_score: Number(mathScore),
        science_score: Number(scienceScore),
        sst_score: Number(sstScore),
      };
      if (editing) {
        await apiFetch(`/api/academics/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setSuccessMsg(
          entryPhase === 'mid_term'
            ? 'Mid-Term marks (/40) updated and saved safely while awaiting End-of-Term (/60).'
            : entryPhase === 'end_term'
              ? 'End-of-Term marks (/60) updated and combined with Mid-Term marks for Report Cards.'
              : 'Combined exam marks updated successfully.'
        );
      } else {
        await apiFetch('/api/academics', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccessMsg(
          entryPhase === 'mid_term'
            ? 'Mid-Term marks (/40) saved permanently! They will stay preserved until End-of-Term (/60) marks are entered.'
            : entryPhase === 'end_term'
              ? 'End-of-Term marks (/60) saved and combined with Mid-Term marks for Report Card generation.'
              : 'Combined exam marks saved successfully.'
        );
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save marks.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      await apiFetch('/api/academics/subjects', {
        method: 'POST',
        body: JSON.stringify({ code: subCode, name: subName, is_ple_core: subIsCore, status: 'Active' }),
      });
      setSubCode('');
      setSubName('');
      setSubIsCore(false);
      setSuccessMsg('Subject added to school curriculum.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add subject.');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      if (deleteTarget.kind === 'mark') {
        await apiFetch(`/api/academics/${deleteTarget.item.id}`, { method: 'DELETE' });
        setSuccessMsg(
          `Moved ${deleteTarget.item.exam_name} marks for ${deleteTarget.item.student_name} to the Recycle Bin.`
        );
      } else {
        await apiFetch(`/api/academics/subjects/${deleteTarget.item.id}`, { method: 'DELETE' });
        setSuccessMsg(`Moved subject "${deleteTarget.item.name}" to the Recycle Bin.`);
      }
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove record.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleAssignSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      await apiFetch('/api/academics/subject-assignments', {
        method: 'POST',
        body: JSON.stringify({
          subject_id: Number(assignSubjectId),
          class_id: Number(assignClassId),
          staff_id: assignStaffId ? Number(assignStaffId) : null,
        }),
      });
      setSuccessMsg('Subject assigned to class teacher.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign subject.');
    }
  };

  const handleDeleteAssignment = async (id: number) => {
    try {
      await apiFetch(`/api/academics/subject-assignments/${id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove assignment.');
    }
  };

  const promotableStudents = students.filter((s) => String(s.class_id) === fromClassId);

  const toggleStudentSelection = (id: number) => {
    setSelectedStudentIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handlePromoteStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedStudentIds.length === 0) {
      setError('Select at least one student to promote.');
      return;
    }
    setPromoting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<{ promoted_count: number; target_class: string; message?: string }>(
        '/api/academics/promote',
        {
          method: 'POST',
          body: JSON.stringify({
            student_ids: selectedStudentIds,
            target_class_id: Number(targetClassId),
            carry_forward_balance: carryForwardBalance,
            preserve_custom_fee: preserveCustomFee,
          }),
        }
      );
      setSelectedStudentIds([]);
      setSuccessMsg(res.message || `Promoted ${res.promoted_count} student(s) to ${res.target_class}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to promote students.');
    } finally {
      setPromoting(false);
    }
  };

  const displayMarks =
    mode === 'others-marklist' ? marks.filter((m) => !m.class_label.startsWith('P7')) : marks;

  const exportCsv = () => {
    const headers = [
      'Rank',
      'Admission No',
      'Student Name',
      'Class',
      'Exam',
      'English',
      'ENG Grade',
      'Mathematics',
      'MTC Grade',
      'Science',
      'SCI Grade',
      'SST',
      'SST Grade',
      'Total /400',
      'Aggregate',
      'Division',
    ];
    const rows = displayMarks.map((m, idx) => [
      idx + 1,
      m.admission_number,
      `"${m.student_name}"`,
      `"${m.class_label}"`,
      `"${m.exam_name}"`,
      m.english_score,
      m.english_grade,
      m.math_score,
      m.math_grade,
      m.science_score,
      m.science_grade,
      m.sst_score,
      m.sst_grade,
      m.total_marks,
      m.aggregate_score,
      `"${m.division}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = mode === 'p7-marklist' ? 'hanna_sms_p7_marklist.csv' : 'hanna_sms_exam_marks.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const combinedEngPreview =
    entryPhase === 'mid_term'
      ? (Number(englishScore) || 0) + Number(matchedExistingMark?.end_english ?? 0)
      : entryPhase === 'end_term'
        ? Number(matchedExistingMark?.mid_english ?? 0) + (Number(englishScore) || 0)
        : Number(englishScore) || 0;
  const combinedMathPreview =
    entryPhase === 'mid_term'
      ? (Number(mathScore) || 0) + Number(matchedExistingMark?.end_math ?? 0)
      : entryPhase === 'end_term'
        ? Number(matchedExistingMark?.mid_math ?? 0) + (Number(mathScore) || 0)
        : Number(mathScore) || 0;
  const combinedSciPreview =
    entryPhase === 'mid_term'
      ? (Number(scienceScore) || 0) + Number(matchedExistingMark?.end_science ?? 0)
      : entryPhase === 'end_term'
        ? Number(matchedExistingMark?.mid_science ?? 0) + (Number(scienceScore) || 0)
        : Number(scienceScore) || 0;
  const combinedSstPreview =
    entryPhase === 'mid_term'
      ? (Number(sstScore) || 0) + Number(matchedExistingMark?.end_sst ?? 0)
      : entryPhase === 'end_term'
        ? Number(matchedExistingMark?.mid_sst ?? 0) + (Number(sstScore) || 0)
        : Number(sstScore) || 0;

  const phaseEnteredSubtotal =
    (Number(englishScore) || 0) +
    (Number(mathScore) || 0) +
    (Number(scienceScore) || 0) +
    (Number(sstScore) || 0);

  const livePreview = calculatePleResults(
    combinedEngPreview,
    combinedMathPreview,
    combinedSciPreview,
    combinedSstPreview
  );

  const divCounts = {
    div1: displayMarks.filter((m) => m.division === 'Division 1').length,
    div2: displayMarks.filter((m) => m.division === 'Division 2').length,
    div3: displayMarks.filter((m) => m.division === 'Division 3').length,
    div4u: displayMarks.filter((m) => m.division === 'Division 4' || m.division === 'Division U').length,
  };

  const isSubjectsView = mode === 'add-subject' || mode === 'manage-subjects';
  const isAssignView = mode === 'assign-subject';
  const isPromoteView = mode === 'promote';
  const isMarksTableView = !isSubjectsView && !isAssignView && !isPromoteView;

  const markSheetTitle =
    mode === 'p7-marklist'
      ? 'PRIMARY SEVEN (P7) UNEB PLE MARK LIST · TERM 1, 2027'
      : mode === 'others-marklist'
        ? 'CLASS MARK LIST (NURSERY – P6) · TERM 1, 2027'
        : mode === 'results-marks'
          ? 'ACADEMIC RESULTS SUMMARY · TERM 1, 2027'
          : 'ACADEMIC EXAMINATION BROADSHEET · TERM 1, 2027';

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Academics & P7 UNEB Mark Lists
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Subjects, class assignments, 9-point PLE grading (D1 – F9), mark lists, and student promotion
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#16A34A] hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#EF4444] hover:bg-red-600 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B63CE] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Enter Marks</span>
          </button>
        </div>
      </div>

      {/* Quick Sub-module Switcher */}
      <div className="no-print flex flex-wrap gap-1 p-1 bg-white border border-slate-200 rounded-xl">
        {(
          [
            { id: 'add-subject', label: 'Add Subject' },
            { id: 'assign-subject', label: 'Assign Subject' },
            { id: 'manage-subjects', label: 'Manage Subjects' },
            { id: 'enter-marks', label: 'Enter Marks' },
            { id: 'view-marks', label: 'View Marks' },
            { id: 'results-marks', label: 'Results Marks' },
            { id: 'p7-marklist', label: 'Class Mark List P7' },
            { id: 'others-marklist', label: 'Class Mark List Others' },
            { id: 'manage-marks', label: 'Manage Marks' },
            { id: 'promote', label: 'Promote Students' },
            { id: 'export-marks', label: 'Export Marks' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSuccessMsg(null);
              setError(null);
              setMode(tab.id);
            }}
            className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              mode === tab.id ? 'bg-[#16803C] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}
      {successMsg && (
        <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* SUBJECTS MANAGEMENT (add-subject & manage-subjects) */}
      {isSubjectsView && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleAddSubject} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#0B63CE]" />
              <span>Add School Subject</span>
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Code</label>
              <input
                type="text"
                required
                value={subCode}
                onChange={(e) => setSubCode(e.target.value)}
                placeholder="e.g. IRE"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Name</label>
              <input
                type="text"
                required
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                placeholder="e.g. Islamic Religious Education"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={subIsCore}
                onChange={(e) => setSubIsCore(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>UNEB PLE Core Subject</span>
            </label>
            <button
              type="submit"
              className="w-full rounded-lg bg-[#0B63CE] hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
            >
              Add Subject
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#0B63CE] text-xs font-semibold text-white">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Subject Name</th>
                    <th className="py-3 px-4">PLE Core</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {subjects.map((sub) => (
                    <tr key={sub.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono text-xs font-bold text-[#0B63CE]">{sub.code}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{sub.name}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{sub.is_ple_core ? 'Yes (UNEB)' : 'Elective'}</td>
                      <td className="py-3 px-4 text-xs font-semibold text-emerald-700">{sub.status}</td>
                      <td className="py-3 px-4 text-right">
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ kind: 'subject', item: sub })}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            title="Move subject to Recycle Bin"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ASSIGN SUBJECT TO CLASS & TEACHER */}
      {isAssignView && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleAssignSubject} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900">Assign Subject to Class & Teacher</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                required
                value={assignSubjectId}
                onChange={(e) => setAssignSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class / Stream</label>
              <select
                required
                value={assignClassId}
                onChange={(e) => setAssignClassId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Teacher</label>
              <select
                value={assignStaffId}
                onChange={(e) => setAssignStaffId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="">-- Select Teacher --</option>
                {staff.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.full_name} ({st.role})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-[#0B63CE] hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
            >
              Save Assignment
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#0B63CE] text-xs font-semibold text-white">
                    <th className="py-3 px-4">Class</th>
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">Assigned Teacher</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {assignments.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">
                        No subject assignments yet.
                      </td>
                    </tr>
                  ) : (
                    assignments.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-semibold text-slate-900">{a.class_label}</td>
                        <td className="py-3 px-4 text-slate-800">
                          {a.subject_name}{' '}
                          <span className="font-mono text-xs text-slate-500">({a.subject_code})</span>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{a.teacher_name ?? 'Unassigned'}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => void handleDeleteAssignment(a.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            title="Remove assignment"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* PROMOTE STUDENTS */}
      {isPromoteView && (
        <form onSubmit={handlePromoteStudents} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-[#16803C]" />
                <span>Promote Students to Next Class</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Move selected pupils to the next academic class and automatically recalculate termly fee balances.
              </p>
            </div>
            <button
              type="submit"
              disabled={promoting || selectedStudentIds.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-[#16803C] hover:bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              <span>{promoting ? 'Promoting...' : `Promote Selected (${selectedStudentIds.length})`}</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Current Class (From)</label>
              <select
                value={fromClassId}
                onChange={(e) => {
                  setFromClassId(e.target.value);
                  setSelectedStudentIds([]);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_label} ({c.student_count} pupils)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Target Class (Promote To)</label>
              <select
                value={targetClassId}
                onChange={(e) => setTargetClassId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 flex flex-wrap gap-5 text-xs text-slate-800">
            <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={carryForwardBalance}
                onChange={(e) => setCarryForwardBalance(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>Roll forward existing fee balance into arrears &amp; add new class fees</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={preserveCustomFee}
                onChange={(e) => setPreserveCustomFee(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>Keep Director-negotiated custom tuition amount after promotion</span>
            </label>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                  <th className="py-2.5 px-4 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all students"
                      checked={
                        promotableStudents.length > 0 &&
                        promotableStudents.every((s) => selectedStudentIds.includes(s.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedStudentIds(promotableStudents.map((s) => s.id));
                        } else {
                          setSelectedStudentIds([]);
                        }
                      }}
                    />
                  </th>
                  <th className="py-2.5 px-4">Admission No.</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Gender</th>
                  <th className="py-2.5 px-4">Current Class</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {promotableStudents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No active students in this class.
                    </td>
                  </tr>
                ) : (
                  promotableStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <input
                          type="checkbox"
                          checked={selectedStudentIds.includes(s.id)}
                          onChange={() => toggleStudentSelection(s.id)}
                        />
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{s.admission_number}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{s.full_name}</td>
                      <td className="py-2.5 px-4 text-slate-700">{s.gender}</td>
                      <td className="py-2.5 px-4 text-slate-700">{s.class_label}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </form>
      )}

      {/* INLINE ENTER MARKS CARD (when mode === 'enter-marks') */}
      {mode === 'enter-marks' && (
        <form onSubmit={handleSaveMark} className="no-print rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Enter Student Exam Marks (Mid-Term /40 &amp; End-of-Term /60)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter Mid-Term marks out of 40 during the term; they stay saved safely until End-of-Term (/60) marks are entered.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-1 gap-1 shrink-0">
              {(
                [
                  { id: 'mid_term', label: 'Mid-Term (/40)' },
                  { id: 'end_term', label: 'End-of-Term (/60)' },
                  { id: 'combined', label: 'Combined (/100)' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPhaseDefaults(matchedExistingMark, p.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    entryPhase === p.id ? 'bg-[#0B63CE] text-white shadow-xs' : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
              <select
                required
                value={studentId}
                onChange={(e) => {
                  const nextSid = e.target.value;
                  setStudentId(nextSid);
                  const found =
                    marks.find(
                      (m) =>
                        String(m.student_id) === nextSid &&
                        m.term_year.trim() === termYear.trim() &&
                        m.exam_name.trim().toLowerCase() === examName.trim().toLowerCase()
                    ) ?? null;
                  applyPhaseDefaults(found, entryPhase);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.admission_number} · {s.class_label})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Term / Year</label>
              <select
                value={termYear}
                onChange={(e) => setTermYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="Term 1 2027">Term 1 2027</option>
                <option value="Term 2 2027">Term 2 2027</option>
                <option value="Term 3 2027">Term 3 2027</option>
                <option value="Term 1 2026">Term 1 2026</option>
                <option value="Term 2 2026">Term 2 2026</option>
                <option value="Term 3 2026">Term 3 2026</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assessment / Exam Name</label>
              <input
                type="text"
                required
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          {matchedExistingMark && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Existing Record Found:</strong>{' '}
                {matchedExistingMark.mid_term_saved
                  ? `Mid-Term (/40) Saved (${matchedExistingMark.mid_english}/${matchedExistingMark.mid_math}/${matchedExistingMark.mid_science}/${matchedExistingMark.mid_sst})`
                  : 'Mid-Term (/40) Pending'}{' '}
                &middot;{' '}
                {matchedExistingMark.end_term_saved
                  ? `End-of-Term (/60) Saved (${matchedExistingMark.end_english}/${matchedExistingMark.end_math}/${matchedExistingMark.end_science}/${matchedExistingMark.end_sst})`
                  : 'Waiting for End-of-Term (/60)'}
              </span>
              <span className="font-mono font-bold text-emerald-800">
                Current Total: {matchedExistingMark.total_marks} / 400
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                English (/{maxScoreForPhase} · {livePreview.english_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={maxScoreForPhase}
                value={englishScore}
                onChange={(e) => setEnglishScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Maths (/{maxScoreForPhase} · {livePreview.math_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={maxScoreForPhase}
                value={mathScore}
                onChange={(e) => setMathScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Science (/{maxScoreForPhase} · {livePreview.science_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={maxScoreForPhase}
                value={scienceScore}
                onChange={(e) => setScienceScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                SST (/{maxScoreForPhase} · {livePreview.sst_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={maxScoreForPhase}
                value={sstScore}
                onChange={(e) => setSstScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex flex-wrap items-center gap-5">
              <div>
                <span className="text-xs text-slate-500 mr-1.5">
                  {entryPhase === 'mid_term'
                    ? 'Mid-Term Subtotal:'
                    : entryPhase === 'end_term'
                      ? 'End-of-Term Subtotal:'
                      : 'Combined Total:'}
                </span>
                <span className="font-mono font-semibold text-slate-900">
                  {phaseEnteredSubtotal} / {maxScoreForPhase * 4}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 mr-1.5">Combined Total:</span>
                <span className="font-mono font-semibold text-slate-900">{livePreview.total_marks} / 400</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 mr-1.5">Aggregate:</span>
                <span className="font-mono font-bold text-blue-700">{livePreview.aggregate_score}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 mr-1.5">Division:</span>
                <span className="font-semibold text-emerald-700">{livePreview.division}</span>
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0B63CE] hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
            >
              {saving
                ? 'Saving...'
                : entryPhase === 'mid_term'
                  ? 'Save Mid-Term (/40)'
                  : entryPhase === 'end_term'
                    ? 'Save End-of-Term (/60)'
                    : 'Save Combined Marks'}
            </button>
          </div>
        </form>
      )}

      {/* MARKS TABLE & PRINTABLE MARK LIST VIEWS */}
      {isMarksTableView && (
        <>
          <div className="no-print rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search candidate name or admission no..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            {mode !== 'p7-marklist' && (
              <select
                aria-label="Filter by class"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="">All Classes</option>
                {classes
                  .filter((c) => (mode === 'others-marklist' ? c.class_name !== 'P7' : true))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_label}
                    </option>
                  ))}
              </select>
            )}
          </div>

          {/* Division Summary Strip */}
          <div className="no-print grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <p className="text-xs text-slate-500">Division 1 (Agg 4–12)</p>
              <p className="font-mono text-xl font-bold text-emerald-700 tabular-nums">{divCounts.div1}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <p className="text-xs text-slate-500">Division 2 (Agg 13–23)</p>
              <p className="font-mono text-xl font-bold text-blue-700 tabular-nums">{divCounts.div2}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <p className="text-xs text-slate-500">Division 3 (Agg 24–29)</p>
              <p className="font-mono text-xl font-bold text-amber-700 tabular-nums">{divCounts.div3}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <p className="text-xs text-slate-500">Division 4 & U</p>
              <p className="font-mono text-xl font-bold text-slate-700 tabular-nums">{divCounts.div4u}</p>
            </div>
          </div>

          <div className="print-container rounded-xl border border-slate-200 bg-white overflow-hidden">
            <SchoolReportHeader title={markSheetTitle} subtitle={`Candidates: ${displayMarks.length}`} />

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                    <th className="py-3 px-3">Pos</th>
                    <th className="py-3 px-4">Candidate</th>
                    <th className="py-3 px-3">Class</th>
                    <th className="py-3 px-3 text-right">English</th>
                    <th className="py-3 px-3 text-right">Maths</th>
                    <th className="py-3 px-3 text-right">Science</th>
                    <th className="py-3 px-3 text-right">SST</th>
                    <th className="py-3 px-3 text-right">Total</th>
                    <th className="py-3 px-3 text-right">Agg.</th>
                    <th className="py-3 px-4">Division</th>
                    <th className="no-print py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {loading ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-sm text-slate-500">
                        Loading examination mark sheet...
                      </td>
                    </tr>
                  ) : displayMarks.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-sm text-slate-500">
                        No exam marks recorded for this filter.
                      </td>
                    </tr>
                  ) : (
                    displayMarks.map((m, index) => (
                      <tr key={m.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-3 font-mono text-xs font-bold text-slate-700 tabular-nums">
                          #{index + 1}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{m.student_name}</p>
                          <p className="font-mono text-xs text-slate-500">
                            {m.admission_number} · {m.exam_name}
                          </p>
                          <p className="text-[11px] font-medium mt-0.5">
                            {m.mid_term_saved && m.end_term_saved ? (
                              <span className="text-emerald-700">Mid (/40) + EOT (/60) Complete</span>
                            ) : m.mid_term_saved ? (
                              <span className="text-amber-700">Mid (/40) Saved · Awaiting EOT (/60)</span>
                            ) : m.end_term_saved ? (
                              <span className="text-blue-700">EOT (/60) Saved · Mid Pending</span>
                            ) : (
                              <span className="text-slate-500">Combined Entry</span>
                            )}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">{m.class_label}</td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-slate-900">{m.english_score}</span>{' '}
                          <span className="text-slate-500">({m.english_grade})</span>
                          <p className="text-[10px] text-slate-400">
                            M:{m.mid_english ?? 0}/40 · E:{m.end_english ?? 0}/60
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-slate-900">{m.math_score}</span>{' '}
                          <span className="text-slate-500">({m.math_grade})</span>
                          <p className="text-[10px] text-slate-400">
                            M:{m.mid_math ?? 0}/40 · E:{m.end_math ?? 0}/60
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-slate-900">{m.science_score}</span>{' '}
                          <span className="text-slate-500">({m.science_grade})</span>
                          <p className="text-[10px] text-slate-400">
                            M:{m.mid_science ?? 0}/40 · E:{m.end_science ?? 0}/60
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-slate-900">{m.sst_score}</span>{' '}
                          <span className="text-slate-500">({m.sst_grade})</span>
                          <p className="text-[10px] text-slate-400">
                            M:{m.mid_sst ?? 0}/40 · E:{m.end_sst ?? 0}/60
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {m.total_marks}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-blue-700 tabular-nums">
                          {m.aggregate_score}
                        </td>
                        <td className="py-3 px-4 text-xs font-bold whitespace-nowrap">
                          <span
                            className={
                              m.division === 'Division 1'
                                ? 'text-emerald-700'
                                : m.division === 'Division 2'
                                  ? 'text-blue-700'
                                  : m.division === 'Division 3'
                                    ? 'text-amber-700'
                                    : 'text-red-700'
                            }
                          >
                            {m.division}
                          </span>
                        </td>
                        <td className="no-print py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              title="Edit Mid-Term or End-of-Term Marks"
                              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: 'mark', item: m })}
                                title="Move Marks to Recycle Bin"
                                className="p-2 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="no-print rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold text-slate-800">UNEB PLE Grading Scale:</span>
            <span>D1 (90–100)</span>
            <span>D2 (80–89)</span>
            <span>C3 (70–79)</span>
            <span>C4 (60–69)</span>
            <span>C5 (55–59)</span>
            <span>C6 (50–54)</span>
            <span>P7 (45–49)</span>
            <span>P8 (40–44)</span>
            <span>F9 (0–39)</span>
          </div>
        </>
      )}

      {/* Modal for Enter/Edit Exam Marks */}
      <Modal
        open={modalOpen}
        title={editing ? `Update Marks — ${editing.student_name}` : 'Enter Student Exam Marks'}
        subtitle="Enter Mid-Term (/40) or End-of-Term (/60) independently without overwriting saved marks."
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="academics-mark-form"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {saving
                ? 'Saving...'
                : entryPhase === 'mid_term'
                  ? 'Save Mid-Term (/40)'
                  : entryPhase === 'end_term'
                    ? 'Save End-of-Term (/60)'
                    : 'Save Exam Marks'}
            </button>
          </>
        }
      >
        <form id="academics-mark-form" onSubmit={handleSaveMark} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Assessment Entry Phase</label>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-slate-300 bg-slate-50 p-1">
              {(
                [
                  { id: 'mid_term', label: 'Mid-Term (/40)' },
                  { id: 'end_term', label: 'End-of-Term (/60)' },
                  { id: 'combined', label: 'Combined (/100)' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPhaseDefaults(matchedExistingMark, p.id)}
                  className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    entryPhase === p.id ? 'bg-[#0B63CE] text-white shadow-xs' : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {!editing && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
              <select
                required
                value={studentId}
                onChange={(e) => {
                  const nextSid = e.target.value;
                  setStudentId(nextSid);
                  const found =
                    marks.find(
                      (m) =>
                        String(m.student_id) === nextSid &&
                        m.term_year.trim() === termYear.trim() &&
                        m.exam_name.trim().toLowerCase() === examName.trim().toLowerCase()
                    ) ?? null;
                  applyPhaseDefaults(found, entryPhase);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="" disabled>Select student</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.admission_number} · {s.class_label})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Term / Year</label>
              <select
                value={termYear}
                onChange={(e) => setTermYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="Term 1 2027">Term 1 2027</option>
                <option value="Term 2 2027">Term 2 2027</option>
                <option value="Term 3 2027">Term 3 2027</option>
                <option value="Term 1 2026">Term 1 2026</option>
                <option value="Term 2 2026">Term 2 2026</option>
                <option value="Term 3 2026">Term 3 2026</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assessment / Exam Name</label>
              <input
                type="text"
                required
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
                placeholder="e.g. Term Assessment"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          {matchedExistingMark && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-950">
              {matchedExistingMark.mid_term_saved
                ? `Mid (/40) Saved: ${matchedExistingMark.mid_english}/${matchedExistingMark.mid_math}/${matchedExistingMark.mid_science}/${matchedExistingMark.mid_sst}`
                : 'Mid (/40): Not yet entered'}{' '}
              &middot;{' '}
              {matchedExistingMark.end_term_saved
                ? `EOT (/60) Saved: ${matchedExistingMark.end_english}/${matchedExistingMark.end_math}/${matchedExistingMark.end_science}/${matchedExistingMark.end_sst}`
                : 'EOT (/60): Waiting for End-of-Term'}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                English (/{maxScoreForPhase} · {livePreview.english_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={maxScoreForPhase}
                value={englishScore}
                onChange={(e) => setEnglishScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Maths (/{maxScoreForPhase} · {livePreview.math_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={maxScoreForPhase}
                value={mathScore}
                onChange={(e) => setMathScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Science (/{maxScoreForPhase} · {livePreview.science_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={maxScoreForPhase}
                value={scienceScore}
                onChange={(e) => setScienceScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                SST (/{maxScoreForPhase} · {livePreview.sst_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={maxScoreForPhase}
                value={sstScore}
                onChange={(e) => setSstScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <div>
              <span className="text-xs text-slate-500 mr-1.5">Combined Total:</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">{livePreview.total_marks} / 400</span>
            </div>
            <div>
              <span className="text-xs text-slate-500 mr-1.5">Aggregate:</span>
              <span className="font-mono font-bold text-blue-700 tabular-nums">{livePreview.aggregate_score}</span>
            </div>
            <div>
              <span className="text-xs text-slate-500 mr-1.5">Computed Placement:</span>
              <span className="font-semibold text-emerald-700">{livePreview.division}</span>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title={deleteTarget?.kind === 'mark' ? 'Move Exam Marks to Recycle Bin' : 'Move Subject to Recycle Bin'}
        subtitle={
          deleteTarget
            ? deleteTarget.kind === 'mark'
              ? `${deleteTarget.item.student_name} · ${deleteTarget.item.exam_name}`
              : `${deleteTarget.item.name} (${deleteTarget.item.code})`
            : undefined
        }
        maxWidthClass="max-w-md"
        onClose={() => !deleting && setDeleteTarget(null)}
        footer={
          deleteTarget ? (
            <>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Removing...' : 'Move to Recycle Bin'}
              </button>
            </>
          ) : undefined
        }
      >
        {deleteTarget && (
          <p className="text-sm text-slate-700">
            {deleteTarget.kind === 'mark' ? (
              <>
                Move <strong>{deleteTarget.item.exam_name}</strong> marks for{' '}
                <strong>{deleteTarget.item.student_name}</strong> to the Admin &amp; Director Recycle Bin? You can restore
                them anytime.
              </>
            ) : (
              <>
                Move subject <strong>{deleteTarget.item.name}</strong> to the Admin &amp; Director Recycle Bin? You can
                restore it anytime.
              </>
            )}
          </p>
        )}
      </Modal>
    </div>
  );
};
