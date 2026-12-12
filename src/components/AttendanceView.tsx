import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCheck,
  Clock,
  FileSpreadsheet,
  LogIn,
  LogOut,
  Printer,
  Save,
  UserCheck,
  UserX,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  hasPermission,
  isAdminOrDirector,
  type AuthUser,
  type SchoolClass,
  type StudentAttendanceRecord,
  type TeacherAttendanceRecord,
} from '../shared/types.ts';
import { SchoolCrest } from './SchoolCrest.tsx';

export type AttendanceMode = 'teachers' | 'students';

interface AttendanceViewProps {
  user: AuthUser;
  initialMode?: AttendanceMode;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  user,
  initialMode = 'teachers',
}) => {
  const isAdmin = isAdminOrDirector(user);
  const canViewTeachers = hasPermission(user, 'attendance_teachers');
  const canMarkStudents = hasPermission(user, 'attendance_students');

  const [mode, setMode] = useState<AttendanceMode>(() => {
    if (initialMode === 'teachers' && !canViewTeachers && canMarkStudents) return 'students';
    if (initialMode === 'students' && !canMarkStudents && canViewTeachers) return 'teachers';
    return initialMode;
  });
  const [liveClock, setLiveClock] = useState<string>('');
  const [serverDate, setServerDate] = useState<string>(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kampala' }).format(new Date())
  );
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kampala' }).format(new Date())
  );

  // Teacher Attendance State
  const [teacherRecords, setTeacherRecords] = useState<TeacherAttendanceRecord[]>([]);
  const [teacherSummary, setTeacherSummary] = useState({
    total_staff: 0,
    signed_in: 0,
    late: 0,
    signed_out: 0,
    absent: 0,
  });
  const [teacherLoading, setTeacherLoading] = useState(true);
  const [busyStaffId, setBusyStaffId] = useState<number | null>(null);

  // Student Class Attendance State
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<number>(0);
  const [classInfo, setClassInfo] = useState<{ id: number; class_label: string; class_teacher_name: string } | null>(null);
  const [studentRecords, setStudentRecords] = useState<StudentAttendanceRecord[]>([]);
  const [alreadyMarked, setAlreadyMarked] = useState(false);
  const [studentLoading, setStudentLoading] = useState(true);
  const [savingStudents, setSavingStudents] = useState(false);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (initialMode === 'teachers' && !canViewTeachers && canMarkStudents) {
      setMode('students');
    } else if (initialMode === 'students' && !canMarkStudents && canViewTeachers) {
      setMode('teachers');
    } else {
      setMode(initialMode);
    }
  }, [initialMode, canViewTeachers, canMarkStudents]);

  // Live Uganda East Africa Time (EAT) automatic clock
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setLiveClock(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Africa/Kampala',
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }).format(now)
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const loadTeacherAttendance = useCallback(async () => {
    if (!canViewTeachers) {
      setTeacherLoading(false);
      return;
    }
    setTeacherLoading(true);
    try {
      const res = await apiFetch<{
        records: TeacherAttendanceRecord[];
        server_date: string;
        server_time: string;
        summary: { total_staff: number; signed_in: number; late: number; signed_out: number; absent: number };
      }>(`/api/attendance/teachers?date=${encodeURIComponent(selectedDate)}`);
      setTeacherRecords(res.records);
      setTeacherSummary(res.summary);
      setServerDate(res.server_date);
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load teachers attendance.',
      });
    } finally {
      setTeacherLoading(false);
    }
  }, [canViewTeachers, selectedDate]);

  useEffect(() => {
    if (!canMarkStudents) return;
    const loadClasses = async () => {
      try {
        const clsRes = await apiFetch<{ classes: SchoolClass[] }>('/api/classes');
        setClasses(clsRes.classes);
        if (clsRes.classes.length > 0 && selectedClassId === 0) {
          // Prefer P7 or first class with students
          const preferred = clsRes.classes.find((c) => c.student_count > 0) ?? clsRes.classes[0];
          setSelectedClassId(preferred.id);
        }
      } catch {
        // Handled cleanly
      }
    };
    void loadClasses();
  }, [canMarkStudents, selectedClassId]);

  const loadStudentAttendance = useCallback(async () => {
    if (!canMarkStudents || !selectedClassId) return;
    setStudentLoading(true);
    try {
      const res = await apiFetch<{
        class_info: { id: number; class_label: string; class_teacher_name: string };
        records: StudentAttendanceRecord[];
        already_marked: boolean;
      }>(`/api/attendance/students?class_id=${selectedClassId}&date=${encodeURIComponent(selectedDate)}`);
      setClassInfo(res.class_info);
      setStudentRecords(res.records);
      setAlreadyMarked(res.already_marked);
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load class attendance.',
      });
    } finally {
      setStudentLoading(false);
    }
  }, [canMarkStudents, selectedClassId, selectedDate]);

  useEffect(() => {
    void loadTeacherAttendance();
  }, [loadTeacherAttendance]);

  useEffect(() => {
    if (mode === 'students') {
      void loadStudentAttendance();
    }
  }, [mode, loadStudentAttendance]);

  const handleTeacherArrival = async (rec: TeacherAttendanceRecord) => {
    setBusyStaffId(rec.staff_id);
    setMessage(null);
    try {
      const res = await apiFetch<{ arrival_time: string; status: string }>('/api/attendance/teachers/arrival', {
        method: 'POST',
        body: JSON.stringify({ staff_id: rec.staff_id, attendance_date: selectedDate }),
      });
      setMessage({
        type: 'success',
        text: `${rec.full_name} signed in automatically at ${res.arrival_time} (${res.status}).`,
      });
      await loadTeacherAttendance();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not record arrival time.',
      });
    } finally {
      setBusyStaffId(null);
    }
  };

  const handleTeacherDeparture = async (rec: TeacherAttendanceRecord) => {
    setBusyStaffId(rec.staff_id);
    setMessage(null);
    try {
      const res = await apiFetch<{ departure_time: string }>('/api/attendance/teachers/departure', {
        method: 'POST',
        body: JSON.stringify({ staff_id: rec.staff_id, attendance_date: selectedDate }),
      });
      setMessage({
        type: 'success',
        text: `${rec.full_name} signed out automatically at ${res.departure_time}.`,
      });
      await loadTeacherAttendance();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not record departure time.',
      });
    } finally {
      setBusyStaffId(null);
    }
  };

  const handleTeacherAbsent = async (rec: TeacherAttendanceRecord) => {
    setBusyStaffId(rec.staff_id);
    setMessage(null);
    try {
      await apiFetch('/api/attendance/teachers/absent', {
        method: 'POST',
        body: JSON.stringify({ staff_id: rec.staff_id, attendance_date: selectedDate }),
      });
      setMessage({ type: 'success', text: `${rec.full_name} marked Absent for ${selectedDate}.` });
      await loadTeacherAttendance();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not mark absent.',
      });
    } finally {
      setBusyStaffId(null);
    }
  };

  const updateStudentStatus = (studentId: number, status: StudentAttendanceRecord['status']) => {
    setStudentRecords((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, status } : r)));
  };

  const updateStudentRemark = (studentId: number, remarks: string) => {
    setStudentRecords((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, remarks } : r)));
  };

  const markAllPresent = () => {
    setStudentRecords((prev) => prev.map((r) => ({ ...r, status: 'Present' })));
  };

  const handleSaveStudentAttendance = async () => {
    if (!selectedClassId) return;
    setSavingStudents(true);
    setMessage(null);
    try {
      const res = await apiFetch<{ marked_at: string }>('/api/attendance/students', {
        method: 'POST',
        body: JSON.stringify({
          class_id: selectedClassId,
          attendance_date: selectedDate,
          records: studentRecords.map((r) => ({
            student_id: r.student_id,
            status: r.status,
            remarks: r.remarks,
          })),
        }),
      });
      setMessage({
        type: 'success',
        text: `Class attendance for ${classInfo?.class_label ?? 'class'} saved at ${res.marked_at}.`,
      });
      await loadStudentAttendance();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save class attendance.',
      });
    } finally {
      setSavingStudents(false);
    }
  };

  const studentSummary = useMemo(() => {
    const total = studentRecords.length;
    const present = studentRecords.filter((r) => r.status === 'Present').length;
    const absent = studentRecords.filter((r) => r.status === 'Absent').length;
    const late = studentRecords.filter((r) => r.status === 'Late').length;
    const excused = studentRecords.filter((r) => r.status === 'Excused').length;
    const pct = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    return { total, present, absent, late, excused, pct };
  }, [studentRecords]);

  const exportCsv = () => {
    if (mode === 'teachers') {
      const headers = ['Date', 'Staff ID', 'Full Name', 'Role', 'Arrival Time', 'Departure Time', 'Status', 'Recorded By'];
      const lines = [
        headers.join(','),
        ...teacherRecords.map((r) =>
          [
            r.attendance_date,
            r.staff_code,
            `"${r.full_name.replace(/"/g, '""')}"`,
            r.role,
            r.arrival_time ?? '',
            r.departure_time ?? '',
            r.status,
            `"${r.recorded_by}"`,
          ].join(',')
        ),
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Teachers_Attendance_${selectedDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const headers = ['Date', 'Class', 'Admission No', 'Student Name', 'Gender', 'Status', 'Marked At', 'Marked By', 'Remarks'];
    const lines = [
      headers.join(','),
      ...studentRecords.map((r) =>
        [
          r.attendance_date,
          `"${r.class_label}"`,
          r.admission_number,
          `"${r.full_name.replace(/"/g, '""')}"`,
          r.gender,
          r.status,
          r.marked_at ?? '',
          `"${r.marked_by}"`,
          `"${r.remarks.replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Class_Attendance_${(classInfo?.class_label || 'Class').replace(/\s+/g, '_')}_${selectedDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Top Control & Live Automatic Clock Banner */}
      <div className="no-print bg-white rounded-xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-[#0B63CE]" />
              Daily Attendance Register
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Automatic server-stamped Arrival &amp; Departure times for Teachers/Staff and Class Teacher daily pupil roll call.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-900">
              <Clock className="w-4 h-4 text-[#16803C]" />
              <span>Automatic School Clock (EAT):</span>
              <span className="font-mono font-extrabold text-sm">{liveClock || '--:--:--'}</span>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B63CE] hover:bg-[#0952AD] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Register</span>
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        {/* Mode Switcher & Date/Class Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            {canViewTeachers && (
              <button
                type="button"
                onClick={() => setMode('teachers')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'teachers' ? 'bg-[#0B63CE] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Teachers Daily Attendance (Auto Time)
              </button>
            )}
            {canMarkStudents && (
              <button
                type="button"
                onClick={() => setMode('students')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'students' ? 'bg-[#16803C] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Students Class Attendance (Class Teacher)
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {mode === 'students' && canMarkStudents && (
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(Number(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_label} ({c.student_count} pupils)
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-600">Date:</label>
              <input
                type="date"
                value={selectedDate}
                max={serverDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800"
              />
            </div>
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
      </div>

      {/* Teachers Attendance View */}
      {mode === 'teachers' && canViewTeachers && (
        <>
          <div className="no-print grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <span className="block text-[10px] font-bold uppercase text-slate-500">Total Active Staff</span>
              <span className="text-xl font-extrabold text-slate-900">{teacherSummary.total_staff}</span>
            </div>
            <div className="bg-white rounded-xl border border-emerald-200 p-3.5">
              <span className="block text-[10px] font-bold uppercase text-emerald-700">Arrived / Signed In</span>
              <span className="text-xl font-extrabold text-[#16803C]">{teacherSummary.signed_in}</span>
            </div>
            <div className="bg-white rounded-xl border border-amber-200 p-3.5">
              <span className="block text-[10px] font-bold uppercase text-amber-800">Late Arrivals (&gt;08:00)</span>
              <span className="text-xl font-extrabold text-amber-700">{teacherSummary.late}</span>
            </div>
            <div className="bg-white rounded-xl border border-blue-200 p-3.5">
              <span className="block text-[10px] font-bold uppercase text-[#0B63CE]">Departed / Signed Out</span>
              <span className="text-xl font-extrabold text-[#0B63CE]">{teacherSummary.signed_out}</span>
            </div>
          </div>

          <div className="print-container bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="hidden print:flex flex-col items-center text-center py-4 border-b border-slate-300">
              <SchoolCrest className="w-16 h-14 mb-1" />
              <h2 className="font-display font-extrabold text-lg text-slate-900">
                HANNA ISLAMIC PRIMARY SCHOOL
              </h2>
              <p className="text-xs text-slate-600">P.O BOX 1, BUTALEJA UGANDA</p>
              <p className="text-sm font-bold text-[#0B63CE] mt-1">
                TEACHERS &amp; STAFF DAILY ATTENDANCE REGISTER ({selectedDate})
              </p>
            </div>

            {teacherLoading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading teachers attendance...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#0B63CE] text-white text-left">
                      <th className="py-3 px-3.5 font-bold uppercase">Staff ID</th>
                      <th className="py-3 px-3.5 font-bold uppercase">Name &amp; Role</th>
                      <th className="py-3 px-3.5 font-bold uppercase">Subjects / Assignment</th>
                      <th className="py-3 px-3.5 font-bold uppercase text-center">Arrival Time (Auto)</th>
                      <th className="py-3 px-3.5 font-bold uppercase text-center">Departure Time (Auto)</th>
                      <th className="py-3 px-3.5 font-bold uppercase text-center">Status</th>
                      <th className="no-print py-3 px-3.5 font-bold uppercase text-right">Clock In / Out</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {teacherRecords.map((rec) => {
                      const hasArrived = Boolean(rec.arrival_time);
                      const hasDeparted = Boolean(rec.departure_time);
                      const isAbsent = rec.status === 'Absent';
                      const isBusy = busyStaffId === rec.staff_id;

                      return (
                        <tr key={rec.staff_id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3.5 font-mono font-bold text-slate-700">{rec.staff_code}</td>
                          <td className="py-2.5 px-3.5">
                            <div className="font-semibold text-slate-900">{rec.full_name}</div>
                            <div className="text-[11px] text-slate-500">{rec.role}</div>
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-600">{rec.assigned_class_subjects || '—'}</td>
                          <td className="py-2.5 px-3.5 text-center font-mono font-bold text-[#16803C]">
                            {rec.arrival_time ?? '—'}
                          </td>
                          <td className="py-2.5 px-3.5 text-center font-mono font-bold text-[#0B63CE]">
                            {rec.departure_time ?? '—'}
                          </td>
                          <td className="py-2.5 px-3.5 text-center">
                            <span
                              className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                                rec.status === 'Present'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : rec.status === 'Late'
                                    ? 'bg-amber-100 text-amber-800'
                                    : rec.status === 'Absent'
                                      ? 'bg-red-100 text-red-700'
                                      : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {rec.status}
                            </span>
                          </td>
                          <td className="no-print py-2.5 px-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {!hasArrived && !isAbsent && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleTeacherArrival(rec)}
                                  className="inline-flex items-center gap-1 rounded bg-[#16803C] hover:bg-[#126630] disabled:opacity-50 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                                >
                                  <LogIn className="w-3 h-3" />
                                  <span>Sign In (Arrival)</span>
                                </button>
                              )}

                              {hasArrived && !hasDeparted && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleTeacherDeparture(rec)}
                                  className="inline-flex items-center gap-1 rounded bg-[#0B63CE] hover:bg-[#0952AD] disabled:opacity-50 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                                >
                                  <LogOut className="w-3 h-3" />
                                  <span>Sign Out (Departure)</span>
                                </button>
                              )}

                              {isAdmin && !hasArrived && !isAbsent && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleTeacherAbsent(rec)}
                                  className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 hover:bg-red-100 px-2 py-1 text-[11px] font-semibold text-red-700 cursor-pointer"
                                >
                                  <UserX className="w-3 h-3" />
                                  <span>Absent</span>
                                </button>
                              )}

                              {hasArrived && hasDeparted && (
                                <span className="text-[11px] font-semibold text-slate-500">Completed</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Students Class Attendance View (by Class Teacher) */}
      {mode === 'students' && canMarkStudents && (
        <>
          <div className="no-print bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div>
                <span className="text-slate-500 font-semibold">Class:</span>{' '}
                <strong className="text-[#0B63CE]">{classInfo?.class_label ?? '—'}</strong>
              </div>
              <div>
                <span className="text-slate-500 font-semibold">Class Teacher:</span>{' '}
                <strong className="text-slate-900">{classInfo?.class_teacher_name ?? '—'}</strong>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-emerald-100 text-emerald-800 px-2 py-0.5 font-bold">
                  Present: {studentSummary.present}
                </span>
                <span className="rounded bg-red-100 text-red-700 px-2 py-0.5 font-bold">
                  Absent: {studentSummary.absent}
                </span>
                <span className="rounded bg-amber-100 text-amber-800 px-2 py-0.5 font-bold">
                  Late: {studentSummary.late}
                </span>
                <span className="rounded bg-blue-100 text-[#0B63CE] px-2 py-0.5 font-bold">
                  Rate: {studentSummary.pct}%
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={markAllPresent}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[#16803C]" />
                <span>Mark All Present</span>
              </button>
              <button
                type="button"
                disabled={savingStudents || studentRecords.length === 0}
                onClick={() => void handleSaveStudentAttendance()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16803C] hover:bg-[#126630] disabled:opacity-50 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingStudents ? 'Saving...' : alreadyMarked ? 'Update Roll Call' : 'Save Roll Call'}</span>
              </button>
            </div>
          </div>

          <div className="print-container bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="hidden print:flex flex-col items-center text-center py-4 border-b border-slate-300">
              <SchoolCrest className="w-16 h-14 mb-1" />
              <h2 className="font-display font-extrabold text-lg text-slate-900">
                HANNA ISLAMIC PRIMARY SCHOOL
              </h2>
              <p className="text-xs text-slate-600">P.O BOX 1, BUTALEJA UGANDA</p>
              <p className="text-sm font-bold text-[#0B63CE] mt-1">
                CLASS ATTENDANCE REGISTER &mdash; {classInfo?.class_label} ({selectedDate})
              </p>
              <p className="text-xs text-slate-600">Class Teacher: {classInfo?.class_teacher_name}</p>
            </div>

            {studentLoading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading class roster...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#0B63CE] text-white text-left">
                      <th className="py-3 px-3.5 font-bold uppercase">Adm No.</th>
                      <th className="py-3 px-3.5 font-bold uppercase">Student Name</th>
                      <th className="py-3 px-3.5 font-bold uppercase">Gender</th>
                      <th className="py-3 px-3.5 font-bold uppercase text-center">Attendance Status</th>
                      <th className="py-3 px-3.5 font-bold uppercase text-center">Time Marked</th>
                      <th className="py-3 px-3.5 font-bold uppercase">Class Teacher Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {studentRecords.map((rec) => (
                      <tr key={rec.student_id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3.5 font-mono font-semibold text-slate-700">
                          {rec.admission_number}
                        </td>
                        <td className="py-2.5 px-3.5 font-semibold text-slate-900">{rec.full_name}</td>
                        <td className="py-2.5 px-3.5 text-slate-600">{rec.gender}</td>
                        <td className="py-2.5 px-3.5">
                          <div className="no-print flex items-center justify-center gap-1">
                            {(['Present', 'Absent', 'Late', 'Excused'] as const).map((st) => {
                              const active = rec.status === st;
                              const colorCls =
                                st === 'Present'
                                  ? active
                                    ? 'bg-[#16803C] text-white border-[#16803C]'
                                    : 'bg-white text-slate-600 border-slate-300 hover:bg-emerald-50'
                                  : st === 'Absent'
                                    ? active
                                      ? 'bg-red-600 text-white border-red-600'
                                      : 'bg-white text-slate-600 border-slate-300 hover:bg-red-50'
                                    : st === 'Late'
                                      ? active
                                        ? 'bg-amber-600 text-white border-amber-600'
                                        : 'bg-white text-slate-600 border-slate-300 hover:bg-amber-50'
                                      : active
                                        ? 'bg-[#0B63CE] text-white border-[#0B63CE]'
                                        : 'bg-white text-slate-600 border-slate-300 hover:bg-blue-50';
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => updateStudentStatus(rec.student_id, st)}
                                  className={`rounded border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${colorCls}`}
                                >
                                  {st}
                                </button>
                              );
                            })}
                          </div>
                          <span className="hidden print:inline font-bold">{rec.status}</span>
                        </td>
                        <td className="py-2.5 px-3.5 text-center font-mono text-slate-600">
                          {rec.marked_at ?? 'Not saved'}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <input
                            type="text"
                            value={rec.remarks}
                            onChange={(e) => updateStudentRemark(rec.student_id, e.target.value)}
                            placeholder="Optional note..."
                            className="w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 print:border-0 print:p-0"
                          />
                        </td>
                      </tr>
                    ))}
                    {studentRecords.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          No active students enrolled in this class yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
