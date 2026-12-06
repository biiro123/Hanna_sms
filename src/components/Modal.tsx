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
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  title,
  subtitle,
  onClose,
  maxWidthClass = 'max-w-xl',
  printable = false,
  bodyClassName = 'p-5 max-h-[80vh] overflow-y-auto',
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
          ? 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 overflow-y-auto print:static print:inset-auto print:block print:p-0 print:bg-white'
          : 'no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="no-print fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        className={`relative z-10 w-full ${maxWidthClass} rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden my-auto ${
          printable ? 'print:border-0 print:shadow-none print:max-w-none print:rounded-none print:my-0' : ''
        }`}
      >
        <div className="no-print flex items-start justify-between gap-4 px-5 py-3.5 border-b border-slate-200 bg-white">
          <div>
            <h2 id="modal-title" className="font-display text-base font-bold text-slate-900">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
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
      </div>
    </div>
  );
};
