import { formatUgx, numberToUgxWords, parseTermYear } from './grading.ts';
import type { FinancePayment } from './types.ts';

function escPdf(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/);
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
  return lines.length > 0 ? lines : [''];
}

/**
 * Generates a crisp standalone PDF 1.4 Official School Payment Receipt
 * matching the Hanna Islamic Primary School receipt layout and downloads it directly.
 */
export function downloadReceiptPdf(
  receipt: FinancePayment,
  totals: { termlyFee: number; totalPaid: number; balance: number }
): void {
  const { termLabel, yearLabel } = parseTermYear(receipt.term_year);
  const words = numberToUgxWords(receipt.amount_paid);
  const wordsLines = wrapText(`Amount in Words: ${words}`, 74);

  // A4 Portrait: 595 x 842 points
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
    cmds.push(`${fillRgb(fr, fg, fb)} ${strokeRgb(sr, sg, sb)} 0.8 w ${x} ${y} ${w} ${h} re B`);
  };

  const text = (
    x: number,
    y: number,
    size: number,
    font: 'F1' | 'F2',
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
    font: 'F1' | 'F2',
    r: number,
    g: number,
    b: number,
    value: string
  ) => {
    // Approximate average character width factor for Helvetica
    const charFactor = font === 'F2' ? 0.56 : 0.51;
    const estWidth = value.length * size * charFactor;
    const x = Math.max(48, Math.round(centerX - estWidth / 2));
    text(x, y, size, font, r, g, b, value);
  };

  // Card Frame
  const cardX = 48;
  const cardW = 499;
  const cardTop = 785;
  const cardBottom = 215;
  const cardH = cardTop - cardBottom;

  // Outer card background & border
  rectBox(cardX, cardBottom, cardW, cardH, 1, 1, 1, 0.85, 0.88, 0.92);

  // Top Royal Blue Accent Bar (#0B63CE)
  rectFill(cardX, cardTop - 6, cardW, 6, 0.043, 0.388, 0.808);
  // Bottom Emerald Green Accent Bar (#0A8F3E)
  rectFill(cardX, cardBottom, cardW, 6, 0.039, 0.561, 0.243);

  const cx = cardX + cardW / 2;

  // Simple Emblem Ring
  cmds.push(`${strokeRgb(0.08, 0.35, 0.2)} 1.2 w`);
  // Circle approximation with 4 Bezier segments around (cx, 738), r=20
  const ex = cx;
  const ey = 738;
  const r = 19;
  const k = r * 0.5523;
  cmds.push(
    `${ex} ${ey + r} m ${ex + k} ${ey + r} ${ex + r} ${ey + k} ${ex + r} ${ey} c ` +
      `${ex + r} ${ey - k} ${ex + k} ${ey - r} ${ex} ${ey - r} c ` +
      `${ex - k} ${ey - r} ${ex - r} ${ey - k} ${ex - r} ${ey} c ` +
      `${ex - r} ${ey + k} ${ex - k} ${ey + r} ${ex} ${ey + r} c S`
  );
  centeredText(cx, 735, 7, 'F2', 0.08, 0.35, 0.2, 'HIPS');

  // School Name, PO Box, Receipt Title Badge
  centeredText(cx, 696, 15, 'F2', 0.043, 0.306, 0.635, 'HANNA ISLAMIC PRIMARY SCHOOL');
  centeredText(cx, 680, 9.5, 'F1', 0.32, 0.36, 0.42, 'P.O BOX 1, BUTALEJA UGANDA');

  // Official Receipt Label Box
  rectBox(cx - 105, 652, 210, 19, 0.92, 0.98, 0.94, 0.72, 0.89, 0.78);
  centeredText(cx, 658.5, 8.5, 'F2', 0.06, 0.45, 0.25, 'OFFICIAL SCHOOL PAYMENT RECEIPT');

  // Dashed horizontal line
  cmds.push(`${strokeRgb(0.8, 0.84, 0.88)} 0.8 w [4 3] 0 d ${cardX + 20} 638 m ${cardX + cardW - 20} 638 l S [] 0 d`);

  // Metadata Rows
  const innerX = cardX + 20;
  const innerW = cardW - 40; // 459

  const drawFieldBox = (x: number, y: number, w: number, h: number, label: string, val: string) => {
    rectBox(x, y, w, h, 0.975, 0.982, 0.99, 0.88, 0.91, 0.94);
    text(x + 9, y + 10, 9.5, 'F2', 0.12, 0.16, 0.22, `${label}:`);
    const labelOffset = Math.max(40, (label.length + 1) * 5.6 + 12);
    text(x + labelOffset, y + 10, 9.5, 'F1', 0.15, 0.19, 0.25, val);
  };

  // Row 1: Receipt No | Date
  const halfW = (innerW - 10) / 2;
  drawFieldBox(innerX, 594, halfW, 28, 'Receipt No', receipt.receipt_number);
  drawFieldBox(innerX + halfW + 10, 594, halfW, 28, 'Date', receipt.payment_date);

  // Row 2: Student ID | Class | Term
  const col3W = (innerW - 20) / 3;
  drawFieldBox(innerX, 558, col3W, 28, 'Student ID', receipt.admission_number);
  drawFieldBox(innerX + col3W + 10, 558, col3W, 28, 'Class', receipt.class_label.toUpperCase());
  drawFieldBox(innerX + (col3W + 10) * 2, 558, col3W, 28, 'Term', termLabel);

  // Row 3: Year | Full Name
  const yearW = 165;
  const nameW = innerW - yearW - 10;
  drawFieldBox(innerX, 522, yearW, 28, 'Year', yearLabel);
  drawFieldBox(innerX + yearW + 10, 522, nameW, 28, 'Full Name', receipt.student_name.toUpperCase());

  // Highlighted Amount Paid Box
  rectBox(innerX, 464, innerW, 44, 0.91, 0.97, 0.93, 0.65, 0.86, 0.72);
  centeredText(cx, 481, 13.5, 'F2', 0.06, 0.45, 0.25, `Amount Paid: ${formatUgx(receipt.amount_paid)}`);

  // Amount in Words Warm Cream Box
  const wordsBoxH = wordsLines.length > 1 ? 42 : 30;
  const wordsBoxY = 464 - 12 - wordsBoxH;
  rectBox(innerX, wordsBoxY, innerW, wordsBoxH, 0.996, 0.968, 0.922, 0.95, 0.85, 0.7);
  wordsLines.forEach((line, idx) => {
    const lineY = wordsBoxY + wordsBoxH - 18 - idx * 13;
    if (idx === 0) {
      text(innerX + 10, lineY, 9.5, 'F2', 0.14, 0.16, 0.2, 'Amount in Words:');
      text(innerX + 106, lineY, 9.5, 'F1', 0.18, 0.2, 0.25, line.replace(/^Amount in Words:\s*/, ''));
    } else {
      text(innerX + 10, lineY, 9.5, 'F1', 0.18, 0.2, 0.25, line);
    }
  });

  // Financial Summary 2x2 Grid
  const gridRow1Y = wordsBoxY - 40;
  const gridRow2Y = gridRow1Y - 36;
  drawFieldBox(innerX, gridRow1Y, halfW, 28, 'Total Fees', formatUgx(totals.termlyFee));
  drawFieldBox(innerX + halfW + 10, gridRow1Y, halfW, 28, 'Total Paid', formatUgx(totals.totalPaid));
  drawFieldBox(innerX, gridRow2Y, halfW, 28, 'Balance', formatUgx(totals.balance));
  drawFieldBox(innerX + halfW + 10, gridRow2Y, halfW, 28, 'Payment Method', receipt.payment_method);

  // Signatures Row
  const sigY = gridRow2Y - 46;
  text(innerX, sigY, 9.5, 'F1', 0.25, 0.29, 0.35, 'Bursar Signature: ______________________');
  text(innerX + innerW - 195, sigY, 9.5, 'F1', 0.25, 0.29, 0.35, 'School Stamp: ______________________');

  const streamContent = cmds.join('\n');

  // Build PDF 1.4 objects with accurate byte offsets
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Receipt_${receipt.receipt_number.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
