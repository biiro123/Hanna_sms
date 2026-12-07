import React, { useState } from 'react';
import { Download, ExternalLink, Laptop, Share, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';
import { SchoolCrest } from './SchoolCrest.tsx';

interface PWAInstallButtonProps {
  variant?: 'header' | 'login';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, inIframe, install } = usePWAInstall();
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
          title="Install or Download HANNA SMS"
          className="inline-flex items-center gap-1.5 rounded-md bg-white/15 hover:bg-white/25 border border-white/30 px-3 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{isInstallable ? 'Install App' : 'Install / Download'}</span>
          <span className="sm:hidden">Install</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handlePrimaryClick()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-[#135332]/25 bg-emerald-50/70 hover:bg-emerald-100/80 px-4 py-2 text-xs font-semibold text-[#135332] transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>{isInstallable ? 'Install HANNA SMS App' : 'Install or Download App'}</span>
        </button>
      )}

      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-app-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden text-slate-900">
            <div className="px-5 py-4 bg-[#16B98C] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="bg-white rounded p-0.5 shrink-0">
                  <SchoolCrest className="w-8 h-7" />
                </div>
                <div>
                  <h3 id="install-app-title" className="font-display text-sm font-bold">
                    Install or Download HANNA SMS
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

            <div className="p-5 space-y-4">
              {/* Option 1: Install as Desktop / Mobile App (PWA) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  {isIOS ? (
                    <Smartphone className="w-4 h-4 text-[#16803C] shrink-0" />
                  ) : (
                    <Laptop className="w-4 h-4 text-[#16803C] shrink-0" />
                  )}
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Install App on Device (Desktop / Phone)
                  </h4>
                </div>

                {isInstallable ? (
                  <>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Install HANNA SMS directly as a standalone app on your desktop or Android home screen with offline shell caching.
                    </p>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await install();
                        if (ok) setModalOpen(false);
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#16803C] hover:bg-emerald-800 px-4 py-2.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Install App Now</span>
                    </button>
                  </>
                ) : isIOS ? (
                  <div className="text-xs text-slate-600 space-y-1.5 leading-relaxed">
                    <p>To install on iPhone or iPad using Safari:</p>
                    <p className="flex items-center gap-1.5 font-medium text-slate-800">
                      <Share className="w-3.5 h-3.5 text-[#0B63CE]" />
                      1. Tap the <strong>Share</strong> button in Safari.
                    </p>
                    <p className="font-medium text-slate-800">
                      2. Scroll down and tap <strong>Add to Home Screen</strong>.
                    </p>
                  </div>
                ) : (
                  <div className="text-xs text-slate-600 space-y-2.5 leading-relaxed">
                    {inIframe ? (
                      <>
                        <p>
                          You are viewing HANNA SMS inside a preview frame. Open the app in its own browser tab to trigger one-click browser installation:
                        </p>
                        <a
                          href={typeof window !== 'undefined' ? window.location.href : '/'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#16803C] hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open App in New Tab to Install</span>
                        </a>
                      </>
                    ) : (
                      <p>
                        Click the <strong>Install HANNA SMS</strong> icon in the right side of your Chrome or Edge address bar (or open Browser Menu → <strong>Install HANNA SMS</strong>).
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Option 2: Download XAMPP PHP Localhost Bundle */}
              <div className="rounded-xl border border-slate-200 bg-blue-50/50 p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-[#0B63CE] shrink-0" />
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Download Local XAMPP PHP Package (.zip)
                  </h4>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Download the PHP + MySQL starter package (<code className="font-mono text-[11px] bg-white px-1 py-0.5 rounded border border-slate-200">hanna_sms</code>) to run offline on localhost with XAMPP.
                </p>
                <a
                  href="/api/app/download-xampp"
                  download="hanna-sms-xampp.zip"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B63CE] hover:bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Download XAMPP Bundle (.zip)</span>
                </a>
              </div>

              {/* Option 3: Download Full System User Guide PDF */}
              <div className="rounded-xl border border-slate-200 bg-emerald-50/50 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="font-display text-xs font-bold text-slate-900">
                    Full System User Guide (PDF)
                  </h4>
                  <p className="text-[11px] text-slate-600">
                    Step-by-step instructions for every module.
                  </p>
                </div>
                <a
                  href="/api/app/download-manual"
                  download="HANNA_SMS_Full_System_Manual.pdf"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#16803C] hover:bg-emerald-800 px-3 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF Guide</span>
                </a>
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
