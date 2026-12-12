import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck2, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx } from '../shared/grading.ts';
import {
  isAdminOrDirector,
  type AcademicYear,
  type AuthUser,
  type FeeCategory,
  type FeeStructureItem,
  type SchoolClass,
  type SchoolTerm,
  type Student,
  type TermRolloverRecord,
} from '../shared/types.ts';
import { Modal } from './Modal.tsx';

export type FinanceSetupTab = 'academic-year' | 'categories' | 'terms' | 'structure' | 'assign';

interface FinanceSetupViewProps {
  user: AuthUser;
  activeTab: FinanceSetupTab;
  onSelectTab: (tab: FinanceSetupTab) => void;
}

export const FinanceSetupView: React.FC<FinanceSetupViewProps> = ({
  user,
  activeTab,
  onSelectTab,
}) => {
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [terms, setTerms] = useState<SchoolTerm[]>([]);
  const [categories, setCategories] = useState<FeeCategory[]>([]);
  const [structures, setStructures] = useState<FeeStructureItem[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [rollovers, setRollovers] = useState<TermRolloverRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Academic Year form
  const [yearName, setYearName] = useState('2027');
  const [yearStatus, setYearStatus] = useState<'Active' | 'Inactive'>('Active');

  // Terms form
  const [termName, setTermName] = useState('Term 2');
  const [termYear, setTermYear] = useState('2027');
  const [startDate, setStartDate] = useState('2027-05-24');
  const [endDate, setEndDate] = useState('2027-08-22');
  const [termStatus, setTermStatus] = useState<'Active' | 'Inactive'>('Inactive');

  // Term Rollover form
  const [rolloverTermId, setRolloverTermId] = useState('');
  const [rolloverTermLabel, setRolloverTermLabel] = useState('Term 2 2027');
  const [clearCustomFee, setClearCustomFee] = useState(false);
  const [rollingOver, setRollingOver] = useState(false);

  // Fee Category form
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catAmount, setCatAmount] = useState('50000');

  // Fee Structure form
  const [fsClassId, setFsClassId] = useState('');
  const [fsCategoryId, setFsCategoryId] = useState('');
  const [fsTermYear, setFsTermYear] = useState('Term 1 2027');
  const [fsAmount, setFsAmount] = useState('150000');

  // Assign Fees form
  const [assignClassId, setAssignClassId] = useState('');
  const [assignAmount, setAssignAmount] = useState('150000');
  const [assignBoardingAmount, setAssignBoardingAmount] = useState('400000');
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [rolloverConfirmLabel, setRolloverConfirmLabel] = useState<string | null>(null);
  const [deletePrompt, setDeletePrompt] = useState<{ title: string; subtitle: string; endpoint: string } | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);

  const isAdmin = isAdminOrDirector(user);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [yRes, tRes, cRes, fsRes, clsRes, stuRes, rollRes] = await Promise.all([
        apiFetch<{ academicYears: AcademicYear[] }>('/api/finance/academic-years'),
        apiFetch<{ terms: SchoolTerm[] }>('/api/finance/terms'),
        apiFetch<{ categories: FeeCategory[] }>('/api/finance/fee-categories'),
        apiFetch<{ structures: FeeStructureItem[] }>('/api/finance/fee-structures'),
        apiFetch<{ classes: SchoolClass[] }>('/api/classes'),
        apiFetch<{ students: Student[] }>('/api/students?status=Active'),
        apiFetch<{ rollovers: TermRolloverRecord[] }>('/api/finance/term-rollovers'),
      ]);
      setYears(yRes.academicYears);
      setTerms(tRes.terms);
      setCategories(cRes.categories);
      setStructures(fsRes.structures);
      setClasses(clsRes.classes);
      setStudents(stuRes.students);
      setRollovers(rollRes.rollovers);

      if (!fsClassId && clsRes.classes[0]) setFsClassId(String(clsRes.classes[0].id));
      if (!fsCategoryId && cRes.categories[0]) setFsCategoryId(String(cRes.categories[0].id));
      if (!assignClassId && clsRes.classes[0]) {
        setAssignClassId(String(clsRes.classes[0].id));
        setAssignAmount(String(clsRes.classes[0].termly_tuition_fee));
        setAssignBoardingAmount(String(clsRes.classes[0].boarding_tuition_fee));
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load finance configuration.');
    } finally {
      setLoading(false);
    }
  }, [fsClassId, fsCategoryId, assignClassId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAddYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      await apiFetch('/api/finance/academic-years', {
        method: 'POST',
        body: JSON.stringify({ year_name: yearName, status: yearStatus }),
      });
      setSuccessMsg(`Academic year ${yearName} saved.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save academic year.');
    }
  };

  const toggleYearActive = async (y: AcademicYear) => {
    try {
      await apiFetch(`/api/finance/academic-years/${y.id}`, {
        method: 'PUT',
        body: JSON.stringify({ year_name: y.year_name, status: 'Active' }),
      });
      setSuccessMsg(`${y.year_name} is now the active academic year.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update year.');
    }
  };

  const handleAddTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      await apiFetch('/api/finance/terms', {
        method: 'POST',
        body: JSON.stringify({
          term_name: termName,
          academic_year: termYear,
          start_date: startDate,
          end_date: endDate,
          status: termStatus,
        }),
      });
      setSuccessMsg(`${termName} ${termYear} saved.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save term.');
    }
  };

  const activateTerm = async (t: SchoolTerm) => {
    try {
      await apiFetch(`/api/finance/terms/${t.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...t, status: 'Active' }),
      });
      setSuccessMsg(`${t.term_name} ${t.academic_year} set as active term.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to activate term.');
    }
  };

  const handleAdvanceTerm = (e: React.FormEvent) => {
    e.preventDefault();
    const targetTerm = terms.find((t) => String(t.id) === rolloverTermId);
    const label = targetTerm ? `${targetTerm.term_name} ${targetTerm.academic_year}` : rolloverTermLabel.trim();
    if (!label) {
      setError('Select or enter a target term label before advancing balances.');
      return;
    }
    setRolloverConfirmLabel(label);
  };

  const executeAdvanceTerm = async () => {
    if (!rolloverConfirmLabel) return;
    const label = rolloverConfirmLabel;
    setRolloverConfirmLabel(null);
    setError(null);
    setSuccessMsg(null);
    setRollingOver(true);
    try {
      const res = await apiFetch<{
        students_rolled: number;
        total_carried_arrears: number;
        new_expected_total: number;
      }>('/api/finance/advance-term', {
        method: 'POST',
        body: JSON.stringify({
          target_term_id: rolloverTermId ? Number(rolloverTermId) : undefined,
          term_label: label,
          clear_custom_fee: clearCustomFee,
        }),
      });
      setSuccessMsg(
        `Advanced ${res.students_rolled} student(s) into ${label}. Arrears carried: ${formatUgx(res.total_carried_arrears)}. New expected total: ${formatUgx(res.new_expected_total)}.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to advance term.');
    } finally {
      setRollingOver(false);
    }
  };

  const handleConfirmDeleteSetupItem = async () => {
    if (!deletePrompt) return;
    setDeletingItem(true);
    setError(null);
    try {
      await apiFetch(deletePrompt.endpoint, { method: 'DELETE' });
      setDeletePrompt(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete item.');
      setDeletePrompt(null);
    } finally {
      setDeletingItem(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      await apiFetch('/api/finance/fee-categories', {
        method: 'POST',
        body: JSON.stringify({
          name: catName,
          description: catDesc,
          default_amount: Number(catAmount),
          status: 'Active',
        }),
      });
      setCatName('');
      setCatDesc('');
      setSuccessMsg('Fee category added.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add fee category.');
    }
  };

  const handleSaveStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      await apiFetch('/api/finance/fee-structures', {
        method: 'POST',
        body: JSON.stringify({
          class_id: Number(fsClassId),
          fee_category_id: Number(fsCategoryId),
          term_year: fsTermYear,
          amount: Number(fsAmount),
        }),
      });
      setSuccessMsg('Fee structure saved and class tuition balances synchronized.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save fee structure.');
    }
  };

  const handleAssignFees = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<{ updated_count: number }>('/api/finance/assign-fees', {
        method: 'POST',
        body: JSON.stringify({
          class_id: Number(assignClassId),
          termly_tuition_fee: Number(assignAmount),
          boarding_tuition_fee: Number(assignBoardingAmount),
          student_ids: selectedStudentIds,
        }),
      });
      setSuccessMsg(`Fees assigned and balances recalculated for ${res.updated_count} student(s).`);
      setSelectedStudentIds([]);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign fees.');
    }
  };

  const assignClassStudents = students.filter((s) => String(s.class_id) === assignClassId);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">Finance Setup &amp; Fees (2027)</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Academic years, terms, next-term balance rollovers, Day &amp; Boarding fee structures, and class fee assignment
          </p>
        </div>
      </div>

      {/* Sub-navigation bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-2 flex flex-wrap gap-1.5">
        {(
          [
            ['academic-year', 'Academic Year'],
            ['categories', 'Fee Categories'],
            ['terms', 'Terms & Rollover'],
            ['structure', 'Fee Structure'],
            ['assign', 'Assign Fees'],
          ] as Array<[FinanceSetupTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onSelectTab(id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              activeTab === id ? 'bg-[#0B63CE] text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading finance setup...
        </div>
      ) : activeTab === 'academic-year' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleAddYear} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 self-start">
            <h3 className="font-display text-base font-bold text-slate-900">Add Academic Year</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Academic Year</label>
              <input
                type="text"
                required
                value={yearName}
                onChange={(e) => setYearName(e.target.value)}
                placeholder="e.g. 2027"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={yearStatus}
                onChange={(e) => setYearStatus(e.target.value as 'Active' | 'Inactive')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Save Academic Year</span>
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-blue-600 text-white text-xs font-semibold uppercase">
                  <th className="py-3 px-4">Academic Year</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {years.map((y) => (
                  <tr key={y.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">{y.year_name}</td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span className={y.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'}>{y.status}</span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {y.status !== 'Active' && (
                        <button
                          type="button"
                          onClick={() => void toggleYearActive(y)}
                          className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          Set Active
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeletePrompt({
                              title: 'Move Academic Year to Recycle Bin?',
                              subtitle: y.year_name,
                              endpoint: `/api/finance/academic-years/${y.id}`,
                            })
                          }
                          className="p-1.5 rounded text-slate-500 hover:text-red-700 cursor-pointer"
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
      ) : activeTab === 'categories' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleAddCategory} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 self-start">
            <h3 className="font-display text-base font-bold text-slate-900">Add Fee Category</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category Name</label>
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g. Library & ICT Fee"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Default Amount (UGX)</label>
              <input
                type="number"
                required
                min={0}
                step={1000}
                value={catAmount}
                onChange={(e) => setCatAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Optional description"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Fee Category</span>
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-blue-600 text-white text-xs font-semibold uppercase">
                  <th className="py-3 px-4">Category Name</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Default Amount</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {categories.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">{c.name}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{c.description || '—'}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-emerald-700">
                      {formatUgx(c.default_amount)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isAdmin && c.name !== 'Tuition Fees' && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeletePrompt({
                              title: 'Move Fee Category to Recycle Bin?',
                              subtitle: c.name,
                              endpoint: `/api/finance/fee-categories/${c.id}`,
                            })
                          }
                          className="p-1.5 rounded text-slate-500 hover:text-red-700 cursor-pointer"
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
      ) : activeTab === 'terms' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="space-y-5">
              <form onSubmit={handleAddTerm} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <h3 className="font-display text-base font-bold text-slate-900">Configure Term</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Term Name</label>
                    <input
                      type="text"
                      required
                      value={termName}
                      onChange={(e) => setTermName(e.target.value)}
                      placeholder="Term 2"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Year</label>
                    <input
                      type="text"
                      required
                      value={termYear}
                      onChange={(e) => setTermYear(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
                    <input
                      type="date"
                      required
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={termStatus}
                    onChange={(e) => setTermStatus(e.target.value as 'Active' | 'Inactive')}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Save Term</span>
                </button>
              </form>

              {/* Advance All Students to Next Term */}
              <form onSubmit={handleAdvanceTerm} className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-3.5">
                <div className="flex items-center gap-2">
                  <CalendarCheck2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  <h3 className="font-display text-base font-bold text-slate-900">Advance All Students to Next Term</h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Carries forward each learner&apos;s unpaid fee balance into brought-forward arrears and adds the new term&apos;s tuition automatically.
                </p>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Target Term (Optional)</label>
                  <select
                    value={rolloverTermId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setRolloverTermId(id);
                      const found = terms.find((t) => String(t.id) === id);
                      if (found) setRolloverTermLabel(`${found.term_name} ${found.academic_year}`);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="">Use Custom Term Label Below</option>
                    {terms.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.term_name} {t.academic_year} ({t.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Term Label for Rollover Ledger</label>
                  <input
                    type="text"
                    required={!rolloverTermId}
                    value={rolloverTermLabel}
                    onChange={(e) => setRolloverTermLabel(e.target.value)}
                    placeholder="e.g. Term 2 2027"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearCustomFee}
                    onChange={(e) => setClearCustomFee(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-600"
                  />
                  <span>Reset Director-negotiated custom fees back to standard class rates for the new term</span>
                </label>
                <button
                  type="submit"
                  disabled={rollingOver}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  <CalendarCheck2 className="w-4 h-4" />
                  <span>{rollingOver ? 'Advancing Balances...' : 'Advance to Next Term & Carry Arrears'}</span>
                </button>
              </form>
            </div>

            <div className="lg:col-span-2 space-y-5">
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-blue-600 text-white text-xs font-semibold uppercase">
                      <th className="py-3 px-4">Term</th>
                      <th className="py-3 px-4">Dates</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {terms.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {t.term_name} {t.academic_year}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600">
                          {t.start_date} to {t.end_date}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">
                          <span className={t.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'}>{t.status}</span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          {t.status !== 'Active' && (
                            <button
                              type="button"
                              onClick={() => void activateTerm(t)}
                              className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              Set Active
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeletePrompt({
                                  title: 'Move School Term to Recycle Bin?',
                                  subtitle: `${t.term_name} ${t.academic_year}`,
                                  endpoint: `/api/finance/terms/${t.id}`,
                                })
                              }
                              className="p-1.5 rounded text-slate-500 hover:text-red-700 cursor-pointer"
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

              {/* Term Rollover Audit History */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                  <h4 className="font-display text-sm font-bold text-slate-900">Next-Term Rollover History</h4>
                </div>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4">Target Term</th>
                      <th className="py-2.5 px-4 text-right">Learners</th>
                      <th className="py-2.5 px-4 text-right">Arrears Carried</th>
                      <th className="py-2.5 px-4 text-right">New Expected Fees</th>
                      <th className="py-2.5 px-4">Executed By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {rollovers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-xs text-slate-500">
                          No next-term fee rollovers executed yet.
                        </td>
                      </tr>
                    ) : (
                      rollovers.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-semibold text-slate-900">{r.term_year}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.rolled_students}</td>
                          <td className="py-2.5 px-4 text-right font-mono text-amber-700 tabular-nums">
                            {formatUgx(r.total_arrears_carried)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                            {formatUgx(r.total_new_fees_demanded)}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-600">
                            {r.executed_by}
                            <span className="block font-mono text-[10px] text-slate-400">{r.created_at}</span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === 'structure' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleSaveStructure} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 self-start">
            <h3 className="font-display text-base font-bold text-slate-900">Set Class Fee Structure</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class / Stream</label>
              <select
                value={fsClassId}
                onChange={(e) => setFsClassId(e.target.value)}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Fee Category</label>
              <select
                value={fsCategoryId}
                onChange={(e) => setFsCategoryId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Term / Year</label>
              <input
                type="text"
                required
                value={fsTermYear}
                onChange={(e) => setFsTermYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount (UGX)</label>
              <input
                type="number"
                required
                min={0}
                step={5000}
                value={fsAmount}
                onChange={(e) => setFsAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Save Fee Structure</span>
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-blue-600 text-white text-xs font-semibold uppercase">
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4">Fee Category</th>
                  <th className="py-3 px-4">Term</th>
                  <th className="py-3 px-4 text-right">Amount (UGX)</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {structures.map((fs) => (
                  <tr key={fs.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">{fs.class_label}</td>
                    <td className="py-3 px-4 text-slate-700">{fs.category_name}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{fs.term_year}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-emerald-700">
                      {formatUgx(fs.amount)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeletePrompt({
                              title: 'Move Fee Structure to Recycle Bin?',
                              subtitle: `${fs.class_label} · ${fs.category_name} (${fs.term_year})`,
                              endpoint: `/api/finance/fee-structures/${fs.id}`,
                            })
                          }
                          className="p-1.5 rounded text-slate-500 hover:text-red-700 cursor-pointer"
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
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleAssignFees} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 self-start">
            <h3 className="font-display text-base font-bold text-slate-900">Assign Class Fees (Day &amp; Boarding)</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Select Class</label>
              <select
                value={assignClassId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setAssignClassId(cid);
                  setSelectedStudentIds([]);
                  const matched = classes.find((c) => String(c.id) === cid);
                  if (matched) {
                    setAssignAmount(String(matched.termly_tuition_fee));
                    setAssignBoardingAmount(String(matched.boarding_tuition_fee));
                  }
                }}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Day Tuition Fee (UGX)</label>
              <input
                type="number"
                required
                min={0}
                step={5000}
                value={assignAmount}
                onChange={(e) => setAssignAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Boarding Tuition Fee (UGX)</label>
              <input
                type="number"
                required
                min={0}
                step={5000}
                value={assignBoardingAmount}
                onChange={(e) => setAssignBoardingAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-700 focus:outline-none"
              />
            </div>
            <p className="text-xs text-slate-500">
              {selectedStudentIds.length > 0
                ? `Applying to ${selectedStudentIds.length} selected student(s).`
                : `Applying to all ${assignClassStudents.length} active student(s) in this class.`}
            </p>
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              Assign Fees &amp; Update Balances
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Students in Selected Class ({assignClassStudents.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setSelectedStudentIds(
                    selectedStudentIds.length === assignClassStudents.length
                      ? []
                      : assignClassStudents.map((s) => s.id)
                  )
                }
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                {selectedStudentIds.length === assignClassStudents.length ? 'Clear Selection' : 'Select All'}
              </button>
            </div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4 w-10">Pick</th>
                  <th className="py-2.5 px-4">Admission No.</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4 text-right">Paid</th>
                  <th className="py-2.5 px-4 text-right">Current Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {assignClassStudents.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <input
                        type="checkbox"
                        checked={selectedStudentIds.includes(st.id)}
                        onChange={(e) => {
                          setSelectedStudentIds((prev) =>
                            e.target.checked ? [...prev, st.id] : prev.filter((id) => id !== st.id)
                          );
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700"
                      />
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-blue-700">{st.admission_number}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {st.full_name}
                      <span className="block text-[11px] font-normal text-slate-500">
                        {st.section_type || 'Day'}
                        {st.custom_fee !== null && st.custom_fee !== undefined ? ' · Negotiated Fee' : ''}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-emerald-700 tabular-nums">
                      {formatUgx(st.total_paid)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-amber-700 tabular-nums">
                      {formatUgx(st.fee_balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Advance Term Confirmation Modal */}
      <Modal
        open={Boolean(rolloverConfirmLabel)}
        title="Confirm Next-Term Balance Rollover"
        subtitle={rolloverConfirmLabel ? `Target Term: ${rolloverConfirmLabel}` : undefined}
        onClose={() => setRolloverConfirmLabel(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setRolloverConfirmLabel(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void executeAdvanceTerm()}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              Advance {students.length} Learners
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700 leading-relaxed">
          Advance all <strong>{students.length}</strong> active learners into{' '}
          <strong>{rolloverConfirmLabel}</strong>? Unpaid balances will carry forward into arrears and new termly
          tuition will be added automatically.
        </p>
      </Modal>

      {/* Delete Setup Item Modal */}
      <Modal
        open={Boolean(deletePrompt)}
        title={deletePrompt?.title ?? 'Move Item to Recycle Bin?'}
        subtitle={deletePrompt?.subtitle}
        onClose={() => setDeletePrompt(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeletePrompt(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deletingItem}
              onClick={() => void handleConfirmDeleteSetupItem()}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
            >
              {deletingItem ? 'Archiving...' : 'Move to Recycle Bin'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700 leading-relaxed">
          This configuration item will be archived in the <strong>Recycle Bin</strong> where only the Admin or Director
          can restore or permanently remove it.
        </p>
      </Modal>
    </div>
  );
};
