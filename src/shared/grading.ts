export interface PleGradeResult {
  code: 'D1' | 'D2' | 'C3' | 'C4' | 'C5' | 'C6' | 'P7' | 'P8' | 'F9';
  points: number;
}

export interface PleAggregateSummary {
  english_grade: PleGradeResult['code'];
  math_grade: PleGradeResult['code'];
  science_grade: PleGradeResult['code'];
  sst_grade: PleGradeResult['code'];
  english_points: number;
  math_points: number;
  science_points: number;
  sst_points: number;
  total_marks: number;
  aggregate_score: number;
  division: 'Division 1' | 'Division 2' | 'Division 3' | 'Division 4' | 'Division U';
}

export function scoreToPleGrade(rawScore: number): PleGradeResult {
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  if (score >= 90) return { code: 'D1', points: 1 };
  if (score >= 80) return { code: 'D2', points: 2 };
  if (score >= 70) return { code: 'C3', points: 3 };
  if (score >= 60) return { code: 'C4', points: 4 };
  if (score >= 55) return { code: 'C5', points: 5 };
  if (score >= 50) return { code: 'C6', points: 6 };
  if (score >= 45) return { code: 'P7', points: 7 };
  if (score >= 40) return { code: 'P8', points: 8 };
  return { code: 'F9', points: 9 };
}

export function calculatePleResults(
  english: number,
  math: number,
  science: number,
  sst: number
): PleAggregateSummary {
  const eScore = Math.max(0, Math.min(100, Math.round(english)));
  const mScore = Math.max(0, Math.min(100, Math.round(math)));
  const scScore = Math.max(0, Math.min(100, Math.round(science)));
  const ssScore = Math.max(0, Math.min(100, Math.round(sst)));

  const e = scoreToPleGrade(eScore);
  const m = scoreToPleGrade(mScore);
  const sc = scoreToPleGrade(scScore);
  const ss = scoreToPleGrade(ssScore);

  const total_marks = eScore + mScore + scScore + ssScore;
  const aggregate_score = e.points + m.points + sc.points + ss.points;
  const pointsList = [e.points, m.points, sc.points, ss.points];
  const f9Count = pointsList.filter((p) => p === 9).length;
  const passCount = pointsList.filter((p) => p <= 8).length;

  let division: PleAggregateSummary['division'] = 'Division U';

  if (aggregate_score >= 4 && aggregate_score <= 12 && f9Count === 0 && e.points <= 6 && m.points <= 6) {
    division = 'Division 1';
  } else if (aggregate_score <= 23 && f9Count === 0) {
    division = 'Division 2';
  } else if (aggregate_score <= 29 && passCount >= 3) {
    division = 'Division 3';
  } else if (aggregate_score <= 34 && passCount >= 1) {
    division = 'Division 4';
  } else {
    division = 'Division U';
  }

  return {
    english_grade: e.code,
    math_grade: m.code,
    science_grade: sc.code,
    sst_grade: ss.code,
    english_points: e.points,
    math_points: m.points,
    science_points: sc.points,
    sst_points: ss.points,
    total_marks,
    aggregate_score,
    division,
  };
}

export function formatUgx(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return 'UGX 0';
  }
  return `UGX ${Math.round(amount).toLocaleString('en-UG')}`;
}

const ONES = [
  '',
  'ONE',
  'TWO',
  'THREE',
  'FOUR',
  'FIVE',
  'SIX',
  'SEVEN',
  'EIGHT',
  'NINE',
  'TEN',
  'ELEVEN',
  'TWELVE',
  'THIRTEEN',
  'FOURTEEN',
  'FIFTEEN',
  'SIXTEEN',
  'SEVENTEEN',
  'EIGHTEEN',
  'NINETEEN',
];

const TENS = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];

function chunkToWords(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} HUNDRED`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)]);
    if (n % 10 > 0) parts.push(ONES[n % 10]);
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(' ');
}

export function numberToUgxWords(amount: number | null | undefined): string {
  const value = Math.max(0, Math.round(Number(amount) || 0));
  if (value === 0) return 'ZERO SHILLINGS ONLY.';

  const scales = [
    { divisor: 1_000_000_000, label: 'BILLION' },
    { divisor: 1_000_000, label: 'MILLION' },
    { divisor: 1_000, label: 'THOUSAND' },
    { divisor: 1, label: '' },
  ];

  let remainder = value;
  const parts: string[] = [];
  for (const { divisor, label } of scales) {
    if (remainder >= divisor) {
      const chunk = Math.floor(remainder / divisor);
      remainder %= divisor;
      if (chunk > 0) {
        const words = chunkToWords(chunk);
        parts.push(label ? `${words} ${label}` : words);
      }
    }
  }

  return `${parts.join(' ')} SHILLINGS ONLY.`;
}

export function parseTermYear(termYear: string): { termLabel: string; yearLabel: string } {
  const raw = String(termYear || '').trim();
  const yearMatch = raw.match(/\b(19\d{2}|20\d{2})\b/);
  const yearLabel = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  const cleanedTerm = raw.replace(/\b(19\d{2}|20\d{2})\b/, '').trim();

  if (/\b(1|one)\b/i.test(cleanedTerm)) return { termLabel: 'TERM ONE', yearLabel };
  if (/\b(2|two)\b/i.test(cleanedTerm)) return { termLabel: 'TERM TWO', yearLabel };
  if (/\b(3|three)\b/i.test(cleanedTerm)) return { termLabel: 'TERM THREE', yearLabel };

  return {
    termLabel: (cleanedTerm || 'TERM TWO').toUpperCase(),
    yearLabel,
  };
}

export function isUpperPrimaryEligible(classLabel: string): boolean {
  return /^P\s*[67]\b/i.test(String(classLabel || '').trim());
}

export function defaultTeacherRemark(totalScore: number): string {
  const s = Math.round(Number(totalScore) || 0);
  if (s >= 90) return 'Excellent, keep it up';
  if (s >= 80) return 'Very good work';
  if (s >= 70) return 'Good performance';
  if (s >= 60) return 'Satisfactory effort';
  if (s >= 50) return 'Fair, work harder';
  if (s >= 40) return 'Needs more practice';
  return 'Put in serious effort';
}

