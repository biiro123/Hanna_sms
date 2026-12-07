import React from 'react';
import { SchoolCrest } from './SchoolCrest.tsx';

interface SchoolReportHeaderProps {
  title: string;
  subtitle?: string;
}

export const SchoolReportHeader: React.FC<SchoolReportHeaderProps> = ({ title, subtitle }) => {
  return (
    <div className="px-6 py-5 border-b border-slate-200 bg-white text-center">
      <div className="flex justify-center">
        <SchoolCrest className="w-16 h-14" />
      </div>
      <h3 className="mt-2 font-display text-lg sm:text-xl font-extrabold text-slate-900 tracking-wide uppercase">
        HANNA ISLAMIC PRIMARY SCHOOL
      </h3>
      <p className="text-xs font-medium text-slate-600 uppercase tracking-wide mt-0.5">
        P.O BOX 1, BUTALEJA UGANDA
      </p>
      <p className="mt-2 font-display text-base font-semibold text-slate-800">{title}</p>
      {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
    </div>
  );
};
