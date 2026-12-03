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
