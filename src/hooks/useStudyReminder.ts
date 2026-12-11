import { useCallback, useEffect, useState } from 'react';
import { getReminderSettings, saveReminderSettings } from '../lib/localStore';
import type { DailyReminderSettings } from '../types';

export function useStudyReminder() {
  const [settings, setSettings] = useState<DailyReminderSettings>(() => getReminderSettings());
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [dueBanner, setDueBanner] = useState(false);

  const showReminderNotification = useCallback(async (title: string, body: string) => {
    if (typeof Notification === 'undefined') {
      setDueBanner(true);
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
        setDueBanner(true);
      }
    } else {
      setDueBanner(true);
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
    await showReminderNotification(
      'Paper2CBT Study Reminder',
      'Time for your daily mock test! Upload a PDF paper and sharpen your speed & accuracy.'
    );
  }, [showReminderNotification]);

  useEffect(() => {
    if (!settings.enabled) return;

    const checkSchedule = () => {
      const now = new Date();
      const today = now.toISOString().slice(0, 10);
      if (settings.lastNotifiedDate === today) return;

      const [hh, mm] = settings.timeHHMM.split(':').map((x) => parseInt(x, 10));
      if (Number.isNaN(hh) || Number.isNaN(mm)) return;

      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const targetMinutes = hh * 60 + mm;

      if (currentMinutes >= targetMinutes && currentMinutes <= targetMinutes + 5) {
        const updated = { ...settings, lastNotifiedDate: today };
        setSettings(updated);
        saveReminderSettings(updated);
        showReminderNotification(
          'Daily Mock Test Reminder',
          'Your scheduled study slot has started. Solve a quick PYQ or full mock test on Paper2CBT!'
        );
      }
    };

    checkSchedule();
    const timer = window.setInterval(checkSchedule, 30000);
    return () => window.clearInterval(timer);
  }, [settings, showReminderNotification]);

  return {
    settings,
    permission,
    dueBanner,
    dismissDueBanner: () => setDueBanner(false),
    updateSettings,
    sendTestNotification,
  };
}
