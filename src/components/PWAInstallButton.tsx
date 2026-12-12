import {
  CheckCircle2,
  CloudOff,
  Download,
  ExternalLink,
  Laptop,
  RefreshCw,
  Share,
  Smartphone,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';
import { triggerOfflineSync } from '../lib/api.ts';
import {
  getOfflineSnapshot,
  removeQueueItem,
  retryFailedQueueItems,
  SYNC_COMPLETED_EVENT_NAME,
  SYNC_EVENT_NAME,
  type OfflineSyncSnapshot,
} from '../lib/offlineSync.ts';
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
                  <p className="text-[11px] text-white/90">Hanna Islamic Primary School · Works Offline</p>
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
              {isInstallable ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5">
                  <p className="text-xs text-emerald-950 leading-relaxed font-medium">
                    Your browser is ready to install HANNA SMS directly on this {isAndroid ? 'phone' : 'computer'} with offline storage and automatic server sync.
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
  const [snap, setSnap] = useState<OfflineSyncSnapshot>({
    pendingCount: 0,
    failedCount: 0,
    syncing: false,
    lastSyncedAt: null,
    lastSyncMessage: null,
    items: [],
  });
  const [syncedBanner, setSyncedBanner] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const refreshSnap = async () => {
    const next = await getOfflineSnapshot();
    setSnap(next);
  };

  useEffect(() => {
    void refreshSnap();
    const onQueueChange = () => {
      void refreshSnap();
    };
    const onSynced = () => {
      void getOfflineSnapshot().then((next) => {
        setSnap(next);
        if (next.lastSyncMessage) {
          setSyncedBanner(next.lastSyncMessage);
          window.setTimeout(() => setSyncedBanner(null), 7000);
        }
      });
    };

    window.addEventListener(SYNC_EVENT_NAME, onQueueChange);
    window.addEventListener(SYNC_COMPLETED_EVENT_NAME, onSynced);
    return () => {
      window.removeEventListener(SYNC_EVENT_NAME, onQueueChange);
      window.removeEventListener(SYNC_COMPLETED_EVENT_NAME, onSynced);
    };
  }, []);

  const totalQueued = snap.pendingCount + snap.failedCount;
  const shouldShowBar = !isOnline || totalQueued > 0 || Boolean(syncedBanner);

  if (!shouldShowBar && !drawerOpen) return null;

  return (
    <>
      {shouldShowBar && (
        <div className="no-print fixed bottom-12 left-4 z-50 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-white shadow-lg transition-colors cursor-pointer ${
              !isOnline
                ? 'bg-amber-600 hover:bg-amber-700'
                : snap.failedCount > 0
                  ? 'bg-red-600 hover:bg-red-700'
                  : snap.pendingCount > 0
                    ? 'bg-[#0B63CE] hover:bg-[#0952AD]'
                    : 'bg-[#16803C] hover:bg-[#135332]'
            }`}
          >
            {!isOnline ? (
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
            ) : snap.syncing ? (
              <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
            ) : totalQueued > 0 ? (
              <CloudOff className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            )}

            <span>
              {!isOnline
                ? totalQueued > 0
                  ? `Offline Mode · ${totalQueued} saved locally`
                  : 'Offline Mode · Working from local storage'
                : snap.syncing
                  ? `Syncing ${snap.pendingCount} offline record(s)...`
                  : snap.failedCount > 0
                    ? `${snap.failedCount} offline change(s) need attention`
                    : snap.pendingCount > 0
                      ? `${snap.pendingCount} offline record(s) ready to sync`
                      : syncedBanner || 'Synced to server'}
            </span>
          </button>

          {isOnline && snap.pendingCount > 0 && !snap.syncing && (
            <button
              type="button"
              onClick={() => void triggerOfflineSync()}
              className="rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-white shadow-lg cursor-pointer"
            >
              Sync Now
            </button>
          )}
        </div>
      )}

      {drawerOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="offline-sync-title"
        >
          <div className="w-full max-w-lg max-h-[85dvh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-slate-900">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 id="offline-sync-title" className="font-display text-sm font-bold">
                  Offline Storage &amp; Server Sync Queue
                </h3>
                <p className="text-[11px] text-slate-300">
                  {isOnline
                    ? 'Connected to server · Pending records upload automatically'
                    : 'Offline · New entries are stored safely on this device'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close sync queue"
                className="p-1.5 rounded-lg text-white hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1">
              {snap.items.length === 0 ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 space-y-1">
                  <p className="font-bold">All records are synchronized with the school server.</p>
                  <p>
                    You can keep registering students, recording fees, marking attendance, or entering marks even if your internet drops — they will save locally and upload automatically once reconnected.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 overflow-hidden">
                  {snap.items.map((item) => (
                    <div key={item.id} className="p-3 bg-white flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-semibold text-slate-950">{item.label}</p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {item.method} {item.path} &middot; {new Date(item.createdAt).toLocaleTimeString()}
                        </p>
                        {item.lastError && (
                          <p className="text-[11px] font-medium text-red-700">{item.lastError}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[11px] font-semibold ${
                            item.status === 'failed'
                              ? 'text-red-700'
                              : item.status === 'syncing'
                                ? 'text-[#0B63CE]'
                                : 'text-amber-700'
                          }`}
                        >
                          {item.status === 'failed'
                            ? 'Failed'
                            : item.status === 'syncing'
                              ? 'Syncing'
                              : 'Queued'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void removeQueueItem(item.id)}
                          title="Discard queued item"
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                {snap.failedCount > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await retryFailedQueueItems();
                      if (isOnline) await triggerOfflineSync();
                    }}
                    className="rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 cursor-pointer"
                  >
                    Retry Failed
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {isOnline && totalQueued > 0 && (
                  <button
                    type="button"
                    disabled={snap.syncing}
                    onClick={async () => {
                      if (snap.failedCount > 0) {
                        await retryFailedQueueItems();
                      }
                      await triggerOfflineSync();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B63CE] hover:bg-[#0952AD] disabled:opacity-50 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${snap.syncing ? 'animate-spin' : ''}`} />
                    <span>{snap.syncing ? 'Syncing...' : 'Sync to Server Now'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
