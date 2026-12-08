import React, { useState } from 'react';
import { Download, ExternalLink, Laptop, Share, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';
import { SchoolCrest } from './SchoolCrest.tsx';

interface PWAInstallButtonProps {
  variant?: 'header' | 'login';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, inIframe, install } = usePWAInstall();
  const [modalOpen, setModalOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handlePrimaryClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setModalOpen(true);
  };

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={() => void handlePrimaryClick()}
          title="Install HANNA SMS App"
          className="inline-flex items-center gap-1.5 rounded-md bg-white/15 hover:bg-white/25 border border-white/30 px-3 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{isInstallable ? 'Install App' : 'Install App'}</span>
          <span className="sm:hidden">Install</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handlePrimaryClick()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-[#135332]/25 bg-emerald-50/70 hover:bg-emerald-100/80 px-4 py-2 text-xs font-semibold text-[#135332] transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>{isInstallable ? 'Install HANNA SMS App' : 'Install App (Computer / Phone)'}</span>
        </button>
      )}

      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-app-title"
        >
          <div className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden text-slate-900">
            <div className="px-5 py-4 bg-[#16B98C] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="bg-white rounded p-0.5 shrink-0">
                  <SchoolCrest className="w-8 h-7" />
                </div>
                <div>
                  <h3 id="install-app-title" className="font-display text-sm font-bold">
                    Install HANNA SMS App
                  </h3>
                  <p className="text-[11px] text-white/90">Hanna Islamic Primary School · Butaleja</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close install dialog"
                className="p-1.5 rounded-lg text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1">
              {/* Direct One-Click Install or New Tab Trigger */}
              {isInstallable ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5">
                  <p className="text-xs text-emerald-950 leading-relaxed font-medium">
                    Your browser is ready to install HANNA SMS directly on this {isAndroid ? 'phone' : 'computer'}.
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await install();
                      if (ok) setModalOpen(false);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#16803C] hover:bg-emerald-800 px-4 py-2.5 text-xs font-bold text-white cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Install HANNA SMS Now</span>
                  </button>
                </div>
              ) : inIframe ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2.5">
                  <p className="text-xs font-bold text-amber-950">
                    Open Standalone Browser Tab First
                  </p>
                  <p className="text-xs text-amber-900 leading-relaxed">
                    Browsers do not allow installing apps from inside an embedded preview frame. Open HANNA SMS in its own tab, then tap <strong>Install App</strong> or use your browser menu.
                  </p>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#16803C] hover:bg-emerald-800 px-4 py-2.5 text-xs font-bold text-white"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open App in New Tab to Install</span>
                  </a>
                </div>
              ) : null}

              {/* Computer Instructions */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-1.5">
                <div className="flex items-center gap-2">
                  <Laptop className="w-4 h-4 text-[#0B63CE] shrink-0" />
                  <h4 className="font-display text-xs font-bold text-slate-900 uppercase tracking-wide">
                    Computer (Windows / Mac · Chrome or Edge)
                  </h4>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  1. Click the <strong>Install icon</strong> in the right end of the address bar, or open the top-right browser menu (<strong>⋮</strong>) &rarr; <strong>Cast, save, and share</strong> &rarr; <strong>Install HANNA SMS</strong>.
                </p>
              </div>

              {/* Phone Instructions */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-1.5">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#16803C] shrink-0" />
                  <h4 className="font-display text-xs font-bold text-slate-900 uppercase tracking-wide">
                    Phone ({isIOS ? 'iPhone / iPad Safari' : 'Android Chrome & iPhone'})
                  </h4>
                </div>
                {isIOS ? (
                  <p className="text-xs text-slate-600 leading-relaxed flex flex-col gap-1">
                    <span className="inline-flex items-center gap-1">
                      1. Tap the <Share className="w-3.5 h-3.5 text-[#0B63CE] inline" /> <strong>Share</strong> button in Safari toolbar.
                    </span>
                    <span>2. Scroll down and tap <strong>Add to Home Screen</strong>.</span>
                  </p>
                ) : (
                  <div className="text-xs text-slate-600 space-y-1 leading-relaxed">
                    <p>
                      <strong>Android (Chrome):</strong> Tap the <strong>⋮</strong> menu (top-right) &rarr; <strong>Add to home screen</strong> &rarr; <strong>Install</strong>.
                    </p>
                    <p>
                      <strong>iPhone (Safari):</strong> Tap <strong>Share</strong> &rarr; <strong>Add to Home Screen</strong>.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-12 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      <span>Offline Mode — Cached interface active</span>
    </div>
  );
};
