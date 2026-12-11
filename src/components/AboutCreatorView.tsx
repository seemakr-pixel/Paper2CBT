import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Heart, Mail, Sparkles } from 'lucide-react';
import { RemindersView } from './RemindersView';
import type { DailyReminderSettings } from '../types';

interface AboutCreatorViewProps {
  reminderSettings: DailyReminderSettings;
  notificationPermission: NotificationPermission;
  onUpdateReminderSettings: (next: Partial<DailyReminderSettings>) => Promise<NotificationPermission>;
  onSendTestNotification: () => Promise<void>;
}

const CREATOR_PHOTO_SRC = '/assets/aistudio/Screenshot_20261212_000804_Gallery_acf10c26.jpg';
const HELPLINE_EMAIL = 'paper2cbthelpline@gmail.com';

export const AboutCreatorView: React.FC<AboutCreatorViewProps> = ({
  reminderSettings,
  notificationPermission,
  onUpdateReminderSettings,
  onSendTestNotification,
}) => {
  const [photoFailed, setPhotoFailed] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(HELPLINE_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2200);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Know Your App Creator — Hero Card */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        <div className="bg-gradient-to-br from-blue-50 via-indigo-50/70 to-amber-50/60 dark:from-slate-800/80 dark:via-slate-900 dark:to-slate-900 p-6 sm:p-8 border-b border-slate-200/70 dark:border-slate-800">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-left">
            {/* Circular Framed Photo */}
            <div className="relative shrink-0">
              <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-full p-1 bg-gradient-to-tr from-blue-600 via-indigo-500 to-amber-500 shadow-md">
                {!photoFailed ? (
                  <img
                    src={CREATOR_PHOTO_SRC}
                    alt="Shivang Swaraj — Creator of Paper2CBT"
                    referrerPolicy="no-referrer"
                    onError={() => setPhotoFailed(true)}
                    className="w-full h-full rounded-full object-cover object-top border-4 border-white dark:border-slate-900"
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-slate-900 text-white flex flex-col items-center justify-center border-4 border-white dark:border-slate-900">
                    <span className="text-2xl font-extrabold font-display">SS</span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-3 flex-1">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center justify-center sm:justify-start gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Know Your App Creator
              </p>

              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                  Shivang Swaraj
                </h1>
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                  Just your age, late-night coffee survivor, and an aspirant like you.
                </p>
              </div>

              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-xl">
                Built Paper2CBT because scrolling boring 50-page question PDFs and guessing which
                questions took 4 minutes was killing prep energy. No bloated subscriptions, no distractions
                — just upload any PDF, lock in for 3 hours like the real exam, check every second spent,
                and flex your consistency.
              </p>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
                <a
                  href="https://instagram.com/shivangswaraj"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 via-pink-600 to-amber-500 text-white text-xs sm:text-sm font-bold hover:opacity-95 transition-opacity"
                >
                  <Heart className="w-4 h-4 fill-white" />
                  Follow @shivangswaraj on Insta
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <a
                  href={`mailto:${HELPLINE_EMAIL}`}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-500"
                >
                  <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  {HELPLINE_EMAIL}
                </a>

                <button
                  type="button"
                  onClick={handleCopyEmail}
                  title="Copy helpline email"
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  {copiedEmail ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Relatable Note Strip */}
        <div className="px-6 sm:px-8 py-4 bg-slate-50/70 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
          <span>
            Got a bug, feature idea, or just wanna say hi? Drop a DM on Insta{' '}
            <strong className="text-slate-900 dark:text-white">@shivangswaraj</strong> or email{' '}
            <strong className="text-slate-900 dark:text-white">{HELPLINE_EMAIL}</strong>.
          </span>
          <span className="font-semibold text-blue-600 dark:text-blue-400">
            Keep locking in — your seat is waiting.
          </span>
        </div>
      </section>

      {/* Daily Study Reminders & Offline App Install */}
      <RemindersView
        settings={reminderSettings}
        permission={notificationPermission}
        onUpdateSettings={onUpdateReminderSettings}
        onSendTestNotification={onSendTestNotification}
      />
    </div>
  );
};
