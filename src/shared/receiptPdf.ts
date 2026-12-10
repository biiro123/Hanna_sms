import { formatUgx, numberToUgxWords, parseTermYear } from './grading.ts';
import { getAccountNameForCategory, type FinancePayment, type StaffPayment } from './types.ts';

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
  const categoryLabel = receipt.payment_category || 'Tuition Fees';
  const accountLabel = receipt.account_name || getAccountNameForCategory(categoryLabel);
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
  const cardBottom = 195;
  const cardH = cardTop - cardBottom;

  // Outer card background & border
  rectBox(cardX, cardBottom, cardW, cardH, 1, 1, 1, 0.85, 0.88, 0.92);

  // Top Royal Blue Accent Bar (#0B63CE)
  rectFill(cardX, cardTop - 6, cardW, 6, 0.043, 0.388, 0.808);
  // Bottom Emerald Green Accent Bar (#0A8F3E)
  rectFill(cardX, cardBottom, cardW, 6, 0.039, 0.561, 0.243);

  const cx = cardX + cardW / 2;

  // Official Hanna Islamic Primary School Crest
  const ex = cx;
  const ey = 740;
  const er = 20;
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
  cmds.push(`${strokeRgb(0.106, 0.318, 0.176)} 1.2 w ${drawCirclePath(ex, ey, er - 2.2)} S`);
  centeredText(ex, ey + 10.6, 3.6, 'F2', 0.106, 0.318, 0.176, 'HANNA ISLAMIC');
  centeredText(ex, ey + 7.1, 3.1, 'F2', 0.106, 0.318, 0.176, 'PRIMARY SCHOOL');
  cmds.push(
    `0.106 0.318 0.176 rg ${ex - 4.2} ${ey + 3.5} m ${ex - 11} ${ey + 3} ${ex - 11} ${ey - 5} ${ex - 4.2} ${ey - 5.5} c ` +
      `${ex - 7.8} ${ey - 3.8} ${ex - 7.8} ${ey + 1.8} ${ex - 4.2} ${ey + 3.5} c f`
  );
  cmds.push(`0.106 0.318 0.176 rg ${drawCirclePath(ex - 4.4, ey - 1, 1.2)} f`);
  cmds.push(`0.42 0.22 0.1 RG 1.1 w ${ex + 1} ${ey - 4.2} m ${ex + 12} ${ey - 7.5} l ${ex + 12} ${ey - 4.2} m ${ex + 1} ${ey - 7.5} l S`);
  cmds.push(
    `1 0.99 0.94 rg 0.45 0.22 0.08 RG 0.8 w ${ex - 0.8} ${ey + 2} m ${ex + 6.2} ${ey + 0.5} l ${ex + 13.5} ${ey + 2} l ` +
      `${ex + 12.5} ${ey - 3.8} l ${ex + 6.2} ${ey - 5.2} l ${ex} ${ey - 3.8} l h B`
  );
  rectBox(ex - 17, ey - er - 1, 34, 7, 1, 1, 1, 0.106, 0.318, 0.176);
  centeredText(ex, ey - er + 1.2, 3.0, 'F2', 0.106, 0.318, 0.176, 'With Kuran We Live');

  // School Name, PO Box, Receipt Title Badge
  centeredText(cx, 696, 15, 'F2', 0.043, 0.306, 0.635, 'HANNA ISLAMIC PRIMARY SCHOOL');
  centeredText(cx, 680, 9.5, 'F1', 0.32, 0.36, 0.42, 'P.O BOX 1, BUTALEJA UGANDA');

  // Official Receipt Label Box
  const isAdmissionReceipt =
    receipt.recorded_by === 'Online Admission Portal' ||
    receipt.notes.toLowerCase().includes('online admission');
  rectBox(cx - 125, 652, 250, 19, 0.92, 0.98, 0.94, 0.72, 0.89, 0.78);
  centeredText(
    cx,
    658.5,
    8.5,
    'F2',
    0.06,
    0.45,
    0.25,
    isAdmissionReceipt ? 'OFFICIAL ADMISSION & PAYMENT RECEIPT' : 'OFFICIAL SCHOOL PAYMENT RECEIPT'
  );

  // Dashed horizontal line
  cmds.push(`${strokeRgb(0.8, 0.84, 0.88)} 0.8 w [4 3] 0 d ${cardX + 20} 638 m ${cardX + cardW - 20} 638 l S [] 0 d`);

  // Metadata Rows
  const innerX = cardX + 20;
  const innerW = cardW - 40; // 459

  const drawFieldBox = (x: number, y: number, w: number, h: number, label: string, val: string) => {
    rectBox(x, y, w, h, 0.975, 0.982, 0.99, 0.88, 0.91, 0.94);
    text(x + 9, y + 10, 9.5, 'F2', 0.12, 0.16, 0.22, `${label}:`);
    const labelOffset = Math.max(40, (label.length + 1) * 5.6 + 12);
    text(x + labelOffset, y + 10, 9.0, 'F1', 0.15, 0.19, 0.25, val);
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
  const yearW = 155;
  const nameW = innerW - yearW - 10;
  drawFieldBox(innerX, 522, yearW, 28, 'Year', yearLabel);
  drawFieldBox(innerX + yearW + 10, 522, nameW, 28, 'Full Name', receipt.student_name.toUpperCase());

  // Row 4: Bursary Account & Category
  drawFieldBox(innerX, 486, halfW, 28, 'Category', categoryLabel);
  drawFieldBox(innerX + halfW + 10, 486, halfW, 28, 'Account', accountLabel);

  // Highlighted Amount Paid Box
  rectBox(innerX, 430, innerW, 44, 0.91, 0.97, 0.93, 0.65, 0.86, 0.72);
  centeredText(cx, 447, 13.5, 'F2', 0.06, 0.45, 0.25, `Amount Paid: ${formatUgx(receipt.amount_paid)}`);

  // Amount in Words Warm Cream Box
  const wordsBoxH = wordsLines.length > 1 ? 40 : 28;
  const wordsBoxY = 430 - 10 - wordsBoxH;
  rectBox(innerX, wordsBoxY, innerW, wordsBoxH, 0.996, 0.968, 0.922, 0.95, 0.85, 0.7);
  wordsLines.forEach((line, idx) => {
    const lineY = wordsBoxY + wordsBoxH - 17 - idx * 12;
    if (idx === 0) {
      text(innerX + 10, lineY, 9.2, 'F2', 0.14, 0.16, 0.2, 'Amount in Words:');
      text(innerX + 104, lineY, 9.2, 'F1', 0.18, 0.2, 0.25, line.replace(/^Amount in Words:\s*/, ''));
    } else {
      text(innerX + 10, lineY, 9.2, 'F1', 0.18, 0.2, 0.25, line);
    }
  });

  // Financial Summary 2x2 Grid
  const gridRow1Y = wordsBoxY - 38;
  const gridRow2Y = gridRow1Y - 36;
  drawFieldBox(innerX, gridRow1Y, halfW, 28, 'Total Fees', formatUgx(totals.termlyFee));
  drawFieldBox(innerX + halfW + 10, gridRow1Y, halfW, 28, 'Total Paid', formatUgx(totals.totalPaid));
  drawFieldBox(innerX, gridRow2Y, halfW, 28, 'Balance', formatUgx(totals.balance));
  drawFieldBox(innerX + halfW + 10, gridRow2Y, halfW, 28, 'Method', receipt.payment_method);

  // Signatures Row
  const sigY = gridRow2Y - 40;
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

/**
 * Generates an official A4 PDF Staff Payment Voucher / Receipt with signature lines
 * for both the paying officer and the receiving staff member.
 */
export function downloadStaffPaymentReceiptPdf(payment: StaffPayment): void {
  const words = numberToUgxWords(payment.amount_paid);
  const wordsLines = wrapText(`Amount in Words: ${words}`, 74);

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
    const charFactor = font === 'F2' ? 0.56 : 0.51;
    const estWidth = value.length * size * charFactor;
    const x = Math.max(48, Math.round(centerX - estWidth / 2));
    text(x, y, size, font, r, g, b, value);
  };

  const cardX = 48;
  const cardW = 499;
  const cardTop = 785;
  const cardBottom = 185;
  const cardH = cardTop - cardBottom;

  rectBox(cardX, cardBottom, cardW, cardH, 1, 1, 1, 0.82, 0.86, 0.91);
  rectFill(cardX, cardTop - 6, cardW, 6, 0.086, 0.725, 0.549); // Green top bar
  rectFill(cardX, cardBottom, cardW, 6, 0.043, 0.388, 0.808); // Blue bottom bar

  const cx = cardX + cardW / 2;
  // Compact school crest on top-left of staff payment voucher
  const sx = cardX + 46;
  const sy = 735;
  const sr = 18;
  const sk = sr * 0.5523;
  cmds.push(
    `1 1 1 rg ${strokeRgb(0.106, 0.318, 0.176)} 1.1 w ` +
      `${sx} ${sy + sr} m ${sx + sk} ${sy + sr} ${sx + sr} ${sy + sk} ${sx + sr} ${sy} c ` +
      `${sx + sr} ${sy - sk} ${sx + sk} ${sy - sr} ${sx} ${sy - sr} c ` +
      `${sx - sk} ${sy - sr} ${sx - sr} ${sy - sk} ${sx - sr} ${sy} c ` +
      `${sx - sr} ${sy + sk} ${sx - sk} ${sy + sr} ${sx} ${sy + sr} c B`
  );
  centeredText(sx, sy + 7, 3.2, 'F2', 0.106, 0.318, 0.176, 'HANNA ISLAMIC');
  rectBox(sx - 15, sy - sr - 1, 30, 6.5, 1, 1, 1, 0.106, 0.318, 0.176);
  centeredText(sx, sy - sr + 1.1, 2.7, 'F2', 0.106, 0.318, 0.176, 'With Kuran We Live');
  centeredText(cx, 742, 14, 'F2', 0.08, 0.12, 0.18, 'HANNA ISLAMIC PRIMARY SCHOOL');
  centeredText(cx, 725, 9.5, 'F1', 0.35, 0.4, 0.48, 'P.O BOX 1, BUTALEJA UGANDA');
  centeredText(cx, 704, 12, 'F2', 0.043, 0.388, 0.808, 'STAFF PAYMENT VOUCHER & OFFICIAL RECEIPT');

  const innerX = cardX + 26;
  const innerW = cardW - 52;
  const halfW = (innerW - 10) / 2;

  const drawField = (x: number, y: number, w: number, h: number, label: string, val: string) => {
    rectBox(x, y, w, h, 0.975, 0.985, 0.995, 0.88, 0.91, 0.95);
    text(x + 8, y + h - 17, 9.5, 'F2', 0.14, 0.18, 0.25, `${label}:`);
    text(x + 110, y + h - 17, 9.5, 'F1', 0.1, 0.13, 0.18, val);
  };

  drawField(innerX, 650, halfW, 26, 'Voucher No.', payment.voucher_number);
  drawField(innerX + halfW + 10, 650, halfW, 26, 'Payment Date', payment.payment_date);
  drawField(innerX, 618, halfW, 26, 'Staff Name', payment.staff_name);
  drawField(innerX + halfW + 10, 618, halfW, 26, 'Staff ID / Role', `${payment.staff_code} (${payment.staff_role})`);
  drawField(innerX, 586, halfW, 26, 'Pay Period', payment.payment_month);
  drawField(innerX + halfW + 10, 586, halfW, 26, 'Method', payment.payment_method);

  // Highlighted Paid Amount Banner
  rectBox(innerX, 540, innerW, 34, 0.92, 0.985, 0.95, 0.65, 0.88, 0.74);
  text(innerX + 12, 553, 10.5, 'F2', 0.05, 0.38, 0.2, 'AMOUNT PAID:');
  text(innerX + 115, 553, 13, 'F2', 0.05, 0.38, 0.2, formatUgx(payment.amount_paid));
  text(innerX + innerW - 165, 553, 9.5, 'F2', 0.05, 0.38, 0.2, `STATUS: ${payment.balance_demanded <= 0 ? 'PAID IN FULL' : 'PARTIAL PAYMENT'}`);

  const wordsBoxH = Math.max(28, 16 + wordsLines.length * 13);
  const wordsBoxY = 530 - wordsBoxH;
  rectBox(innerX, wordsBoxY, innerW, wordsBoxH, 0.996, 0.968, 0.922, 0.95, 0.85, 0.7);
  wordsLines.forEach((line, idx) => {
    const lineY = wordsBoxY + wordsBoxH - 17 - idx * 13;
    text(innerX + 10, lineY, 9.5, idx === 0 ? 'F2' : 'F1', 0.16, 0.18, 0.22, line);
  });

  const finY = wordsBoxY - 38;
  drawField(innerX, finY, halfW, 26, 'Amount Demanded', formatUgx(payment.demanded_amount));
  drawField(innerX + halfW + 10, finY, halfW, 26, 'Balance Demanded', formatUgx(payment.balance_demanded));

  if (payment.notes) {
    text(innerX, finY - 22, 9, 'F1', 0.32, 0.36, 0.42, `Notes: ${payment.notes.slice(0, 82)}`);
  }

  // Signature Confirmation Boxes
  const sigBoxY = finY - 122;
  rectBox(innerX, sigBoxY, halfW, 82, 0.99, 0.99, 1, 0.82, 0.85, 0.9);
  text(innerX + 10, sigBoxY + 64, 9, 'F2', 0.043, 0.388, 0.808, 'AUTHORIZED & PAID BY');
  text(innerX + 10, sigBoxY + 49, 8.5, 'F1', 0.2, 0.24, 0.3, `Officer: ${payment.paid_by}`);
  text(innerX + 10, sigBoxY + 20, 9, 'F1', 0.2, 0.24, 0.3, 'Signature: ________________________');
  text(innerX + 10, sigBoxY + 7, 8, 'F1', 0.4, 0.45, 0.52, `Date: ${payment.payment_date}`);

  const rightSigX = innerX + halfW + 10;
  rectBox(rightSigX, sigBoxY, halfW, 82, 0.97, 0.995, 0.98, 0.65, 0.85, 0.72);
  text(rightSigX + 10, sigBoxY + 64, 9, 'F2', 0.086, 0.5, 0.24, 'RECEIVED BY (STAFF CONFIRMATION)');
  text(rightSigX + 10, sigBoxY + 49, 8.5, 'F1', 0.2, 0.24, 0.3, `Staff: ${payment.staff_name}`);
  text(rightSigX + 10, sigBoxY + 20, 9, 'F1', 0.2, 0.24, 0.3, 'Staff Signature: ____________________');
  text(rightSigX + 10, sigBoxY + 7, 8, 'F1', 0.4, 0.45, 0.52, 'Date Signed: _____________________');

  centeredText(cx, sigBoxY - 22, 8.5, 'F2', 0.35, 0.4, 0.48, 'OFFICIAL SCHOOL STAMP & BURSAR RECORD — HANNA ISLAMIC PRIMARY SCHOOL');

  const streamContent = cmds.join('\n');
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
  link.download = `Staff_Payment_${payment.voucher_number.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

