import React from 'react';

export interface SuccessFeedbackData {
  id: number;
  title: string;
  subtitle?: string;
}

interface SuccessFeedbackOverlayProps {
  feedback: SuccessFeedbackData | null;
  isAdmin?: boolean;
}

export const SuccessFeedbackOverlay: React.FC<SuccessFeedbackOverlayProps> = ({
  feedback,
  isAdmin = false,
}) => {
  if (!feedback) return null;

  return (
    <div
      key={feedback.id}
      className="fixed inset-0 z-[100] pointer-events-none flex items-center justify-center p-4"
      aria-live="polite"
    >
      <div className="success-toast-pop relative flex flex-col items-center text-center max-w-xs w-full rounded-3xl px-6 py-5 bg-slate-950/92 backdrop-blur-xl border border-emerald-400/50 shadow-[0_24px_60px_-10px_rgba(16,185,129,0.55)] overflow-hidden">
        {/* Radial celebratory ambient glow */}
        <div
          className={`absolute inset-0 pointer-events-none ${
            isAdmin
              ? 'bg-[radial-gradient(circle_at_50%_25%,rgba(251,191,36,0.22),transparent_70%)]'
              : 'bg-[radial-gradient(circle_at_50%_25%,rgba(16,185,129,0.24),transparent_70%)]'
          }`}
        />

        {/* Animated Checkmark Emblem + Burst Sparks */}
        <div className="relative w-16 h-16 mb-3 flex items-center justify-center">
          <span className="success-ring-burst" aria-hidden="true" />
          <span className="success-spark success-spark-1" aria-hidden="true" />
          <span className="success-spark success-spark-2" aria-hidden="true" />
          <span className="success-spark success-spark-3" aria-hidden="true" />
          <span className="success-spark success-spark-4" aria-hidden="true" />
          <span className="success-spark success-spark-5" aria-hidden="true" />
          <span className="success-spark success-spark-6" aria-hidden="true" />

          <div
            className={`relative z-10 w-16 h-16 rounded-full flex items-center justify-center shadow-lg ${
              isAdmin
                ? 'bg-gradient-to-br from-amber-400 via-yellow-500 to-emerald-500'
                : 'bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500'
            }`}
          >
            <svg
              viewBox="0 0 52 52"
              className="w-10 h-10 text-white"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="26"
                cy="26"
                r="22"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="2.5"
              />
              <path
                d="M15 27.5L22.5 34.5L37.5 18.5"
                stroke="#ffffff"
                strokeWidth="4.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="success-check-path"
              />
            </svg>
          </div>
        </div>

        {/* Bengali Success Title & Detail */}
        <h4 className="relative z-10 text-sm sm:text-base font-black text-white tracking-wide drop-shadow">
          {feedback.title}
        </h4>
        {feedback.subtitle && (
          <p className="relative z-10 text-xs font-bold text-emerald-200 mt-1 break-words">
            {feedback.subtitle}
          </p>
        )}
      </div>
    </div>
  );
};
