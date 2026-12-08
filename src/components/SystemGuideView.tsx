import React from 'react';
import { BookOpenCheck, Download, FileText, Printer } from 'lucide-react';
import { downloadSystemManualPdf, SYSTEM_MANUAL_SECTIONS } from '../shared/systemManualPdf.ts';
import { SchoolCrest } from './SchoolCrest.tsx';

export const SystemGuideView: React.FC = () => {
  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header Banner */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="shrink-0">
            <SchoolCrest className="w-16 h-14" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <BookOpenCheck className="w-5 h-5 text-[#0B63CE]" />
              <h2 className="font-display font-extrabold text-xl text-slate-900">
                HANNA SMS — Complete System Guide &amp; User Manual
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Hanna Islamic Primary School (P.O Box 1, Butaleja, Uganda) &bull; Full step-by-step instructions for every module.
            </p>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Guide</span>
          </button>
          <button
            type="button"
            onClick={downloadSystemManualPdf}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0B63CE] hover:bg-[#0952AD] px-4 py-2 text-xs font-bold text-white shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Full PDF Manual</span>
          </button>
        </div>
      </div>

      {/* Direct Server PDF & Offline Bundle Cards (Sidebar Guide Only) */}
      <div className="no-print grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-emerald-900">
            <FileText className="w-4 h-4 text-[#16803C] shrink-0" />
            <span>
              Save an offline copy of the complete <strong>HANNA SMS System Guide (PDF)</strong> for teachers, bursars, and administrators.
            </span>
          </div>
          <a
            href="/api/app/download-manual"
            download="HANNA_SMS_Full_System_Manual.pdf"
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#16803C] hover:bg-[#126630] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Direct PDF Link</span>
          </a>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-blue-950">
            <Download className="w-4 h-4 text-[#0B63CE] shrink-0" />
            <span>
              Download the offline <strong>XAMPP PHP + MySQL Package (.zip)</strong> to host locally on a school server.
            </span>
          </div>
          <a
            href="/api/app/download-xampp"
            download="hanna-sms-xampp.zip"
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0B63CE] hover:bg-[#0952AD] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download (.zip)</span>
          </a>
        </div>
      </div>

      {/* Sections Grid */}
      <div className="space-y-4">
        {SYSTEM_MANUAL_SECTIONS.map((section) => (
          <section
            key={section.heading}
            className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3"
          >
            <h3 className="font-display font-bold text-base text-[#0B63CE] border-b border-slate-100 pb-2">
              {section.heading}
            </h3>
            {section.paragraphs.map((p, idx) => (
              <p key={idx} className="text-sm text-slate-700 leading-relaxed">
                {p}
              </p>
            ))}
            <ul className="space-y-2 pt-1">
              {section.steps.map((step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-800 bg-slate-50 rounded-lg px-3.5 py-2.5 border border-slate-200/80"
                >
                  <span className="mt-0.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#16803C] text-white text-[10px] font-bold shrink-0">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
};
