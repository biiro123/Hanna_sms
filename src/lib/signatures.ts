import { apiFetch } from './api.ts';

export interface SchoolSignatures {
  bursar_signature: string | null;
  headteacher_signature: string | null;
}

const CACHE_KEY = 'hanna_sms_school_signatures_v1';

export function getCachedSchoolSignatures(): SchoolSignatures {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SchoolSignatures>;
      return {
        bursar_signature: typeof parsed.bursar_signature === 'string' && parsed.bursar_signature ? parsed.bursar_signature : null,
        headteacher_signature:
          typeof parsed.headteacher_signature === 'string' && parsed.headteacher_signature
            ? parsed.headteacher_signature
            : null,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { bursar_signature: null, headteacher_signature: null };
}

function setCachedSchoolSignatures(sigs: SchoolSignatures): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(sigs));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent('hanna-signatures-updated', { detail: sigs }));
}

export async function fetchSchoolSignatures(): Promise<SchoolSignatures> {
  try {
    const data = await apiFetch<SchoolSignatures>('/api/public/school-signatures');
    const normalized: SchoolSignatures = {
      bursar_signature: data?.bursar_signature || null,
      headteacher_signature: data?.headteacher_signature || null,
    };
    setCachedSchoolSignatures(normalized);
    return normalized;
  } catch {
    return getCachedSchoolSignatures();
  }
}

export async function uploadSchoolSignatureFile(
  role: 'bursar' | 'headteacher',
  file: File
): Promise<SchoolSignatures> {
  const dataBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected signature image file.'));
    reader.readAsDataURL(file);
  });

  const updated = await apiFetch<SchoolSignatures>('/api/settings/signatures', {
    method: 'POST',
    body: JSON.stringify({ role, dataBase64 }),
  });
  const normalized: SchoolSignatures = {
    bursar_signature: updated?.bursar_signature || null,
    headteacher_signature: updated?.headteacher_signature || null,
  };
  setCachedSchoolSignatures(normalized);
  return normalized;
}

export async function deleteSchoolSignature(role: 'bursar' | 'headteacher'): Promise<SchoolSignatures> {
  const updated = await apiFetch<SchoolSignatures>(`/api/settings/signatures/${role}`, {
    method: 'DELETE',
  });
  const normalized: SchoolSignatures = {
    bursar_signature: updated?.bursar_signature || null,
    headteacher_signature: updated?.headteacher_signature || null,
  };
  setCachedSchoolSignatures(normalized);
  return normalized;
}
