import React, { useState } from 'react';

export interface AvatarPreset {
  id: string;
  label: string;
  bgClass: string;
  renderSvg: () => React.ReactNode;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: 'focus_cat',
    label: 'Focus Cat',
    bgClass: 'from-blue-500 to-indigo-600',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" fill="none" aria-hidden="true">
        <path d="M16 24L20 12L29 20H35L44 12L48 24C51 28 52 34 50 41C48 48 41 52 32 52C23 52 16 48 14 41C12 34 13 28 16 24Z" fill="#FFF7ED" />
        <rect x="20" y="29" width="10" height="8" rx="3" stroke="#1E293B" strokeWidth="2.4" fill="#E0F2FE" />
        <rect x="34" y="29" width="10" height="8" rx="3" stroke="#1E293B" strokeWidth="2.4" fill="#E0F2FE" />
        <line x1="30" y1="33" x2="34" y2="33" stroke="#1E293B" strokeWidth="2.4" />
        <circle cx="25" cy="33" r="1.6" fill="#0F172A" />
        <circle cx="39" cy="33" r="1.6" fill="#0F172A" />
        <path d="M29 41L32 43.5L35 41" stroke="#F97316" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'night_owl',
    label: '2 AM Owl',
    bgClass: 'from-slate-800 to-indigo-950',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" fill="none" aria-hidden="true">
        <ellipse cx="32" cy="35" rx="18" ry="18" fill="#475569" />
        <path d="M16 21L22 15L26 22M48 21L42 15L38 22" stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24" cy="31" r="7" fill="#FEF3C7" />
        <circle cx="40" cy="31" r="7" fill="#FEF3C7" />
        <circle cx="24" cy="31" r="3" fill="#0F172A" />
        <circle cx="40" cy="31" r="3" fill="#0F172A" />
        <path d="M29 39L32 44L35 39H29Z" fill="#F59E0B" />
      </svg>
    ),
  },
  {
    id: 'rocket_kid',
    label: 'Rank Rocket',
    bgClass: 'from-sky-500 to-blue-700',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" fill="none" aria-hidden="true">
        <path d="M32 10C40 18 43 29 41 42H23C21 29 24 18 32 10Z" fill="#F8FAFC" />
        <circle cx="32" cy="28" r="5" fill="#0284C7" stroke="#BAE6FD" strokeWidth="2" />
        <path d="M23 36L16 44L23 43V36Z" fill="#F43F5E" />
        <path d="M41 36L48 44L41 43V36Z" fill="#F43F5E" />
        <path d="M27 44L32 54L37 44H27Z" fill="#F59E0B" />
      </svg>
    ),
  },
  {
    id: 'coffee_grind',
    label: 'Chai Fuel',
    bgClass: 'from-amber-500 to-orange-600',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" fill="none" aria-hidden="true">
        <path d="M18 26H42V41C42 46.5 37.5 51 32 51H28C22.5 51 18 46.5 18 41V26Z" fill="#FFFBEB" />
        <path d="M42 29H46C48.5 29 50 31 50 33.5C50 36 48.5 38 46 38H42" stroke="#FFFBEB" strokeWidth="3.5" strokeLinecap="round" />
        <ellipse cx="30" cy="26" rx="12" ry="3" fill="#92400E" />
        <path d="M24 18C24 15 26 14 26 11M31 18C31 15 33 14 33 11M38 18C38 15 40 14 40 11" stroke="#FEF3C7" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'astro_fox',
    label: 'Sharp Fox',
    bgClass: 'from-orange-500 to-rose-600',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" fill="none" aria-hidden="true">
        <path d="M16 18L26 24H38L48 18L50 38L32 52L14 38L16 18Z" fill="#FFEDD5" />
        <path d="M16 18L26 24L20 34L14 38L16 18Z" fill="#EA580C" />
        <path d="M48 18L38 24L44 34L50 38L48 18Z" fill="#EA580C" />
        <circle cx="25" cy="35" r="2.2" fill="#0F172A" />
        <circle cx="39" cy="35" r="2.2" fill="#0F172A" />
        <circle cx="32" cy="43" r="2.6" fill="#0F172A" />
      </svg>
    ),
  },
  {
    id: 'panda_chill',
    label: 'Zen Panda',
    bgClass: 'from-emerald-500 to-teal-600',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" fill="none" aria-hidden="true">
        <circle cx="19" cy="20" r="6" fill="#1E293B" />
        <circle cx="45" cy="20" r="6" fill="#1E293B" />
        <circle cx="32" cy="35" r="18" fill="#FFFFFF" />
        <ellipse cx="24" cy="33" rx="5" ry="6" transform="rotate(-18 24 33)" fill="#1E293B" />
        <ellipse cx="40" cy="33" rx="5" ry="6" transform="rotate(18 40 33)" fill="#1E293B" />
        <circle cx="24" cy="32" r="1.8" fill="#FFFFFF" />
        <circle cx="40" cy="32" r="1.8" fill="#FFFFFF" />
        <path d="M29 42C30.5 44 33.5 44 35 42" stroke="#1E293B" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'bolt_ace',
    label: 'Speed Ace',
    bgClass: 'from-amber-400 to-yellow-600',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" fill="none" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="#FEF9C3" fillOpacity="0.22" />
        <path d="M36 12L19 35H31L27 52L46 28H33L36 12Z" fill="#FFFFFF" stroke="#FEF08A" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'book_wiz',
    label: 'Sigma Wiz',
    bgClass: 'from-emerald-600 to-cyan-700',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" fill="none" aria-hidden="true">
        <path d="M16 20C22 20 28 22 32 25C36 22 42 20 48 20V46C42 46 36 48 32 50C28 48 22 46 16 46V20Z" fill="#FFFFFF" />
        <line x1="32" y1="25" x2="32" y2="50" stroke="#CBD5E1" strokeWidth="2" />
        <line x1="20" y1="29" x2="28" y2="30" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="20" y1="35" x2="28" y2="36" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="36" y1="30" x2="44" y2="29" stroke="#0284C7" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="36" y1="36" x2="44" y2="35" stroke="#0284C7" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'medal_star',
    label: 'Topper Star',
    bgClass: 'from-rose-500 to-amber-500',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" fill="none" aria-hidden="true">
        <path d="M32 13L37.4 24.4L50 26.2L40.8 35.1L43 47.7L32 41.7L21 47.7L23.2 35.1L14 26.2L26.6 24.4L32 13Z" fill="#FEF08A" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'leaf_zen',
    label: 'Calm Mind',
    bgClass: 'from-cyan-500 to-blue-600',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" fill="none" aria-hidden="true">
        <path d="M18 44C18 26 30 16 48 16C48 34 38 46 20 46" fill="#ECFDF5" />
        <path d="M18 46L39 25" stroke="#059669" strokeWidth="3" strokeLinecap="round" />
      </svg>
    ),
  },
];

export function getAvatarPreset(avatarId?: string): AvatarPreset {
  return AVATAR_PRESETS.find((a) => a.id === avatarId) || AVATAR_PRESETS[0];
}

export async function compressAvatarImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format. Please choose JPG or PNG.'));
      img.onload = () => {
        const size = 112;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Unable to process image on this device.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.74);
        if (dataUrl.length > 22000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.56);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

interface StudentAvatarProps {
  photoURL?: string;
  avatarId?: string;
  displayName?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<StudentAvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-24 h-24 text-2xl',
};

export const StudentAvatar: React.FC<StudentAvatarProps> = ({
  photoURL,
  avatarId,
  displayName = 'Aspirant',
  size = 'sm',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const preset = getAvatarPreset(avatarId);
  const sizeClass = SIZE_CLASSES[size];

  if (photoURL && !imgFailed && !avatarId) {
    return (
      <img
        src={photoURL}
        alt={displayName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 ${className}`}
      />
    );
  }

  // If user uploaded a custom compressed photo (data:image/...) OR has photoURL without choosing a different preset
  if (photoURL && !imgFailed && photoURL.startsWith('data:image/')) {
    return (
      <img
        src={photoURL}
        alt={displayName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 ${className}`}
      />
    );
  }

  if (avatarId || !photoURL || imgFailed) {
    return (
      <div
        className={`${sizeClass} rounded-full bg-gradient-to-br ${preset.bgClass} p-1 flex items-center justify-center shrink-0 overflow-hidden border border-white/30 dark:border-slate-700 ${className}`}
        aria-label={displayName}
      >
        {preset.renderSvg()}
      </div>
    );
  }

  const initial = (displayName.trim()[0] || 'A').toUpperCase();
  return (
    <div
      className={`${sizeClass} rounded-full bg-blue-600 text-white font-extrabold flex items-center justify-center shrink-0 ${className}`}
      aria-label={displayName}
    >
      {initial}
    </div>
  );
};
