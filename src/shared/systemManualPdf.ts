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
      'HANNA SMS is the institutional School Management ERP for Hanna Islamic Primary School (P.O Box 1, Butaleja, Uganda; Motto: With Kuran We Live). It integrates 2027 Day/Boarding admissions, staff records with Royal Blue PDF ID cards, categorized UGX Bursary accounts, operational expenditures, UNEB PLE P7 grading, end-of-term 40%/60% student report cards, Live Parent & Staff Chat, and security audit logging.',
    ],
    steps: [
      'Admin / Headteacher: Full access across all modules and control over which Dashboard cards and sidebar modules each user account can view or manage.',
      'Bursar / Accountant: Default access to Dashboard Finance totals, Students, Classes fee setup, Categorized Bursary Collection, Expenses, Staff Payments, Finance Reports, and System Guide (Admin can adjust per user).',
      'Teacher: Default access strictly scoped to Academic Dashboard KPIs, Staff & Class directories, Student profiles (without fees or salaries), Academics, Report Cards, and Class Attendance (Finance is hidden unless explicitly enabled by Admin).',
    ],
  },
  {
    heading: '2. Login, App Installation (PC & Phone) & Sidebar Downloads',
    paragraphs: [
      'All internal data routes are protected by signed token authentication and per-user permission enforcement. The System Guide PDF and Offline XAMPP (.zip) archive live exclusively inside the authenticated left sidebar so the Login page remains clean.',
    ],
    steps: [
      'Login: Enter your Username and Password on the Login screen (all inputs are private; no setup credentials are exposed publicly).',
      'Install on Computer (Windows/Mac): Open HANNA SMS in Chrome or Edge in a standalone browser window, then click Install App in the top header or Login card to add HANNA SMS to your desktop or Start Menu.',
      'Install on Phone (Android / iPhone): On Android Chrome, tap Install App (or browser menu -> Install app / Add to Home screen). On iPhone Safari, tap Share -> Add to Home Screen.',
      'Android / Mobile Save Buttons: All Add/Edit modal forms pin primary action buttons (Save Staff, Register Student, Record Payment) in a fixed bottom footer so Save is always reachable without scrolling past the viewport.',
      'System Guide & Offline ZIP: After signing in, open System Guide & PDF in the left sidebar to read the guide, download the Full System Manual PDF, or download the Offline XAMPP PHP + MySQL (.zip) package.',
    ],
  },
  {
    heading: '3. Staff & Class Management (Blue Staff ID PDF Export)',
    paragraphs: [
      'Maintain teaching and non-teaching personnel files with passport photos, qualification certificates (PDF), and Royal/Navy Blue polygon Staff ID Card PDFs (no green styling on Staff IDs), alongside classes from Baby Class through Tahfiz and P7.',
    ],
    steps: [
      'Add Staff: Open Staff -> Add Staff. Staff ID generates automatically (HIPS-STF-XXX). Enter Full Name, Role, Subjects, Salary (UGX), optionally upload Passport Photo and Qualification PDF, then click Save Staff in the pinned bottom footer. A confirmation toast confirms staff registration.',
      'Data Preservation on Updates: Editing any staff profile or updating the app preserves existing passport photos, qualification PDFs, and saved records unless explicitly replaced.',
      'Export Blue Staff ID Cards to PDF: Click ID Card on any staff member or click Export All Staff IDs (PDF) to download the institutional Royal/Navy Blue polygon Staff ID card PDF.',
      'Classes & Day/Boarding Tuition: Open Classes -> Add Class or Manage Classes to set both Day Tuition Fee (UGX) and Boarding Tuition Fee (UGX) per class.',
    ],
  },
  {
    heading: '4. Students, Negotiated Fees & Student ID Cards',
    paragraphs: [
      'Pupil profiles store automatic sequential admission numbers (HMS/YEAR/XXX), Day or Boarding Section, optional Director-negotiated custom fees, brought-forward arrears, passport photos, and Emerald Student ID Card PDF exports.',
    ],
    steps: [
      'Register Student: Open Students -> Add Student. Choose Section (Day or Boarding), Class, optional Lunch/Uniform/Admission add-ons, and optional Director-Negotiated Fee (UGX) if a parent agreed a special rate with the Director.',
      'Zero Minimum Pay & Saved Confirmation: There is no minimum initial payment requirement on admissions or receipts. Saving shows an instant confirmation banner ("Student ... registered successfully").',
      'Export Student IDs to PDF: Click ID Card on any pupil row or Export Student IDs (PDF) to download printable Emerald Student ID cards.',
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
      'Separate Bursary Revenue Accounts: Every payment is categorized into its dedicated account: Tuition Fees (School Tuition Account), Registration / Admission Fee (Admissions & Registration Account - UGX 20,000), Lunch Fee (School Feeding Account), Uniform Fee (School Uniform Account), Tests & Exams (Assessment & Exams Account), or Other School Income (General Bursary Account).',
      'Dashboard & Bursary Totals: The Bursary Panel and Admin/Bursar Dashboard track per-account totals, Expected Money From Fees across active pupils, Outstanding Balances, and the Grand Total Revenues Collected across all accounts.',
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
    heading: '7. Academics, UNEB P7 Grading & Class Promotion',
    paragraphs: [
      'Automates Ugandan UNEB PLE 9-point grading (D1=1 through F9=9), Aggregates (4-36), and Divisions (Division 1-4 and U).',
    ],
    steps: [
      'Subjects & Marks: Open Academics -> Enter Marks, pick a pupil, and enter English, Mathematics, Science, and SST scores (0-100). Grades, Aggregate, and Division calculate automatically.',
      'Promote Students & Carry Balances Forward: Open Academics -> Promote Students, pick the current class, tick pupils to promote, select the target class, and click Promote Selected. Any unpaid balance is preserved and added onto the new class tuition balance.',
    ],
  },
  {
    heading: '8. End-of-Term Report Cards (40% Mid + 60% End)',
    paragraphs: [
      'Generates official printable and downloadable PDF End-of-Term Report Cards combining Mid-Term (40%) and End-of-Term (60%) marks with student passport photos and official comments.',
    ],
    steps: [
      'Open Academics -> Report Cards (40/60), choose Student and Term (e.g. Term 1 2027), enter Mid-Term (/40) and End-Term (/60) scores, add comments, click Save Report Card, and Print or Export PDF.',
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
    heading: '11. User Accounts, Custom Permissions & Audit Logs (Admin Only)',
    paragraphs: [
      'Control exactly what modules and dashboard sections each staff user can access, and audit every portal action.',
    ],
    steps: [
      'Assign Permissions: Open Users -> Add User or Manage Users -> Permissions to grant or restrict Finance, Academics, Attendance, or Reports per user.',
      'Audit Logs: Open Users -> Audit Logs to filter and export CSV trails of logins, receipts, promotions, term rollovers, and profile changes.',
    ],
  },
  {
    heading: '12. Public School Website, Image Folders & Online Admissions',
    paragraphs: [
      'Visitors arrive at the colorful public website (Home, About, Portfolio, Gallery, Contact, and Online Admission) with a persistent top-right Login button, the 2027 official fees flyer in Gallery & About, and real-time Parent & Staff Live Chat.',
    ],
    steps: [
      'Where to Replace School Images: Open public/assets/images (campus photos bg1.jpg, bg2.jpg, g1.jpg, g2.jpg, hanna.jpg, logo.png, mosque.svg, play.jpg, post.svg, pup.jpg, pupils.jpg), plus subfolders public/assets/images/staff and public/assets/images/students. Uploaded flyers reside in public/assets/aistudio, and the offline bundle copies live in xampp_php/assets/images.',
      'Online Admission (No Minimum Payment): Parents select Day or Boarding, Class, and optional add-ons, upload a passport photo, and enter any amount (including UGX 0 to defer payment or full/partial tuition). The pupil is registered automatically, Bursary accounts are credited immediately when paid, and a printable/PDF Official Receipt is issued right away.',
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
