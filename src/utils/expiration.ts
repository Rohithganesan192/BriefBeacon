import type { Notice } from '../types/notice';

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** Notices expiring within this window are flagged as "expiring-soon". */
export const EXPIRING_SOON_THRESHOLD_MS = 24 * HOUR_MS;

export type ExpirationStatus = 'active' | 'expiring-soon' | 'expired' | 'invalid';

export interface NoticeExpirationInfo {
  status: ExpirationStatus;
  isExpired: boolean;
  isExpiringSoon: boolean;
  remainingMs: number | null;
  label: string;
}

function toTimestampMs(value: string | Date | number): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const parsed = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatDurationCompact(absMs: number): string {
  if (absMs < MINUTE_MS) {
    return '<1m';
  }

  const totalMinutes = Math.floor(absMs / MINUTE_MS);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${minutes}m`;
}

/**
 * Computes expiration status and a human-readable relative label.
 * Treats timestamps where expiresAt <= now as expired.
 */
export function getNoticeExpirationInfo(
  expiresAt: string | Date | number,
  now: string | Date | number = Date.now(),
): NoticeExpirationInfo {
  const expiresMs = toTimestampMs(expiresAt);
  const nowMs = toTimestampMs(now);

  if (expiresMs === null || nowMs === null) {
    return {
      status: 'invalid',
      isExpired: false,
      isExpiringSoon: false,
      remainingMs: null,
      label: 'Invalid expiration',
    };
  }

  const remainingMs = expiresMs - nowMs;

  if (remainingMs <= 0) {
    const elapsedMs = Math.abs(remainingMs);
    const label =
      elapsedMs < MINUTE_MS ? 'Expired just now' : `Expired ${formatDurationCompact(elapsedMs)} ago`;

    return {
      status: 'expired',
      isExpired: true,
      isExpiringSoon: false,
      remainingMs,
      label,
    };
  }

  const isExpiringSoon = remainingMs <= EXPIRING_SOON_THRESHOLD_MS;

  return {
    status: isExpiringSoon ? 'expiring-soon' : 'active',
    isExpired: false,
    isExpiringSoon,
    remainingMs,
    label: `Expires in ${formatDurationCompact(remainingMs)}`,
  };
}

export function isNoticeExpired(
  expiresAt: string | Date | number,
  now: string | Date | number = Date.now(),
): boolean {
  return getNoticeExpirationInfo(expiresAt, now).isExpired;
}

export function formatRelativeExpiration(
  expiresAt: string | Date | number,
  now: string | Date | number = Date.now(),
): string {
  return getNoticeExpirationInfo(expiresAt, now).label;
}

/**
 * Returns only notices whose expiresAt is strictly after `now`.
 * Notices with invalid expiration timestamps are excluded.
 */
export function filterActiveNotices(
  notices: readonly Notice[],
  now: string | Date | number = Date.now(),
): Notice[] {
  return notices.filter((notice) => {
    const info = getNoticeExpirationInfo(notice.expiresAt, now);
    return info.status === 'active' || info.status === 'expiring-soon';
  });
}

/**
 * Sorts notices with active/expiring-soon items first (soonest expiration first),
 * followed by expired items (most recently expired first), then invalid items.
 */
export function sortNoticesByUrgency(
  notices: readonly Notice[],
  now: string | Date | number = Date.now(),
): Notice[] {
  const rank: Record<ExpirationStatus, number> = {
    'expiring-soon': 0,
    active: 1,
    expired: 2,
    invalid: 3,
  };

  return [...notices].sort((a, b) => {
    const infoA = getNoticeExpirationInfo(a.expiresAt, now);
    const infoB = getNoticeExpirationInfo(b.expiresAt, now);

    if (rank[infoA.status] !== rank[infoB.status]) {
      return rank[infoA.status] - rank[infoB.status];
    }

    if (infoA.remainingMs === null || infoB.remainingMs === null) {
      return 0;
    }

    if (infoA.isExpired) {
      // Most recently expired first (closest to 0, i.e., larger negative number).
      return infoB.remainingMs - infoA.remainingMs;
    }

    // Soonest expiration first.
    return infoA.remainingMs - infoB.remainingMs;
  });
}
