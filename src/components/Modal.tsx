import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidthClass?: string;
  printable?: boolean;
  bodyClassName?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  title,
  subtitle,
  onClose,
  maxWidthClass = 'max-w-xl',
  printable = false,
  bodyClassName = 'p-4 sm:p-5 flex-1 min-h-0 overflow-y-auto overscroll-contain',
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`${
        printable
          ? 'fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4 bg-slate-900/50 print:static print:inset-auto print:block print:p-0 print:bg-white'
          : 'no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4 bg-slate-900/45'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="no-print fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        className={`relative z-10 w-full ${maxWidthClass} max-h-[88dvh] sm:max-h-[88dvh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden ${
          printable ? 'print:max-h-none print:border-0 print:shadow-none print:max-w-none print:rounded-none print:my-0' : ''
        }`}
      >
        <div className="no-print shrink-0 flex items-start justify-between gap-4 px-4 sm:px-5 py-3 border-b border-slate-200 bg-white">
          <div className="min-w-0">
            <h2 id="modal-title" className="font-display text-base font-bold text-slate-900 truncate">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 -mr-1 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div
          className={`${bodyClassName} ${
            printable ? 'print:max-h-none print:overflow-visible print:p-0 print:bg-white' : ''
          }`}
        >
          {children}
        </div>
        {footer && (
          <div className="no-print shrink-0 border-t border-slate-200 bg-white px-4 sm:px-5 py-3 flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
