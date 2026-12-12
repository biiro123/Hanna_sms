import { computeStudentIdValidity, type StaffMember, type Student } from './types';

export interface EmbeddedJpeg {
  bytes: Uint8Array;
  width: number;
  height: number;
}

const enc = new TextEncoder();

function pdfSafeText(val: unknown): string {
  return String(val ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .trim();
}

export async function sourceToEmbeddedJpeg(
  source: Blob | string | null | undefined,
  targetW = 240,
  targetH = 290,
): Promise<EmbeddedJpeg | null> {
  if (!source) return null;
  let objectUrl: string | null = null;
  try {
    let imgSrc: string;
    if (typeof source === 'string') {
      imgSrc = source;
    } else {
      objectUrl = URL.createObjectURL(source);
      imgSrc = objectUrl;
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = imgSrc;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);

    const scale = Math.max(targetW / img.width, targetH / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = (targetW - drawW) / 2;
    const dy = (targetH - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    const base64 = dataUrl.split(',')[1];
    if (!base64) return null;
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { bytes, width: targetW, height: targetH };
  } catch {
    return null;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

interface PdfObjectPart {
  id: number;
  header: string;
  binary?: Uint8Array;
  footer?: string;
}

function compilePdfWithImages(
  contentStream: string,
  images: { name: string; jpeg: EmbeddedJpeg }[],
  pageW = 595,
  pageH = 842,
): Blob {
  const parts: PdfObjectPart[] = [];
  const nextImageIdStart = 6;
  const xObjectRefs = images
    .map((img, idx) => `/${img.name} ${nextImageIdStart + idx} 0 R`)
    .join(' ');

  const resourcesDict = `<< /Font << /F1 4 0 R /F2 5 0 R >>${
    xObjectRefs ? ` /XObject << ${xObjectRefs} >>` : ''
  } >>`;

  parts.push({ id: 1, header: '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n' });
  parts.push({ id: 2, header: '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n' });
  parts.push({
    id: 3,
    header: `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources ${resourcesDict} /Contents 6 0 R >>\nendobj\n`,
  });
  parts.push({
    id: 4,
    header: '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  });
  parts.push({
    id: 5,
    header: '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
  });

  // Shift image IDs to start at 7 so content stream is always 6
  const fixedXObjectRefs = images
    .map((img, idx) => `/${img.name} ${7 + idx} 0 R`)
    .join(' ');
  parts[2].header = `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >>${
    fixedXObjectRefs ? ` /XObject << ${fixedXObjectRefs} >>` : ''
  } >> /Contents 6 0 R >>\nendobj\n`;

  const streamBytes = enc.encode(contentStream);
  parts.push({
    id: 6,
    header: `6 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`,
    binary: streamBytes,
    footer: '\nendstream\nendobj\n',
  });

  images.forEach((img, idx) => {
    const objId = 7 + idx;
    parts.push({
      id: objId,
      header: `${objId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${img.jpeg.width} /Height ${img.jpeg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpeg.bytes.length} >>\nstream\n`,
      binary: img.jpeg.bytes,
      footer: '\nendstream\nendobj\n',
    });
  });

  const chunks: Uint8Array[] = [];
  const pdfHeader = enc.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  chunks.push(pdfHeader);
  let offset = pdfHeader.length;
  const offsets: number[] = [0];

  for (const part of parts) {
    offsets.push(offset);
    const hBytes = enc.encode(part.header);
    chunks.push(hBytes);
    offset += hBytes.length;
    if (part.binary) {
      chunks.push(part.binary);
      offset += part.binary.length;
    }
    if (part.footer) {
      const fBytes = enc.encode(part.footer);
      chunks.push(fBytes);
      offset += fBytes.length;
    }
  }

  const xrefOffset = offset;
  const xrefLines = [`xref\n0 ${parts.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= parts.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `${xrefLines.join('')}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  chunks.push(enc.encode(trailer));

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

function triggerPdfDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function txtCmd(font: 'F1' | 'F2', size: number, x: number, y: number, text: string, rgb: [number, number, number]): string {
  return `BT /${font} ${size} Tf ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${pdfSafeText(text)}) Tj ET\n`;
}

function rectCmd(x: number, y: number, w: number, h: number, fillRgb?: [number, number, number], strokeRgb?: [number, number, number], lw = 1): string {
  let out = '';
  if (fillRgb && strokeRgb) {
    out += `${lw} w ${fillRgb[0].toFixed(3)} ${fillRgb[1].toFixed(3)} ${fillRgb[2].toFixed(3)} rg ${strokeRgb[0].toFixed(3)} ${strokeRgb[1].toFixed(3)} ${strokeRgb[2].toFixed(3)} RG ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re B\n`;
  } else if (fillRgb) {
    out += `${fillRgb[0].toFixed(3)} ${fillRgb[1].toFixed(3)} ${fillRgb[2].toFixed(3)} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f\n`;
  } else if (strokeRgb) {
    out += `${lw} w ${strokeRgb[0].toFixed(3)} ${strokeRgb[1].toFixed(3)} ${strokeRgb[2].toFixed(3)} RG ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S\n`;
  }
  return out;
}

function polyCmd(pts: [number, number][], fillRgb: [number, number, number]): string {
  if (pts.length < 3) return '';
  const moves = pts.map((p, idx) => `${p[0].toFixed(1)} ${p[1].toFixed(1)} ${idx === 0 ? 'm' : 'l'}`).join(' ');
  return `${fillRgb[0].toFixed(3)} ${fillRgb[1].toFixed(3)} ${fillRgb[2].toFixed(3)} rg ${moves} h f\n`;
}

/**
 * Exports a Royal Blue geometric shaped Staff Identity Card PDF (Front + Back on A4).
 * Zero green accents are used on Staff ID cards per user design request.
 */
export async function downloadStaffIdCardPdf(
  staff: StaffMember,
  photoSource?: Blob | string | null,
): Promise<void> {
  const [photoJpeg, logoJpeg] = await Promise.all([
    sourceToEmbeddedJpeg(photoSource ?? (staff.passport_photo ? `/api/staff/${encodeURIComponent(staff.id)}/photo` : null), 220, 270),
    sourceToEmbeddedJpeg('/assets/aistudio/logo_3decd228.jpg', 160, 160),
  ]);

  const images: { name: string; jpeg: EmbeddedJpeg }[] = [];
  if (photoJpeg) images.push({ name: 'ImPhoto', jpeg: photoJpeg });
  if (logoJpeg) images.push({ name: 'ImLogo', jpeg: logoJpeg });

  // Royal & Navy Blue palette (no green)
  const navy: [number, number, number] = [0.078, 0.149, 0.369];       // #14265E
  const royal: [number, number, number] = [0.043, 0.388, 0.808];      // #0B63CE
  const skyBlue: [number, number, number] = [0.220, 0.549, 0.969];    // #388CF7
  const iceBlue: [number, number, number] = [0.918, 0.953, 0.996];    // #EAF3FE
  const slateBlue: [number, number, number] = [0.118, 0.227, 0.541];  // #1E3A8A
  const ink: [number, number, number] = [0.07, 0.10, 0.18];
  const muted: [number, number, number] = [0.35, 0.42, 0.55];
  const white: [number, number, number] = [1, 1, 1];
  const gold: [number, number, number] = [0.96, 0.72, 0.14];

  const cardW = 360;
  const cardH = 224;
  const cx = (595 - cardW) / 2; // 117.5

  let s = '';
  // A4 Document Header
  s += rectCmd(0, 792, 595, 50, navy);
  s += txtCmd('F2', 14, 42, 816, 'HANNA ISLAMIC PRIMARY SCHOOL - OFFICIAL STAFF ID CARD', white);
  s += txtCmd('F1', 9, 42, 801, 'Muhula Road, Nampologoma, Butaleja District  |  Tel: +256 706 280 591', [0.76, 0.86, 0.98]);

  // Cut instructions
  s += txtCmd('F1', 9, cx, 754, 'FRONT SIDE (PRINT & CUT ALONG DASHED BLUE BORDER)', slateBlue);

  // ================= FRONT CARD =================
  const fy = 520;
  // White card base + subtle ice blue background
  s += rectCmd(cx, fy, cardW, cardH, iceBlue);
  // Blue geometric angled shape across top and left side
  s += polyCmd(
    [
      [cx, fy + cardH],
      [cx + cardW, fy + cardH],
      [cx + cardW, fy + cardH - 58],
      [cx + 150, fy + cardH - 58],
      [cx + 115, fy + cardH - 86],
      [cx, fy + cardH - 86],
    ],
    navy,
  );
  // Diagonal Royal Blue accent ribbon across card header
  s += polyCmd(
    [
      [cx + 108, fy + cardH - 86],
      [cx + 154, fy + cardH - 58],
      [cx + cardW, fy + cardH - 58],
      [cx + cardW, fy + cardH - 66],
      [cx + 158, fy + cardH - 66],
      [cx + 115, fy + cardH - 92],
    ],
    skyBlue,
  );
  // Left vertical geometric blue wing
  s += polyCmd(
    [
      [cx, fy],
      [cx + 96, fy],
      [cx + 118, fy + 138],
      [cx, fy + 138],
    ],
    royal,
  );
  // Subtle angled ice polygon on bottom right
  s += polyCmd(
    [
      [cx + 250, fy + 24],
      [cx + cardW, fy + 24],
      [cx + cardW, fy + 92],
    ],
    [0.835, 0.906, 0.992],
  );
  // Bottom solid navy bar
  s += rectCmd(cx, fy, cardW, 24, navy);

  // Header text + logo inside Front Card
  if (logoJpeg) {
    s += rectCmd(cx + 12, fy + cardH - 50, 38, 38, white);
    s += `q 34 0 0 34 ${(cx + 14).toFixed(1)} ${(fy + cardH - 48).toFixed(1)} cm /ImLogo Do Q\n`;
  } else {
    s += rectCmd(cx + 12, fy + cardH - 50, 38, 38, royal, white, 1.2);
    s += txtCmd('F2', 11, cx + 19, fy + cardH - 35, 'HIPS', white);
  }
  s += txtCmd('F2', 12, cx + 58, fy + cardH - 27, 'HANNA ISLAMIC PRIMARY SCHOOL', white);
  s += txtCmd('F1', 8.5, cx + 58, fy + cardH - 40, 'NAMPOLOGOMA, BUTALEJA DISTRICT  |  +256 706 280 591', [0.76, 0.87, 1]);
  // Gold/Royal badge label on right
  s += rectCmd(cx + cardW - 88, fy + cardH - 48, 76, 18, skyBlue);
  s += txtCmd('F2', 8.5, cx + cardW - 76, fy + cardH - 42, 'STAFF ID', white);

  // Photo box inside blue left geometric wing
  const px = cx + 15;
  const py = fy + 40;
  const pw = 76;
  const ph = 92;
  s += rectCmd(px - 2, py - 2, pw + 4, ph + 4, white);
  if (photoJpeg) {
    s += `q ${pw} 0 0 ${ph} ${px.toFixed(1)} ${py.toFixed(1)} cm /ImPhoto Do Q\n`;
  } else {
    s += rectCmd(px, py, pw, ph, iceBlue, royal, 1);
    const initials = (staff.full_name || 'ST').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
    s += txtCmd('F2', 20, px + 24, py + 42, initials || 'ST', slateBlue);
  }
  s += txtCmd('F2', 7.5, px + 10, fy + 28, staff.staff_id, gold);

  // Right Info Block
  const ix = cx + 128;
  s += txtCmd('F1', 7.5, ix, fy + 144, 'FULL NAME', royal);
  s += txtCmd('F2', 12.5, ix, fy + 131, (staff.full_name || '').toUpperCase().slice(0, 28), ink);
  s += txtCmd('F1', 7.5, ix, fy + 115, 'ROLE / DESIGNATION', royal);
  s += txtCmd('F2', 10, ix, fy + 103, (staff.role || 'Staff Member').toUpperCase(), slateBlue);

  s += txtCmd('F1', 7.5, ix, fy + 87, 'STAFF ID:', muted);
  s += txtCmd('F2', 8.5, ix + 48, fy + 87, staff.staff_id, ink);
  s += txtCmd('F1', 7.5, ix, fy + 74, 'NIN:', muted);
  s += txtCmd('F2', 8.5, ix + 48, fy + 74, staff.nin?.trim() ? staff.nin.trim().slice(0, 24) : 'Not Provided', ink);
  s += txtCmd('F1', 7.5, ix, fy + 61, 'PHONE:', muted);
  s += txtCmd('F2', 8.5, ix + 48, fy + 61, staff.phone_number || 'N/A', ink);
  s += txtCmd('F1', 7.5, ix, fy + 48, 'EMAIL:', muted);
  s += txtCmd('F2', 8, ix + 48, fy + 48, (staff.email || 'N/A').slice(0, 32), ink);
  s += txtCmd('F1', 7.5, ix, fy + 35, 'STATUS:', muted);
  s += txtCmd('F2', 8.5, ix + 48, fy + 35, (staff.status || 'Active').toUpperCase(), royal);

  // Footer strip on Front Card
  s += txtCmd('F2', 7.5, cx + 12, fy + 8.5, 'WITH QURAN WE LIVE  |  OFFICIAL SCHOOL STAFF CREDENTIAL', white);
  s += txtCmd('F1', 7.5, cx + cardW - 84, fy + 8.5, 'VALID 2027/2028', [0.76, 0.87, 1]);

  // Dashed blue border around Front Card
  s += `q [4 3] 0 d 1 w ${royal[0]} ${royal[1]} ${royal[2]} RG ${cx} ${fy} ${cardW} ${cardH} re S Q\n`;

  // ================= BACK CARD =================
  const by = 248;
  s += txtCmd('F1', 9, cx, by + cardH + 10, 'BACK SIDE (VERIFICATION & RETURN INSTRUCTIONS)', slateBlue);
  s += rectCmd(cx, by, cardW, cardH, white);
  // Blue geometric top stripe on Back Card
  s += polyCmd(
    [
      [cx, by + cardH],
      [cx + cardW, by + cardH],
      [cx + cardW, by + cardH - 36],
      [cx, by + cardH - 22],
    ],
    navy,
  );
  s += polyCmd(
    [
      [cx, by + cardH - 22],
      [cx + cardW, by + cardH - 36],
      [cx + cardW, by + cardH - 42],
      [cx, by + cardH - 28],
    ],
    royal,
  );
  s += txtCmd('F2', 9.5, cx + 14, by + cardH - 21, 'HANNA ISLAMIC PRIMARY SCHOOL - TERMS & HOLDER INFO', white);

  s += txtCmd('F2', 8, cx + 18, by + 168, 'NATIONAL ID (NIN) & OFFICIAL EMAIL:', royal);
  s += txtCmd('F1', 8.5, cx + 18, by + 155, `NIN: ${staff.nin?.trim() || 'Not Provided'}   |   Email: ${staff.email || 'N/A'}`.slice(0, 62), ink);

  s += txtCmd('F2', 8, cx + 18, by + 138, 'QUALIFICATION / DEPARTMENT:', royal);
  s += txtCmd('F1', 8.5, cx + 18, by + 125, (staff.qualification || 'Certified School Personnel').slice(0, 56), ink);

  s += txtCmd('F2', 8, cx + 18, by + 108, 'ASSIGNED CLASSES & SUBJECTS:', royal);
  s += txtCmd('F1', 8.5, cx + 18, by + 95, (staff.assigned_class_subjects || 'General School Duties').slice(0, 56), ink);

  s += txtCmd('F2', 8, cx + 18, by + 78, 'OFFICIAL NOTICE:', royal);
  s += txtCmd('F1', 7.5, cx + 18, by + 66, 'This card remains the property of Hanna Islamic Primary School.', muted);
  s += txtCmd('F1', 7.5, cx + 18, by + 55, 'If found, please return to the Head Teacher Office, Muhula Road,', muted);
  s += txtCmd('F1', 7.5, cx + 18, by + 44, 'Nampologoma, Butaleja District or call +256 706 280 591.', muted);

  s += rectCmd(cx + 18, by + 24, 130, 1, [0.7, 0.78, 0.9]);
  s += txtCmd('F1', 7.5, cx + 18, by + 14, 'HEAD TEACHER SIGNATURE', muted);
  s += rectCmd(cx + cardW - 148, by + 24, 130, 1, [0.7, 0.78, 0.9]);
  s += txtCmd('F1', 7.5, cx + cardW - 148, by + 14, `ISSUED FOR: ${staff.staff_id}`, muted);

  s += `q [4 3] 0 d 1 w ${royal[0]} ${royal[1]} ${royal[2]} RG ${cx} ${by} ${cardW} ${cardH} re S Q\n`;

  // Bottom A4 footer
  s += rectCmd(42, 82, 511, 1, [0.82, 0.88, 0.96]);
  s += txtCmd('F1', 8.5, 42, 64, `Generated from HANNA SMS Portal  |  Staff ID: ${staff.staff_id}  |  Name: ${staff.full_name}`, muted);

  const blob = compilePdfWithImages(s, images);
  triggerPdfDownload(blob, `${staff.staff_id || 'STAFF'}_${(staff.full_name || 'ID').replace(/\s+/g, '_')}_Blue_ID_Card.pdf`);
}

/**
 * Exports an Emerald Green Student Identity Card PDF (Front + Back on A4).
 */
export async function downloadStudentIdCardPdf(
  student: Student,
  photoSource?: Blob | string | null,
): Promise<void> {
  const [photoJpeg, logoJpeg] = await Promise.all([
    sourceToEmbeddedJpeg(photoSource ?? student.passport_photo, 220, 270),
    sourceToEmbeddedJpeg('/assets/aistudio/logo_3decd228.jpg', 160, 160),
  ]);

  const images: { name: string; jpeg: EmbeddedJpeg }[] = [];
  if (photoJpeg) images.push({ name: 'ImPhoto', jpeg: photoJpeg });
  if (logoJpeg) images.push({ name: 'ImLogo', jpeg: logoJpeg });

  const emeraldDark: [number, number, number] = [0.075, 0.325, 0.196]; // #135332
  const emeraldMid: [number, number, number] = [0.020, 0.588, 0.412];  // #059669
  const mintTint: [number, number, number] = [0.937, 0.980, 0.957];    // #EFFAF4
  const gold: [number, number, number] = [0.96, 0.72, 0.14];
  const ink: [number, number, number] = [0.07, 0.12, 0.10];
  const muted: [number, number, number] = [0.35, 0.42, 0.38];
  const white: [number, number, number] = [1, 1, 1];

  const cardW = 360;
  const cardH = 224;
  const cx = (595 - cardW) / 2;

  let s = '';
  s += rectCmd(0, 792, 595, 50, emeraldDark);
  s += txtCmd('F2', 14, 42, 816, 'HANNA ISLAMIC PRIMARY SCHOOL - OFFICIAL LEARNER ID CARD', white);
  s += txtCmd('F1', 9, 42, 801, 'Muhula Road, Nampologoma, Butaleja District  |  Tel: +256 706 280 591', [0.80, 0.94, 0.86]);

  s += txtCmd('F1', 9, cx, 754, 'FRONT SIDE (PRINT & CUT ALONG DASHED GREEN BORDER)', emeraldDark);

  const fy = 520;
  s += rectCmd(cx, fy, cardW, cardH, mintTint);
  s += rectCmd(cx, fy + cardH - 54, cardW, 54, emeraldDark);
  s += rectCmd(cx, fy + cardH - 58, cardW, 4, gold);
  s += rectCmd(cx, fy, cardW, 24, emeraldDark);

  if (logoJpeg) {
    s += rectCmd(cx + 12, fy + cardH - 46, 36, 36, white);
    s += `q 32 0 0 32 ${(cx + 14).toFixed(1)} ${(fy + cardH - 44).toFixed(1)} cm /ImLogo Do Q\n`;
  }
  s += txtCmd('F2', 12, cx + 56, fy + cardH - 26, 'HANNA ISLAMIC PRIMARY SCHOOL', white);
  s += txtCmd('F1', 8.5, cx + 56, fy + cardH - 39, 'WITH QURAN WE LIVE  |  LEARNER IDENTITY CARD', [0.80, 0.95, 0.86]);

  const px = cx + 16;
  const py = fy + 44;
  const pw = 78;
  const ph = 94;
  s += rectCmd(px - 2, py - 2, pw + 4, ph + 4, white, emeraldMid, 1.2);
  if (photoJpeg) {
    s += `q ${pw} 0 0 ${ph} ${px.toFixed(1)} ${py.toFixed(1)} cm /ImPhoto Do Q\n`;
  } else {
    s += rectCmd(px, py, pw, ph, mintTint, emeraldMid, 1);
    const initials = (student.full_name || 'ST').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
    s += txtCmd('F2', 20, px + 24, py + 42, initials || 'ST', emeraldDark);
  }

  const issuedYear =
    student.id_issued_year ||
    Number.parseInt((student.admission_date || '').slice(0, 4), 10) ||
    new Date().getFullYear();
  const validUntilYear =
    student.id_valid_until_year ||
    computeStudentIdValidity(student.class_label || String(student.class_id || ''), issuedYear);
  const linText = student.lin?.trim() ? student.lin.trim() : 'Not Assigned';

  const ix = cx + 112;
  s += txtCmd('F1', 7.5, ix, fy + 146, 'LEARNER NAME', emeraldMid);
  s += txtCmd('F2', 12.5, ix, fy + 132, (student.full_name || '').toUpperCase().slice(0, 28), ink);

  s += txtCmd('F1', 7.5, ix, fy + 114, 'ADMISSION NO:', muted);
  s += txtCmd('F2', 9, ix + 74, fy + 114, student.admission_number, emeraldDark);
  s += txtCmd('F1', 7.5, ix, fy + 101, 'LIN (UNEB ID):', muted);
  s += txtCmd('F2', 9, ix + 74, fy + 101, linText.slice(0, 24), ink);
  s += txtCmd('F1', 7.5, ix, fy + 88, 'CLASS / STREAM:', muted);
  s += txtCmd('F2', 9, ix + 74, fy + 88, student.class_label || String(student.class_id), ink);
  s += txtCmd('F1', 7.5, ix, fy + 75, 'ISSUED / VALID:', muted);
  s += txtCmd('F2', 8.5, ix + 74, fy + 75, `Issued ${issuedYear}  |  Up to P.7 (${validUntilYear})`, emeraldDark);
  s += txtCmd('F1', 7.5, ix, fy + 62, 'SECTION:', muted);
  s += txtCmd('F2', 8.5, ix + 74, fy + 62, `${student.section_type || 'Day'} Section`, ink);
  s += txtCmd('F1', 7.5, ix, fy + 49, 'GUARDIAN:', muted);
  s += txtCmd('F2', 8.5, ix + 74, fy + 49, `${(student.guardian_name || '').slice(0, 17)} (${student.guardian_phone || ''})`, ink);

  s += txtCmd('F2', 7, cx + 12, fy + 8.5, 'MUHULA RD, NAMPOLOGOMA, BUTALEJA  |  +256 706 280 591', white);
  s += txtCmd('F2', 7, cx + cardW - 118, fy + 8.5, `VALID UP TO P.7 (${validUntilYear})`, gold);
  s += `q [4 3] 0 d 1 w ${emeraldMid[0]} ${emeraldMid[1]} ${emeraldMid[2]} RG ${cx} ${fy} ${cardW} ${cardH} re S Q\n`;

  // Back side
  const by = 248;
  s += txtCmd('F1', 9, cx, by + cardH + 10, 'BACK SIDE (EMERGENCY & SCHOOL RETURN NOTICE)', emeraldDark);
  s += rectCmd(cx, by, cardW, cardH, white);
  s += rectCmd(cx, by + cardH - 32, cardW, 32, emeraldDark);
  s += txtCmd('F2', 9.5, cx + 14, by + cardH - 20, 'HANNA ISLAMIC PRIMARY SCHOOL - LEARNER DETAILS', white);

  s += txtCmd('F2', 8, cx + 18, by + 168, 'LIN & IDENTITY VALIDITY:', emeraldDark);
  s += txtCmd('F1', 8.5, cx + 18, by + 155, `LIN: ${linText}   |   Year Issued: ${issuedYear}   |   Valid up to P.7 (${validUntilYear})`, ink);

  s += txtCmd('F2', 8, cx + 18, by + 138, 'DATE OF BIRTH / GENDER:', emeraldDark);
  s += txtCmd('F1', 8.5, cx + 18, by + 125, `${student.date_of_birth || 'N/A'}  |  ${student.gender || 'N/A'}  |  Section: ${student.section_type || 'Day'}`, ink);

  s += txtCmd('F2', 8, cx + 18, by + 108, 'PARENT / GUARDIAN CONTACT:', emeraldDark);
  s += txtCmd('F1', 8.5, cx + 18, by + 95, `${student.guardian_name}  -  ${student.guardian_phone}`, ink);

  s += txtCmd('F2', 8, cx + 18, by + 78, 'SCHOOL PROPERTY NOTICE:', emeraldDark);
  s += txtCmd('F1', 7.5, cx + 18, by + 66, 'This learner identity card is property of Hanna Islamic Primary School.', muted);
  s += txtCmd('F1', 7.5, cx + 18, by + 55, 'If found, please return to school administration in Nampologoma,', muted);
  s += txtCmd('F1', 7.5, cx + 18, by + 44, 'Butaleja District or call +256 706 280 591.', muted);

  s += rectCmd(cx + 18, by + 24, 130, 1, [0.7, 0.82, 0.76]);
  s += txtCmd('F1', 7.5, cx + 18, by + 14, 'HEAD TEACHER SIGNATURE', muted);
  s += rectCmd(cx + cardW - 148, by + 24, 130, 1, [0.7, 0.82, 0.76]);
  s += txtCmd('F1', 7.5, cx + cardW - 148, by + 14, `ADM NO: ${student.admission_number}`, muted);
  s += `q [4 3] 0 d 1 w ${emeraldMid[0]} ${emeraldMid[1]} ${emeraldMid[2]} RG ${cx} ${by} ${cardW} ${cardH} re S Q\n`;

  s += rectCmd(42, 82, 511, 1, [0.80, 0.90, 0.84]);
  s += txtCmd('F1', 8.5, 42, 64, `Generated from HANNA SMS Portal  |  Admission: ${student.admission_number}  |  LIN: ${linText}  |  Learner: ${student.full_name}`, muted);

  const blob = compilePdfWithImages(s, images);
  triggerPdfDownload(blob, `${student.admission_number || 'LEARNER'}_${(student.full_name || 'ID').replace(/\s+/g, '_')}_ID_Card.pdf`);
}
