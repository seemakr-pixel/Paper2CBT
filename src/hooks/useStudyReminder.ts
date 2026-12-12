import { useCallback, useEffect, useState } from 'react';
import { getReminderSettings, saveReminderSettings } from '../lib/localStore';
import { formatLocalDateKey } from '../lib/xpStore';
import type { DailyReminderSettings } from '../types';

const GENZ_STUDY_NUDGES = [
  {
    title: 'Paper2CBT Reality Check',
    body: 'Reels scroll karne se rank nahi aati bhai — 1 quick 25m sprint ya mock maar aur streak bacha le!',
  },
  {
    title: 'Lock In Alert',
    body: 'Chai/coffee ready? Ek chhota practice test solve kar aur aaj ka Aura +100 claim kar!',
  },
  {
    title: 'No-Zero-Day Nudge',
    body: 'Bas 1 planner task ya 15 PYQs — aaj ka day count karwa le before midnight!',
  },
  {
    title: 'Topper Energy Check',
    body: 'Jab baaki log phone pe timepass kar rahe hain, tu ek mock solve karke 200 rank upar jump kar sakta hai!',
  },
];

function pickNudge(streakDays: number, streakAtRisk: boolean) {
  if (streakAtRisk && streakDays >= 2) {
    return {
      title: `Streak on Oxygen (${streakDays}d)!`,
      body: `Teri ${streakDays}-day streak danger zone me hai — ek quick sprint ya planner task tick karke lock in ho ja!`,
    };
  }
  const idx = new Date().getDate() % GENZ_STUDY_NUDGES.length;
  return GENZ_STUDY_NUDGES[idx];
}

export function useStudyReminder(streakDays = 0, streakAtRisk = false) {
  const [settings, setSettings] = useState<DailyReminderSettings>(() => getReminderSettings());
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [dueBanner, setDueBanner] = useState<string | null>(null);

  const showReminderNotification = useCallback(async (title: string, body: string) => {
    if (typeof Notification === 'undefined') {
      setDueBanner(body);
      return;
    }
    if (Notification.permission === 'granted') {
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && reg.showNotification) {
            await reg.showNotification(title, {
              body,
              icon: '/pwa-192x192.png',
              badge: '/pwa-192x192.png',
              tag: 'paper2cbt-daily-reminder',
            });
            return;
          }
        }
        new Notification(title, { body, icon: '/pwa-192x192.png' });
      } catch {
        setDueBanner(body);
      }
    } else {
      setDueBanner(body);
    }
  }, []);

  const updateSettings = useCallback(
    async (next: Partial<DailyReminderSettings>) => {
      let currentPerm = permission;
      if (next.enabled && typeof Notification !== 'undefined' && Notification.permission === 'default') {
        try {
          currentPerm = await Notification.requestPermission();
          setPermission(currentPerm);
        } catch {
          // ignore
        }
      }
      setSettings((prev) => {
        const merged = { ...prev, ...next };
        saveReminderSettings(merged);
        return merged;
      });
      return currentPerm;
    },
    [permission]
  );

  const sendTestNotification = useCallback(async () => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      const p = await Notification.requestPermission();
      setPermission(p);
    }
    const nudge = pickNudge(streakDays, streakAtRisk);
    await showReminderNotification(nudge.title, nudge.body);
  }, [showReminderNotification, streakDays, streakAtRisk]);

  useEffect(() => {
    if (!settings.enabled) return;

    const checkSchedule = () => {
      const now = new Date();
      const today = formatLocalDateKey(now);
      if (settings.lastNotifiedDate === today) return;

      const [hh, mm] = settings.timeHHMM.split(':').map((x) => parseInt(x, 10));
      if (Number.isNaN(hh) || Number.isNaN(mm)) return;

      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const targetMinutes = hh * 60 + mm;

      if (currentMinutes >= targetMinutes && currentMinutes <= targetMinutes + 5) {
        const updated = { ...settings, lastNotifiedDate: today };
        setSettings(updated);
        saveReminderSettings(updated);
        const nudge = pickNudge(streakDays, streakAtRisk);
        showReminderNotification(nudge.title, nudge.body);
      }
    };

    checkSchedule();
    const timer = window.setInterval(checkSchedule, 30000);
    return () => window.clearInterval(timer);
  }, [settings, showReminderNotification, streakDays, streakAtRisk]);

  return {
    settings,
    permission,
    dueBanner,
    dismissDueBanner: () => setDueBanner(null),
    updateSettings,
    sendTestNotification,
  };
}
