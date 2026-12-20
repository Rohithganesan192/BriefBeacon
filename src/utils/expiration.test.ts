import { describe, expect, it } from 'vitest';
import type { Notice } from '../types/notice';
import {
  DAY_MS,
  EXPIRING_SOON_THRESHOLD_MS,
  HOUR_MS,
  MINUTE_MS,
  filterActiveNotices,
  formatRelativeExpiration,
  getNoticeExpirationInfo,
  isNoticeExpired,
  sortNoticesByUrgency,
} from './expiration';

const BASE_NOW = Date.parse('2026-12-20T12:00:00.000Z');

function makeNotice(id: string, expiresOffsetMs: number | string): Notice {
  const expiresAt =
    typeof expiresOffsetMs === 'string'
      ? expiresOffsetMs
      : new Date(BASE_NOW + expiresOffsetMs).toISOString();

  return {
    id,
    title: `Notice ${id}`,
    description: `Description for notice ${id}`,
    category: 'general',
    expiresAt,
    createdAt: new Date(BASE_NOW - DAY_MS).toISOString(),
    updatedAt: new Date(BASE_NOW - DAY_MS).toISOString(),
    createdBy: 'tester@local.preview',
  };
}

describe('getNoticeExpirationInfo', () => {
  it('marks notices expiring beyond 24h as active', () => {
    const info = getNoticeExpirationInfo(BASE_NOW + 2 * DAY_MS + 3 * HOUR_MS, BASE_NOW);
    expect(info.status).toBe('active');
    expect(info.isExpired).toBe(false);
    expect(info.isExpiringSoon).toBe(false);
    expect(info.label).toBe('Expires in 2d 3h');
  });

  it('marks notices exactly at the 24h threshold as expiring-soon', () => {
    const info = getNoticeExpirationInfo(BASE_NOW + EXPIRING_SOON_THRESHOLD_MS, BASE_NOW);
    expect(info.status).toBe('expiring-soon');
    expect(info.isExpired).toBe(false);
    expect(info.isExpiringSoon).toBe(true);
    expect(info.label).toBe('Expires in 1d');
  });

  it('formats hour and minute countdowns accurately', () => {
    expect(formatRelativeExpiration(BASE_NOW + 3 * HOUR_MS + 15 * MINUTE_MS, BASE_NOW)).toBe(
      'Expires in 3h 15m',
    );
    expect(formatRelativeExpiration(BASE_NOW + 45 * MINUTE_MS, BASE_NOW)).toBe('Expires in 45m');
    expect(formatRelativeExpiration(BASE_NOW + 20 * 1000, BASE_NOW)).toBe('Expires in <1m');
  });

  it('treats expiresAt equal to now as expired', () => {
    const info = getNoticeExpirationInfo(BASE_NOW, BASE_NOW);
    expect(info.status).toBe('expired');
    expect(info.isExpired).toBe(true);
    expect(info.isExpiringSoon).toBe(false);
    expect(info.label).toBe('Expired just now');
  });

  it('formats past expiration durations accurately', () => {
    expect(formatRelativeExpiration(BASE_NOW - 10 * MINUTE_MS, BASE_NOW)).toBe('Expired 10m ago');
    expect(formatRelativeExpiration(BASE_NOW - 2 * HOUR_MS, BASE_NOW)).toBe('Expired 2h ago');
    expect(formatRelativeExpiration(BASE_NOW - 3 * DAY_MS, BASE_NOW)).toBe('Expired 3d ago');
    expect(isNoticeExpired(BASE_NOW - 1000, BASE_NOW)).toBe(true);
  });

  it('handles invalid timestamps safely without throwing', () => {
    const info = getNoticeExpirationInfo('not-a-valid-date', BASE_NOW);
    expect(info.status).toBe('invalid');
    expect(info.isExpired).toBe(false);
    expect(info.isExpiringSoon).toBe(false);
    expect(info.remainingMs).toBeNull();
    expect(info.label).toBe('Invalid expiration');
  });
});

describe('filterActiveNotices', () => {
  it('excludes expired and invalid notices', () => {
    const notices = [
      makeNotice('future', 4 * DAY_MS),
      makeNotice('soon', 2 * HOUR_MS),
      makeNotice('boundary', 0),
      makeNotice('past', -HOUR_MS),
      makeNotice('invalid', 'invalid-date'),
    ];

    const activeIds = filterActiveNotices(notices, BASE_NOW).map((n) => n.id);
    expect(activeIds).toEqual(['future', 'soon']);
  });
});

describe('sortNoticesByUrgency', () => {
  it('orders expiring-soon, active, expired (most recent first), then invalid', () => {
    const notices = [
      makeNotice('expired-old', -2 * DAY_MS),
      makeNotice('invalid', 'invalid-date'),
      makeNotice('active-later', 5 * DAY_MS),
      makeNotice('soon-2', 10 * HOUR_MS),
      makeNotice('expired-recent', -30 * MINUTE_MS),
      makeNotice('soon-1', 2 * HOUR_MS),
      makeNotice('active-sooner', 2 * DAY_MS),
    ];

    const sortedIds = sortNoticesByUrgency(notices, BASE_NOW).map((n) => n.id);
    expect(sortedIds).toEqual([
      'soon-1',
      'soon-2',
      'active-sooner',
      'active-later',
      'expired-recent',
      'expired-old',
      'invalid',
    ]);
  });
});
