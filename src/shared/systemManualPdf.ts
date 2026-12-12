function escPdf(text: string): string {
  return String(text || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += ` ${w}`;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length > 0 ? lines : [''];
}

interface ManualSection {
  heading: string;
  paragraphs: string[];
  steps: string[];
}

export const SYSTEM_MANUAL_SECTIONS: ManualSection[] = [
  {
    heading: '1. System Overview & Access Roles',
    paragraphs: [
      'HANNA SMS is the institutional School Management ERP for Hanna Islamic Primary School (P.O Box 1, Butaleja, Uganda; Motto: With Kuran We Live). It integrates 2027 Day/Boarding admissions, staff records with Royal Blue PDF ID cards (including NIN & Email), Student ID cards (with LIN, Issue Year & P.7 Validity), categorized UGX Bursary accounts, operational expenditures, Mid-Term (/40) + End-of-Term (/60) grading, Live Notifications, Admin/Director Recycle Bin recovery, Fast Offline Sync, Live Parent & Staff Chat, and security audit logging.',
    ],
    steps: [
      'Admin / Headteacher & School Director: Full access across all modules, exclusive access to the Recycle Bin (view, restore, or purge deleted records), permission management, and school-wide transaction alerts.',
      'Bursar / Accountant: Default access to Dashboard Finance totals, Students, Classes fee setup, Categorized Bursary Collection, Expenses, Staff Payments, Finance Reports, and System Guide (Admin/Director can adjust per user).',
      'Teacher: Default access strictly scoped to Academic Dashboard KPIs, Staff & Class directories, Student profiles (without fees or salaries), Academics (/40 Mid-Term & /60 End-of-Term mark entry), Report Cards, and Class Attendance.',
    ],
  },
  {
    heading: '2. Login, Notifications, Fast Offline Sync & App Installation',
    paragraphs: [
      'All internal data routes are protected by signed token authentication and per-user permission enforcement. HANNA SMS works offline with instant local staff/student lookup and automatic background synchronization as soon as internet returns.',
    ],
    steps: [
      'Real-Time Transaction Notification Bell: Every admission, fee receipt, expense, staff payment, mark entry, promotion, deletion, or restore logs a live notification in the top header Bell icon with unread count and Mark-All-Read controls.',
      'Fast Offline Mode & Auto-Sync: When offline, the browser caches staff, students, classes, subjects, and marks locally so Manage Staff and Manage Students open instantaneously without network errors. Offline edits queue locally and upload rapidly when online, or tap Sync to Server Now in the bottom-left Offline Status pill (failed items retry automatically).',
      'Install on PC or Phone: Click Install App in the top header or Login card (Windows/Mac Chrome or Edge, Android Chrome Install App, or iPhone Safari Share -> Add to Home Screen).',
      'Mobile Save Buttons: All Add/Edit modal forms pin primary action buttons (Save Staff, Register Student, Record Payment) in a fixed bottom footer so Save is always visible on Android phones.',
      'System Guide & Offline ZIP: Open System Guide & PDF in the left sidebar to read the guide, download the Full System Manual PDF, or download the Offline XAMPP PHP + MySQL (.zip) package.',
    ],
  },
  {
    heading: '3. Staff & Class Management (Blue Staff ID PDF with NIN & Email)',
    paragraphs: [
      'Maintain teaching and non-teaching personnel files with passport photos, NIN, Email, qualification certificates (PDF), and Royal/Navy Blue polygon Staff ID Card PDFs (no green styling on Staff IDs), alongside classes from Baby Class through Tahfiz and P7.',
    ],
    steps: [
      'Add Staff: Open Staff -> Add Staff. Staff ID generates automatically (HIPS-STF-XXX). Enter Full Name, Role, Subjects, Phone, Email, National ID (NIN), Salary (UGX), optionally upload Passport Photo and Qualification PDF, then click Save Staff in the pinned bottom footer.',
      'Permanent Data Preservation: Editing any staff profile or updating the app preserves existing passport photos, qualification PDFs, and saved records permanently unless explicitly deleted.',
      'Export Blue Staff ID Cards to PDF: Click ID Card on any staff member or click Export All Staff IDs (PDF) to download the institutional Royal/Navy Blue polygon Staff ID card PDF displaying Staff ID, NIN, Email, Phone, Role, and Photo.',
      'Classes & Day/Boarding Tuition: Open Classes -> Add Class or Manage Classes to set both Day Tuition Fee (UGX) and Boarding Tuition Fee (UGX) per class.',
    ],
  },
  {
    heading: '4. Students, LIN, P.7 ID Validity & Negotiated Fees',
    paragraphs: [
      'Pupil profiles store automatic sequential admission numbers (HMS/YEAR/XXX), Learner Identification Number (LIN), ID Year Issued, automatic P.7 completion validity year, Day or Boarding Section, optional Director-negotiated custom fees, brought-forward arrears, passport photos, and Emerald Student ID Card PDF exports.',
    ],
    steps: [
      'Register Student & LIN: Open Students -> Add Student. Enter Learner Identification Number (LIN), ID Year Issued, Section (Day or Boarding), Class, optional Lunch/Uniform/Admission add-ons, and optional Director-Negotiated Fee (UGX).',
      'Automatic Validity up to P.7: The system automatically calculates when the pupil finishes Primary Seven (for example, a P.4 learner issued an ID in 2026 is valid up to P.7 (2029); P.5 -> +2 years; P.6 -> +1 year; P.7 -> same year) and prints "VALID UP TO P.7 (YYYY)" on both the ID preview and PDF.',
      'Zero Minimum Pay & Saved Confirmation: There is no minimum initial payment requirement on admissions or receipts. Saving shows an instant confirmation banner ("Student ... registered successfully").',
      'Export Student IDs to PDF: Click ID Card on any pupil row or Export Student IDs (PDF) to download printable Emerald Student ID cards showing Adm No., LIN, Class, Issue Year, and Valid up to P.7.',
    ],
  },
  {
    heading: '5. 2027 Fee Structure, Categorized Bursary Accounts & Next-Term Rollovers',
    paragraphs: [
      'Implements the official 2027 Day and Boarding fees schedule with zero hidden levies, separate Bursary ledger accounts, Expected Money From Fees, Grand Total Revenues Collected, and cumulative arrears carry-forward on promotion and term advance.',
    ],
    steps: [
      '2027 Day Section Tuition: Nursery 100,000; P.1-P.3 120,000; P.4-P.6 150,000; P.7 180,000; Lunch Fee 80,000; Uniform Fee 50,000; Registration/Admission Fee 20,000. Zero school requirements, exam fees, test fees, or development fees.',
      '2027 Boarding Section Tuition: Nursery to P.6 400,000; Tahfiz 400,000; P.7 450,000. Zero development fees.',
      'Separate Bursary Revenue Accounts: Every payment is categorized into its dedicated account: Tuition Fees (School Fees Account), Registration / Admission Fee (Registration & Admission Account - UGX 20,000), Lunch Fee (Lunch & Feeding Account), Uniform Fee (Uniforms Account), Tests & Exams (Tests & Examinations Account), or Other School Income (Other Bursary Income Account).',
      'Dashboard & Bursary Totals: The Bursary Panel and Admin/Director/Bursar Dashboard track per-account totals, Expected Money From Fees across active pupils, Outstanding Balances, and the Grand Total Revenues Collected across all accounts.',
      'Promotion & Next-Term Fee Rollovers: Promoting a pupil carries any unpaid balance forward onto the new class tuition. Running Advance All Students to Next Term under Finance -> Academic Year and Terms snapshots unpaid balances into Brought-Forward Arrears and adds the new term tuition automatically.',
    ],
  },
  {
    heading: '6. School Expenses & Financial Reports',
    paragraphs: [
      'Track school expenditures in UGX across Salaries, Utilities, Food & Kitchen, Stationery, and Maintenance, and generate account-filtered financial statements.',
    ],
    steps: [
      'Record Expenses: Open Expenses -> Add Expense or Manage Expenses to log vouchers with Expense ID, Category, Amount, Date, and Approver.',
      'Finance Reports: Open Reports -> Daily Collection, Term Report, Annual Report, Student Statement, Profit & Loss, or Outstanding Students. Filter collections by Bursary Account or inspect Income by Bursary Account and Total Expected Fees on Profit & Loss.',
    ],
  },
  {
    heading: '7. Academics: Mid-Term (/40), End-of-Term (/60) & UNEB P7 Grading',
    paragraphs: [
      'Marks are entered dynamically by phase and stay safely saved permanently on the server without overwriting one another. Mid-Term marks are graded out of 40 and preserved throughout the term until End-of-Term marks (/60) are added before generating Report Cards.',
    ],
    steps: [
      'Mid-Term Mark Entry (/40): Open Academics -> Enter Marks, select phase "Mid-Term (/40)", pick a pupil, term, and exam, then enter English, Mathematics, Science, and SST scores out of 40. Saved Mid-Term marks stay stored and display "Mid (/40) Saved · Awaiting EOT (/60)".',
      'End-of-Term Mark Entry (/60): At the end of the term, select the same pupil and term and choose "End-of-Term (/60)". Existing Mid-Term (/40) scores remain untouched and combine automatically with End-of-Term (/60) into a 100% total for UNEB PLE Grades (D1-F9), Aggregate (4-36), and Division.',
      'Promote Students & Carry Balances Forward: Open Academics -> Promote Students, pick the current class, tick pupils to promote, select the target class, and click Promote Selected. Any unpaid balance is preserved and added onto the new class tuition balance.',
    ],
  },
  {
    heading: '8. End-of-Term Report Cards (40% Mid + 60% End)',
    paragraphs: [
      'Generates official printable and downloadable PDF End-of-Term Report Cards automatically combining saved Mid-Term (/40) and End-of-Term (/60) marks with student passport photos and official comments.',
    ],
    steps: [
      'Readiness Check & Printing: Open Academics -> Report Cards (40/60), choose Student and Term. A readiness banner confirms whether Mid-Term (/40) marks are still awaiting End-of-Term (/60) marks or if both are combined and ready for PDF Report Card export.',
      'UNEB Grading (D1-F9), Aggregates, and Divisions apply automatically for P6 and P7; lower classes display totals and averages.',
    ],
  },
  {
    heading: '9. Daily Attendance & Live Parent/Staff Chat',
    paragraphs: [
      'Tracks daily arrival and departure timestamps for teachers and staff using the automatic school server clock, daily class roll calls, and real-time online chat between parents and school staff.',
    ],
    steps: [
      'Teachers & Students Attendance: Open Attendance -> Teachers Attendance to Sign In/Sign Out, or Students Attendance to save daily class roll calls.',
      'Live Online Chat: Parents on the public website and authenticated staff in the portal sidebar (Live Chat) exchange real-time messages regarding learner progress, fees, or admissions.',
    ],
  },
  {
    heading: '10. Staff Payments & Salary Demand Reports',
    paragraphs: [
      'Manages salary and allowance payments to school staff, tracks remaining balances demanded by staff, and prints signed payment vouchers.',
    ],
    steps: [
      'Add Payment: Open Payment -> Add Payment, select the Staff Member, enter Amount Paid, Method, and Date, then click Save & Open Receipt to print or download the PDF voucher.',
    ],
  },
  {
    heading: '11. Recycle Bin, User Permissions & Audit Logs (Admin & Director)',
    paragraphs: [
      'Every deleted feature is safely archived instead of lost, and only the Administrator or School Director can open the Recycle Bin, inspect deleted records, restore items back into active service, or purge them permanently.',
    ],
    steps: [
      'Easy Safe Deletion: Authorized deletions across Students, Staff, Classes, Fee Receipts, Expenses, Staff Payments, Academic Marks, Subjects, Users, Finance Setup, and Website Media show a quick in-app confirmation modal and move the record cleanly to the Recycle Bin.',
      'Recycle Bin Restore (Admin & Director Only): Open Users -> Recycle Bin in the left sidebar. Filter by category or search, click Restore to reinstate any accidentally deleted record (including re-syncing student fee balances), or click Permanent Delete to purge forever.',
      'Assign Permissions & Audit Logs: Open Users -> Add User or Manage Users -> Permissions to grant or restrict modules for Teacher, Bursar, Director, or Admin logins, and view Audit Logs for full accountability.',
    ],
  },
  {
    heading: '12. Public School Website, Image Manager & Online Admissions',
    paragraphs: [
      'Visitors arrive at the colorful public website (Home, About, Portfolio, Gallery, Contact, and Online Admission) with a persistent top-right Login button, the 2027 official fees flyer in Gallery & About, and real-time Parent & Staff Live Chat.',
    ],
    steps: [
      'Live Website Images Manager: Admin and Director users can open Users -> Website Images in the sidebar to replace any existing image or upload new Gallery photos live from computer or phone. Bundled image files reside in public/assets/images (plus staff/ and students/ subfolders).',
      'Online Admission (Optional LIN & No Minimum Payment): Parents select Day or Boarding, Class, optional LIN, and optional add-ons, upload a passport photo, and enter any amount (including UGX 0 to defer payment or full/partial tuition). The pupil is registered automatically and an Official Receipt is issued immediately when paid.',
    ],
  },
];

/**
 * Builds a complete multi-page PDF 1.4 Uint8Array for the HANNA SMS Full User Guide.
 * Works in both Node.js (server download route) and browser clients.
 */
export function buildSystemManualPdfBytes(): Uint8Array {
  const pageLeft = 46;
  const pageWidth = 503; // 595 - 92
  const topY = 786;
  const bottomY = 56;

  type PageCmds = string[];
  const pages: PageCmds[] = [[]];
  let curY = topY;

  const currentPage = () => pages[pages.length - 1];
  const pushCmd = (cmd: string) => currentPage().push(cmd);

  const drawPageHeader = (pageNum: number) => {
    pushCmd('0.086 0.725 0.549 rg 46 804 503 4 re f');
    pushCmd('0.043 0.388 0.808 rg 46 38 503 3 re f');
    pushCmd('BT /F2 8.5 Tf 0.075 0.325 0.196 rg 46 814 Td (HANNA ISLAMIC PRIMARY SCHOOL - P.O BOX 1, BUTALEJA UGANDA) Tj ET');
    pushCmd(`BT /F1 8 Tf 0.4 0.44 0.5 rg 492 814 Td (Page ${pageNum}) Tj ET`);
  };

  const newPage = () => {
    pages.push([]);
    drawPageHeader(pages.length);
    curY = topY;
  };

  const ensureSpace = (needed: number) => {
    if (curY - needed < bottomY) {
      newPage();
    }
  };

  // Cover Header on Page 1
  drawPageHeader(1);
  pushCmd('0.933 0.973 0.953 rg 0.65 0.85 0.74 RG 0.8 w 46 720 503 68 re B');
  pushCmd('BT /F2 16 Tf 0.075 0.325 0.196 rg 62 764 Td (HANNA SMS - COMPLETE SYSTEM USER GUIDE) Tj ET');
  pushCmd('BT /F2 10 Tf 0.043 0.306 0.635 rg 62 746 Td (Hanna Islamic Primary School | P.O Box 1, Butaleja, Uganda) Tj ET');
  pushCmd('BT /F1 9 Tf 0.25 0.3 0.36 rg 62 730 Td (Step-by-step operations manual for Administrators, Bursars, and Teachers) Tj ET');
  curY = 700;

  for (const sec of SYSTEM_MANUAL_SECTIONS) {
    ensureSpace(58);
    // Section banner
    pushCmd(`0.945 0.965 0.992 rg 0.78 0.84 0.93 RG 0.6 w ${pageLeft} ${curY - 18} ${pageWidth} 20 re B`);
    pushCmd(`BT /F2 10.5 Tf 0.043 0.306 0.635 rg ${pageLeft + 8} ${curY - 12} Td (${escPdf(sec.heading)}) Tj ET`);
    curY -= 30;

    for (const para of sec.paragraphs) {
      const lines = wrapLines(para, 92);
      ensureSpace(lines.length * 13 + 6);
      for (const ln of lines) {
        pushCmd(`BT /F1 9 Tf 0.14 0.18 0.24 rg ${pageLeft + 4} ${curY} Td (${escPdf(ln)}) Tj ET`);
        curY -= 12.5;
      }
      curY -= 4;
    }

    for (const step of sec.steps) {
      const lines = wrapLines(`• ${step}`, 88);
      ensureSpace(lines.length * 12.5 + 4);
      lines.forEach((ln, idx) => {
        const xOff = idx === 0 ? pageLeft + 8 : pageLeft + 16;
        pushCmd(`BT /F1 8.8 Tf 0.18 0.22 0.28 rg ${xOff} ${curY} Td (${escPdf(ln)}) Tj ET`);
        curY -= 12;
      });
      curY -= 2;
    }

    curY -= 8;
  }

  // Build multi-page PDF 1.4
  const encoder = new TextEncoder();
  const objs: string[] = [];
  const pageObjNums: number[] = [];

  // Obj 1 = Catalog, Obj 2 = Pages, Obj 3 = F1, Obj 4 = F2
  let nextObjNum = 5;
  const pageSpecs: Array<{ pageNum: number; contentNum: number; stream: string }> = [];
  for (const p of pages) {
    const pageNum = nextObjNum++;
    const contentNum = nextObjNum++;
    pageObjNums.push(pageNum);
    pageSpecs.push({ pageNum, contentNum, stream: p.join('\n') });
  }

  objs[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  objs[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`;
  objs[3] = '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';
  objs[4] = '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n';

  for (const spec of pageSpecs) {
    objs[spec.pageNum] = `${spec.pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${spec.contentNum} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>\nendobj\n`;
    objs[spec.contentNum] = `${spec.contentNum} 0 obj\n<< /Length ${spec.stream.length} >>\nstream\n${spec.stream}\nendstream\nendobj\n`;
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = pdf.length;
    pdf += objs[i];
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objs.length}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return encoder.encode(pdf);
}

export function downloadSystemManualPdf(): void {
  const bytes = buildSystemManualPdfBytes();
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'HANNA_SMS_Full_System_Manual.pdf';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
