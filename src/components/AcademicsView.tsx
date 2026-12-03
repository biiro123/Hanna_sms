import React, { useCallback, useEffect, useState } from 'react';
import { Download, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { calculatePleResults } from '../shared/grading.ts';
import type { AcademicMark, SchoolClass, Student } from '../shared/types.ts';
import { Modal } from './Modal.tsx';
import { SchoolCrest } from './SchoolCrest.tsx';

interface AcademicsViewProps {
  openCreateOnMount?: boolean;
  onConsumeQuickAction?: () => void;
}

export const AcademicsView: React.FC<AcademicsViewProps> = ({
  openCreateOnMount = false,
  onConsumeQuickAction,
}) => {
  const [marks, setMarks] = useState<AcademicMark[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'p7_marklist' | 'all_exams'>('p7_marklist');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AcademicMark | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [studentId, setStudentId] = useState('');
  const [termYear, setTermYear] = useState('Term 2 2026');
  const [examName, setExamName] = useState('PLE Mock 1');
  const [englishScore, setEnglishScore] = useState('80');
  const [mathScore, setMathScore] = useState('82');
  const [scienceScore, setScienceScore] = useState('84');
  const [sstScore, setSstScore] = useState('79');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (viewMode === 'p7_marklist') {
        params.set('p7_only', 'true');
      } else if (classFilter) {
        params.set('class_id', classFilter);
      }

      const [marksRes, studRes, clsRes] = await Promise.all([
        apiFetch<{ marks: AcademicMark[] }>(`/api/academics?${params.toString()}`),
        apiFetch<{ students: Student[] }>('/api/students?status=Active'),
        apiFetch<{ classes: SchoolClass[] }>('/api/classes'),
      ]);
      setMarks(marksRes.marks);
      setStudents(studRes.students);
      setClasses(clsRes.classes);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load academic records.');
    } finally {
      setLoading(false);
    }
  }, [search, viewMode, classFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = useCallback(() => {
    setEditing(null);
    const p7Student = students.find((s) => s.class_label.startsWith('P7')) ?? students[0];
    setStudentId(p7Student ? String(p7Student.id) : '');
    setTermYear('Term 2 2026');
    setExamName(p7Student?.class_label.startsWith('P7') ? 'PLE Mock 1' : 'Mid-Term Exam');
    setEnglishScore('82');
    setMathScore('85');
    setScienceScore('80');
    setSstScore('78');
    setFormError(null);
    setModalOpen(true);
  }, [students]);

  useEffect(() => {
    if (openCreateOnMount && students.length > 0) {
      openCreate();
      onConsumeQuickAction?.();
    }
  }, [openCreateOnMount, students.length, openCreate, onConsumeQuickAction]);

  const openEdit = (m: AcademicMark) => {
    setEditing(m);
    setStudentId(String(m.student_id));
    setTermYear(m.term_year);
    setExamName(m.exam_name);
    setEnglishScore(String(m.english_score));
    setMathScore(String(m.math_score));
    setScienceScore(String(m.science_score));
    setSstScore(String(m.sst_score));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const payload = {
        student_id: Number(studentId),
        term_year: termYear,
        exam_name: examName,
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
      } else {
        await apiFetch('/api/academics', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save marks.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (m: AcademicMark) => {
    if (!window.confirm(`Remove ${m.exam_name} marks for ${m.student_name}?`)) return;
    try {
      await apiFetch(`/api/academics/${m.id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete marks.');
    }
  };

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
    const rows = marks.map((m, idx) => [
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
    link.download = viewMode === 'p7_marklist' ? 'hanna_sms_p7_marklist.csv' : 'hanna_sms_exam_marks.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const livePreview = calculatePleResults(
    Number(englishScore) || 0,
    Number(mathScore) || 0,
    Number(scienceScore) || 0,
    Number(sstScore) || 0
  );

  const divCounts = {
    div1: marks.filter((m) => m.division === 'Division 1').length,
    div2: marks.filter((m) => m.division === 'Division 2').length,
    div3: marks.filter((m) => m.division === 'Division 3').length,
    div4u: marks.filter((m) => m.division === 'Division 4' || m.division === 'Division U').length,
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Academics & P7 UNEB Mark Lists
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Automated 9-point PLE grading (D1 – F9), Aggregates (4 – 36), and Division placement
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Mark List</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Enter Exam Marks</span>
          </button>
        </div>
      </div>

      {/* Mode Switch & Filters */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 self-start">
          <button
            type="button"
            onClick={() => setViewMode('p7_marklist')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'p7_marklist' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            P7 UNEB Mark List
          </button>
          <button
            type="button"
            onClick={() => setViewMode('all_exams')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'all_exams' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Class Exams
          </button>
        </div>

        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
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
          {viewMode === 'all_exams' && (
            <select
              aria-label="Filter by class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_label}
                </option>
              ))}
            </select>
          )}
        </div>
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

      {error && (
        <div className="no-print rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {/* Printable Official Broadsheet Container */}
      <div className="print-container rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="hidden print-only px-6 py-4 border-b border-slate-300 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <SchoolCrest className="w-12 h-12" />
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900">HANNA PRIMARY SCHOOL — KAMPALA</h1>
              <p className="text-xs text-slate-600">
                {viewMode === 'p7_marklist'
                  ? 'PRIMARY SEVEN (P7) UNEB PLE MOCK MARK LIST · TERM 2, 2026'
                  : 'ACADEMIC EXAMINATION BROADSHEET · TERM 2, 2026'}
              </p>
            </div>
          </div>
          <p className="font-mono text-xs text-slate-600">Candidates: {marks.length}</p>
        </div>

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
              ) : marks.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-sm text-slate-500">
                    No exam marks recorded for this filter.
                  </td>
                </tr>
              ) : (
                marks.map((m, index) => (
                  <tr key={m.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-3 font-mono text-xs font-bold text-slate-700 tabular-nums">
                      #{index + 1}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{m.student_name}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {m.admission_number} · {m.exam_name}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">{m.class_label}</td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{m.english_score}</span>{' '}
                      <span className="text-slate-500">({m.english_grade})</span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{m.math_score}</span>{' '}
                      <span className="text-slate-500">({m.math_grade})</span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{m.science_score}</span>{' '}
                      <span className="text-slate-500">({m.science_grade})</span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{m.sst_score}</span>{' '}
                      <span className="text-slate-500">({m.sst_grade})</span>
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
                          title="Edit Marks"
                          className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(m)}
                          title="Delete Marks"
                          className="p-2 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Grading Key Reference */}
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

      {/* Exam Mark Entry Modal */}
      <Modal
        open={modalOpen}
        title={editing ? `Update Marks — ${editing.student_name}` : 'Enter Student Exam Marks'}
        subtitle="Scores automatically compute UNEB 9-point grades, Aggregate, and Division."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
          )}

          {!editing && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
              <select
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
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
                placeholder="e.g. PLE Mock 1"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                English ({livePreview.english_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={100}
                value={englishScore}
                onChange={(e) => setEnglishScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Maths ({livePreview.math_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={100}
                value={mathScore}
                onChange={(e) => setMathScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Science ({livePreview.science_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={100}
                value={scienceScore}
                onChange={(e) => setScienceScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                SST ({livePreview.sst_grade})
              </label>
              <input
                type="number"
                required
                min={0}
                max={100}
                value={sstScore}
                onChange={(e) => setSstScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <div>
              <span className="text-xs text-slate-500 mr-1.5">Total:</span>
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

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Exam Marks'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
