import { sourceToEmbeddedJpeg } from './idCardPdf.ts';
import type { StudentReportCardResponse } from './types.ts';

function escPdf(text: string): string {
  return String(text || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['—'];
}

export interface EmbeddedJpegPhoto {
  bytes: Uint8Array;
  width: number;
  height: number;
}

/**
 * Generates and downloads an official A4 PDF End-of-Term Student Report Card
 * including passport photo (if available), Mid-Term (40%) + End-of-Term (60%) table,
 * P6/P7-only grading/aggregates/divisions, and Class Teacher & Headteacher remarks/signatures.
 */
export async function downloadReportCardPdf(
  data: StudentReportCardResponse,
  photo?: EmbeddedJpegPhoto | null
): Promise<void> {
  const logoJpeg = await sourceToEmbeddedJpeg('/assets/aistudio/logo_3decd228.jpg', 160, 160);
  const { student, report_card, subjects, summary, eligible_for_ple_grading } = data;
  const cmds: string[] = [];

  const fillRgb = (r: number, g: number, b: number) => `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`;
  const strokeRgb = (r: number, g: number, b: number) => `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`;

  const rectFill = (x: number, y: number, w: number, h: number, r: number, g: number, b: number) => {
    cmds.push(`${fillRgb(r, g, b)} ${x} ${y} ${w} ${h} re f`);
  };

  const rectBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    fr: number,
    fg: number,
    fb: number,
    sr: number,
    sg: number,
    sb: number
  ) => {
    cmds.push(`${fillRgb(fr, fg, fb)} ${strokeRgb(sr, sg, sb)} 0.75 w ${x} ${y} ${w} ${h} re B`);
  };

  const text = (
    x: number,
    y: number,
    size: number,
    font: 'F1' | 'F2' | 'F3',
    r: number,
    g: number,
    b: number,
    value: string
  ) => {
    cmds.push(`BT /${font} ${size} Tf ${fillRgb(r, g, b)} ${x} ${y} Td (${escPdf(value)}) Tj ET`);
  };

  const centeredText = (
    centerX: number,
    y: number,
    size: number,
    font: 'F1' | 'F2' | 'F3',
    r: number,
    g: number,
    b: number,
    value: string
  ) => {
    const charFactor = font === 'F2' ? 0.56 : 0.5;
    const estWidth = value.length * size * charFactor;
    const x = Math.max(36, Math.round(centerX - estWidth / 2));
    text(x, y, size, font, r, g, b, value);
  };

  // A4 Portrait: 595 x 842
  const left = 36;
  const width = 523;
  const top = 808;
  const bottom = 36;

  // Outer border frame
  rectBox(left, bottom, width, top - bottom, 1, 1, 1, 0.78, 0.82, 0.88);
  rectFill(left, top - 6, width, 6, 0.086, 0.725, 0.549); // Green top bar
  rectFill(left, bottom, width, 5, 0.043, 0.388, 0.808); // Blue bottom bar

  const cx = left + width / 2;

  // Official Hanna Islamic Primary School Crest (top left)
  if (logoJpeg) {
    rectBox(left + 16, top - 69, 46, 46, 1, 1, 1, 0.84, 0.88, 0.86);
    cmds.push(`q 42 0 0 42 ${(left + 18).toFixed(1)} ${(top - 67).toFixed(1)} cm /ImLogo Do Q`);
  } else {
    const ex = left + 42;
    const ey = top - 45;
    const er = 21;
    const drawCirclePath = (cx0: number, cy0: number, rad: number) => {
      const k0 = rad * 0.5523;
      return (
        `${cx0} ${cy0 + rad} m ${cx0 + k0} ${cy0 + rad} ${cx0 + rad} ${cy0 + k0} ${cx0 + rad} ${cy0} c ` +
        `${cx0 + rad} ${cy0 - k0} ${cx0 + k0} ${cy0 - rad} ${cx0} ${cy0 - rad} c ` +
        `${cx0 - k0} ${cy0 - rad} ${cx0 - rad} ${cy0 - k0} ${cx0 - rad} ${cy0} c ` +
        `${cx0 - rad} ${cy0 + k0} ${cx0 - k0} ${cy0 + rad} ${cx0} ${cy0 + rad} c`
      );
    };
    cmds.push(`1 1 1 rg ${strokeRgb(0.106, 0.318, 0.176)} 1.1 w ${drawCirclePath(ex, ey, er)} B`);
    centeredText(ex, ey + 2, 3.8, 'F2', 0.106, 0.318, 0.176, 'HANNA ISLAMIC');
    rectBox(ex - 18, ey - er - 1, 36, 7.2, 1, 1, 1, 0.106, 0.318, 0.176);
    centeredText(ex, ey - er + 1.4, 3.1, 'F2', 0.106, 0.318, 0.176, 'With Kuran We Live');
  }

  // School Header
  centeredText(cx, top - 30, 14.5, 'F2', 0.075, 0.325, 0.196, 'HANNA ISLAMIC PRIMARY SCHOOL');
  centeredText(cx, top - 45, 9, 'F1', 0.3, 0.34, 0.4, 'P.O BOX 1, BUTALEJA UGANDA');
  rectBox(cx - 125, top - 69, 250, 17, 0.92, 0.98, 0.94, 0.65, 0.85, 0.72);
  centeredText(cx, top - 63, 8.5, 'F2', 0.075, 0.325, 0.196, `END OF TERM REPORT CARD - ${report_card.term_year.toUpperCase()}`);

  // Passport Photo Box (top-right inside header area)
  const photoW = 64;
  const photoH = 74;
  const photoX = left + width - photoW - 14;
  const photoY = top - 92;
  rectBox(photoX, photoY, photoW, photoH, 0.97, 0.98, 0.99, 0.72, 0.77, 0.83);
  if (photo) {
    cmds.push(`q ${photoW - 4} 0 0 ${photoH - 4} ${photoX + 2} ${photoY + 2} cm /Im1 Do Q`);
  } else {
    centeredText(photoX + photoW / 2, photoY + 40, 6.5, 'F2', 0.45, 0.5, 0.55, 'PASSPORT');
    centeredText(photoX + photoW / 2, photoY + 30, 6.5, 'F2', 0.45, 0.5, 0.55, 'PHOTO');
  }

  // Student Details Grid (left of passport photo)
  const infoX = left + 14;
  const infoW = photoX - infoX - 10;
  const row1Y = top - 118;
  const row2Y = row1Y - 22;
  const row3Y = row2Y - 22;

  const drawInfoCell = (x: number, y: number, w: number, label: string, val: string) => {
    rectBox(x, y, w, 19, 0.98, 0.985, 0.992, 0.86, 0.89, 0.93);
    text(x + 6, y + 6.5, 7.5, 'F2', 0.25, 0.3, 0.38, `${label}:`);
    const offset = Math.min(w - 40, Math.max(46, label.length * 4.5 + 14));
    text(x + offset, y + 6.5, 7.8, 'F1', 0.08, 0.12, 0.18, val.slice(0, 32));
  };

  drawInfoCell(infoX, row1Y, infoW * 0.58, 'Student Name', student.full_name.toUpperCase());
  drawInfoCell(infoX + infoW * 0.58 + 6, row1Y, infoW * 0.42 - 6, 'Adm No', student.admission_number);

  drawInfoCell(infoX, row2Y, infoW * 0.42, 'Class', student.class_label);
  drawInfoCell(infoX + infoW * 0.42 + 6, row2Y, infoW * 0.26 - 6, 'Gender', student.gender);
  drawInfoCell(infoX + infoW * 0.68 + 6, row2Y, infoW * 0.32 - 6, 'Conduct', report_card.conduct || 'Good');

  drawInfoCell(infoX, row3Y, infoW * 0.58, 'Guardian', `${student.guardian_name} (${student.guardian_phone})`);
  drawInfoCell(infoX + infoW * 0.58 + 6, row3Y, infoW * 0.42 - 6, 'Class Pos', report_card.class_position || `${data.class_size} pupils`);

  // Marks Table
  const tableX = left + 14;
  const tableW = width - 28; // 495
  let cursorY = row3Y - 14;

  // Columns
  const cols = eligible_for_ple_grading
    ? [
        { label: 'SUBJECT', w: 128, align: 'left' as const },
        { label: 'MID (40%)', w: 52, align: 'right' as const },
        { label: 'EOT (60%)', w: 52, align: 'right' as const },
        { label: 'TOTAL (100)', w: 60, align: 'right' as const },
        { label: 'GRADE', w: 45, align: 'center' as const },
        { label: "TEACHER'S REMARKS", w: 124, align: 'left' as const },
        { label: 'INIT.', w: 34, align: 'center' as const },
      ]
    : [
        { label: 'SUBJECT', w: 146, align: 'left' as const },
        { label: 'MID (40%)', w: 56, align: 'right' as const },
        { label: 'EOT (60%)', w: 56, align: 'right' as const },
        { label: 'TOTAL (100)', w: 66, align: 'right' as const },
        { label: "TEACHER'S REMARKS", w: 135, align: 'left' as const },
        { label: 'INIT.', w: 36, align: 'center' as const },
      ];

  // Table Header Row
  const headerH = 22;
  cursorY -= headerH;
  rectBox(tableX, cursorY, tableW, headerH, 0.043, 0.388, 0.808, 0.043, 0.388, 0.808);
  let colX = tableX;
  for (const c of cols) {
    if (c.align === 'left') text(colX + 6, cursorY + 7.5, 7.5, 'F2', 1, 1, 1, c.label);
    else if (c.align === 'center') centeredText(colX + c.w / 2, cursorY + 7.5, 7.5, 'F2', 1, 1, 1, c.label);
    else text(colX + c.w - 42, cursorY + 7.5, 7.5, 'F2', 1, 1, 1, c.label);
    colX += c.w;
  }

  // Table Body Rows
  const rowH = 22;
  subjects.forEach((sub, idx) => {
    cursorY -= rowH;
    const bg = idx % 2 === 0 ? 1 : 0.975;
    rectBox(tableX, cursorY, tableW, rowH, bg, bg, bg === 1 ? 1 : 0.985, 0.85, 0.88, 0.92);

    const cells = eligible_for_ple_grading
      ? [
          sub.subject_name,
          String(Math.round(sub.mid_term_score)),
          String(Math.round(sub.end_term_score)),
          String(Math.round(sub.total_score)),
          sub.grade || '—',
          sub.teacher_remark || '—',
          sub.teacher_initials || '—',
        ]
      : [
          sub.subject_name,
          String(Math.round(sub.mid_term_score)),
          String(Math.round(sub.end_term_score)),
          String(Math.round(sub.total_score)),
          sub.teacher_remark || '—',
          sub.teacher_initials || '—',
        ];

    let xPos = tableX;
    cols.forEach((c, cIdx) => {
      const val = cells[cIdx];
      const isBold = cIdx === 0 || cIdx === 3 || (eligible_for_ple_grading && cIdx === 4);
      if (c.align === 'left') {
        text(xPos + 6, cursorY + 7.5, 8, isBold ? 'F2' : 'F1', 0.1, 0.14, 0.2, val.slice(0, 26));
      } else if (c.align === 'center') {
        centeredText(xPos + c.w / 2, cursorY + 7.5, 8, isBold ? 'F2' : 'F1', 0.043, 0.306, 0.635, val);
      } else {
        text(xPos + c.w - 22, cursorY + 7.5, 8, isBold ? 'F2' : 'F1', 0.1, 0.14, 0.2, val);
      }
      xPos += c.w;
    });
  });

  // Summary Strip
  cursorY -= 36;
  const sumCols = eligible_for_ple_grading ? 4 : 2;
  const sumBoxW = (tableW - (sumCols - 1) * 8) / sumCols;
  const sumItems: Array<{ label: string; value: string }> = [
    { label: 'TOTAL MARKS', value: `${summary.total_marks} / ${summary.max_marks}` },
    { label: 'AVERAGE SCORE', value: `${summary.average_score}%` },
  ];
  if (eligible_for_ple_grading) {
    sumItems.push(
      { label: 'AGGREGATE (4-36)', value: summary.aggregate_score !== null ? String(summary.aggregate_score) : 'N/A' },
      { label: 'DIVISION', value: summary.division || 'N/A' }
    );
  }

  sumItems.forEach((item, idx) => {
    const bx = tableX + idx * (sumBoxW + 8);
    rectBox(bx, cursorY, sumBoxW, 28, 0.93, 0.97, 0.95, 0.72, 0.87, 0.78);
    centeredText(bx + sumBoxW / 2, cursorY + 17, 6.8, 'F2', 0.3, 0.36, 0.42, item.label);
    centeredText(bx + sumBoxW / 2, cursorY + 6, 9.5, 'F2', 0.06, 0.42, 0.22, item.value);
  });

  // Grading key (ONLY P6 & P7)
  if (eligible_for_ple_grading) {
    cursorY -= 18;
    rectBox(tableX, cursorY, tableW, 14, 0.98, 0.985, 0.99, 0.88, 0.9, 0.93);
    centeredText(
      cx,
      cursorY + 4.5,
      6.6,
      'F1',
      0.3,
      0.35,
      0.42,
      'UNEB PLE SCALE (P6 & P7 ONLY): D1 (90-100) | D2 (80-89) | C3 (70-79) | C4 (60-69) | C5 (55-59) | C6 (50-54) | P7 (45-49) | P8 (40-44) | F9 (0-39)'
    );
  } else {
    cursorY -= 18;
    rectBox(tableX, cursorY, tableW, 14, 0.98, 0.985, 0.99, 0.88, 0.9, 0.93);
    centeredText(
      cx,
      cursorY + 4.5,
      6.8,
      'F1',
      0.35,
      0.4,
      0.46,
      'Assessment Weighting: Mid-Term Exams (40%) + End-of-Term Exams (60%) = Total (100%). Aggregates & Divisions apply to P6 & P7 only.'
    );
  }

  // Class Teacher Comment & Signature Box
  cursorY -= 66;
  rectBox(tableX, cursorY, tableW, 56, 0.99, 0.993, 0.997, 0.84, 0.87, 0.91);
  text(tableX + 8, cursorY + 42, 8, 'F2', 0.08, 0.25, 0.48, "CLASS TEACHER'S COMMENT:");
  const ctLines = wrapText(report_card.class_teacher_comment || 'Good progress.', 78);
  ctLines.slice(0, 2).forEach((ln, idx) => {
    text(tableX + 10, cursorY + 29 - idx * 10, 8, 'F1', 0.14, 0.18, 0.24, ln);
  });
  text(
    tableX + 8,
    cursorY + 7,
    7.5,
    'F2',
    0.22,
    0.26,
    0.32,
    `Class Teacher: ${report_card.class_teacher_name || 'Class Teacher'}`
  );
  text(tableX + 260, cursorY + 7, 8, 'F3', 0.043, 0.306, 0.635, `${(report_card.class_teacher_name || 'CT').split(' ').slice(-1)[0]}`);
  text(tableX + 240, cursorY + 6, 7.5, 'F1', 0.3, 0.35, 0.4, 'Signature: ______________________');

  // Headteacher Comment & Signature Box
  cursorY -= 68;
  rectBox(tableX, cursorY, tableW, 58, 0.99, 0.993, 0.997, 0.84, 0.87, 0.91);
  text(tableX + 8, cursorY + 44, 8, 'F2', 0.075, 0.325, 0.196, "HEADTEACHER'S COMMENT:");
  const htLines = wrapText(report_card.headteacher_comment || 'Keep working hard.', 78);
  htLines.slice(0, 2).forEach((ln, idx) => {
    text(tableX + 10, cursorY + 31 - idx * 10, 8, 'F1', 0.14, 0.18, 0.24, ln);
  });
  text(
    tableX + 8,
    cursorY + 8,
    7.5,
    'F2',
    0.22,
    0.26,
    0.32,
    `Headteacher: ${report_card.headteacher_name || 'Wanjoga Muhamedi'}`
  );
  text(tableX + 260, cursorY + 8, 8, 'F3', 0.075, 0.325, 0.196, `${(report_card.headteacher_name || 'HT').split(' ').slice(-1)[0]}`);
  text(tableX + 240, cursorY + 7, 7.5, 'F1', 0.3, 0.35, 0.4, 'Signature: ______________________');

  // Footer Bar: Next Term Begins + Official Stamp
  cursorY -= 30;
  text(tableX + 4, cursorY + 10, 8, 'F2', 0.12, 0.16, 0.22, `Next Term Begins: ${report_card.next_term_begins || '2026-09-07'}`);
  text(tableX + 250, cursorY + 10, 8, 'F1', 0.3, 0.34, 0.4, 'Official School Stamp: __________________________');

  const streamContent = cmds.join('\n');

  // Assemble PDF binary cleanly (with optional /Im1 JPEG XObject for Student Passport Photo and /ImLogo for School Crest)
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLen = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteLen += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLen += b.length;
  };

  pushStr('%PDF-1.4\n');

  const addObjStr = (num: number, body: string) => {
    offsets[num] = byteLen;
    pushStr(`${num} 0 obj\n${body}\nendobj\n`);
  };

  const xObjs: string[] = [];
  let nextObj = 8;
  const photoObjId = photo ? nextObj++ : null;
  if (photoObjId) xObjs.push(`/Im1 ${photoObjId} 0 R`);
  const logoObjId = logoJpeg ? nextObj++ : null;
  if (logoObjId) xObjs.push(`/ImLogo ${logoObjId} 0 R`);

  addObjStr(1, '<< /Type /Catalog /Pages 2 0 R >>');
  addObjStr(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  const xObjRef = xObjs.length > 0 ? ` /XObject << ${xObjs.join(' ')} >>` : '';
  addObjStr(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >>${xObjRef} >> >>`
  );
  addObjStr(4, `<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream`);
  addObjStr(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  addObjStr(6, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  addObjStr(7, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>');

  const totalObjs = nextObj - 1;
  if (photo && photoObjId) {
    offsets[photoObjId] = byteLen;
    pushStr(
      `${photoObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${photo.width} /Height ${photo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${photo.bytes.length} >>\nstream\n`
    );
    pushBytes(photo.bytes);
    pushStr('\nendstream\nendobj\n');
  }
  if (logoJpeg && logoObjId) {
    offsets[logoObjId] = byteLen;
    pushStr(
      `${logoObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${logoJpeg.width} /Height ${logoJpeg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logoJpeg.bytes.length} >>\nstream\n`
    );
    pushBytes(logoJpeg.bytes);
    pushStr('\nendstream\nendobj\n');
  }

  const xrefOffset = byteLen;
  pushStr(`xref\n0 ${totalObjs + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i <= totalObjs; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const blob = new Blob(chunks as BlobPart[], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeAdm = student.admission_number.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeTerm = report_card.term_year.replace(/[^a-zA-Z0-9_-]/g, '_');
  link.download = `ReportCard_${safeAdm}_${safeTerm}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
