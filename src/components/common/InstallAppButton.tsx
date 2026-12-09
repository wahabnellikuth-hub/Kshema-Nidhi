import { useState } from 'react';
import { Download, Smartphone, Share, MoreVertical } from 'lucide-react';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { Modal } from '../ui/Modal';

export function InstallAppButton({ compact = false }: { compact?: boolean }) {
  const { isInstalled, canNativeInstall, promptInstall } = usePwaInstall();
  const [helpOpen, setHelpOpen] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    const result = await promptInstall();
    if (result === 'manual') {
      setHelpOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          compact
            ? 'px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs active:scale-95 transition-all'
            : 'w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 transition-all'
        }
        title={
          canNativeInstall
            ? 'Install Kshemanidhi app on your home screen'
            : 'Add Kshemanidhi to your home screen'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>

      <Modal
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Install Kshemanidhi App"
        subtitle="Add to your phone or computer home screen"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3 text-xs sm:text-sm text-slate-700">
          <p className="text-slate-600">
            Chrome did not show an automatic prompt right now (for example, on iPhone Safari or if
            already dismissed). Follow these 2 steps to add it to your Home Screen:
          </p>

          <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 space-y-1.5">
            <div className="font-bold text-blue-900 flex items-center gap-1.5">
              <Smartphone className="w-4 h-4" />
              Android / Desktop Chrome
            </div>
            <p className="text-xs text-blue-900/90 flex items-center gap-1 flex-wrap">
              Tap the <MoreVertical className="w-3.5 h-3.5 inline" /> menu at the top-right →
              select <strong>Add to Home screen</strong> or <strong>Install app</strong>.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Share className="w-4 h-4" />
              iPhone / iPad (Safari)
            </div>
            <p className="text-xs text-slate-700">
              Tap the <strong>Share</strong> button at the bottom of Safari → scroll down and tap{' '}
              <strong>Add to Home Screen</strong>.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            className="w-full py-2.5 rounded-xl bg-slate-900 text-white font-semibold text-xs sm:text-sm"
          >
            Got it
          </button>
        </div>
      </Modal>
    </>
  );
}
