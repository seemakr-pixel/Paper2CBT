import React from 'react';
import type { ExamStream } from '../types';

export const EXAM_STREAMS: ExamStream[] = ['JEE', 'NEET', '10th', '12th', 'SSC', 'UPSC', 'Other'];

const STREAM_STYLE_MAP: Record<
  ExamStream,
  { label: string; bg: string; ring: string; sub?: string }
> = {
  JEE: {
    label: 'JEE',
    bg: 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white',
    ring: 'ring-blue-500/20',
  },
  NEET: {
    label: 'NEET',
    bg: 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white',
    ring: 'ring-emerald-500/20',
  },
  '10th': {
    label: '10th',
    bg: 'bg-gradient-to-br from-amber-500 to-orange-600 text-white',
    ring: 'ring-amber-500/20',
  },
  '12th': {
    label: '12th',
    bg: 'bg-gradient-to-br from-cyan-600 to-sky-700 text-white',
    ring: 'ring-cyan-500/20',
  },
  SSC: {
    label: 'SSC',
    bg: 'bg-gradient-to-br from-violet-600 to-purple-700 text-white',
    ring: 'ring-violet-500/20',
  },
  UPSC: {
    label: 'UPSC',
    bg: 'bg-gradient-to-br from-slate-800 to-slate-950 text-amber-300',
    ring: 'ring-slate-500/25',
  },
  Other: {
    label: 'MOCK',
    bg: 'bg-gradient-to-br from-slate-600 to-slate-800 text-white',
    ring: 'ring-slate-400/20',
  },
};

interface StreamLogoProps {
  stream: ExamStream;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const StreamLogo: React.FC<StreamLogoProps> = ({
  stream,
  size = 'md',
  className = '',
}) => {
  const cfg = STREAM_STYLE_MAP[stream] || STREAM_STYLE_MAP.Other;

  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl text-[10px]'
      : size === 'lg'
        ? 'w-14 h-14 rounded-2xl text-sm'
        : 'w-12 h-12 rounded-2xl text-xs';

  return (
    <div
      aria-hidden="true"
      className={`shrink-0 flex items-center justify-center font-black tracking-tight select-none ring-1 ${cfg.bg} ${cfg.ring} ${sizeClass} ${className}`}
    >
      <span className="leading-none">{cfg.label}</span>
    </div>
  );
};
