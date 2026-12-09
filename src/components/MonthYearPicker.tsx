import React, { useState, useEffect, useRef } from 'react';
import { BENGALI_MONTHS, toBnNum } from '../utils/storage';

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const ITEM_HEIGHT = 52;

interface MonthYearPickerProps {
  month: number; // 1-12
  year: number;  // e.g. 2026
  onChange: (month: number, year: number) => void;
  isBn?: boolean;
  years?: number[];
  compact?: boolean;
  className?: string;
}

export const MonthYearPicker: React.FC<MonthYearPickerProps> = ({
  month,
  year,
  onChange,
  isBn = true,
  years,
  compact = false,
  className = '',
}) => {
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const yearList =
    years && years.length > 0
      ? years
      : Array.from({ length: 16 }, (_, idx) => 2020 + idx); // 2020..2035

  const [isOpen, setIsOpen] = useState(false);
  const [draftMonth, setDraftMonth] = useState<number>(month || currentMonth);
  const [draftYear, setDraftYear] = useState<number>(year || currentYear);

  const monthScrollRef = useRef<HTMLDivElement>(null);
  const yearScrollRef = useRef<HTMLDivElement>(null);
  const monthTimerRef = useRef<number | null>(null);
  const yearTimerRef = useRef<number | null>(null);

  const mmStr = month < 10 ? `0${month}` : `${month}`;
  const draftMmStr = draftMonth < 10 ? `0${draftMonth}` : `${draftMonth}`;
  const isCurrentSelected = month === currentMonth && year === currentYear;

  const scrollToIndices = (mVal: number, yVal: number, smooth = false) => {
    const mIdx = Math.max(0, Math.min(11, mVal - 1));
    const yIdx = Math.max(0, yearList.indexOf(yVal));
    if (monthScrollRef.current) {
      monthScrollRef.current.scrollTo({
        top: mIdx * ITEM_HEIGHT,
        behavior: smooth ? 'smooth' : 'auto',
      });
    }
    if (yearScrollRef.current) {
      yearScrollRef.current.scrollTo({
        top: yIdx * ITEM_HEIGHT,
        behavior: smooth ? 'smooth' : 'auto',
      });
    }
  };

  useEffect(() => {
    if (isOpen) {
      const m = month || currentMonth;
      const y = yearList.includes(year) ? year : currentYear;
      setDraftMonth(m);
      setDraftYear(y);
      const timer = window.setTimeout(() => {
        scrollToIndices(m, y, false);
      }, 20);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, month, year]);

  const handleMonthScroll = () => {
    if (!monthScrollRef.current) return;
    const idx = Math.round(monthScrollRef.current.scrollTop / ITEM_HEIGHT);
    const clamped = Math.max(0, Math.min(11, idx));
    setDraftMonth(clamped + 1);

    if (monthTimerRef.current) window.clearTimeout(monthTimerRef.current);
    monthTimerRef.current = window.setTimeout(() => {
      monthScrollRef.current?.scrollTo({
        top: clamped * ITEM_HEIGHT,
        behavior: 'smooth',
      });
    }, 90);
  };

  const handleYearScroll = () => {
    if (!yearScrollRef.current) return;
    const idx = Math.round(yearScrollRef.current.scrollTop / ITEM_HEIGHT);
    const clamped = Math.max(0, Math.min(yearList.length - 1, idx));
    setDraftYear(yearList[clamped]);

    if (yearTimerRef.current) window.clearTimeout(yearTimerRef.current);
    yearTimerRef.current = window.setTimeout(() => {
      yearScrollRef.current?.scrollTo({
        top: clamped * ITEM_HEIGHT,
        behavior: 'smooth',
      });
    }, 90);
  };

  const handleClickMonth = (mIndexZero: number) => {
    setDraftMonth(mIndexZero + 1);
    monthScrollRef.current?.scrollTo({
      top: mIndexZero * ITEM_HEIGHT,
      behavior: 'smooth',
    });
  };

  const handleClickYear = (yIndex: number) => {
    setDraftYear(yearList[yIndex]);
    yearScrollRef.current?.scrollTo({
      top: yIndex * ITEM_HEIGHT,
      behavior: 'smooth',
    });
  };

  const handleClearToCurrent = () => {
    setDraftMonth(currentMonth);
    setDraftYear(currentYear);
    onChange(currentMonth, currentYear);
    setIsOpen(false);
  };

  const handleConfirmSet = () => {
    onChange(draftMonth, draftYear);
    setIsOpen(false);
  };

  return (
    <>
      {/* Single-Box Trigger showing MM:YYYY with Current Month indication */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`w-full bg-slate-950 hover:bg-slate-900 border border-emerald-500/40 hover:border-amber-400/60 text-left rounded-xl ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
        } flex items-center justify-between gap-2 transition cursor-pointer shadow-sm ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono font-black text-xs text-amber-300 tracking-wide shrink-0">
            {mmStr}:{year}
          </span>
          <span className="text-xs font-bold text-emerald-100 truncate">
            ({isBn ? BENGALI_MONTHS[month - 1] : SHORT_MONTHS[month - 1]} {toBnNum(year, isBn)})
          </span>
          {isCurrentSelected && (
            <span className="text-[9px] bg-emerald-600/30 border border-emerald-400/40 text-emerald-300 px-1.5 py-0.5 rounded font-bold shrink-0">
              {isBn ? 'চলতি মাস' : 'Current'}
            </span>
          )}
        </div>
        <i className="fa-regular fa-calendar-days text-amber-400 text-xs shrink-0"></i>
      </button>

      {/* Material-Style Wheel Month/Year Picker Dialog */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black overflow-y-auto"
          onClick={() => setIsOpen(false)}
        >
          <div
            className="bg-[#25262e] border border-white/10 rounded-[28px] w-full max-w-[330px] p-6 shadow-2xl text-white select-none my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Title */}
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[22px] font-normal text-[#e6e7ec] tracking-tight">
                Set month
              </h3>
              <span className="text-xs font-mono font-bold text-[#b8c4f8] bg-white/5 px-2.5 py-1 rounded-lg">
                {draftMmStr}:{draftYear} • {isBn ? BENGALI_MONTHS[draftMonth - 1] : SHORT_MONTHS[draftMonth - 1]}
              </span>
            </div>

            {/* Dual Scroll Wheel Columns */}
            <div className="grid grid-cols-2 gap-6 py-2 px-2">
              {/* Left Wheel: Month (Oct / Nov / Dec ...) */}
              <div className="relative h-[156px] overflow-hidden">
                {/* Highlight Center Bar Lines */}
                <div className="pointer-events-none absolute left-1 right-1 top-[52px] h-[52px] border-y-2 border-white/75 z-10"></div>

                <div
                  ref={monthScrollRef}
                  onScroll={handleMonthScroll}
                  className="h-full overflow-y-auto snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  <div style={{ height: ITEM_HEIGHT }} />
                  {SHORT_MONTHS.map((mLabel, idx) => {
                    const isSelected = draftMonth === idx + 1;
                    return (
                      <button
                        key={mLabel}
                        type="button"
                        onClick={() => handleClickMonth(idx)}
                        style={{ height: ITEM_HEIGHT }}
                        className={`w-full snap-center flex items-center justify-center transition-all cursor-pointer ${
                          isSelected
                            ? 'text-white text-[20px] font-medium'
                            : 'text-[#8e919b] text-[18px] font-normal hover:text-white/80'
                        }`}
                      >
                        {mLabel}
                      </button>
                    );
                  })}
                  <div style={{ height: ITEM_HEIGHT }} />
                </div>
              </div>

              {/* Right Wheel: Year (2025 / 2026 / 2027 ...) */}
              <div className="relative h-[156px] overflow-hidden">
                {/* Highlight Center Bar Lines */}
                <div className="pointer-events-none absolute left-1 right-1 top-[52px] h-[52px] border-y-2 border-white/75 z-10"></div>

                <div
                  ref={yearScrollRef}
                  onScroll={handleYearScroll}
                  className="h-full overflow-y-auto snap-y snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  <div style={{ height: ITEM_HEIGHT }} />
                  {yearList.map((yrVal, idx) => {
                    const isSelected = draftYear === yrVal;
                    return (
                      <button
                        key={yrVal}
                        type="button"
                        onClick={() => handleClickYear(idx)}
                        style={{ height: ITEM_HEIGHT }}
                        className={`w-full snap-center flex items-center justify-center transition-all cursor-pointer ${
                          isSelected
                            ? 'text-white text-[20px] font-medium'
                            : 'text-[#8e919b] text-[18px] font-normal hover:text-white/80'
                        }`}
                      >
                        {yrVal}
                      </button>
                    );
                  })}
                  <div style={{ height: ITEM_HEIGHT }} />
                </div>
              </div>
            </div>

            {/* Bottom Actions: Clear | Cancel | Set */}
            <div className="flex items-center justify-between pt-5 mt-1">
              <button
                type="button"
                onClick={handleClearToCurrent}
                className="px-3 py-2 rounded-full text-sm font-medium text-[#b8c4f8] hover:bg-white/10 transition cursor-pointer"
                title={isBn ? 'চলতি মাসে ফিরে যান' : 'Reset to current month'}
              >
                Clear
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="px-3 py-2 rounded-full text-sm font-medium text-[#b8c4f8] hover:bg-white/10 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSet}
                  className="px-4 py-2 rounded-full text-sm font-semibold text-[#b8c4f8] hover:bg-white/10 transition cursor-pointer"
                >
                  Set
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
