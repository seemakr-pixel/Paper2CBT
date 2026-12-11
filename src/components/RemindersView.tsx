import React from 'react';
import { Bell, BellRing, Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { DailyReminderSettings } from '../types';

interface RemindersViewProps {
  settings: DailyReminderSettings;
  permission: NotificationPermission;
  onUpdateSettings: (next: Partial<DailyReminderSettings>) => Promise<NotificationPermission>;
  onSendTestNotification: () => Promise<void>;
}

export const RemindersView: React.FC<RemindersViewProps> = ({
  settings,
  permission,
  onUpdateSettings,
  onSendTestNotification,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          Daily Reminders & App Install
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Stay consistent with daily mock-test notifications and install Paper2CBT on your phone for offline practice.
        </p>
      </div>

      {/* Daily Study Notification Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Daily Practice Reminder
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Notification status: <strong className="capitalize">{permission}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onUpdateSettings({ enabled: !settings.enabled })}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              settings.enabled
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            {settings.enabled ? 'Enabled' : 'Turn On'}
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="space-y-1.5">
            <label
              htmlFor="reminder-time"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Daily Reminder Time
            </label>
            <input
              id="reminder-time"
              type="time"
              value={settings.timeHHMM}
              onChange={(e) => onUpdateSettings({ timeHHMM: e.target.value })}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="button"
            onClick={onSendTestNotification}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-500 cursor-pointer"
          >
            <BellRing className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Send Test Notification
          </button>
        </div>
      </div>

      {/* Install & Share with Friends Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Install on Phone & Offline Mode
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Install Paper2CBT directly to your Android or iPhone home screen and share the link with friends.
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Paper2CBT works as an installable Progressive Web App (PWA). Once installed, it opens full-screen like a native mobile app and caches your PDFs, question slides, and test history offline without needing internet.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          {isInstalled ? (
            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
              App is already installed on this device.
            </span>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={install}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Install Paper2CBT App
            </button>
          ) : isIOS ? (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              On iPhone/iPad: Open in Safari → tap <strong>Share</strong> → tap{' '}
              <strong>Add to Home Screen</strong>.
            </p>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              In Chrome on Android or Desktop: open the browser menu (⋮) and choose{' '}
              <strong>Install app</strong> / <strong>Add to Home screen</strong>.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
