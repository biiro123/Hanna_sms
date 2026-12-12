import { computeStudentIdValidity, hasPermission, type AuthUser } from '../shared/types.ts';

export interface OfflineQueueItem {
  id: string;
  seq: number;
  path: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body: string | null;
  label: string;
  createdAt: string;
  tempId?: number;
  status: 'pending' | 'syncing' | 'failed';
  lastError?: string;
}

export interface OfflineSyncSnapshot {
  pendingCount: number;
  failedCount: number;
  syncing: boolean;
  lastSyncedAt: string | null;
  lastSyncMessage: string | null;
  items: OfflineQueueItem[];
}

interface CacheEntry {
  key: string;
  data: unknown;
  updatedAt: number;
}

const DB_NAME = 'hanna_sms_offline_db';
const DB_VERSION = 1;
const STORE_CACHE = 'api_cache';
const STORE_QUEUE = 'sync_queue';

const LS_CACHE_PREFIX = 'hanna_api_cache_v1:';
const LS_QUEUE_KEY = 'hanna_sync_queue_v1';
const LS_LAST_SYNC_KEY = 'hanna_last_sync_at_v1';

export const SYNC_EVENT_NAME = 'hanna-offline-sync-update';
export const SYNC_COMPLETED_EVENT_NAME = 'hanna-offline-sync-completed';

let dbPromise: Promise<IDBDatabase | null> | null = null;
let activeSyncInFlight = false;
let lastSyncMessage: string | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CACHE)) {
          db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          const qs = db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
          qs.createIndex('seq', 'seq', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function readQueueFallback(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(LS_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueueFallback(items: OfflineQueueItem[]): void {
  try {
    localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function emitSyncEvent(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SYNC_EVENT_NAME));
  }
}

export async function getOfflineQueue(): Promise<OfflineQueueItem[]> {
  const db = await openOfflineDb();
  if (!db) {
    return readQueueFallback().sort((a, b) => a.seq - b.seq);
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const store = tx.objectStore(STORE_QUEUE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (Array.isArray(req.result) ? req.result : []) as OfflineQueueItem[];
        list.sort((a, b) => a.seq - b.seq);
        writeQueueFallback(list);
        resolve(list);
      };
      req.onerror = () => resolve(readQueueFallback().sort((a, b) => a.seq - b.seq));
    } catch {
      resolve(readQueueFallback().sort((a, b) => a.seq - b.seq));
    }
  });
}

async function putQueueItem(item: OfflineQueueItem): Promise<void> {
  const fallback = readQueueFallback().filter((q) => q.id !== item.id);
  fallback.push(item);
  fallback.sort((a, b) => a.seq - b.seq);
  writeQueueFallback(fallback);

  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        tx.objectStore(STORE_QUEUE).put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  emitSyncEvent();
}

export async function removeQueueItem(id: string): Promise<void> {
  const fallback = readQueueFallback().filter((q) => q.id !== id);
  writeQueueFallback(fallback);

  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_QUEUE, 'readwrite');
        tx.objectStore(STORE_QUEUE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  emitSyncEvent();
}

export async function retryFailedQueueItems(): Promise<void> {
  const items = await getOfflineQueue();
  for (const item of items) {
    if (item.status === 'failed') {
      await putQueueItem({ ...item, status: 'pending', lastError: undefined });
    }
  }
}

export async function getOfflineSnapshot(): Promise<OfflineSyncSnapshot> {
  const items = await getOfflineQueue();
  let lastSyncedAt: string | null = null;
  try {
    lastSyncedAt = localStorage.getItem(LS_LAST_SYNC_KEY);
  } catch {
    // ignore
  }
  return {
    pendingCount: items.filter((i) => i.status === 'pending' || i.status === 'syncing').length,
    failedCount: items.filter((i) => i.status === 'failed').length,
    syncing: activeSyncInFlight,
    lastSyncedAt,
    lastSyncMessage,
    items,
  };
}

export function getSyncQueueCountSync(): number {
  return readQueueFallback().length;
}

export async function setCachedApiResponse(path: string, data: unknown): Promise<void> {
  const entry: CacheEntry = {
    key: path,
    data,
    updatedAt: Date.now(),
  };

  try {
    const serialized = JSON.stringify(entry);
    if (serialized.length < 900_000) {
      localStorage.setItem(LS_CACHE_PREFIX + path, serialized);
    }
  } catch {
    // Ignore localStorage quota limits; IndexedDB handles larger payloads
  }

  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_CACHE, 'readwrite');
      tx.objectStore(STORE_CACHE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function readCacheEntry(key: string): Promise<CacheEntry | null> {
  const db = await openOfflineDb();
  if (db) {
    const idbHit = await new Promise<CacheEntry | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_CACHE, 'readonly');
        const req = tx.objectStore(STORE_CACHE).get(key);
        req.onsuccess = () => resolve((req.result as CacheEntry | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (idbHit) return idbHit;
  }

  try {
    const raw = localStorage.getItem(LS_CACHE_PREFIX + key);
    if (raw) {
      return JSON.parse(raw) as CacheEntry;
    }
  } catch {
    // ignore
  }
  return null;
}

function filterCachedPayloadByQuery(basePath: string, queryString: string, rawData: unknown): unknown {
  if (!rawData || typeof rawData !== 'object') return rawData;
  const params = new URLSearchParams(queryString);
  if (Array.from(params.keys()).length === 0) return rawData;

  const data = rawData as Record<string, unknown>;

  if (basePath === '/api/students' && Array.isArray(data.students)) {
    const search = (params.get('search') || '').trim().toLowerCase();
    const classId = params.get('class_id') || '';
    const status = params.get('status') || '';
    const filtered = (data.students as Array<Record<string, unknown>>).filter((s) => {
      if (classId && String(s.class_id) !== classId) return false;
      if (status && String(s.status) !== status) return false;
      if (search) {
        const hay = `${String(s.full_name || '')} ${String(s.admission_number || '')} ${String(s.lin || '')} ${String(s.guardian_name || '')} ${String(s.guardian_phone || '')} ${String(s.address || '')}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
    return { ...data, students: filtered };
  }

  if (basePath === '/api/staff' && Array.isArray(data.staff)) {
    const search = (params.get('search') || '').trim().toLowerCase();
    const role = params.get('role') || '';
    const status = params.get('status') || '';
    const filtered = (data.staff as Array<Record<string, unknown>>).filter((st) => {
      if (role && String(st.role) !== role) return false;
      if (status && String(st.status) !== status) return false;
      if (search) {
        const hay = `${String(st.full_name || '')} ${String(st.staff_id || '')} ${String(st.qualification || '')} ${String(st.role || '')} ${String(st.nin || '')} ${String(st.address || '')}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
    return { ...data, staff: filtered };
  }

  if (basePath === '/api/finance' && Array.isArray(data.payments)) {
    const search = (params.get('search') || '').trim().toLowerCase();
    const category = params.get('category') || '';
    const filtered = (data.payments as Array<Record<string, unknown>>).filter((p) => {
      if (category && category !== 'ALL' && String(p.payment_category || '') !== category) return false;
      if (search) {
        const hay = `${String(p.receipt_number || '')} ${String(p.student_name || '')} ${String(p.admission_number || '')}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
    return { ...data, payments: filtered };
  }

  if (basePath === '/api/expenses' && Array.isArray(data.expenses)) {
    const search = (params.get('search') || '').trim().toLowerCase();
    const category = params.get('category') || '';
    const filtered = (data.expenses as Array<Record<string, unknown>>).filter((ex) => {
      if (category && category !== 'ALL' && String(ex.category || '') !== category) return false;
      if (search) {
        const hay = `${String(ex.expense_code || '')} ${String(ex.title || '')} ${String(ex.approved_by || '')}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
    return { ...data, expenses: filtered };
  }

  return rawData;
}

export async function getCachedApiResponse<T>(path: string): Promise<T | null> {
  const exact = await readCacheEntry(path);
  if (exact) return exact.data as T;

  const qIndex = path.indexOf('?');
  const basePath = qIndex >= 0 ? path.slice(0, qIndex) : path;
  const queryStr = qIndex >= 0 ? path.slice(qIndex + 1) : '';

  const baseHit = await readCacheEntry(basePath);
  if (baseHit) {
    return filterCachedPayloadByQuery(basePath, queryStr, baseHit.data) as T;
  }

  const emptyParamHit = await readCacheEntry(`${basePath}?`);
  if (emptyParamHit) {
    return filterCachedPayloadByQuery(basePath, queryStr, emptyParamHit.data) as T;
  }

  // Fallback for single-item student/staff GETs from cached directory list
  if (basePath.startsWith('/api/students/') && !basePath.endsWith('/next-id')) {
    const idNum = Number(basePath.split('/').pop());
    if (Number.isFinite(idNum)) {
      const listHit = (await readCacheEntry('/api/students')) ?? (await readCacheEntry('/api/students?'));
      const studentsArr = (listHit?.data as { students?: Array<Record<string, unknown>> } | undefined)?.students;
      const found = studentsArr?.find((s) => Number(s.id) === idNum);
      if (found) {
        return { student: found, payments: [], marks: [] } as T;
      }
    }
  }

  if (basePath === '/api/students/next-id') {
    return { admission_number: `HMS/${new Date().getFullYear()}/OFF` } as T;
  }
  if (basePath === '/api/staff/next-id') {
    const listHit = (await readCacheEntry('/api/staff')) ?? (await readCacheEntry('/api/staff?'));
    const staffArr = (listHit?.data as { staff?: Array<Record<string, unknown>> } | undefined)?.staff ?? [];
    return { staff_id: `STF-${String(staffArr.length + 1).padStart(3, '0')}` } as T;
  }

  if (path === '/api/auth/status') {
    return { initialized: true, envPasscodeConfigured: false } as T;
  }

  return null;
}

function buildHumanLabel(method: string, path: string, bodyObj: Record<string, unknown> | null): string {
  const verb =
    method === 'POST' ? 'Create' : method === 'PUT' || method === 'PATCH' ? 'Update' : 'Delete';

  if (path.startsWith('/api/students')) {
    const name = typeof bodyObj?.full_name === 'string' ? bodyObj.full_name : '';
    return name ? `${verb} Student: ${name}` : `${verb} Student Record`;
  }
  if (path.startsWith('/api/staff/upload')) return 'Upload Staff Document';
  if (path.startsWith('/api/staff-payments')) {
    const month = typeof bodyObj?.payment_month === 'string' ? ` (${bodyObj.payment_month})` : '';
    return `${verb} Staff Salary Payment${month}`;
  }
  if (path.startsWith('/api/staff')) {
    const name = typeof bodyObj?.full_name === 'string' ? bodyObj.full_name : '';
    return name ? `${verb} Staff: ${name}` : `${verb} Staff Record`;
  }
  if (path.startsWith('/api/finance/terms/rollover')) return 'Execute Term Rollover';
  if (path.startsWith('/api/finance')) {
    const amt = bodyObj?.amount_paid ? `UGX ${Number(bodyObj.amount_paid).toLocaleString('en-UG')}` : '';
    return amt ? `${verb} Fee Payment (${amt})` : `${verb} Finance Record`;
  }
  if (path.startsWith('/api/expenses')) {
    const title = typeof bodyObj?.title === 'string' ? bodyObj.title : '';
    return title ? `${verb} Expense: ${title}` : `${verb} Expense`;
  }
  if (path.startsWith('/api/classes')) {
    const name = typeof bodyObj?.class_name === 'string' ? bodyObj.class_name : '';
    return name ? `${verb} Class: ${name}` : `${verb} Class`;
  }
  if (path.startsWith('/api/academics/promote')) return 'Promote Students';
  if (path.startsWith('/api/academics/report-card')) return 'Save Report Card Marks';
  if (path.startsWith('/api/academics')) return `${verb} Academic Marks / Subject`;
  if (path.startsWith('/api/attendance/teachers')) return 'Record Teacher Attendance';
  if (path.startsWith('/api/attendance/students')) return 'Record Student Attendance';
  if (path.startsWith('/api/public/admissions')) {
    const name = typeof bodyObj?.full_name === 'string' ? bodyObj.full_name : '';
    return name ? `Online Admission: ${name}` : 'Submit Online Admission';
  }
  if (path.startsWith('/api/public/contact')) return 'Send Website Inquiry';
  if (path.startsWith('/api/chat/messages')) return 'Send Chat Message';
  if (path.startsWith('/api/website-media')) return 'Update Website Image';
  if (path.startsWith('/api/users')) return `${verb} Portal User`;
  return `${method} ${path}`;
}

async function applyOptimisticCacheUpdate(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  bodyObj: Record<string, unknown> | null,
  tempId: number
): Promise<unknown> {
  const basePath = path.split('?')[0];
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);

  // 1. Students
  if (basePath === '/api/students' && method === 'POST') {
    const cached = (await getCachedApiResponse<{ students?: Array<Record<string, unknown>> }>('/api/students')) ?? {
      students: [],
    };
    const classesCache = await getCachedApiResponse<{ classes?: Array<Record<string, unknown>> }>('/api/classes');
    const cls = classesCache?.classes?.find((c) => Number(c.id) === Number(bodyObj?.class_id));
    const classLabel = cls ? String(cls.full_label || `${cls.class_name} ${cls.stream}`.trim()) : 'Class';
    const validity = computeStudentIdValidity(
      classLabel,
      (bodyObj?.id_issued_year as number | string | undefined) ?? undefined
    );
    const admNo = String(bodyObj?.admission_number || `HIPS-OFF-${Math.abs(tempId).toString().slice(-4)}`);
    const newStudent: Record<string, unknown> = {
      id: tempId,
      admission_number: admNo,
      lin: String(bodyObj?.lin || ''),
      id_issued_year: validity.issuedYear,
      id_valid_until_year: validity.validUntilYear,
      full_name: String(bodyObj?.full_name || 'Offline Learner'),
      gender: bodyObj?.gender === 'Female' ? 'Female' : 'Male',
      date_of_birth: String(bodyObj?.date_of_birth || '2016-01-01'),
      class_id: Number(bodyObj?.class_id || 1),
      class_label: classLabel,
      section_type: bodyObj?.section_type === 'Boarding' ? 'Boarding' : 'Day',
      include_lunch: bodyObj?.include_lunch ? 1 : 0,
      include_uniform: bodyObj?.include_uniform ? 1 : 0,
      include_admission: bodyObj?.include_admission ? 1 : 0,
      custom_fee: bodyObj?.custom_fee ?? null,
      arrears_balance: Number(bodyObj?.arrears_balance || 0),
      fee_notes: String(bodyObj?.fee_notes || ''),
      guardian_name: String(bodyObj?.guardian_name || ''),
      guardian_phone: String(bodyObj?.guardian_phone || ''),
      address: String(bodyObj?.address || ''),
      admission_date: String(bodyObj?.admission_date || today),
      passport_photo: bodyObj?.passport_photo ?? null,
      fee_balance: 0,
      termly_fee: Number(bodyObj?.custom_fee ?? cls?.termly_tuition_fee ?? 0),
      total_paid: 0,
      status: bodyObj?.status === 'Inactive' ? 'Inactive' : 'Active',
    };
    const nextStudents = [newStudent, ...(cached.students ?? [])];
    await setCachedApiResponse('/api/students', { ...cached, students: nextStudents });
    await setCachedApiResponse('/api/students?', { ...cached, students: nextStudents });
    return { ok: true, offlineQueued: true, student: newStudent };
  }

  if (basePath.startsWith('/api/students/') && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(basePath.split('/').pop());
    const cached = await getCachedApiResponse<{ students?: Array<Record<string, unknown>> }>('/api/students');
    let updatedStudent: Record<string, unknown> = { id, ...(bodyObj ?? {}) };
    if (cached?.students) {
      const next =
        method === 'DELETE'
          ? cached.students.filter((s) => Number(s.id) !== id)
          : cached.students.map((s) => {
              if (Number(s.id) !== id) return s;
              const validity = computeStudentIdValidity(
                String(s.class_label || ''),
                (bodyObj?.id_issued_year as number | string | undefined) ?? (s.id_issued_year as number | undefined)
              );
              updatedStudent = {
                ...s,
                ...(bodyObj ?? {}),
                id_issued_year: validity.issuedYear,
                id_valid_until_year: validity.validUntilYear,
              };
              return updatedStudent;
            });
      await setCachedApiResponse('/api/students', { ...cached, students: next });
      await setCachedApiResponse('/api/students?', { ...cached, students: next });
    }
    return method === 'DELETE' ? { ok: true, offlineQueued: true } : { ok: true, offlineQueued: true, student: updatedStudent };
  }

  // 2. Staff
  if (basePath === '/api/staff' && method === 'POST') {
    const cached = (await getCachedApiResponse<{ staff?: Array<Record<string, unknown>> }>('/api/staff')) ?? {
      staff: [],
    };
    const newStaff: Record<string, unknown> = {
      id: tempId,
      staff_id: String(bodyObj?.staff_id || `STF-OFF-${Math.abs(tempId).toString().slice(-3)}`),
      full_name: String(bodyObj?.full_name || 'Offline Staff'),
      role: String(bodyObj?.role || 'Teacher'),
      assigned_class_subjects: String(bodyObj?.assigned_class_subjects || ''),
      qualification: String(bodyObj?.qualification || ''),
      qualification_pdf: bodyObj?.qualification_pdf ?? null,
      passport_photo: bodyObj?.passport_photo ?? null,
      phone_number: String(bodyObj?.phone_number || ''),
      email: String(bodyObj?.email || ''),
      nin: String(bodyObj?.nin || ''),
      address: String(bodyObj?.address || ''),
      monthly_salary: Number(bodyObj?.monthly_salary || 0),
      status: bodyObj?.status === 'Inactive' ? 'Inactive' : 'Active',
      created_at: nowIso,
    };
    const nextStaff = [...(cached.staff ?? []), newStaff];
    await setCachedApiResponse('/api/staff', { ...cached, staff: nextStaff });
    await setCachedApiResponse('/api/staff?', { ...cached, staff: nextStaff });
    return { ok: true, offlineQueued: true, staff: newStaff, staffMember: newStaff };
  }

  if (basePath.startsWith('/api/staff/') && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(basePath.split('/').pop());
    const cached = await getCachedApiResponse<{ staff?: Array<Record<string, unknown>> }>('/api/staff');
    let updatedStaff: Record<string, unknown> = { id, ...(bodyObj ?? {}) };
    if (cached?.staff) {
      const next =
        method === 'DELETE'
          ? cached.staff.filter((s) => Number(s.id) !== id)
          : cached.staff.map((s) => {
              if (Number(s.id) !== id) return s;
              updatedStaff = { ...s, ...(bodyObj ?? {}) };
              return updatedStaff;
            });
      await setCachedApiResponse('/api/staff', { ...cached, staff: next });
      await setCachedApiResponse('/api/staff?', { ...cached, staff: next });
    }
    return method === 'DELETE'
      ? { ok: true, offlineQueued: true }
      : { ok: true, offlineQueued: true, staff: updatedStaff, staffMember: updatedStaff };
  }

  // 3. Finance Payments
  if (basePath === '/api/finance' && method === 'POST') {
    const cached = await getCachedApiResponse<{
      payments?: Array<Record<string, unknown>>;
      summary?: Record<string, unknown>;
    }>('/api/finance');
    const studentsCache = await getCachedApiResponse<{ students?: Array<Record<string, unknown>> }>('/api/students');
    const student = studentsCache?.students?.find((s) => Number(s.id) === Number(bodyObj?.student_id));
    const amt = Number(bodyObj?.amount_paid || 0);
    const newPayment: Record<string, unknown> = {
      id: tempId,
      receipt_number: String(bodyObj?.receipt_number || `HIPS-OFF-${Math.abs(tempId).toString().slice(-4)}`),
      student_id: Number(bodyObj?.student_id || 0),
      student_name: student ? String(student.full_name) : 'Learner (Offline)',
      admission_number: student ? String(student.admission_number) : '',
      class_label: student ? String(student.class_label) : '',
      term_year: String(bodyObj?.term_year || 'Term 1 2027'),
      payment_category: String(bodyObj?.payment_category || 'Tuition Fees'),
      account_name: 'Queued Offline Receipt',
      amount_paid: amt,
      payment_method: String(bodyObj?.payment_method || 'Cash'),
      payment_date: String(bodyObj?.payment_date || today),
      recorded_by: 'Offline Queue',
      notes: String(bodyObj?.notes || ''),
    };
    if (cached) {
      const nextPayments = [newPayment, ...(cached.payments ?? [])];
      await setCachedApiResponse('/api/finance', { ...cached, payments: nextPayments });
      await setCachedApiResponse('/api/finance?', { ...cached, payments: nextPayments });
    }
    return { ok: true, offlineQueued: true, payment: newPayment };
  }

  if (basePath.startsWith('/api/finance/') && method === 'DELETE') {
    const id = Number(basePath.split('/').pop());
    const cached = await getCachedApiResponse<{ payments?: Array<Record<string, unknown>> }>('/api/finance');
    if (cached?.payments) {
      const next = cached.payments.filter((p) => Number(p.id) !== id);
      await setCachedApiResponse('/api/finance', { ...cached, payments: next });
      await setCachedApiResponse('/api/finance?', { ...cached, payments: next });
    }
    return { ok: true, offlineQueued: true };
  }

  // 4. Expenses
  if (basePath === '/api/expenses' && method === 'POST') {
    const cached = (await getCachedApiResponse<{ expenses?: Array<Record<string, unknown>> }>('/api/expenses')) ?? {
      expenses: [],
    };
    const newExpense: Record<string, unknown> = {
      id: tempId,
      expense_code: String(bodyObj?.expense_code || `EXP-OFF-${Math.abs(tempId).toString().slice(-3)}`),
      title: String(bodyObj?.title || 'Offline Expense'),
      category: String(bodyObj?.category || 'Other'),
      amount: Number(bodyObj?.amount || 0),
      expense_date: String(bodyObj?.expense_date || today),
      approved_by: String(bodyObj?.approved_by || 'Offline User'),
      notes: String(bodyObj?.notes || ''),
    };
    const nextExpenses = [newExpense, ...(cached.expenses ?? [])];
    await setCachedApiResponse('/api/expenses', { ...cached, expenses: nextExpenses });
    await setCachedApiResponse('/api/expenses?', { ...cached, expenses: nextExpenses });
    return { ok: true, offlineQueued: true, expense: newExpense };
  }

  if (basePath.startsWith('/api/expenses/') && method === 'DELETE') {
    const id = Number(basePath.split('/').pop());
    const cached = await getCachedApiResponse<{ expenses?: Array<Record<string, unknown>> }>('/api/expenses');
    if (cached?.expenses) {
      const next = cached.expenses.filter((ex) => Number(ex.id) !== id);
      await setCachedApiResponse('/api/expenses', { ...cached, expenses: next });
      await setCachedApiResponse('/api/expenses?', { ...cached, expenses: next });
    }
    return { ok: true, offlineQueued: true };
  }

  // 5. Classes
  if (basePath === '/api/classes' && method === 'POST') {
    const cached = (await getCachedApiResponse<{ classes?: Array<Record<string, unknown>> }>('/api/classes')) ?? {
      classes: [],
    };
    const newCls: Record<string, unknown> = {
      id: tempId,
      class_name: String(bodyObj?.class_name || ''),
      stream: String(bodyObj?.stream || ''),
      full_label: `${String(bodyObj?.class_name || '')} ${String(bodyObj?.stream || '')}`.trim(),
      class_teacher_id: bodyObj?.class_teacher_id ?? null,
      class_teacher_name: null,
      termly_tuition_fee: Number(bodyObj?.termly_tuition_fee || 0),
      boarding_tuition_fee: Number(bodyObj?.boarding_tuition_fee || 400000),
      student_count: 0,
    };
    const nextClasses = [...(cached.classes ?? []), newCls];
    await setCachedApiResponse('/api/classes', { ...cached, classes: nextClasses });
    return { ok: true, offlineQueued: true, schoolClass: newCls };
  }

  if (basePath.startsWith('/api/classes/') && (method === 'PUT' || method === 'DELETE')) {
    const id = Number(basePath.split('/').pop());
    const cached = await getCachedApiResponse<{ classes?: Array<Record<string, unknown>> }>('/api/classes');
    let updatedCls: Record<string, unknown> = { id, ...(bodyObj ?? {}) };
    if (cached?.classes) {
      const nextClasses =
        method === 'DELETE'
          ? cached.classes.filter((c) => Number(c.id) !== id)
          : cached.classes.map((c) => {
              if (Number(c.id) !== id) return c;
              updatedCls = {
                ...c,
                ...(bodyObj ?? {}),
                full_label: `${String(bodyObj?.class_name ?? c.class_name)} ${String(bodyObj?.stream ?? c.stream)}`.trim(),
              };
              return updatedCls;
            });
      await setCachedApiResponse('/api/classes', { ...cached, classes: nextClasses });
    }
    return method === 'DELETE' ? { ok: true, offlineQueued: true } : { ok: true, offlineQueued: true, schoolClass: updatedCls };
  }

  // 6. Attendance
  if (basePath === '/api/attendance/teachers/arrival' || basePath === '/api/attendance/teachers/sign-in') {
    const nowTime = new Date().toTimeString().slice(0, 5);
    return { ok: true, offlineQueued: true, arrival_time: nowTime, status: 'Present' };
  }
  if (basePath === '/api/attendance/teachers/departure' || basePath === '/api/attendance/teachers/sign-out') {
    const nowTime = new Date().toTimeString().slice(0, 5);
    return { ok: true, offlineQueued: true, departure_time: nowTime };
  }

  // 7. Public Contact / Admission / Chat
  if (basePath === '/api/public/contact') {
    return {
      ok: true,
      offlineQueued: true,
      message: 'Your inquiry has been saved on this device and will send automatically once internet reconnects.',
    };
  }
  if (basePath === '/api/public/admissions') {
    const amount = Number(bodyObj?.amount_paid || 0);
    const receiptNo = `HIPS-OFF-${Math.abs(tempId).toString().slice(-4)}`;
    const admNo = `HIPS-2027-OFF-${Math.abs(tempId).toString().slice(-3)}`;
    const validity = computeStudentIdValidity('P1', new Date().getFullYear());
    const student = {
      id: tempId,
      admission_number: admNo,
      lin: String(bodyObj?.lin || ''),
      id_issued_year: validity.issuedYear,
      id_valid_until_year: validity.validUntilYear,
      full_name: String(bodyObj?.full_name || 'Learner'),
      gender: bodyObj?.gender === 'Female' ? 'Female' : 'Male',
      date_of_birth: String(bodyObj?.date_of_birth || '2016-01-01'),
      class_id: Number(bodyObj?.class_id || 1),
      class_label: 'Selected Class',
      section_type: bodyObj?.section_type === 'Boarding' ? 'Boarding' : 'Day',
      guardian_name: String(bodyObj?.guardian_name || ''),
      guardian_phone: String(bodyObj?.guardian_phone || ''),
      admission_date: today,
      passport_photo: null,
      fee_balance: 0,
      termly_fee: amount,
      total_paid: amount,
      status: 'Active',
    };
    const payment =
      amount > 0
        ? {
            id: tempId - 1,
            receipt_number: receiptNo,
            student_id: tempId,
            student_name: student.full_name,
            admission_number: admNo,
            class_label: 'Selected Class',
            term_year: 'Term 1 2027',
            payment_category: 'Tuition Fees',
            account_name: 'Queued Offline Admission',
            amount_paid: amount,
            payment_method: String(bodyObj?.payment_method || 'Mobile Money'),
            payment_date: today,
            recorded_by: 'Offline Admission Queue',
            notes: 'Queued offline — syncs automatically when online',
          }
        : null;
    return {
      offlineQueued: true,
      message: 'Saved offline on this device. Registration & payment will upload to the school server as soon as internet reconnects.',
      student,
      payment,
      payments: payment ? [payment] : [],
      totals: {
        termlyFee: amount,
        totalPaid: amount,
        balance: 0,
      },
    };
  }

  if (basePath === '/api/chat/messages' && method === 'POST') {
    return {
      ok: true,
      offlineQueued: true,
      message: {
        id: tempId,
        room_id: String(bodyObj?.room_id || 'parents-desk'),
        sender_type: 'parent',
        sender_user_id: null,
        sender_name: String(bodyObj?.sender_name || 'You'),
        sender_role: 'Queued Offline',
        message: String(bodyObj?.message || ''),
        created_at: nowIso,
      },
    };
  }

  // 8. Upload endpoints (return inline dataUrl when offline so attachments still stay attached in local payload)
  if ((basePath === '/api/students/upload' || basePath === '/api/staff/upload' || basePath === '/api/public/admissions/upload') && bodyObj?.dataBase64) {
    return { ok: true, offlineQueued: true, path: String(bodyObj.dataBase64) };
  }

  return { ok: true, offlineQueued: true };
}

export async function enqueueOfflineMutation<T>(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body: string | null
): Promise<T> {
  let bodyObj: Record<string, unknown> | null = null;
  if (body) {
    try {
      bodyObj = JSON.parse(body) as Record<string, unknown>;
    } catch {
      bodyObj = null;
    }
  }

  const tempId = -Date.now();
  const isUploadOnly =
    path === '/api/students/upload' ||
    path === '/api/staff/upload' ||
    path === '/api/public/admissions/upload';

  if (!isUploadOnly) {
    const queue = await getOfflineQueue();

    // If deleting a record created offline while still pending in queue, cancel its queued create/updates cleanly
    const idSeg = path.split('?')[0].split('/').pop();
    const numericTargetId = idSeg ? Number(idSeg) : NaN;
    if (method === 'DELETE' && Number.isFinite(numericTargetId) && numericTargetId < 0) {
      const matchingOfflineItems = queue.filter(
        (q) => q.tempId === numericTargetId || q.path.includes(String(numericTargetId))
      );
      if (matchingOfflineItems.length > 0) {
        for (const m of matchingOfflineItems) {
          await removeQueueItem(m.id);
        }
        return (await applyOptimisticCacheUpdate(path, method, bodyObj, tempId)) as T;
      }
    }

    const nextSeq = queue.length > 0 ? Math.max(...queue.map((q) => q.seq)) + 1 : 1;
    const item: OfflineQueueItem = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      seq: nextSeq,
      path,
      method,
      body,
      label: buildHumanLabel(method, path, bodyObj),
      createdAt: new Date().toISOString(),
      tempId: method === 'POST' ? tempId : undefined,
      status: 'pending',
    };
    await putQueueItem(item);
  }

  const optimistic = await applyOptimisticCacheUpdate(path, method, bodyObj, tempId);
  return optimistic as T;
}

function remapTempIdsInString(text: string | null, idMap: Map<number, number>): string | null {
  if (!text || idMap.size === 0) return text;
  let updated = text;
  for (const [tempId, realId] of idMap.entries()) {
    updated = updated.split(String(tempId)).join(String(realId));
  }
  return updated;
}

function remapTempIdsInPath(path: string, idMap: Map<number, number>): string {
  if (idMap.size === 0) return path;
  let updated = path;
  for (const [tempId, realId] of idMap.entries()) {
    updated = updated.split(String(tempId)).join(String(realId));
  }
  return updated;
}

export async function syncOfflineQueue(authToken: string | null): Promise<{
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
}> {
  if (activeSyncInFlight) {
    const snap = await getOfflineSnapshot();
    return { syncedCount: 0, failedCount: snap.failedCount, remainingCount: snap.pendingCount };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const snap = await getOfflineSnapshot();
    return { syncedCount: 0, failedCount: snap.failedCount, remainingCount: snap.pendingCount };
  }

  const items = await getOfflineQueue();
  const pendingItems = items.filter((i) => i.status === 'pending' || i.status === 'syncing');
  if (pendingItems.length === 0) {
    return { syncedCount: 0, failedCount: items.filter((i) => i.status === 'failed').length, remainingCount: 0 };
  }

  activeSyncInFlight = true;
  lastSyncMessage = `Syncing ${pendingItems.length} offline record(s) to server...`;
  emitSyncEvent();

  let syncedCount = 0;
  let failedCount = 0;
  const idMap = new Map<number, number>();

  try {
    for (const item of pendingItems) {
      await putQueueItem({ ...item, status: 'syncing', lastError: undefined });

      const resolvedPath = remapTempIdsInPath(item.path, idMap);
      const resolvedBody = remapTempIdsInString(item.body, idMap);

      // If DELETE targets an unresolved temporary offline ID that never existed on server, resolve silently
      if (item.method === 'DELETE' && /\/-\d+(\?.*)?$/.test(resolvedPath)) {
        await removeQueueItem(item.id);
        syncedCount += 1;
        continue;
      }

      const headers = new Headers();
      headers.set('x-offline-sync', '1');
      if (resolvedBody) headers.set('Content-Type', 'application/json');
      if (authToken) headers.set('Authorization', `Bearer ${authToken}`);

      try {
        const res = await fetch(resolvedPath, {
          method: item.method,
          headers,
          body: resolvedBody ?? undefined,
        });

        const text = await res.text();
        let data: Record<string, unknown> = {};
        if (text) {
          try {
            data = JSON.parse(text) as Record<string, unknown>;
          } catch {
            data = { error: text };
          }
        }

        if (res.ok || (item.method === 'DELETE' && res.status === 404)) {
          if (item.tempId !== undefined && res.ok) {
            const realEntity =
              (data.student as { id?: number } | undefined) ??
              (data.staffMember as { id?: number } | undefined) ??
              (data.staff as { id?: number } | undefined) ??
              (data.payment as { id?: number } | undefined) ??
              (data.expense as { id?: number } | undefined) ??
              (data.schoolClass as { id?: number } | undefined);
            if (realEntity && typeof realEntity.id === 'number' && realEntity.id > 0) {
              idMap.set(item.tempId, realEntity.id);
            }
          }
          await removeQueueItem(item.id);
          syncedCount += 1;
        } else if (res.status === 401) {
          await putQueueItem({
            ...item,
            status: 'pending',
            lastError: 'Please sign in while online to sync protected records.',
          });
          break;
        } else {
          const msg =
            typeof data.error === 'string' ? data.error : `Server rejected sync (${res.status})`;
          await putQueueItem({ ...item, status: 'failed', lastError: msg });
          failedCount += 1;
        }
      } catch {
        // Network dropped mid-sync; revert back to pending and retry next online event
        await putQueueItem({ ...item, status: 'pending', lastError: undefined });
        break;
      }
    }

    if (syncedCount > 0) {
      const nowStr = new Date().toISOString();
      try {
        localStorage.setItem(LS_LAST_SYNC_KEY, nowStr);
      } catch {
        // ignore
      }
      lastSyncMessage = `Synced ${syncedCount} offline record${syncedCount === 1 ? '' : 's'} to server.`;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(SYNC_COMPLETED_EVENT_NAME));
      }
    } else if (failedCount > 0) {
      lastSyncMessage = `${failedCount} offline change(s) need review before syncing.`;
    }
  } finally {
    activeSyncInFlight = false;
    emitSyncEvent();
  }

  const remaining = await getOfflineQueue();
  return {
    syncedCount,
    failedCount: remaining.filter((i) => i.status === 'failed').length,
    remainingCount: remaining.filter((i) => i.status !== 'failed').length,
  };
}

export async function prefetchOfflineCoreData(user: AuthUser, authToken: string | null): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (!authToken) return;

  const endpoints = ['/api/public/school-info', '/api/dashboard', '/api/classes', '/api/notifications'];
  if (hasPermission(user, 'students')) endpoints.push('/api/students');
  if (hasPermission(user, 'staff')) endpoints.push('/api/staff');
  if (hasPermission(user, 'finance')) endpoints.push('/api/finance', '/api/finance/terms', '/api/finance/setup');
  if (hasPermission(user, 'expenses')) endpoints.push('/api/expenses');
  if (hasPermission(user, 'staff_payments')) endpoints.push('/api/staff-payments');
  if (hasPermission(user, 'academics')) endpoints.push('/api/academics/subjects', '/api/academics?term_year=Term%201%202027');

  await Promise.all(
    endpoints.map(async (endpoint) => {
      try {
        const res = await fetch(endpoint, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (res.ok) {
          const json = await res.json();
          await setCachedApiResponse(endpoint, json);
        }
      } catch {
        // Best-effort offline warmup
      }
    })
  );
}
