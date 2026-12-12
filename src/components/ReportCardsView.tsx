import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Download,
  Plus,
  Printer,
  Save,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { apiFetch, apiFetchBlob } from '../lib/api.ts';
import {
  calculatePleResults,
  defaultTeacherRemark,
  isUpperPrimaryEligible,
  scoreToPleGrade,
} from '../shared/grading.ts';
import { downloadReportCardPdf, type EmbeddedJpegPhoto } from '../shared/reportCardPdf.ts';
import {
  hasPermission,
  type AuthUser,
  type ReportCardSubjectRow,
  type SchoolClass,
  type Student,
  type StudentReportCardResponse,
} from '../shared/types.ts';
import { SchoolCrest } from './SchoolCrest.tsx';

interface ReportCardsViewProps {
  user: AuthUser;
}

const TERM_OPTIONS = [
  'Term 1 2027',
  'Term 2 2027',
  'Term 3 2027',
  'Term 1 2026',
  'Term 2 2026',
  'Term 3 2026',
];

async function blobToEmbeddedJpeg(blob: Blob): Promise<EmbeddedJpegPhoto | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const targetW = 140;
        const targetH = 165;
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);

        // Cover-crop centered
        const scale = Math.max(targetW / img.width, targetH / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const dx = (targetW - drawW) / 2;
        const dy = (targetH - drawH) / 2;
        ctx.drawImage(img, dx, dy, drawW, drawH);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        const base64 = dataUrl.split(',')[1] || '';
        const bin = atob(base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) {
          bytes[i] = bin.charCodeAt(i);
        }
        URL.revokeObjectURL(objectUrl);
        resolve({ bytes, width: targetW, height: targetH });
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

export const ReportCardsView: React.FC<ReportCardsViewProps> = ({ user }) => {
  const canEdit = hasPermission(user, 'report_cards');

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState<number>(0);
  const [termYear, setTermYear] = useState<string>('Term 1 2027');

  const [reportData, setReportData] = useState<StudentReportCardResponse | null>(null);
  const [subjects, setSubjects] = useState<ReportCardSubjectRow[]>([]);
  const [classTeacherComment, setClassTeacherComment] = useState('');
  const [classTeacherName, setClassTeacherName] = useState('');
  const [headteacherComment, setHeadteacherComment] = useState('');
  const [headteacherName, setHeadteacherName] = useState('');
  const [nextTermBegins, setNextTermBegins] = useState('2027-05-24');
  const [classPosition, setClassPosition] = useState('');
  const [conduct, setConduct] = useState('Very Good');

  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const loadRoster = async () => {
      try {
        const [clsRes, stuRes] = await Promise.all([
          apiFetch<{ classes: SchoolClass[] }>('/api/classes'),
          apiFetch<{ students: Student[] }>('/api/students'),
        ]);
        setClasses(clsRes.classes);
        setStudents(stuRes.students);
        if (stuRes.students.length > 0) {
          setSelectedStudentId(stuRes.students[0].id);
        }
      } catch {
        setMessage({ type: 'error', text: 'Failed to load student roster.' });
      }
    };
    void loadRoster();
  }, []);

  const filteredStudents = useMemo(() => {
    if (selectedClassFilter === 'ALL') return students;
    return students.filter((s) => String(s.class_id) === selectedClassFilter);
  }, [students, selectedClassFilter]);

  useEffect(() => {
    if (filteredStudents.length > 0 && !filteredStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(filteredStudents[0].id);
    }
  }, [filteredStudents, selectedStudentId]);

  const loadReportCard = useCallback(async (studentId: number, term: string) => {
    if (!studentId) return;
    setLoading(true);
    setMessage(null);
    try {
      const res = await apiFetch<StudentReportCardResponse>(
        `/api/academics/report-card?student_id=${studentId}&term_year=${encodeURIComponent(term)}`
      );
      setReportData(res);
      setSubjects(res.subjects);
      setClassTeacherComment(res.report_card.class_teacher_comment);
      setClassTeacherName(res.report_card.class_teacher_name);
      setHeadteacherComment(res.report_card.headteacher_comment);
      setHeadteacherName(res.report_card.headteacher_name);
      setNextTermBegins(res.report_card.next_term_begins);
      setClassPosition(res.report_card.class_position);
      setConduct(res.report_card.conduct);
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load report card.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedStudentId > 0) {
      void loadReportCard(selectedStudentId, termYear);
    }
  }, [selectedStudentId, termYear, loadReportCard]);

  // Load authenticated student passport photo from student info
  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    const fetchPhoto = async () => {
      setPhotoBlob(null);
      setPhotoUrl(null);
      const path = reportData?.student.passport_photo;
      if (!path) return;
      try {
        const blob = await apiFetchBlob(path);
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setPhotoBlob(blob);
        setPhotoUrl(createdUrl);
      } catch {
        if (active) {
          setPhotoBlob(null);
          setPhotoUrl(null);
        }
      }
    };

    void fetchPhoto();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [reportData?.student.passport_photo]);

  const eligiblePle = reportData ? isUpperPrimaryEligible(reportData.student.class_label) : false;

  // Live computed totals, grades (P6/P7 only), aggregate & division
  const liveSummary = useMemo(() => {
    const totalMarks = subjects.reduce((sum, s) => sum + s.total_score, 0);
    const maxMarks = subjects.length * 100;
    const averageScore = subjects.length > 0 ? Math.round((totalMarks / subjects.length) * 10) / 10 : 0;

    if (!eligiblePle) {
      return {
        total_marks: totalMarks,
        max_marks: maxMarks,
        average_score: averageScore,
        aggregate_score: null as number | null,
        division: null as string | null,
      };
    }

    const findCore = (code: string, re: RegExp) =>
      subjects.find((s) => s.subject_code.toUpperCase() === code || re.test(s.subject_name))?.total_score ?? 0;

    const ple = calculatePleResults(
      findCore('ENG', /english/i),
      findCore('MTC', /math/i),
      findCore('SCI', /science/i),
      findCore('SST', /social/i)
    );

    return {
      total_marks: totalMarks,
      max_marks: maxMarks,
      average_score: averageScore,
      aggregate_score: ple.aggregate_score,
      division: ple.division,
    };
  }, [subjects, eligiblePle]);

  const updateSubjectField = (
    index: number,
    field: keyof ReportCardSubjectRow,
    value: string | number
  ) => {
    setSubjects((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const next = { ...row };
        if (field === 'mid_term_score') {
          const mid = Math.max(0, Math.min(40, Math.round(Number(value) || 0)));
          next.mid_term_score = mid;
          next.total_score = Math.max(0, Math.min(100, mid + next.end_term_score));
          next.grade = eligiblePle ? scoreToPleGrade(next.total_score).code : '';
          next.teacher_remark = defaultTeacherRemark(next.total_score);
        } else if (field === 'end_term_score') {
          const eot = Math.max(0, Math.min(60, Math.round(Number(value) || 0)));
          next.end_term_score = eot;
          next.total_score = Math.max(0, Math.min(100, next.mid_term_score + eot));
          next.grade = eligiblePle ? scoreToPleGrade(next.total_score).code : '';
          next.teacher_remark = defaultTeacherRemark(next.total_score);
        } else if (field === 'subject_name') {
          next.subject_name = String(value);
        } else if (field === 'subject_code') {
          next.subject_code = String(value).toUpperCase().slice(0, 8);
        } else if (field === 'teacher_remark') {
          next.teacher_remark = String(value);
        } else if (field === 'teacher_initials') {
          next.teacher_initials = String(value).slice(0, 8);
        }
        return next;
      })
    );
  };

  const addSubjectRow = () => {
    setSubjects((prev) => [
      ...prev,
      {
        subject_code: 'SUB',
        subject_name: 'New Subject',
        is_ple_core: 0,
        mid_term_score: 0,
        end_term_score: 0,
        total_score: 0,
        grade: eligiblePle ? 'F9' : '',
        teacher_remark: 'Needs effort',
        teacher_initials: '',
        sort_order: prev.length + 1,
      },
    ]);
  };

  const removeSubjectRow = (index: number) => {
    setSubjects((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSave = async () => {
    if (!reportData || !canEdit) return;
    setSaving(true);
    setMessage(null);
    try {
      const saved = await apiFetch<StudentReportCardResponse>('/api/academics/report-card', {
        method: 'PUT',
        body: JSON.stringify({
          student_id: reportData.student.id,
          term_year: termYear,
          class_teacher_comment: classTeacherComment,
          class_teacher_name: classTeacherName,
          headteacher_comment: headteacherComment,
          headteacher_name: headteacherName,
          next_term_begins: nextTermBegins,
          class_position: classPosition,
          conduct,
          subjects,
        }),
      });
      setReportData(saved);
      setSubjects(saved.subjects);
      setMessage({ type: 'success', text: 'Report card saved successfully.' });
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save report card.',
      });
    } finally {
      setSaving(false);
    }
  };

  const buildCurrentPayload = (): StudentReportCardResponse | null => {
    if (!reportData) return null;
    return {
      ...reportData,
      eligible_for_ple_grading: eligiblePle,
      subjects: subjects.map((s) => ({
        ...s,
        grade: eligiblePle ? scoreToPleGrade(s.total_score).code : '',
      })),
      report_card: {
        ...reportData.report_card,
        term_year: termYear,
        class_teacher_comment: classTeacherComment,
        class_teacher_name: classTeacherName,
        headteacher_comment: headteacherComment,
        headteacher_name: headteacherName,
        next_term_begins: nextTermBegins,
        class_position: classPosition,
        conduct,
      },
      summary: liveSummary,
    };
  };

  const handleExportPdf = async () => {
    const payload = buildCurrentPayload();
    if (!payload) return;
    setExporting(true);
    try {
      const embeddedPhoto = photoBlob ? await blobToEmbeddedJpeg(photoBlob) : null;
      await downloadReportCardPdf(payload, embeddedPhoto);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="no-print bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
              <Award className="w-5 h-5 text-[#16803C]" />
              End-of-Term Student Report Cards (Mid 40% + EOT 60%)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Fetches pupil details & passport photo automatically. Grading, Aggregates & Divisions apply strictly to P6 & P7.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || loading || !reportData}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B63CE] hover:bg-[#0952AD] disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Saving...' : 'Save Report Card'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              disabled={loading || !reportData}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16803C] hover:bg-[#126630] disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Report</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exporting || loading || !reportData}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#EF4444] hover:bg-[#DC2626] disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{exporting ? 'Exporting PDF...' : 'Export PDF'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Filter by Class
            </label>
            <select
              value={selectedClassFilter}
              onChange={(e) => setSelectedClassFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#0B63CE] focus:outline-none"
            >
              <option value="ALL">All Classes ({students.length} Students)</option>
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.full_label} ({c.student_count})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Select Student
            </label>
            <select
              value={selectedStudentId || ''}
              onChange={(e) => setSelectedStudentId(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#0B63CE] focus:outline-none"
            >
              {filteredStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.admission_number} — {s.full_name} ({s.class_label})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Academic Term & Year
            </label>
            <select
              value={termYear}
              onChange={(e) => setTermYear(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#0B63CE] focus:outline-none"
            >
              {TERM_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        {message && (
          <div
            className={`rounded-lg px-3.5 py-2.5 text-xs font-semibold ${
              message.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            {message.text}
          </div>
        )}

        {reportData && (() => {
          const hasMid = subjects.some((s) => (s.mid_term_score ?? 0) > 0);
          const hasEnd = subjects.some((s) => (s.end_term_score ?? 0) > 0);
          if (hasMid && !hasEnd) {
            return (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                Mid-Term marks (/40) are saved safely for <strong>{reportData.student.full_name}</strong>. Waiting for End-of-Term marks (/60) before printing the final Report Card.
              </div>
            );
          }
          if (hasMid && hasEnd) {
            return (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
                Mid-Term (/40) and End-of-Term (/60) marks are combined and ready for Report Card printing &amp; PDF export.
              </div>
            );
          }
          return null;
        })()}
      </div>

      {/* Official Report Card Sheet */}
      {loading || !reportData ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Loading student report card...
        </div>
      ) : (
        <div className="print-container bg-white rounded-xl border-2 border-slate-300 shadow-sm overflow-hidden max-w-5xl mx-auto">
          {/* Top Green/Blue Accent Bars */}
          <div className="h-2 bg-[#16B98C]" />

          <div className="p-5 sm:p-8 space-y-5">
            {/* Institutional Header + Student Passport Photo */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pb-4 border-b-2 border-[#0B63CE]">
              <div className="shrink-0">
                <SchoolCrest className="w-20 h-16" />
              </div>

              <div className="text-center flex-1 space-y-0.5">
                <h1 className="font-display font-extrabold text-xl sm:text-2xl tracking-tight text-slate-900">
                  HANNA ISLAMIC PRIMARY SCHOOL
                </h1>
                <p className="text-xs sm:text-sm font-semibold text-slate-600">
                  P.O BOX 1, BUTALEJA UGANDA &nbsp;|&nbsp; MOTTO: &ldquo;With Kuran We Live&rdquo;
                </p>
                <div className="pt-1.5">
                  <span className="inline-block rounded bg-[#0B63CE] px-4 py-1 text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
                    END OF TERM STUDENT REPORT CARD ({termYear.toUpperCase()})
                  </span>
                </div>
              </div>

              {/* Passport Photo from Student Info */}
              <div className="shrink-0 flex flex-col items-center">
                <div className="w-24 h-28 rounded-lg border-2 border-slate-300 bg-slate-50 overflow-hidden flex items-center justify-center shadow-xs">
                  {photoUrl ? (
                    <img
                      src={photoUrl}
                      alt={reportData.student.full_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center px-2">
                      <UserCheck className="w-6 h-6 text-slate-400 mx-auto mb-1" />
                      <span className="block text-[9px] font-bold uppercase text-slate-400 leading-tight">
                        Passport Photo
                      </span>
                    </div>
                  )}
                </div>
                <span className="mt-1 text-[10px] font-mono font-bold text-slate-600">
                  {reportData.student.admission_number}
                </span>
              </div>
            </div>

            {/* Student Particulars Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-500">Student Name</span>
                <span className="font-bold text-slate-900 text-sm">{reportData.student.full_name}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-500">Admission No.</span>
                <span className="font-mono font-bold text-slate-900">{reportData.student.admission_number}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-500">Class / Stream</span>
                <span className="font-bold text-[#0B63CE]">{reportData.student.class_label}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-500">Gender &amp; DOB</span>
                <span className="font-semibold text-slate-800">
                  {reportData.student.gender} ({reportData.student.date_of_birth})
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-500">Parent / Guardian</span>
                <span className="font-semibold text-slate-800">{reportData.student.guardian_name}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-500">Guardian Contact</span>
                <span className="font-semibold text-slate-800">{reportData.student.guardian_phone}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-500">Class Position</span>
                {canEdit ? (
                  <input
                    type="text"
                    value={classPosition}
                    onChange={(e) => setClassPosition(e.target.value)}
                    placeholder={`e.g. 1 / ${reportData.class_size || 10}`}
                    className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-900 print:border-0 print:bg-transparent print:p-0"
                  />
                ) : (
                  <span className="font-semibold text-slate-900">{classPosition || '—'}</span>
                )}
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-500">Conduct</span>
                {canEdit ? (
                  <input
                    type="text"
                    value={conduct}
                    onChange={(e) => setConduct(e.target.value)}
                    className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-900 print:border-0 print:bg-transparent print:p-0"
                  />
                ) : (
                  <span className="font-semibold text-slate-900">{conduct || 'Good'}</span>
                )}
              </div>
            </div>

            {/* Marks Table: Mid-Term (40%) + End-of-Term (60%) */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Academic Performance Breakdown (Mid-Term 40% + End-of-Term 60% = 100%)
                </h3>
                {canEdit && (
                  <button
                    type="button"
                    onClick={addSubjectRow}
                    className="no-print inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Subject</span>
                  </button>
                )}
              </div>

              <div className="overflow-x-auto border border-slate-300 rounded-lg">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#0B63CE] text-white text-left">
                      <th className="py-2.5 px-3 font-bold uppercase border-r border-white/20">Subject</th>
                      <th className="py-2.5 px-2.5 font-bold uppercase text-center border-r border-white/20 w-24">
                        Mid-Term (40%)
                      </th>
                      <th className="py-2.5 px-2.5 font-bold uppercase text-center border-r border-white/20 w-24">
                        End-Term (60%)
                      </th>
                      <th className="py-2.5 px-2.5 font-bold uppercase text-center border-r border-white/20 w-24">
                        Total (100%)
                      </th>
                      {eligiblePle && (
                        <th className="py-2.5 px-2.5 font-bold uppercase text-center border-r border-white/20 w-20">
                          Grade
                        </th>
                      )}
                      <th className="py-2.5 px-3 font-bold uppercase border-r border-white/20">
                        Teacher&apos;s Remarks
                      </th>
                      <th className="py-2.5 px-2 font-bold uppercase text-center w-20">Initials</th>
                      {canEdit && (
                        <th className="no-print py-2 px-2 text-center w-10">
                          <span className="sr-only">Delete</span>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {subjects.map((sub, idx) => {
                      const gradeCode = eligiblePle ? scoreToPleGrade(sub.total_score).code : '';
                      return (
                        <tr key={`${sub.subject_code}-${idx}`} className="hover:bg-slate-50/60">
                          <td className="py-2 px-3 border-r border-slate-200 font-semibold text-slate-900">
                            {canEdit ? (
                              <input
                                type="text"
                                value={sub.subject_name}
                                onChange={(e) => updateSubjectField(idx, 'subject_name', e.target.value)}
                                className="w-full rounded border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-900 print:border-0 print:p-0"
                              />
                            ) : (
                              sub.subject_name
                            )}
                          </td>
                          <td className="py-2 px-2 border-r border-slate-200 text-center font-mono">
                            {canEdit ? (
                              <input
                                type="number"
                                min={0}
                                max={40}
                                value={sub.mid_term_score}
                                onChange={(e) => updateSubjectField(idx, 'mid_term_score', e.target.value)}
                                className="w-16 rounded border border-slate-300 px-1.5 py-1 text-center text-xs font-bold text-slate-900 print:border-0 print:p-0"
                              />
                            ) : (
                              sub.mid_term_score
                            )}
                          </td>
                          <td className="py-2 px-2 border-r border-slate-200 text-center font-mono">
                            {canEdit ? (
                              <input
                                type="number"
                                min={0}
                                max={60}
                                value={sub.end_term_score}
                                onChange={(e) => updateSubjectField(idx, 'end_term_score', e.target.value)}
                                className="w-16 rounded border border-slate-300 px-1.5 py-1 text-center text-xs font-bold text-slate-900 print:border-0 print:p-0"
                              />
                            ) : (
                              sub.end_term_score
                            )}
                          </td>
                          <td className="py-2 px-2 border-r border-slate-200 text-center font-mono font-extrabold text-slate-900 bg-slate-50">
                            {sub.total_score}
                          </td>
                          {eligiblePle && (
                            <td className="py-2 px-2 border-r border-slate-200 text-center font-bold text-[#0B63CE]">
                              {gradeCode}
                            </td>
                          )}
                          <td className="py-2 px-3 border-r border-slate-200 text-slate-700">
                            {canEdit ? (
                              <input
                                type="text"
                                value={sub.teacher_remark}
                                onChange={(e) => updateSubjectField(idx, 'teacher_remark', e.target.value)}
                                className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 print:border-0 print:p-0"
                              />
                            ) : (
                              sub.teacher_remark
                            )}
                          </td>
                          <td className="py-2 px-2 text-center text-slate-700 font-semibold">
                            {canEdit ? (
                              <input
                                type="text"
                                value={sub.teacher_initials}
                                onChange={(e) => updateSubjectField(idx, 'teacher_initials', e.target.value)}
                                maxLength={8}
                                className="w-14 rounded border border-slate-200 px-1 py-1 text-center text-xs font-semibold text-slate-800 print:border-0 print:p-0"
                              />
                            ) : (
                              sub.teacher_initials || '—'
                            )}
                          </td>
                          {canEdit && (
                            <td className="no-print py-2 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeSubjectRow(idx)}
                                title="Remove subject"
                                className="text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Summary Metrics: P6 & P7 show Aggregate + Division; Lower Classes show Totals & Average only */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <span className="block text-[10px] font-bold uppercase text-slate-500">Total Score</span>
                <span className="text-lg font-extrabold text-slate-900">
                  {liveSummary.total_marks}{' '}
                  <span className="text-xs font-semibold text-slate-500">/ {liveSummary.max_marks}</span>
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <span className="block text-[10px] font-bold uppercase text-slate-500">Average Percentage</span>
                <span className="text-lg font-extrabold text-[#16803C]">{liveSummary.average_score}%</span>
              </div>

              {eligiblePle ? (
                <>
                  <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3">
                    <span className="block text-[10px] font-bold uppercase text-[#0B63CE]">
                      Aggregate (4 Core Subjects)
                    </span>
                    <span className="text-lg font-extrabold text-[#0B63CE]">
                      {liveSummary.aggregate_score ?? '—'}
                    </span>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                    <span className="block text-[10px] font-bold uppercase text-emerald-700">
                      PLE Division ({reportData.student.class_label})
                    </span>
                    <span className="text-lg font-extrabold text-emerald-900">
                      {liveSummary.division ?? '—'}
                    </span>
                  </div>
                </>
              ) : (
                <div className="col-span-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 flex items-center">
                  <p className="text-xs font-medium text-amber-900">
                    UNEB Grading (D1–F9), Aggregates &amp; Divisions apply exclusively to{' '}
                    <strong>Primary Six (P6)</strong> and <strong>Primary Seven (P7)</strong>.
                  </p>
                </div>
              )}
            </div>

            {/* UNEB Grading Scale Key for P6 & P7 */}
            {eligiblePle && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700 flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold uppercase text-slate-800">UNEB Grading Scale (P6 &amp; P7):</span>
                <span>
                  D1 (90–100) &bull; D2 (80–89) &bull; C3 (70–79) &bull; C4 (60–69) &bull; C5 (55–59) &bull; C6
                  (50–54) &bull; P7 (45–49) &bull; P8 (40–44) &bull; F9 (0–39)
                </span>
              </div>
            )}

            {/* Class Teacher & Headteacher Comments and Signatures */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              {/* Class Teacher Box */}
              <div className="rounded-lg border border-slate-300 p-4 space-y-3 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#0B63CE]">
                    Class Teacher&apos;s Comment
                  </span>
                </div>
                {canEdit ? (
                  <textarea
                    rows={2}
                    value={classTeacherComment}
                    onChange={(e) => setClassTeacherComment(e.target.value)}
                    className="w-full rounded-md border border-slate-300 p-2 text-xs text-slate-800 print:border-0 print:p-0 print:resize-none"
                  />
                ) : (
                  <p className="text-xs text-slate-800 min-h-[2.5rem]">{classTeacherComment}</p>
                )}

                <div className="pt-2 border-t border-slate-200 flex items-end justify-between gap-4 text-xs">
                  <div className="flex-1">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Class Teacher</span>
                    {canEdit ? (
                      <input
                        type="text"
                        value={classTeacherName}
                        onChange={(e) => setClassTeacherName(e.target.value)}
                        className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-900 print:border-0 print:p-0"
                      />
                    ) : (
                      <span className="font-semibold text-slate-900">{classTeacherName}</span>
                    )}
                  </div>
                  <div className="w-36 text-center">
                    <div className="font-serif italic text-sm text-slate-700 border-b border-slate-400 pb-0.5">
                      {classTeacherName ? classTeacherName.split(' ').slice(-1)[0] : 'Signed'}
                    </div>
                    <span className="block text-[10px] text-slate-500 mt-0.5">Signature</span>
                  </div>
                </div>
              </div>

              {/* Headteacher Box */}
              <div className="rounded-lg border border-slate-300 p-4 space-y-3 bg-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#16803C]">
                    Headteacher&apos;s Comment
                  </span>
                </div>
                {canEdit ? (
                  <textarea
                    rows={2}
                    value={headteacherComment}
                    onChange={(e) => setHeadteacherComment(e.target.value)}
                    className="w-full rounded-md border border-slate-300 p-2 text-xs text-slate-800 print:border-0 print:p-0 print:resize-none"
                  />
                ) : (
                  <p className="text-xs text-slate-800 min-h-[2.5rem]">{headteacherComment}</p>
                )}

                <div className="pt-2 border-t border-slate-200 flex items-end justify-between gap-4 text-xs">
                  <div className="flex-1">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">Headteacher</span>
                    {canEdit ? (
                      <input
                        type="text"
                        value={headteacherName}
                        onChange={(e) => setHeadteacherName(e.target.value)}
                        className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-900 print:border-0 print:p-0"
                      />
                    ) : (
                      <span className="font-semibold text-slate-900">{headteacherName}</span>
                    )}
                  </div>
                  <div className="w-36 text-center">
                    <div className="font-serif italic text-sm text-slate-700 border-b border-slate-400 pb-0.5">
                      {headteacherName ? headteacherName.split(' ').slice(-1)[0] : 'Headteacher'}
                    </div>
                    <span className="block text-[10px] text-slate-500 mt-0.5">Signature &amp; Stamp</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Term Opening & Stamp Bar */}
            <div className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold uppercase text-slate-600">Next Term Begins:</span>
                {canEdit ? (
                  <input
                    type="date"
                    value={nextTermBegins}
                    onChange={(e) => setNextTermBegins(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-900 print:border-0 print:bg-transparent print:p-0"
                  />
                ) : (
                  <span className="font-bold text-slate-900">{nextTermBegins || 'TBA'}</span>
                )}
              </div>
              <span className="font-bold uppercase text-slate-600 tracking-wide">
                OFFICIAL SCHOOL STAMP &amp; HEADTEACHER AUTHORIZATION
              </span>
            </div>
          </div>

          <div className="h-1.5 bg-[#0B63CE]" />
        </div>
      )}
    </div>
  );
};
