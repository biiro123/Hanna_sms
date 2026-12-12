import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  FileDown,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  LogIn,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  Printer,
  Phone,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatUgx, numberToUgxWords, parseTermYear } from '../shared/grading.ts';
import { downloadReceiptPdf } from '../shared/receiptPdf.ts';
import { FEES_2027, type PublicAdmissionResult, type PublicSchoolInfo } from '../shared/types.ts';
import { OnlineChatPanel } from './OnlineChatPanel.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { SchoolCrest } from './SchoolCrest.tsx';

export type PublicPageId = 'home' | 'about' | 'portfolio' | 'gallery' | 'contact' | 'admission';

interface PublicWebsiteProps {
  activePage: PublicPageId;
  onNavigatePage: (page: PublicPageId) => void;
  onOpenLogin: () => void;
}

interface GalleryAsset {
  id: string;
  src: string;
  title: string;
  caption: string;
  category: 'Campus' | 'Pupils' | 'Classrooms' | 'Sports & Masjid';
  folderPath: string;
  featured?: boolean;
}

const formatGalleryCategory = (cat: GalleryAsset['category'] | 'All'): string =>
  cat === 'Campus' ? 'School' : cat;

const GALLERY_ASSETS: GalleryAsset[] = [
  {
    id: 'bg2',
    src: '/assets/aistudio/school_compound_dc2c45f0.jpg',
    title: 'Shaded Mango Tree & Blue-Roofed School Courtyard',
    caption:
      'Lush green school compound centered around a large shady mango tree, framed by orange-walled, blue-roofed classroom blocks under clear blue skies.',
    category: 'Campus',
    folderPath: 'assets/aistudio/school_compound_dc2c45f0.jpg',
    featured: true,
  },
  {
    id: 'post',
    src: '/assets/aistudio/school_post_02a74ab0.jpg',
    title: 'Official School Signpost · Muhula Nampologoma Road',
    caption:
      'Main school signpost displaying "Hanna Islamic Nursery & Pri. School — Mixed Day & Boarding, Butaleja District" and motto "With Kuran We Live" at the green school entrance.',
    category: 'Campus',
    folderPath: 'assets/aistudio/school_post_02a74ab0.jpg',
  },
  {
    id: 'g1',
    src: '/assets/aistudio/a_pupil_on_a_compound_e8b2efc2.jpg',
    title: 'Primary Girl in Green Uniform & White Hijab on School Lawn',
    caption:
      'A pupil in her emerald-green dress, white hijab, and school backpack standing on the bright green school grass with the blue-roofed classroom block behind her.',
    category: 'Pupils',
    folderPath: 'assets/aistudio/a_pupil_on_a_compound_e8b2efc2.jpg',
  },
  {
    id: 'g2',
    src: '/assets/aistudio/IMG-20261212-WA0035_f5710f23.jpg',
    title: 'Primary Boys Cohort Outside Yellow Classroom Wing',
    caption:
      'Two orderly rows of boys dressed in emerald-green shirts, dark navy trousers, and striped kufi caps standing on the grass outside their school classroom doorways.',
    category: 'Classrooms',
    folderPath: 'assets/aistudio/IMG-20261212-WA0035_f5710f23.jpg',
  },
  {
    id: 'play',
    src: '/assets/aistudio/students_on_the_compound_96f33ffe.jpg',
    title: 'Students Walking & Playing Across the Green School Field',
    caption:
      'Students in emerald-green uniforms and hijabs enjoying break time across the spacious green school lawn beside the L-shaped blue-roofed classroom blocks.',
    category: 'Sports & Masjid',
    folderPath: 'assets/aistudio/students_on_the_compound_96f33ffe.jpg',
  },
];

type MediaFolderKey = 'root' | 'staff' | 'students';

const FOLDER_CONTENTS: Record<
  MediaFolderKey,
  { label: string; path: string; files: Array<{ name: string; preview: string; note: string }> }
> = {
  root: {
    label: 'images (root)',
    path: 'hanna_sms/assets/images/',
    files: [
      {
        name: 'pupils_in_full_uniform_0815aa20.jpg',
        preview: '/assets/aistudio/pupils_in_full_uniform_0815aa20.jpg',
        note: 'Home Hero: Pupils in Uniform',
      },
      {
        name: 'pupils_reciting_quran_5654740c.jpg',
        preview: '/assets/aistudio/pupils_reciting_quran_5654740c.jpg',
        note: 'Home Card: Pupils Reciting Quran',
      },
      {
        name: 'school_compound_dc2c45f0.jpg',
        preview: '/assets/aistudio/school_compound_dc2c45f0.jpg',
        note: 'Gallery: Mango Tree Courtyard',
      },
      {
        name: 'school_post_02a74ab0.jpg',
        preview: '/assets/aistudio/school_post_02a74ab0.jpg',
        note: 'Gallery: School Signpost',
      },
      {
        name: 'a_pupil_on_a_compound_e8b2efc2.jpg',
        preview: '/assets/aistudio/a_pupil_on_a_compound_e8b2efc2.jpg',
        note: 'Gallery: Pupil on Green Lawn',
      },
      {
        name: 'IMG-20261212-WA0035_f5710f23.jpg',
        preview: '/assets/aistudio/IMG-20261212-WA0035_f5710f23.jpg',
        note: 'Gallery: Primary Boys Cohort',
      },
      {
        name: 'students_on_the_compound_96f33ffe.jpg',
        preview: '/assets/aistudio/students_on_the_compound_96f33ffe.jpg',
        note: 'Gallery: Students on School Field',
      },
      {
        name: 'fees_2027_poster.svg',
        preview: '/assets/images/fees_2027_poster.svg',
        note: '2027 Official Fees Flyer',
      },
      {
        name: 'logo.png',
        preview: '/assets/images/logo.png',
        note: 'School Crest',
      },
    ],
  },
  staff: {
    label: 'staff/',
    path: 'hanna_sms/assets/images/staff/',
    files: [
      {
        name: 'staff_avatar.svg',
        preview: '/assets/images/staff/staff_avatar.svg',
        note: 'Teaching & Bursar Staff Directory Assets',
      },
    ],
  },
  students: {
    label: 'students/',
    path: 'hanna_sms/assets/images/students/',
    files: [
      {
        name: 'student_avatar.svg',
        preview: '/assets/images/students/student_avatar.svg',
        note: 'Registered Student Passport Photos Directory',
      },
    ],
  },
};

export const PublicWebsite: React.FC<PublicWebsiteProps> = ({
  activePage,
  onNavigatePage,
  onOpenLogin,
}) => {
  const [schoolInfo, setSchoolInfo] = useState<PublicSchoolInfo | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);

  // Gallery state
  const [galleryFilter, setGalleryFilter] = useState<'All' | GalleryAsset['category']>('All');
  const [lightboxAsset, setLightboxAsset] = useState<GalleryAsset | null>(null);
  const [selectedMediaFolder, setSelectedMediaFolder] = useState<MediaFolderKey>('root');

  // Online Admission state (2027 Day & Boarding Fee Structure)
  const [admFullName, setAdmFullName] = useState('');
  const [admLin, setAdmLin] = useState('');
  const [admGender, setAdmGender] = useState<'Male' | 'Female'>('Male');
  const [admDob, setAdmDob] = useState('2015-05-14');
  const [admClassId, setAdmClassId] = useState('');
  const [admSection, setAdmSection] = useState<'Day' | 'Boarding'>('Day');
  const [admIncludeLunch, setAdmIncludeLunch] = useState(false);
  const [admIncludeUniform, setAdmIncludeUniform] = useState(false);
  const [admIncludeAdmission, setAdmIncludeAdmission] = useState(true);
  const [admGuardianName, setAdmGuardianName] = useState('');
  const [admGuardianPhone, setAdmGuardianPhone] = useState('');
  const [admPhotoPath, setAdmPhotoPath] = useState<string | null>(null);
  const [admPhotoPreview, setAdmPhotoPreview] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [admAmountPaid, setAdmAmountPaid] = useState('');
  const [admMethod, setAdmMethod] = useState<'Mobile Money' | 'Bank Deposit' | 'Cash'>('Mobile Money');
  const [admReference, setAdmReference] = useState('');
  const [admSubmitting, setAdmSubmitting] = useState(false);
  const [admError, setAdmError] = useState<string | null>(null);
  const [admResult, setAdmResult] = useState<PublicAdmissionResult | null>(null);

  // Contact Inquiry state
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSending, setContactSending] = useState(false);
  const [contactFeedback, setContactFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const computeTotal2027Fee = useCallback(
    (
      cls: PublicSchoolInfo['classes'][number] | null | undefined,
      sec: 'Day' | 'Boarding',
      lunch: boolean,
      uniform: boolean,
      admission: boolean
    ): number => {
      if (!cls) return 0;
      const base = sec === 'Boarding' ? cls.boarding_tuition_fee : cls.termly_tuition_fee;
      return (
        base +
        (sec === 'Day' && lunch ? FEES_2027.LUNCH_FEE : 0) +
        (uniform ? FEES_2027.UNIFORM_FEE : 0) +
        (admission ? FEES_2027.ADMISSION_FEE : 0)
      );
    },
    []
  );

  const loadSchoolInfo = useCallback(async () => {
    try {
      const data = await apiFetch<PublicSchoolInfo>('/api/public/school-info');
      setSchoolInfo(data);
      if (data.classes.length > 0) {
        setAdmClassId((prev) => {
          if (prev) return prev;
          const defaultCls = data.classes[0];
          setAdmAmountPaid(
            String(computeTotal2027Fee(defaultCls, 'Day', false, false, true))
          );
          return String(defaultCls.id);
        });
      }
    } catch {
      // Fallback values handled gracefully in UI
    }
  }, [computeTotal2027Fee]);

  useEffect(() => {
    void loadSchoolInfo();
  }, [loadSchoolInfo]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activePage]);

  useEffect(() => {
    if (!lightboxAsset) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxAsset(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxAsset]);

  const navigateTo = (page: PublicPageId) => {
    setMobileMenuOpen(false);
    onNavigatePage(page);
  };

  const applyForClass = (classId: number, sectionChoice: 'Day' | 'Boarding' = 'Day') => {
    const cls = schoolInfo?.classes.find((c) => c.id === classId) ?? null;
    const lunch = sectionChoice === 'Day' ? admIncludeLunch : false;
    setAdmClassId(String(classId));
    setAdmSection(sectionChoice);
    if (sectionChoice === 'Boarding') setAdmIncludeLunch(false);
    setAdmAmountPaid(String(computeTotal2027Fee(cls, sectionChoice, lunch, admIncludeUniform, admIncludeAdmission)));
    setAdmResult(null);
    setAdmError(null);
    navigateTo('admission');
  };

  const selectedClass = schoolInfo?.classes.find((c) => String(c.id) === admClassId) ?? null;
  const selectedBaseTuition = selectedClass
    ? admSection === 'Boarding'
      ? selectedClass.boarding_tuition_fee
      : selectedClass.termly_tuition_fee
    : 0;
  const selectedClassFee = computeTotal2027Fee(
    selectedClass,
    admSection,
    admIncludeLunch,
    admIncludeUniform,
    admIncludeAdmission
  );
  const parsedAmount = Math.max(0, Math.round(Number(admAmountPaid) || 0));
  const projectedBalance = Math.max(0, selectedClassFee - parsedAmount);

  const handleClassChange = (nextClassId: string) => {
    setAdmClassId(nextClassId);
    const cls = schoolInfo?.classes.find((c) => String(c.id) === nextClassId);
    if (cls) {
      setAdmAmountPaid(
        String(computeTotal2027Fee(cls, admSection, admIncludeLunch, admIncludeUniform, admIncludeAdmission))
      );
    }
  };

  const handleSectionChange = (nextSection: 'Day' | 'Boarding') => {
    setAdmSection(nextSection);
    const nextLunch = nextSection === 'Boarding' ? false : admIncludeLunch;
    if (nextSection === 'Boarding') setAdmIncludeLunch(false);
    if (selectedClass) {
      setAdmAmountPaid(
        String(computeTotal2027Fee(selectedClass, nextSection, nextLunch, admIncludeUniform, admIncludeAdmission))
      );
    }
  };

  const toggleAddon = (kind: 'lunch' | 'uniform' | 'admission', checked: boolean) => {
    const nextLunch = kind === 'lunch' ? checked : admIncludeLunch;
    const nextUniform = kind === 'uniform' ? checked : admIncludeUniform;
    const nextAdmission = kind === 'admission' ? checked : admIncludeAdmission;
    if (kind === 'lunch') setAdmIncludeLunch(checked);
    if (kind === 'uniform') setAdmIncludeUniform(checked);
    if (kind === 'admission') setAdmIncludeAdmission(checked);
    if (selectedClass) {
      setAdmAmountPaid(
        String(computeTotal2027Fee(selectedClass, admSection, nextLunch, nextUniform, nextAdmission))
      );
    }
  };

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setAdmError(null);
    setUploadingPhoto(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected photo file.'));
        reader.readAsDataURL(file);
      });
      setAdmPhotoPreview(dataUrl);
      const res = await apiFetch<{ path: string }>('/api/public/admissions/upload', {
        method: 'POST',
        body: JSON.stringify({ dataBase64: dataUrl }),
      });
      setAdmPhotoPath(res.path);
    } catch (err) {
      setAdmPhotoPreview(null);
      setAdmPhotoPath(null);
      setAdmError(err instanceof Error ? err.message : 'Unable to upload passport photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleAdmissionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdmError(null);
    setAdmSubmitting(true);
    try {
      const res = await apiFetch<PublicAdmissionResult>('/api/public/admissions', {
        method: 'POST',
        body: JSON.stringify({
          full_name: admFullName,
          lin: admLin.trim(),
          gender: admGender,
          date_of_birth: admDob,
          class_id: Number(admClassId),
          section_type: admSection,
          include_lunch: admSection === 'Day' && admIncludeLunch,
          include_uniform: admIncludeUniform,
          include_admission: admIncludeAdmission,
          guardian_name: admGuardianName,
          guardian_phone: admGuardianPhone,
          passport_photo: admPhotoPath,
          amount_paid: parsedAmount,
          payment_method: admMethod,
          payment_reference: admReference,
        }),
      });
      setAdmResult(res);
      void loadSchoolInfo();
    } catch (err) {
      setAdmError(err instanceof Error ? err.message : 'Failed to process admission and payment.');
    } finally {
      setAdmSubmitting(false);
    }
  };

  const resetAdmissionForm = () => {
    setAdmResult(null);
    setAdmFullName('');
    setAdmLin('');
    setAdmGuardianName('');
    setAdmGuardianPhone('');
    setAdmPhotoPath(null);
    setAdmPhotoPreview(null);
    setAdmReference('');
    setAdmError(null);
    if (selectedClass) {
      setAdmAmountPaid(String(selectedClassFee));
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactFeedback(null);
    setContactSending(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify({
          sender_name: contactName,
          sender_phone: contactPhone,
          sender_email: contactEmail,
          subject: contactSubject,
          message: contactMessage,
        }),
      });
      setContactFeedback({ ok: true, text: res.message });
      setContactName('');
      setContactPhone('');
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
    } catch (err) {
      setContactFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Could not send message. Please check your entries.',
      });
    } finally {
      setContactSending(false);
    }
  };

  const mediaList = schoolInfo?.media ?? [];
  const getLiveMediaUrl = (slotKey: string, fallback: string): string => {
    const found = mediaList.find((m) => m.slot_key === slotKey);
    return found?.file_url || fallback;
  };

  const GALLERY_EXCLUDED_SLOTS = new Set([
    'bg1',
    'pupils',
    'mosque',
    'hanna',
    'pup',
    'fees2027',
    'logo',
    'staff_avatar',
    'student_avatar',
  ]);
  const GALLERY_ORDER = ['bg2', 'post', 'g1', 'g2', 'play'];
  const liveGalleryAssets: GalleryAsset[] =
    mediaList.length > 0
      ? mediaList
          .filter((m) => m.folder === 'root' && (m.is_custom === 1 || !GALLERY_EXCLUDED_SLOTS.has(m.slot_key)))
          .sort((a, b) => {
            const idxA = GALLERY_ORDER.indexOf(a.slot_key);
            const idxB = GALLERY_ORDER.indexOf(b.slot_key);
            if (idxA !== -1 && idxB !== -1) return idxA - idxB;
            if (idxA !== -1) return -1;
            if (idxB !== -1) return 1;
            return a.id - b.id;
          })
          .map((m) => ({
            id: m.slot_key,
            src: m.file_url,
            title: m.title,
            caption: m.caption,
            category: m.category,
            folderPath: m.file_url.includes('/assets/aistudio/')
              ? `assets/aistudio/${m.filename}`
              : `assets/images/${m.filename}`,
            featured: m.slot_key === 'bg2',
          }))
      : GALLERY_ASSETS;

  const filteredGallery =
    galleryFilter === 'All'
      ? liveGalleryAssets
      : liveGalleryAssets.filter((item) => item.category === galleryFilter);

  const buildFolderFiles = (folderKey: MediaFolderKey) => {
    const base = FOLDER_CONTENTS[folderKey];
    if (mediaList.length === 0) return base.files;
    const liveFolderItems = mediaList.filter((m) => m.folder === folderKey);
    if (liveFolderItems.length === 0) return base.files;
    return liveFolderItems.map((m) => ({
      name: m.filename,
      preview: m.file_url,
      note: m.title,
    }));
  };

  const navItems: Array<{ id: PublicPageId; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'about', label: 'About' },
    { id: 'portfolio', label: 'Portfolio' },
    { id: 'gallery', label: 'Gallery' },
    { id: 'contact', label: 'Contact' },
    { id: 'admission', label: 'Online Admission' },
  ];

  const stats = schoolInfo?.stats ?? {
    active_students: 16,
    staff_count: 7,
    classes_count: 11,
    ple_div1_count: 5,
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {/* Persistent Top Navigation Header — 3-Zone Contract with Top-Right Login Button on Every Page */}
      <header className="no-print sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Crest + Single-line Wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SchoolCrest className="w-9 h-8 shrink-0" />
            <span className="font-display font-extrabold text-base tracking-tight text-[#135332]">
              HANNA ISLAMIC
            </span>
          </button>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav aria-label="Primary School Website Navigation" className="hidden lg:flex items-center gap-6">
            {navItems.map((item) => {
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`py-1 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-[#135332] border-[#135332]'
                      : 'text-slate-600 border-transparent hover:text-slate-950'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Top-Right Corner Primary Login Button (Visible on EVERY page on Desktop & Mobile) */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenLogin}
              className="inline-flex items-center gap-2 rounded-lg bg-[#135332] hover:bg-[#0E4026] px-4 py-2 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Login</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  activePage === item.id
                    ? 'bg-[#135332]/10 text-[#135332]'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {/* ======================== HOME PAGE (EMERALD GREEN & ROYAL BLUE) ======================== */}
        {activePage === 'home' && (
          <div>
            {/* Deep Emerald-to-Blue Asymmetric Split Hero */}
            <section className="bg-gradient-to-br from-[#0B4628] via-[#135332] to-[#0B63CE] text-white">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 lg:pt-14 lg:pb-16">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                  <div className="lg:col-span-6 space-y-6">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-300">
                      Muhula Road, Nampologoma, Butaleja District &middot; Motto: With Kuran We Live
                    </p>
                    <h1
                      className="font-display font-extrabold text-white tracking-tight leading-[1.08]"
                      style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)' }}
                    >
                      Rooted in Faith, Committed to Academic Mastery.
                    </h1>
                    <p className="text-base sm:text-lg text-emerald-50/90 leading-relaxed max-w-xl">
                      Admissions for <strong>2027</strong> (Nursery, Tahfiz to P.7 &mdash; Day &amp; Boarding) are open. No more school requirements, no exam fees, no test fees, and no development fees.
                    </p>
                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <button
                        type="button"
                        onClick={() => navigateTo('admission')}
                        className="inline-flex items-center gap-2 rounded-lg bg-amber-400 hover:bg-amber-300 px-6 py-3.5 text-sm font-bold text-slate-950 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>Apply for 2027 Admission</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateTo('about')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 px-4 py-3 text-sm font-semibold text-white whitespace-nowrap cursor-pointer"
                      >
                        <span>View 2027 Fees Structure</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-6">
                    <div className="overflow-hidden rounded-2xl border-2 border-white/20 bg-slate-900/20 shadow-xl aspect-16/10">
                      <img
                        src={getLiveMediaUrl('bg1', '/assets/aistudio/pupils_in_full_uniform_0815aa20.jpg')}
                        alt="Hanna Islamic Primary School pupils in emerald-green uniforms lined up outside the blue-roofed classroom block"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Mint-Emerald Metrics Strip Directly Below Hero */}
            <section className="bg-emerald-50 border-y border-emerald-200">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-2 lg:grid-cols-4 gap-4 py-6">
                <div>
                  <p className="font-mono text-2xl sm:text-3xl font-bold text-[#135332] tabular-nums">
                    {stats.active_students}
                  </p>
                  <p className="text-xs font-medium text-slate-700 mt-1">Active Registered Pupils</p>
                </div>
                <div>
                  <p className="font-mono text-2xl sm:text-3xl font-bold text-[#0B63CE] tabular-nums">
                    {stats.staff_count}
                  </p>
                  <p className="text-xs font-medium text-slate-700 mt-1">Qualified Teaching &amp; Support Staff</p>
                </div>
                <div>
                  <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-950 tabular-nums">
                    {stats.classes_count}
                  </p>
                  <p className="text-xs font-medium text-slate-700 mt-1">Streams from Nursery, Tahfiz to P.7</p>
                </div>
                <div>
                  <p className="font-mono text-2xl sm:text-3xl font-bold text-[#16803C] tabular-nums">
                    {stats.ple_div1_count}+
                  </p>
                  <p className="text-xs font-medium text-slate-700 mt-1">P7 UNEB Division 1 Achievers</p>
                </div>
              </div>
            </section>

            {/* Sky-Blue School Pillars Grid */}
            <section className="bg-gradient-to-b from-[#EFF6FF] to-[#DBEAFE]/70 py-14">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0B63CE]">
                      01 &ndash; 04 &middot; School Pillars
                    </p>
                    <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
                      Built for Strong Academics and Moral Character
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('about')}
                    className="text-sm font-semibold text-[#135332] hover:underline whitespace-nowrap self-start sm:self-auto cursor-pointer"
                  >
                    View 2027 Day &amp; Boarding Tuition &rarr;
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Large Feature Tile */}
                  <div className="lg:col-span-2 rounded-2xl border border-blue-200 bg-white overflow-hidden grid grid-cols-1 md:grid-cols-2 shadow-xs">
                    <div className="aspect-4/3 md:aspect-auto bg-slate-100">
                      <img
                        src={getLiveMediaUrl('pupils', '/assets/aistudio/pupils_reciting_quran_5654740c.jpg')}
                        alt="Hanna Islamic Primary School pupils in green uniforms holding open Qurans and reciting together"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-6 sm:p-8 flex flex-col justify-between space-y-4">
                      <div className="space-y-3">
                        <p className="font-mono text-xs font-bold text-[#135332]">01. UNEB + TAHFIZ QURAN</p>
                        <h3 className="font-display text-xl font-bold text-slate-950">
                          Whole-Child Academic &amp; Spiritual Formation
                        </h3>
                        <p className="text-sm text-slate-600 leading-relaxed">
                          Structured English, Mathematics, Science, and SST instruction aligned with UNEB PLE standards alongside Tahfiz Quran memorization, Tarbiyah, and disciplined Islamic values.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigateTo('gallery')}
                        className="text-sm font-semibold text-[#0B63CE] hover:text-[#0952AD] text-left cursor-pointer"
                      >
                        Browse School Gallery &rarr;
                      </button>
                    </div>
                  </div>

                  {/* Card 02 */}
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 p-6 sm:p-8 flex flex-col justify-between space-y-5">
                    <div className="space-y-3">
                      <p className="font-mono text-xs font-bold text-[#135332]">02. 2027 TRANSPARENT FEES</p>
                      <h3 className="font-display text-xl font-bold text-slate-950">
                        Day From UGX 100,000 &middot; Boarding From 400,000
                      </h3>
                      <p className="text-sm text-slate-700 leading-relaxed">
                        Zero hidden levies: no school requirements, no exam fees, no test fees, and no development fees. Receive an instant official PDF receipt on admission.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateTo('admission')}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#135332] hover:bg-[#0E4026] px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
                    >
                      <span>Start Online Admission</span>
                    </button>
                  </div>

                  {/* Card 03 */}
                  <div className="rounded-2xl border border-blue-200 bg-white p-6 sm:p-7 space-y-2.5">
                    <p className="font-mono text-xs font-bold text-[#0B63CE]">03. LIVE PARENT CHAT</p>
                    <h3 className="font-display text-lg font-bold text-slate-950">
                      Instant Real-Time Chat With Staff &amp; Bursar
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Message our Headteacher, Class Teachers, or Bursar directly from any website page regarding pupil progress, fees, or admissions.
                    </p>
                    <button
                      type="button"
                      onClick={() => setChatDrawerOpen(true)}
                      className="pt-1 text-xs font-bold text-[#0B63CE] hover:underline cursor-pointer"
                    >
                      Open Live Chat Now &rarr;
                    </button>
                  </div>

                  {/* Card 04 */}
                  <div className="lg:col-span-2 rounded-2xl border border-emerald-200 bg-white p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                    <div className="space-y-2">
                      <p className="font-mono text-xs font-bold text-[#135332]">04. HANNA ISLAMIC SCHOOL &amp; MOBILE APP</p>
                      <h3 className="font-display text-lg font-bold text-slate-950">
                        Install HANNA SMS on Your Phone or Computer
                      </h3>
                      <p className="text-sm text-slate-600">
                        {schoolInfo?.school.active_term || 'Term 1 2027'} admissions open &middot; Muhula Road, Nampologoma, Butaleja District.
                      </p>
                    </div>
                    <div className="shrink-0 w-full sm:w-56">
                      <PWAInstallButton variant="login" />
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ======================== ABOUT PAGE (ROYAL BLUE & EMERALD FEES) ======================== */}
        {activePage === 'about' && (
          <div className="bg-gradient-to-b from-[#EFF6FF] via-[#E0F2FE]/70 to-[#ECFDF5]">
            <div className="bg-gradient-to-r from-[#0B63CE] via-[#0F766E] to-[#135332] text-white py-10">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">
                  About Hanna Islamic Primary School &middot; Butaleja District
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
                  Nurturing Upright, Confident Scholars — Day &amp; Boarding
                </h1>
                <p className="text-sm sm:text-base text-blue-100 max-w-2xl">
                  Located along Muhula Road, Nampologoma, Butaleja District. Official 2027 Admissions Open for Nursery, Tahfiz, and Primary 1 through Primary 7.
                </p>
              </div>
            </div>

            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                <div className="lg:col-span-6 space-y-5">
                  <p className="text-base text-slate-700 leading-relaxed">
                    Guided by our motto <strong>&ldquo;With Kuran We Live&rdquo;</strong>, Hanna Islamic Primary School serves families across Butaleja and Eastern Uganda from Baby Class, Middle Class, Top Class, and Tahfiz through Primary Seven. Every pupil receives strong UNEB instruction alongside daily Islamic moral upbringing.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    <div className="rounded-xl border border-blue-200 p-4 bg-white/90">
                      <h3 className="font-display font-bold text-sm text-[#0B63CE]">Our Mission</h3>
                      <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                        To deliver thorough primary education grounded in UNEB excellence, Quranic values, and transparent parent partnerships.
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 p-4 bg-white/90">
                      <h3 className="font-display font-bold text-sm text-[#135332]">School &amp; Contacts</h3>
                      <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                        Muhula Road, Nampologoma, Butaleja District &middot; WhatsApp (Director): +256706280591 &middot; TikTok: @hannaislamic2017
                      </p>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="overflow-hidden rounded-2xl border-2 border-emerald-200 bg-white shadow-md">
                    <img
                      src={getLiveMediaUrl('fees2027', '/assets/images/fees_2027_poster.svg')}
                      alt="Hanna Islamic Primary School Official 2027 Fees Structure Flyer"
                      className="w-full h-auto object-contain"
                    />
                  </div>
                </div>
              </div>

              {/* Official 2027 Day vs Boarding Structured Fee Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-emerald-200 bg-white overflow-hidden shadow-xs">
                  <div className="bg-[#135332] px-6 py-4 text-white flex items-center justify-between">
                    <div>
                      <h2 className="font-display text-lg font-bold">2027 Day Section Fees (UGX / Term)</h2>
                      <p className="text-xs text-emerald-100">No school requirements · No exam, test, or development fees</p>
                    </div>
                  </div>
                  <div className="p-5 divide-y divide-slate-100 text-sm">
                    {[
                      ['1. Nursery (Baby, Middle, Top)', FEES_2027.DAY_NURSERY],
                      ['2. Primary 1 – Primary 3 (P.1–P.3)', FEES_2027.DAY_P1_P3],
                      ['3. Primary 4 – Primary 6 (P.4–P.6)', FEES_2027.DAY_P4_P6],
                      ['4. Primary Seven (P.7)', FEES_2027.DAY_P7],
                      ['5. Optional Lunch Fee', FEES_2027.LUNCH_FEE],
                      ['6. Official Uniform Fee', FEES_2027.UNIFORM_FEE],
                      ['7. Admission Fee (New Pupils)', FEES_2027.ADMISSION_FEE],
                    ].map(([label, amount]) => (
                      <div key={String(label)} className="py-2.5 flex items-center justify-between gap-4">
                        <span className="font-medium text-slate-800">{label}</span>
                        <span className="font-mono font-bold text-[#135332] tabular-nums">{formatUgx(Number(amount))}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-blue-200 bg-white overflow-hidden shadow-xs flex flex-col justify-between">
                  <div>
                    <div className="bg-[#0B63CE] px-6 py-4 text-white">
                      <h2 className="font-display text-lg font-bold">2027 Boarding Section Fees (UGX / Term)</h2>
                      <p className="text-xs text-blue-100">Full residential care &amp; meals · Zero development fees</p>
                    </div>
                    <div className="p-5 divide-y divide-slate-100 text-sm">
                      {[
                        ['1. Nursery to Primary 6 (P.6)', FEES_2027.BOARDING_NURSERY_P6],
                        ['2. Primary Seven (P.7)', FEES_2027.BOARDING_P7],
                        ['3. Tahfiz (Quran Memorization)', FEES_2027.BOARDING_TAHFIZ],
                        ['4. Optional Uniform Fee', FEES_2027.UNIFORM_FEE],
                        ['5. Admission Fee (New Pupils)', FEES_2027.ADMISSION_FEE],
                      ].map(([label, amount]) => (
                        <div key={String(label)} className="py-2.5 flex items-center justify-between gap-4">
                          <span className="font-medium text-slate-800">{label}</span>
                          <span className="font-mono font-bold text-[#0B63CE] tabular-nums">{formatUgx(Number(amount))}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="mx-5 mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-1">
                    <p className="font-bold">2027 Parent Fee Guarantee:</p>
                    <p>No more school requirements, no exam fees, no test fees, and no development fees across both Day and Boarding sections.</p>
                  </div>
                </div>
              </div>

              {/* Live Class Tuition Structure Table */}
              <div className="rounded-2xl border border-blue-200 bg-white overflow-hidden shadow-xs">
                <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-950">
                      Published Termly Tuition by Class ({schoolInfo?.school.active_term || 'Term 1 2027'})
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Choose Day or Boarding on any class below to pre-fill online registration and fee payment.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('admission')}
                    className="rounded-lg bg-[#16803C] hover:bg-[#135332] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
                  >
                    Open Admission Form
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-5">Class &amp; Stream</th>
                        <th className="py-3 px-5">Level</th>
                        <th className="py-3 px-5 text-right">Day Tuition (UGX)</th>
                        <th className="py-3 px-5 text-right">Boarding Tuition (UGX)</th>
                        <th className="py-3 px-5 text-right">Admission</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {(schoolInfo?.classes ?? []).map((cls) => (
                        <tr key={cls.id} className="hover:bg-blue-50/40">
                          <td className="py-3 px-5 font-semibold text-slate-900">{cls.full_label}</td>
                          <td className="py-3 px-5 text-xs text-slate-600">
                            {cls.class_name.includes('Class')
                              ? 'Nursery Section'
                              : cls.class_name === 'Tahfiz'
                                ? 'Tahfiz Section'
                                : cls.class_name === 'P6' || cls.class_name === 'P7'
                                  ? 'Upper Primary (UNEB Track)'
                                  : 'Primary Section'}
                          </td>
                          <td className="py-3 px-5 text-right font-mono font-semibold text-[#135332] tabular-nums">
                            {formatUgx(cls.termly_tuition_fee)}
                          </td>
                          <td className="py-3 px-5 text-right font-mono font-semibold text-[#0B63CE] tabular-nums">
                            {formatUgx(cls.boarding_tuition_fee)}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() => applyForClass(cls.id, 'Day')}
                              className="rounded-md bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-[#135332] cursor-pointer"
                            >
                              Apply Day
                            </button>
                            <button
                              type="button"
                              onClick={() => applyForClass(cls.id, 'Boarding')}
                              className="rounded-md bg-blue-50 hover:bg-blue-100 px-2.5 py-1 text-xs font-semibold text-[#0B63CE] cursor-pointer"
                            >
                              Apply Boarding
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ======================== PORTFOLIO PAGE (TEAL, INDIGO & SKY CANVAS) ======================== */}
        {activePage === 'portfolio' && (
          <div className="bg-gradient-to-b from-[#F0FDFA] via-[#EEF2FF]/65 to-[#E0F2FE]">
            <div className="bg-gradient-to-r from-[#135332] via-[#0F766E] to-[#0B63CE] text-white py-10">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">
                  Academic &amp; School Portfolio
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
                  Programs, Pupils &amp; 2027 School Highlights
                </h1>
                <p className="text-sm sm:text-base text-emerald-100 max-w-2xl">
                  Explore how Hanna Islamic Primary School prepares pupils and students academically, spiritually, and morally across Nursery, Tahfiz, and Primary 1–7.
                </p>
              </div>
            </div>

            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <article className="rounded-2xl border border-emerald-200 bg-white overflow-hidden flex flex-col shadow-xs">
                  <div className="aspect-4/3 bg-slate-100">
                    <img
                      src={getLiveMediaUrl('g2', '/assets/aistudio/IMG-20261212-WA0035_f5710f23.jpg')}
                      alt="Primary boys cohort standing in uniform outside the yellow school classroom wing"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-6 space-y-2.5 flex-1">
                    <p className="font-mono text-xs font-semibold text-[#135332]">
                      P1 &ndash; P7 &middot; UNEB PRIMARY CLASSES
                    </p>
                    <h2 className="font-display text-lg font-bold text-slate-950">
                      Primary Boys &amp; UNEB Classroom Readiness
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Primary pupils dressed neatly outside their classroom block, focused on English, Mathematics, Integrated Science, and Social Studies with automated P.L.E. grading (D1&ndash;F9).
                    </p>
                  </div>
                </article>

                <article className="rounded-2xl border border-blue-200 bg-white overflow-hidden flex flex-col shadow-xs">
                  <div className="aspect-4/3 bg-slate-100">
                    <img
                      src={getLiveMediaUrl('bg1', '/assets/aistudio/pupils_in_full_uniform_0815aa20.jpg')}
                      alt="Pupils in official green school uniforms lined up outside the blue-roofed classroom building"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-6 space-y-2.5 flex-1">
                    <p className="font-mono text-xs font-semibold text-[#0B63CE]">
                      NURSERY &middot; TAHFIZ &middot; DISCIPLINE
                    </p>
                    <h2 className="font-display text-lg font-bold text-slate-950">
                      Whole-School Uniform Pride &amp; Islamic Tarbiyah
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Boys and girls united on the school lawn in crisp green uniforms and hijabs, combining daily Tahfiz Quran values with strong primary education.
                    </p>
                  </div>
                </article>

                <article className="rounded-2xl border border-teal-200 bg-white overflow-hidden flex flex-col shadow-xs">
                  <div className="aspect-4/3 bg-white p-2 border-b border-slate-100">
                    <img
                      src={getLiveMediaUrl('fees2027', '/assets/images/fees_2027_poster.svg')}
                      alt="Hanna Islamic Primary School Admissions for 2027 Day and Boarding Fees Poster"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="p-6 space-y-2.5 flex-1">
                    <p className="font-mono text-xs font-semibold text-[#135332]">
                      2027 ADMISSIONS &middot; DAY &amp; BOARDING
                    </p>
                    <h2 className="font-display text-lg font-bold text-slate-950">
                      Admissions for 2027 &mdash; Academic Year Open
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Day fees from UGX 100,000 and Boarding fees from UGX 400,000 across Nursery, Tahfiz, and P.1&ndash;P.7 with zero hidden charges along Muhula Road, Nampologoma.
                    </p>
                  </div>
                </article>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-900 to-[#0B63CE] text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                <div>
                  <h3 className="font-display text-xl font-bold">
                    Ready to Enroll Your Child for {schoolInfo?.school.active_term || 'Term 1 2027'}?
                  </h3>
                  <p className="text-sm text-emerald-100 mt-1">
                    Complete online registration (Day or Boarding) and receive an instant official Bursary confirmation receipt.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('admission')}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-400 hover:bg-amber-300 px-5 py-3 text-sm font-bold text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Go to Online Admission</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>
          </div>
        )}

        {/* ======================== GALLERY PAGE (AMBER-GOLD & EMERALD CANVAS) ======================== */}
        {activePage === 'gallery' && (
          <div className="bg-gradient-to-b from-[#FFFBEB] via-[#FEF3C7]/45 to-[#ECFDF5]">
            <div className="bg-gradient-to-r from-[#1E3A8A] via-[#0F766E] to-[#135332] text-white py-10">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row md:items-end justify-between gap-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">
                    School Photo Archive &middot; assets/images
                  </p>
                  <h1 className="mt-1 font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
                    School &amp; Pupil Life Gallery
                  </h1>
                </div>

                {/* Interactive Category Filter Segmented Control */}
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-white/15 backdrop-blur-xs self-start">
                  {(['All', 'Campus', 'Pupils', 'Classrooms', 'Sports & Masjid'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setGalleryFilter(cat)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        galleryFilter === cat
                          ? 'bg-white text-[#135332] shadow-xs'
                          : 'text-white/90 hover:bg-white/15'
                      }`}
                    >
                      {formatGalleryCategory(cat)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">

            {/* Bento Gallery Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredGallery.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLightboxAsset(item)}
                  className={`group text-left rounded-2xl border border-slate-200 bg-white overflow-hidden transition-colors hover:border-[#135332] cursor-pointer ${
                    item.featured && galleryFilter === 'All' ? 'sm:col-span-2 lg:col-span-2' : ''
                  }`}
                >
                  <div
                    className={`bg-slate-100 overflow-hidden ${
                      item.featured && galleryFilter === 'All' ? 'aspect-16/9' : 'aspect-4/3'
                    }`}
                  >
                    <img
                      src={item.src}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full group-hover:scale-[1.02] transition-transform duration-300 ${
                        item.id === 'fees2027' ||
                        item.id === 'logo' ||
                        item.src.toLowerCase().includes('.svg')
                          ? 'object-contain bg-white p-2'
                          : 'object-cover'
                      }`}
                    />
                  </div>
                  <div className="p-4 space-y-1">
                    <p className="font-mono text-[11px] text-slate-500">
                      {formatGalleryCategory(item.category)} &middot; {item.folderPath}
                    </p>
                    <h2 className="font-display font-bold text-sm sm:text-base text-slate-950">
                      {item.title}
                    </h2>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.caption}</p>
                  </div>
                </button>
              ))}
            </div>

            {/* Structured Media Directory Browser (assets/images/{staff,students,...}) */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-950">
                    Structured Media Subfolders (hanna_sms &rsaquo; assets &rsaquo; images)
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Organized project folder directory separating staff portraits, student passport photos, and school assets.
                  </p>
                </div>
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white border border-slate-200 self-start">
                  {(['root', 'staff', 'students'] as const).map((folderKey) => (
                    <button
                      key={folderKey}
                      type="button"
                      onClick={() => setSelectedMediaFolder(folderKey)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                        selectedMediaFolder === folderKey
                          ? 'bg-[#135332] text-white'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {selectedMediaFolder === folderKey ? (
                        <FolderOpen className="w-3.5 h-3.5" />
                      ) : (
                        <Folder className="w-3.5 h-3.5" />
                      )}
                      <span>{FOLDER_CONTENTS[folderKey].label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="font-mono text-xs text-slate-500 mb-3">
                  Directory: {FOLDER_CONTENTS[selectedMediaFolder].path}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                  {selectedMediaFolder === 'root' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedMediaFolder('staff')}
                        className="rounded-xl border border-slate-200 p-3 flex flex-col items-center text-center hover:bg-slate-50 cursor-pointer"
                      >
                        <Folder className="w-10 h-10 text-amber-500 mb-1.5" />
                        <span className="font-mono text-xs font-semibold text-slate-900">staff</span>
                        <span className="text-[11px] text-slate-500">Subfolder</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedMediaFolder('students')}
                        className="rounded-xl border border-slate-200 p-3 flex flex-col items-center text-center hover:bg-slate-50 cursor-pointer"
                      >
                        <Folder className="w-10 h-10 text-emerald-600 mb-1.5" />
                        <span className="font-mono text-xs font-semibold text-slate-900">students</span>
                        <span className="text-[11px] text-slate-500">Subfolder</span>
                      </button>
                    </>
                  )}
                  {buildFolderFiles(selectedMediaFolder).map((file) => (
                    <button
                      key={file.name}
                      type="button"
                      onClick={() =>
                        setLightboxAsset({
                          id: file.name,
                          src: file.preview,
                          title: file.name,
                          caption: file.note,
                          category: 'Campus',
                          folderPath: `${FOLDER_CONTENTS[selectedMediaFolder].path}${file.name}`,
                        })
                      }
                      className="rounded-xl border border-slate-200 p-2.5 flex flex-col items-center text-center bg-slate-50/50 hover:border-[#135332] hover:bg-white transition-colors cursor-pointer"
                    >
                      <div className="w-full aspect-4/3 rounded-lg overflow-hidden bg-white border border-slate-200 mb-2">
                        <img
                          src={file.preview}
                          alt={file.name}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full ${
                            file.name === 'fees_2027_poster.svg' ||
                            file.name === 'logo.png' ||
                            file.name.toLowerCase().endsWith('.svg')
                              ? 'object-contain p-1'
                              : 'object-cover'
                          }`}
                        />
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-slate-800 truncate w-full">
                        {file.name}
                      </span>
                      <span className="text-[10px] text-slate-500 truncate w-full">{file.note}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
          </div>
        )}

        {/* ======================== CONTACT PAGE (OCEAN BLUE & MINT) ======================== */}
        {activePage === 'contact' && (
          <div className="bg-gradient-to-br from-[#E0F2FE] via-[#F0F9FF] to-[#ECFDF5]">
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
              <div className="lg:col-span-5 space-y-6">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0B63CE]">
                    Contact Administration &amp; Bursary Office
                  </p>
                  <h1 className="mt-1 font-display text-3xl font-extrabold text-slate-950 tracking-tight">
                    Visit or Reach Hanna Islamic Primary School
                  </h1>
                  <p className="mt-2 text-sm text-slate-700 leading-relaxed">
                    Parents and guardians can inquire about 2027 Day/Boarding fees, Tahfiz admissions, or chat live with our staff.
                  </p>
                </div>

                <div className="rounded-2xl border border-blue-200 bg-white/90 p-6 space-y-4 shadow-xs">
                  <div className="flex items-start gap-3">
                    <MapPin className="w-5 h-5 text-[#135332] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-semibold text-slate-900">School Address</p>
                      <p className="text-sm text-slate-700">
                        {schoolInfo?.school.location || 'Muhula Road, Nampologoma, Butaleja District'}
                      </p>
                      <p className="text-xs text-slate-500">{schoolInfo?.school.po_box || 'P.O Box 1, Butaleja, Uganda'}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Phone className="w-5 h-5 text-[#135332] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-semibold text-slate-900">WhatsApp Contact (Director)</p>
                      <p className="text-sm font-mono font-bold text-[#135332]">
                        {schoolInfo?.school.phone || '+256706280591'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Mail className="w-5 h-5 text-[#0B63CE] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-semibold text-slate-900">Official Email &amp; TikTok</p>
                      <p className="text-sm font-mono text-slate-700">
                        {schoolInfo?.school.email || 'biiroasadi804@gmail.com'}
                      </p>
                      <p className="text-xs font-semibold text-[#0B63CE] mt-0.5">
                        TikTok: @{schoolInfo?.school.tiktok || 'hannaislamic2017'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChatDrawerOpen(true)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B63CE] hover:bg-[#0952AD] px-4 py-2.5 text-xs font-bold text-white transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>Open Live Chat with Staff &amp; Bursar</span>
                  </button>
                </div>

                <div className="rounded-2xl border border-emerald-200 bg-white p-5 space-y-3">
                  <h2 className="font-display font-bold text-sm text-slate-900">
                    Install School App on Device
                  </h2>
                  <p className="text-xs text-slate-600">
                    Add HANNA SMS directly to your Windows desktop, Android phone, or iPhone home screen.
                  </p>
                  <PWAInstallButton variant="login" />
                </div>
              </div>

              <div className="lg:col-span-7">
                <form
                  onSubmit={handleContactSubmit}
                  className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4"
                >
                  <h2 className="font-display text-xl font-bold text-slate-950">Send an Inquiry</h2>

                  {contactFeedback && (
                    <div
                      role="status"
                      className={`rounded-xl border px-4 py-3 text-sm ${
                        contactFeedback.ok
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-red-200 bg-red-50 text-red-800'
                      }`}
                    >
                      {contactFeedback.text}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="contact-name" className="block text-xs font-semibold text-slate-700 mb-1">
                        Your Full Name *
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="e.g. Hajji Musa Were"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#135332] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="contact-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone Number *
                      </label>
                      <input
                        id="contact-phone"
                        type="tel"
                        required
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="+256 7XX XXX XXX"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#135332] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="contact-email" className="block text-xs font-semibold text-slate-700 mb-1">
                        Email Address (Optional)
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="parent@example.com"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#135332] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="contact-subject" className="block text-xs font-semibold text-slate-700 mb-1">
                        Subject *
                      </label>
                      <input
                        id="contact-subject"
                        type="text"
                        required
                        value={contactSubject}
                        onChange={(e) => setContactSubject(e.target.value)}
                        placeholder="e.g. P1 Admission Inquiry"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#135332] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="contact-message" className="block text-xs font-semibold text-slate-700 mb-1">
                      Message *
                    </label>
                    <textarea
                      id="contact-message"
                      rows={5}
                      required
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      placeholder="Write your question regarding admissions, boarding, transport, or school fees..."
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#135332] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={contactSending}
                    className="w-full sm:w-auto rounded-lg bg-[#135332] hover:bg-[#0E4026] px-6 py-3 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
                  >
                    {contactSending ? 'Sending Message...' : 'Send Message'}
                  </button>
                </form>
              </div>
            </div>
          </section>
          </div>
        )}

        {/* ======================== ONLINE ADMISSION PAGE (EMERALD & WARM GOLD) ======================== */}
        {activePage === 'admission' && (
          <div className="bg-gradient-to-br from-[#ECFDF5] via-[#F0FDF4] to-[#FEFCE8]">
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-24">
            {admResult ? (
              (() => {
                const primaryReceipt = admResult.payment ?? {
                  id: 0,
                  receipt_number: admResult.student.admission_number,
                  student_id: admResult.student.id,
                  student_name: admResult.student.full_name,
                  admission_number: admResult.student.admission_number,
                  class_label: admResult.student.class_label,
                  term_year: schoolInfo?.school.active_term || 'Term 1 2027',
                  payment_category: 'Tuition Fees' as const,
                  account_name: 'Deferred Admission Registration',
                  amount_paid: 0,
                  payment_method: admMethod,
                  payment_date: admResult.student.admission_date,
                  recorded_by: 'Online Admission Portal',
                  notes: 'Deferred admission payment (UGX 0)',
                };
                const isDeferred = admResult.payment === null;
                const { termLabel, yearLabel } = parseTermYear(primaryReceipt.term_year);
                const multiPayments = admResult.payments ?? [];

                return (
                  /* Confirmation & Printable Official Receipt State */
                  <div className="max-w-3xl mx-auto space-y-6">
                    <div className="no-print rounded-2xl border border-emerald-200 bg-emerald-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <CheckCircle2 className="w-6 h-6 text-[#16803C] shrink-0 mt-0.5" />
                        <div>
                          <h1 className="font-display font-bold text-lg text-emerald-950">
                            Child Registered Successfully!
                          </h1>
                          <p className="text-sm text-emerald-800 mt-0.5">{admResult.message}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                          <span>Print Receipt</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadReceiptPdf(primaryReceipt, admResult.totals)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B63CE] hover:bg-[#0952AD] px-4 py-2 text-xs font-bold text-white cursor-pointer"
                        >
                          <FileDown className="w-4 h-4" />
                          <span>Download PDF Receipt</span>
                        </button>
                      </div>
                    </div>

                    {/* Printable Official Admission & Fee Receipt Card */}
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="h-1.5 bg-[#0B63CE]" />
                      <div className="p-6 sm:p-8 space-y-5">
                        <div className="text-center space-y-2 border-b border-dashed border-slate-300 pb-5">
                          <SchoolCrest className="w-16 h-14 mx-auto" />
                          <h2 className="font-display text-xl font-extrabold text-[#0B63CE]">
                            HANNA ISLAMIC PRIMARY SCHOOL
                          </h2>
                          <p className="text-xs text-slate-600">
                            MUHULA ROAD, NAMPOLOGOMA, BUTALEJA DISTRICT &middot; TEL: +256706280591 &middot; MOTTO: WITH KURAN WE LIVE
                          </p>
                          <div className="inline-block rounded-md border border-emerald-200 bg-emerald-50 px-4 py-1 text-xs font-bold text-[#135332]">
                            {isDeferred
                              ? `OFFICIAL 2027 ADMISSION CONFIRMATION (${admResult.student.section_type || 'Day'} Section)`
                              : `OFFICIAL 2027 ADMISSION & PAYMENT RECEIPT (${admResult.student.section_type || 'Day'} Section)`}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex justify-between gap-2">
                            <span className="font-semibold text-slate-700">
                              {isDeferred ? 'Registration Ref:' : 'Receipt No:'}
                            </span>
                            <span className="font-mono font-bold text-slate-900">{primaryReceipt.receipt_number}</span>
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex justify-between gap-2">
                            <span className="font-semibold text-slate-700">Admission Date:</span>
                            <span className="font-mono text-slate-900">{primaryReceipt.payment_date}</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                            <span className="font-semibold text-slate-700">Student ID: </span>
                            <span className="font-mono font-bold text-[#135332]">{admResult.student.admission_number}</span>
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                            <span className="font-semibold text-slate-700">Class: </span>
                            <span className="font-semibold text-slate-900 uppercase">{admResult.student.class_label}</span>
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                            <span className="font-semibold text-slate-700">Term: </span>
                            <span className="font-semibold text-slate-900">{termLabel} ({yearLabel})</span>
                          </div>
                        </div>

                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div>
                            <span className="font-semibold text-slate-700">Registered Pupil: </span>
                            <span className="font-bold text-slate-950 uppercase">{admResult.student.full_name}</span>
                          </div>
                          <div>
                            <span className="font-semibold text-slate-700">Guardian: </span>
                            <span className="text-slate-900">{admResult.student.guardian_name} ({admResult.student.guardian_phone})</span>
                          </div>
                        </div>

                        <div
                          className={`rounded-xl border py-4 px-5 text-center ${
                            isDeferred ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'
                          }`}
                        >
                          <p
                            className={`text-xs font-semibold uppercase tracking-wide ${
                              isDeferred ? 'text-amber-800' : 'text-emerald-800'
                            }`}
                          >
                            {isDeferred
                              ? 'Pending Payment — Deferred to Bursary Office'
                              : 'Registration & Tuition Amount Paid'}
                          </p>
                          <p
                            className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${
                              isDeferred ? 'text-amber-900' : 'text-[#135332]'
                            }`}
                          >
                            {formatUgx(admResult.totals.totalPaid)}
                          </p>
                        </div>

                        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-slate-800">
                          <strong>Amount in Words:</strong> {numberToUgxWords(admResult.totals.totalPaid)}
                        </div>

                        {multiPayments.length > 1 && (
                          <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 space-y-2 text-xs">
                            <p className="font-bold text-[#0B63CE] uppercase">Bursary Account Allocation</p>
                            <div className="divide-y divide-blue-100">
                              {multiPayments.map((mp) => (
                                <div key={mp.id} className="py-1.5 flex items-center justify-between gap-3">
                                  <span className="text-slate-700">
                                    <strong>{mp.account_name || mp.payment_category}</strong>{' '}
                                    <span className="font-mono text-slate-500">({mp.receipt_number})</span>
                                  </span>
                                  <span className="font-mono font-bold text-[#135332] tabular-nums">
                                    {formatUgx(mp.amount_paid)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex justify-between">
                            <span className="font-semibold text-slate-700">Class Termly Assessment:</span>
                            <span className="font-mono font-semibold text-slate-900">{formatUgx(admResult.totals.termlyFee)}</span>
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex justify-between">
                            <span className="font-semibold text-slate-700">Total Credited:</span>
                            <span className="font-mono font-semibold text-emerald-700">{formatUgx(admResult.totals.totalPaid)}</span>
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex justify-between">
                            <span className="font-semibold text-slate-700">Remaining Balance:</span>
                            <span className="font-mono font-semibold text-amber-700">
                              {admResult.totals.balance === 0 ? 'Cleared (UGX 0)' : formatUgx(admResult.totals.balance)}
                            </span>
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex justify-between">
                            <span className="font-semibold text-slate-700">Payment Method:</span>
                            <span className="font-semibold text-slate-900">
                              {isDeferred ? 'Pay at Bursary Office' : primaryReceipt.payment_method}
                            </span>
                          </div>
                        </div>

                        <div className="pt-4 flex flex-col sm:flex-row justify-between gap-4 text-xs text-slate-600">
                          <p>
                            Status:{' '}
                            <strong className={isDeferred ? 'text-amber-700' : 'text-[#135332]'}>
                              {isDeferred
                                ? 'Registered Active — Payment Deferred to Bursary Office'
                                : 'Active in Student Registry & Bursary Panel'}
                            </strong>
                          </p>
                          <p>Bursar Stamp / Verification: ______________________</p>
                        </div>
                      </div>
                      <div className="h-1.5 bg-[#16803C]" />
                    </div>

                    <div className="no-print flex justify-center">
                      <button
                        type="button"
                        onClick={resetAdmissionForm}
                        className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-5 py-2.5 text-sm font-semibold text-slate-700 cursor-pointer"
                      >
                        Register Another Pupil
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : (
              /* Online Pupil Admission & Payment Form */
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-8">
                  <form
                    onSubmit={handleAdmissionSubmit}
                    className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6"
                  >
                    <div className="border-b border-slate-200 pb-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#135332]">
                        Online Pupil Admission &amp; Fee Payment
                      </p>
                      <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-950 tracking-tight">
                        Register Your Child &amp; Pay Tuition Online
                      </h1>
                      <p className="mt-1 text-sm text-slate-600">
                        Once payment is submitted, the pupil is registered automatically, the Bursary panel is updated, and an official confirmation receipt is issued immediately.
                      </p>
                    </div>

                    {admError && (
                      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                        {admError}
                      </div>
                    )}

                    {/* Section 1: Pupil Information */}
                    <div className="space-y-4">
                      <h2 className="font-display text-sm font-bold uppercase tracking-wide text-slate-900">
                        01. Pupil Details
                      </h2>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="sm:col-span-2">
                          <label htmlFor="adm-fullname" className="block text-xs font-semibold text-slate-700 mb-1">
                            Pupil Full Name *
                          </label>
                          <input
                            id="adm-fullname"
                            type="text"
                            required
                            value={admFullName}
                            onChange={(e) => setAdmFullName(e.target.value)}
                            placeholder="e.g. Nakimera Aisha"
                            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#135332] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label htmlFor="adm-gender" className="block text-xs font-semibold text-slate-700 mb-1">
                            Gender *
                          </label>
                          <select
                            id="adm-gender"
                            value={admGender}
                            onChange={(e) => setAdmGender(e.target.value as 'Male' | 'Female')}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#135332] focus:outline-none"
                          >
                            <option value="Male">Male</option>
                            <option value="Female">Female</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="adm-dob" className="block text-xs font-semibold text-slate-700 mb-1">
                            Date of Birth *
                          </label>
                          <input
                            id="adm-dob"
                            type="date"
                            required
                            value={admDob}
                            onChange={(e) => setAdmDob(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#135332] focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label htmlFor="adm-lin" className="block text-xs font-semibold text-slate-700 mb-1">
                            Student Identification Number (LIN &mdash; Optional)
                          </label>
                          <input
                            id="adm-lin"
                            type="text"
                            value={admLin}
                            onChange={(e) => setAdmLin(e.target.value)}
                            placeholder="Enter pupil's UNEB / EMIS LIN if already issued"
                            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase focus:border-[#135332] focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Boarding or Day Section (2027 Fees) *
                          </label>
                          <div className="grid grid-cols-2 gap-3">
                            {(['Day', 'Boarding'] as const).map((sec) => (
                              <button
                                key={sec}
                                type="button"
                                onClick={() => handleSectionChange(sec)}
                                className={`rounded-xl border px-4 py-2.5 text-left transition-colors cursor-pointer ${
                                  admSection === sec
                                    ? 'border-[#135332] bg-emerald-50 text-[#135332]'
                                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <p className="text-xs font-bold">{sec} Section</p>
                                <p className="text-[11px] opacity-80">
                                  {sec === 'Day'
                                    ? 'Nursery 100k · P.1-3 120k · P.4-6 150k · P.7 180k'
                                    : 'Nursery–P.6 & Tahfiz 400k · P.7 450k'}
                                </p>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <label htmlFor="adm-class" className="block text-xs font-semibold text-slate-700 mb-1">
                            Class Applying For ({admSection} Section Tuition in UGX) *
                          </label>
                          <select
                            id="adm-class"
                            required
                            value={admClassId}
                            onChange={(e) => handleClassChange(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium focus:border-[#135332] focus:outline-none"
                          >
                            <option value="" disabled>
                              Select class...
                            </option>
                            {(schoolInfo?.classes ?? []).map((cls) => (
                              <option key={cls.id} value={cls.id}>
                                {cls.full_label} — {admSection} Tuition:{' '}
                                {formatUgx(admSection === 'Boarding' ? cls.boarding_tuition_fee : cls.termly_tuition_fee)}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2.5">
                          <p className="text-xs font-bold text-[#135332]">
                            2027 Fee Components (No Exam, Test, Requirement, or Development Fees)
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={admIncludeAdmission}
                                onChange={(e) => toggleAddon('admission', e.target.checked)}
                                className="h-4 w-4 accent-[#135332]"
                              />
                              <span>Admission (+{formatUgx(FEES_2027.ADMISSION_FEE)})</span>
                            </label>
                            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={admIncludeUniform}
                                onChange={(e) => toggleAddon('uniform', e.target.checked)}
                                className="h-4 w-4 accent-[#135332]"
                              />
                              <span>Uniform (+{formatUgx(FEES_2027.UNIFORM_FEE)})</span>
                            </label>
                            {admSection === 'Day' && (
                              <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={admIncludeLunch}
                                  onChange={(e) => toggleAddon('lunch', e.target.checked)}
                                  className="h-4 w-4 accent-[#135332]"
                                />
                                <span>Day Lunch (+{formatUgx(FEES_2027.LUNCH_FEE)})</span>
                              </label>
                            )}
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Pupil Passport Photo (Optional, JPEG/PNG/WebP under 3 MB)
                          </label>
                          <div className="flex flex-wrap items-center gap-4">
                            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
                              <Upload className="w-4 h-4 text-[#135332]" />
                              <span>{uploadingPhoto ? 'Uploading...' : 'Choose Passport Photo'}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
                              />
                            </label>
                            {admPhotoPreview && (
                              <div className="flex items-center gap-2">
                                <img
                                  src={admPhotoPreview}
                                  alt="Selected pupil passport"
                                  className="w-11 h-11 rounded-lg object-cover border border-slate-200"
                                />
                                <span className="text-xs font-medium text-emerald-700">Photo attached</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Section 2: Parent / Guardian */}
                    <div className="space-y-4 pt-2 border-t border-slate-200">
                      <h2 className="font-display text-sm font-bold uppercase tracking-wide text-slate-900">
                        02. Parent / Guardian Information
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="adm-guardian" className="block text-xs font-semibold text-slate-700 mb-1">
                            Guardian Full Name *
                          </label>
                          <input
                            id="adm-guardian"
                            type="text"
                            required
                            value={admGuardianName}
                            onChange={(e) => setAdmGuardianName(e.target.value)}
                            placeholder="e.g. Mr. Kirunda Ibrahim"
                            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#135332] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label htmlFor="adm-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                            Guardian Phone Number *
                          </label>
                          <input
                            id="adm-phone"
                            type="tel"
                            required
                            value={admGuardianPhone}
                            onChange={(e) => setAdmGuardianPhone(e.target.value)}
                            placeholder="+256 772 XXX XXX"
                            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#135332] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Section 3: Admission Payment */}
                    <div className="space-y-4 pt-2 border-t border-slate-200">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-slate-900">
                          03. Tuition &amp; Admission Payment (UGX)
                        </h2>
                        {selectedClass && (
                          <span className="font-mono text-xs font-semibold text-[#135332]">
                            Class Fee: {formatUgx(selectedClassFee)}
                          </span>
                        )}
                      </div>

                      {selectedClass && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setAdmAmountPaid(String(selectedClassFee))}
                            className="rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
                          >
                            Pay Full 2027 Total ({formatUgx(selectedClassFee)})
                          </button>
                          <button
                            type="button"
                            onClick={() => setAdmAmountPaid(String(Math.round(selectedClassFee / 2)))}
                            className="rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
                          >
                            Pay Half Installment
                          </button>
                          <button
                            type="button"
                            onClick={() => setAdmAmountPaid(String(FEES_2027.ADMISSION_FEE))}
                            className="rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
                          >
                            Admission Fee Only ({formatUgx(FEES_2027.ADMISSION_FEE)})
                          </button>
                          <button
                            type="button"
                            onClick={() => setAdmAmountPaid('0')}
                            className="rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 cursor-pointer"
                          >
                            Defer / Pay Later (UGX 0)
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label htmlFor="adm-amount" className="block text-xs font-semibold text-slate-700 mb-1">
                            Amount Paying Now (UGX · 0 or Any Amount) *
                          </label>
                          <input
                            id="adm-amount"
                            type="number"
                            required
                            min={0}
                            step={1000}
                            value={admAmountPaid}
                            onChange={(e) => setAdmAmountPaid(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono font-semibold focus:border-[#135332] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label htmlFor="adm-method" className="block text-xs font-semibold text-slate-700 mb-1">
                            Payment Method *
                          </label>
                          <select
                            id="adm-method"
                            value={admMethod}
                            onChange={(e) => setAdmMethod(e.target.value as 'Mobile Money' | 'Bank Deposit' | 'Cash')}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#135332] focus:outline-none"
                          >
                            <option value="Mobile Money">Mobile Money (MTN / Airtel)</option>
                            <option value="Bank Deposit">Bank Deposit</option>
                            <option value="Cash">Cash Office Voucher</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor="adm-ref" className="block text-xs font-semibold text-slate-700 mb-1">
                            Transaction / Slip Ref
                          </label>
                          <input
                            id="adm-ref"
                            type="text"
                            value={admReference}
                            onChange={(e) => setAdmReference(e.target.value)}
                            placeholder="e.g. MOMO-992841"
                            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono focus:border-[#135332] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={admSubmitting || uploadingPhoto || !admClassId}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#16803C] hover:bg-[#135332] px-6 py-3.5 text-sm font-bold text-white disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>
                        {admSubmitting
                          ? 'Confirming Admission & Updating Bursary...'
                          : `Complete Admission & Pay ${formatUgx(parsedAmount)}`}
                      </span>
                    </button>
                  </form>
                </div>

                {/* Live Fee & Bursary Summary Panel */}
                <aside className="lg:col-span-4 rounded-2xl border border-emerald-200 bg-white p-6 space-y-5 sticky top-24 shadow-xs">
                  <div className="flex items-center gap-3 pb-4 border-b border-slate-200">
                    <SchoolCrest className="w-11 h-10 shrink-0" />
                    <div>
                      <p className="font-display font-bold text-sm text-slate-950">2027 Admission Summary</p>
                      <p className="text-xs text-slate-600">{schoolInfo?.school.active_term || 'Term 1 2027'}</p>
                    </div>
                  </div>

                  <div className="space-y-2.5 text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Class &amp; Section</span>
                      <span className="font-semibold text-slate-950">
                        {selectedClass?.full_label || '—'} ({admSection})
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Base Tuition</span>
                      <span className="font-mono font-semibold text-slate-950 tabular-nums">
                        {formatUgx(selectedBaseTuition)}
                      </span>
                    </div>
                    {admIncludeAdmission && (
                      <div className="flex justify-between gap-2 text-xs">
                        <span className="text-slate-600">Admission Fee</span>
                        <span className="font-mono font-semibold text-slate-800 tabular-nums">
                          +{formatUgx(FEES_2027.ADMISSION_FEE)}
                        </span>
                      </div>
                    )}
                    {admIncludeUniform && (
                      <div className="flex justify-between gap-2 text-xs">
                        <span className="text-slate-600">Uniform Fee</span>
                        <span className="font-mono font-semibold text-slate-800 tabular-nums">
                          +{formatUgx(FEES_2027.UNIFORM_FEE)}
                        </span>
                      </div>
                    )}
                    {admSection === 'Day' && admIncludeLunch && (
                      <div className="flex justify-between gap-2 text-xs">
                        <span className="text-slate-600">Day Lunch Fee</span>
                        <span className="font-mono font-semibold text-slate-800 tabular-nums">
                          +{formatUgx(FEES_2027.LUNCH_FEE)}
                        </span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-slate-200 flex justify-between gap-2">
                      <span className="font-semibold text-slate-800">Total Fee Assessment</span>
                      <span className="font-mono font-bold text-[#0B63CE] tabular-nums">
                        {formatUgx(selectedClassFee)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600">Paying Now</span>
                      <span className="font-mono font-bold text-[#16803C] tabular-nums">
                        {formatUgx(parsedAmount)}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex justify-between gap-2">
                      <span className="font-semibold text-slate-800">Remaining Balance</span>
                      <span className="font-mono font-bold text-amber-700 tabular-nums">
                        {projectedBalance === 0 ? 'Cleared (UGX 0)' : formatUgx(projectedBalance)}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2 text-xs text-slate-700 leading-relaxed">
                    <p className="font-semibold text-[#135332]">2027 Zero Hidden Fees &amp; Bursary Sync</p>
                    <p>
                      No exam fees, test fees, requirements, or development fees. Submitting automatically registers the pupil&apos;s <span className="font-mono text-slate-900">HMS/</span> ID and updates the Bursary ledger.
                    </p>
                  </div>
                </aside>
              </div>
            )}
          </section>
          </div>
        )}
      </main>

      {/* Lightbox Modal for Gallery */}
      {lightboxAsset && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxAsset(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-2xl bg-white overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon className="w-4 h-4 text-[#135332] shrink-0" />
                <p className="font-display font-bold text-sm text-slate-950 truncate">{lightboxAsset.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxAsset(null)}
                aria-label="Close photo preview"
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-950 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-slate-900 max-h-[70vh] flex items-center justify-center overflow-hidden">
              <img
                src={lightboxAsset.src}
                alt={lightboxAsset.title}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
            <div className="px-5 py-3.5 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <p className="text-slate-700">{lightboxAsset.caption}</p>
              <span className="font-mono text-slate-500 shrink-0">{lightboxAsset.folderPath}</span>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Parent & School Live Chat Widget (Available on Every Page) */}
      <div className="no-print fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3">
        {chatDrawerOpen && (
          <div className="w-[calc(100vw-2rem)] sm:w-[410px] h-[520px] max-h-[80vh] rounded-2xl border border-slate-300 shadow-2xl overflow-hidden bg-white flex flex-col">
            <div className="bg-slate-900 text-white px-4 py-2 flex items-center justify-between text-xs shrink-0">
              <span className="font-semibold">Live Support · +256706280591</span>
              <button
                type="button"
                onClick={() => setChatDrawerOpen(false)}
                aria-label="Close Live Chat"
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <OnlineChatPanel mode="parent" compact />
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setChatDrawerOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#0B63CE] to-[#135332] hover:opacity-95 px-5 py-3 text-sm font-bold text-white shadow-xl border border-white/25 transition-transform hover:scale-[1.02] cursor-pointer"
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          <span>{chatDrawerOpen ? 'Hide Live Chat' : 'Parent & Staff Chat'}</span>
        </button>
      </div>

      {/* School Footer */}
      <footer className="no-print border-t border-emerald-900 bg-[#0B3B24] text-emerald-50 py-8 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3">
            <div className="bg-white rounded p-0.5 shrink-0">
              <SchoolCrest className="w-8 h-7" />
            </div>
            <div>
              <p className="font-display font-bold text-white">HANNA ISLAMIC PRIMARY SCHOOL</p>
              <p className="text-emerald-200">
                Muhula Road, Nampologoma, Butaleja District &middot; WhatsApp: +256706280591 &middot; TikTok: @hannaislamic2017
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 font-medium text-emerald-100">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className="hover:text-amber-300 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
            <button type="button" onClick={onOpenLogin} className="font-bold text-amber-300 hover:underline cursor-pointer">
              Staff Login
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
