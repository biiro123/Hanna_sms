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
      'HANNA SMS is the institutional School Management ERP for Hanna Islamic Primary School (P.O Box 1, Butaleja, Uganda). It integrates admissions, staff records, UGX school fees, operational expenditures, UNEB PLE P7 grading, end-of-term 40%/60% student report cards, institutional reports, and security audit logging.',
    ],
    steps: [
      'Admin / Headteacher: Full access across all modules and control over which Dashboard cards and sidebar modules each user account can view or manage.',
      'Bursar / Accountant: Default access to Dashboard Finance totals, Students, Classes fee setup, Tuition Fee Collection, Expenses, Staff Payments, Finance Reports, and System Guide (Admin can adjust per user).',
      'Teacher: Default access strictly scoped to Academic Dashboard KPIs, Staff & Class directories, Student profiles (without fees or salaries), Academics, Report Cards, and Class Attendance (Finance is hidden unless explicitly enabled by Admin).',
    ],
  },
  {
    heading: '2. Login, App Installation (PC & Phone) & Sidebar Downloads',
    paragraphs: [
      'All internal data routes are protected by signed token authentication and per-user permission enforcement. The System Guide PDF and Offline XAMPP (.zip) archive are located exclusively inside the authenticated left sidebar so the Login page stays focused and uncluttered.',
    ],
    steps: [
      'Login: Enter your Username and Password on the Login screen (all inputs are private; no administrative credentials or setup files are exposed publicly).',
      'Install on Computer (Windows/Mac): Open HANNA SMS in Chrome or Edge in a standalone browser window (click Open App in New Tab to Install if viewing inside an embedded frame), then click Install App in the top header or Login card to add HANNA SMS to your desktop or Start Menu.',
      'Install on Phone (Android / iPhone): On Android Chrome, tap Install App (or browser menu -> Install app / Add to Home screen). On iPhone Safari, tap Share -> Add to Home Screen.',
      'Mobile Form Buttons: All pop-up registration and edit dialogs pin primary action buttons (Register Student, Save, Create Account) cleanly at the bottom of the screen so they stay easy to tap on phones.',
      'System Guide & Offline ZIP: After signing in, open System Guide & PDF in the left sidebar to read the interactive walkthrough, download the Full System Manual PDF, or download the Offline XAMPP PHP + MySQL (.zip) package.',
    ],
  },
  {
    heading: '3. Staff & Class Management',
    paragraphs: [
      'Maintain teaching and non-teaching personnel files with passport photos, qualification certificates (PDF), and printable Staff ID cards, alongside classes from Baby Class through P7.',
    ],
    steps: [
      'Add Staff: Open Staff -> Add Staff. Enter Staff ID, Full Name, Role, Subjects, Qualification, Salary (UGX), upload Passport Photo and Qualification PDF, then click Save.',
      'Manage Staff: Search or filter by role/status, click View for profile details, PDF to view certificates, or ID Card to print an institutional staff ID.',
      'Classes: Open Classes -> Add Class or Manage Classes to create classes/streams (e.g. P7 Blue, P6 North), assign Class Teachers, and set Termly Tuition Fees (UGX).',
      'Class List: Open Classes -> Class List, pick a class, and print the official student roster.',
    ],
  },
  {
    heading: '4. Students & Admissions',
    paragraphs: [
      'Pupil profiles store automatic sequential admission numbers (HMS/YEAR/XXX), passport photos, guardian contacts, fee balances, and academic history.',
    ],
    steps: [
      'Step 1: Open Students -> Add Student (or click Register Student on the Dashboard).',
      'Step 2: The Admission Number generates automatically (or click Regenerate). Upload the pupil passport photo (JPEG/PNG/WebP).',
      'Step 3: Fill Full Name, Gender, Date of Birth, Class/Stream, Guardian Name, and Phone, then save. The class termly tuition fee is automatically applied.',
      'Step 4: Click View on any pupil to inspect fee payments, exam marks, or print their Student ID Card.',
    ],
  },
  {
    heading: '5. Finance, Fees Setup & Payments (UGX)',
    paragraphs: [
      'Manage the complete school fee lifecycle from yearly calendar setup to itemized receipts and defaulter tracking.',
    ],
    steps: [
      'Academic Year & Terms: Open Finance -> Academic Year and Terms to activate the current school year and term dates.',
      'Fee Categories & Structure: Define fee items (Tuition, Meals, UNEB Registration) under Fee Categories and configure per-class amounts in Fee Structure.',
      'Assign Fees: Use Finance -> Assign Fees to apply or recalculate termly tuition across a class or selected pupils.',
      'Collect Payment: Open Finance -> Collect Payment, choose the student, enter Amount Paid (UGX), Method (Cash, Mobile Money, Bank Deposit), and save. Remaining balances update automatically.',
      'Payment List & Debtor List: Print or download PDF Official Payment Receipts from Payment List, and follow up pending balances from Debtor List.',
    ],
  },
  {
    heading: '6. School Expenses & Financial Reports',
    paragraphs: [
      'Track school expenditures in UGX across Salaries, Utilities, Food & Kitchen, Stationery, and Maintenance, and generate date/term/annual financial statements.',
    ],
    steps: [
      'Record Expenses: Open Expenses -> Add Expense or Manage Expenses to log vouchers with Expense ID, Category, Amount, Date, and Approver.',
      'Expense Reports: Open Expenses -> Daily Report, Term Report, or Annual Report, select the period, click Search, and export via Print, Excel (CSV), or PDF.',
      'Finance Reports: Open Reports -> Daily Collection, Term Report, Annual Report, Student Statement, Profit & Loss, or Outstanding Students for printable statements with school header and totals.',
    ],
  },
  {
    heading: '7. Academics, UNEB P7 Grading & Student Promotion',
    paragraphs: [
      'Automates Ugandan UNEB PLE 9-point grading (D1=1 through F9=9), Aggregates (4-36), and Divisions (Division 1-4 and U).',
    ],
    steps: [
      'Subjects & Assignments: Use Academics -> Add Subject / Manage Subjects to manage curriculum subjects, and Assign Subject to link subjects to classes and teachers.',
      'Enter & Manage Marks: Open Academics -> Enter Marks, pick a pupil, and enter English, Mathematics, Science, and SST scores (0-100). Grades, Aggregate, and Division calculate automatically.',
      'Mark Lists: Open Class Mark List P7 for UNEB P7 candidates ranked by best aggregate, or Class Mark List Others for Nursery-P6 classes.',
      'Promote Students: Open Academics -> Promote Students, pick the current class, tick pupils to promote, select the target class, and click Promote Selected.',
    ],
  },
  {
    heading: '8. End-of-Term Report Cards (40% Mid + 60% End)',
    paragraphs: [
      'Generates official printable and downloadable PDF End-of-Term Report Cards combining Mid-Term (40%) and End-of-Term (60%) marks with student passport photos and official comments.',
    ],
    steps: [
      'Step 1: Open Academics -> Report Cards (40/60) or Reports -> End of Term Report Cards.',
      'Step 2: Select the Student and Term/Year. The pupil profile and Passport Photo are fetched automatically from Student Info.',
      'Step 3: Enter each subject Mid-Term score (/40) and End-of-Term score (/60). Total (/100) computes automatically.',
      'Step 4: For Primary Six (P6) and Primary Seven (P7) only, the system automatically assigns UNEB Grades (D1-F9), Aggregate (4-36), and Division. Lower classes show totals and averages only.',
      'Step 5: Enter Subject Teacher Remarks, Class Teacher Comment & Name, and Headteacher Comment & Name, click Save Report Card, then click Print Report Card or Export PDF.',
    ],
  },
  {
    heading: '9. Daily Attendance (Teachers Auto Time & Class Roll Call)',
    paragraphs: [
      'Tracks daily arrival and departure timestamps for teachers and staff using the automatic school server clock, plus daily student attendance per class marked by the Class Teacher.',
    ],
    steps: [
      'Teachers Attendance: Open Attendance -> Teachers Attendance. Click Sign In (Arrival) when reporting for duty and Sign Out (Departure) when leaving; exact East Africa Time is stamped automatically by the server.',
      'Students Class Attendance: Open Attendance -> Students Attendance, select your Class and Date, mark each pupil Present, Absent, Late, or Excused (or click Mark All Present), add remarks if needed, and click Save Roll Call.',
      'Registers can be printed or exported to Excel (CSV) for Headteacher review.',
    ],
  },
  {
    heading: '10. Staff Payments & Salary Demand Reports',
    paragraphs: [
      'Manages salary and allowance payments to school staff, tracks remaining balances demanded by staff, and prints signed payment vouchers.',
    ],
    steps: [
      'Add Payment: Open Payment -> Add Payment, select the Staff Member (Monthly Salary auto-fills as Amount Demanded), enter Amount Paid, Method, and Date, then click Save & Open Receipt.',
      'Print Signed Receipt: Immediately after saving (or via Receipt on any row in Manage Payments / Payment List), print or download the PDF Staff Payment Voucher showing Paid By and Received By (Staff Signature) lines.',
      'Payment Report: Open Payment -> Payment Report to view each staff member Monthly Salary, Total Demanded, Total Paid, and Balance Demanded in UGX.',
    ],
  },
  {
    heading: '11. User Accounts, Custom Permissions & Audit Logs (Admin Only)',
    paragraphs: [
      'Control exactly what modules and dashboard sections each staff user can access, and audit every portal action.',
    ],
    steps: [
      'Add User & Assign Modules: Open Users -> Add User, enter account credentials, pick a role template (Admin, Bursar, Teacher), and tick or untick individual permissions across Dashboard & Finance, School Operations, Academics & Attendance, and Reports & System.',
      'Edit Permissions Anytime: Open Users -> Manage Users and click Permissions on any user row to grant or remove finance/module access immediately without creating a new account. Unchecked items are hidden from the user Dashboard/sidebar and blocked on the server.',
      'Password & Status Controls: Reset staff passwords or toggle Active/Inactive status under Users -> Manage Users.',
      'Audit Logs: Open Users -> Audit Logs to filter and export CSV security trails of logins, permission changes, fee receipts, staff payments, attendance, and marks.',
    ],
  },
  {
    heading: '12. Public School Website, Media Archive & Online Admissions',
    paragraphs: [
      'Visitors and parents arrive at the Hanna Islamic Primary School public website featuring Home, About, Portfolio, Gallery, Contact, and Online Admission pages—each carrying a Login button in the top-right corner for staff access—paired with structured media folders under assets/images (staff/, students/, campus & pupil photos).',
    ],
    steps: [
      'Top-Right Login Button: Click Login in the top-right corner of Home, About, Portfolio, Gallery, Contact, or Online Admission anytime to open the private Staff Login portal (and click Back to School Website to return).',
      'School Media Folders (assets/images): Visit Gallery to filter campus, classroom, mosque, sports, and pupil photos or browse the assets/images directory tree (staff/, students/, bg1, pupils, play, g2, mosque, post, logo).',
      'Online Learner Admission & Fee Amount: Open Online Admission (or click Apply Now from any class row on the About page). Choose the Class Applying For to display that class Termly Tuition Fee in UGX automatically, optionally upload a pupil passport photo, and enter the Amount Paying Now (full tuition or initial deposit) plus Payment Method.',
      'Automatic Student Registration, Bursary Update & Parent Receipt: Submitting the Online Admission form automatically creates the learner active record (HMS/YEAR/XXX), posts the payment into the Bursary Tuition & Fee Ledger (recorded as Online Admission Portal), recalculates balances, and immediately gives the parent a printable and PDF Official Admission & Payment Receipt.',
      'Contact Page Inquiries: Parents can submit inquiries directly from the Contact page to the Butaleja administration office.',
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
