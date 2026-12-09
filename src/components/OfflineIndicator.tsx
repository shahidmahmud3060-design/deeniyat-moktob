import React, { useEffect, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  getSyncStatusSnapshot,
  subscribeSyncStatus,
  SyncStatusSnapshot,
} from '../services/offlineSyncQueue';
import { toBnNum } from '../utils/storage';
import { Language } from '../utils/translations';

interface OfflineIndicatorProps {
  language?: Language;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ language = 'bn' }) => {
  const isOnline = useOnlineStatus();
  const isBn = language === 'bn';
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>(() => getSyncStatusSnapshot());

  useEffect(() => {
    return subscribeSyncStatus(setSyncStatus);
  }, []);

  if (!isOnline) {
    return null;
  }

  if (syncStatus.phase === 'syncing') {
    return (
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-2xl bg-cyan-500 px-3.5 py-2 text-[11px] sm:text-xs font-black text-slate-950 shadow-2xl border border-cyan-300/70 max-w-[92vw]">
        <i className="fa-solid fa-arrows-rotate fa-spin text-xs shrink-0" />
        <span className="truncate">
          {isBn
            ? 'ইন্টারনেট সংযোগ হয়েছে — অটোমেটিক ক্লাউড ব্যাকআপ হচ্ছে...'
            : 'Online — Auto-backing up offline changes...'}
        </span>
      </div>
    );
  }

  if (syncStatus.phase === 'synced') {
    return (
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-2xl bg-emerald-500 px-3.5 py-2 text-[11px] sm:text-xs font-black text-slate-950 shadow-2xl border border-emerald-300/70 max-w-[92vw]">
        <i className="fa-solid fa-cloud-arrow-up text-xs shrink-0" />
        <span className="truncate">
          {isBn
            ? '✓ অটোমেটিক ক্লাউড ব্যাকআপ সম্পন্ন হয়েছে!'
            : '✓ Automatic cloud backup completed!'}
        </span>
      </div>
    );
  }

  return null;
};
