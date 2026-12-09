import React, { useState, useRef, useEffect } from 'react';

interface WaterRippleLogoProps {
  sizeClass?: string;
  imgPaddingClass?: string;
  borderClass?: string;
  isLiveGlow?: boolean;
  isAdmin?: boolean;
  alt?: string;
  title?: string;
  onAfterRipple?: () => void;
}

interface RippleBurst {
  id: number;
}

export const WaterRippleLogo: React.FC<WaterRippleLogoProps> = ({
  sizeClass = 'w-8 h-8',
  imgPaddingClass = 'p-0.5',
  borderClass = 'border border-cyan-200/90',
  isLiveGlow = true,
  isAdmin = false,
  alt = 'দ্বীনিয়াত লোগো',
  title,
  onAfterRipple,
}) => {
  const [ripples, setRipples] = useState<RippleBurst[]>([]);
  const [bounceKey, setBounceKey] = useState(0);
  const nextIdRef = useRef(1);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  const triggerWaterRipple = () => {
    const burstId = nextIdRef.current++;
    setBounceKey((k) => k + 1);
    setRipples((prev) => [...prev.slice(-3), { id: burstId }]);

    const timerId = window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== burstId));
    }, 1250);
    timersRef.current.push(timerId);

    if (onAfterRipple) {
      onAfterRipple();
    }
  };

  const waveColorClass = isAdmin ? 'water-ripple-gold' : 'water-ripple-aqua';

  return (
    <button
      type="button"
      onClick={triggerWaterRipple}
      title={title}
      aria-label={alt}
      style={{ aspectRatio: '1 / 1' }}
      className={`water-logo-btn relative inline-flex items-center justify-center rounded-full shrink-0 aspect-square cursor-pointer focus:outline-none ${sizeClass}`}
    >
      {/* Calm ambient live breathing aura when active */}
      {isLiveGlow && (
        <span
          className={`water-logo-ambient ${
            isAdmin ? 'water-logo-ambient-gold' : 'water-logo-ambient-aqua'
          }`}
          aria-hidden="true"
        />
      )}

      {/* Expanding concentric water-droplet waves on click/tap */}
      {ripples.map((burst) => (
        <React.Fragment key={burst.id}>
          <span
            className={`water-ripple-wave water-ripple-wave-1 ${waveColorClass}`}
            aria-hidden="true"
          />
          <span
            className={`water-ripple-wave water-ripple-wave-2 ${waveColorClass}`}
            aria-hidden="true"
          />
          <span
            className={`water-ripple-wave water-ripple-wave-3 ${waveColorClass}`}
            aria-hidden="true"
          />
        </React.Fragment>
      ))}

      {/* Crisp 100% circular logo container with uniform bounce */}
      <span
        key={bounceKey}
        style={{ aspectRatio: '1 / 1' }}
        className={`relative z-10 w-full h-full aspect-square rounded-full overflow-hidden flex items-center justify-center bg-white ${imgPaddingClass} ${borderClass} shadow-md ${
          bounceKey > 0
            ? 'water-droplet-bounce'
            : isLiveGlow
            ? 'water-logo-float'
            : ''
        }`}
      >
        <img
          src="/doc-logo.png"
          alt={alt}
          className="w-full h-full rounded-full object-cover scale-[1.05] block select-none"
        />
      </span>
    </button>
  );
};
