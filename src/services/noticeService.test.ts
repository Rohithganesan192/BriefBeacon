import { describe, expect, it } from 'vitest';
import { DAY_MS } from '../utils/expiration';
import { localPreviewAuthService } from './authService';
import { BackendNotConfiguredError, getBackendMode, isAmplifyConfigured } from './backendConfig';
import { NoticeServiceError, createLocalPreviewNoticeRepository } from './noticeService';

const FIXED_NOW = Date.parse('2026-12-20T12:00:00.000Z');

describe('backendConfig', () => {
  it('treats empty backend URL or key as unconfigured local-preview mode', () => {
    expect(isAmplifyConfigured({ url: '', publishableKey: '' })).toBe(false);
    expect(isAmplifyConfigured({ url: 'http://localhost:8080', publishableKey: '' })).toBe(false);
    expect(isAmplifyConfigured({ url: '', publishableKey: 'pk_local' })).toBe(false);
    expect(getBackendMode({ url: '', publishableKey: '' })).toBe('local-preview');
    expect(
      isAmplifyConfigured({ url: 'http://localhost:8080', publishableKey: 'pk_local' }),
    ).toBe(true);
    expect(
      getBackendMode({ url: 'http://localhost:8080', publishableKey: 'pk_local' }),
    ).toBe('amplify-gen3');
  });
});

describe('localPreviewAuthService', () => {
  it('flags the preview session explicitly and rejects real auth mutations', async () => {
    const session = await localPreviewAuthService.getCurrentSession();
    expect(session).not.toBeNull();
    if (session === null) {
      throw new Error('Expected a local preview session.');
    }
    expect(session.isLocalPreview).toBe(true);

    await expect(
      localPreviewAuthService.signIn({ email: 'a@example.com', password: 'secret' }),
    ).rejects.toBeInstanceOf(BackendNotConfiguredError);

    await expect(
      localPreviewAuthService.signUp({ email: 'a@example.com', password: 'secret' }),
    ).rejects.toBeInstanceOf(BackendNotConfiguredError);

    await expect(localPreviewAuthService.signOut()).rejects.toBeInstanceOf(
      BackendNotConfiguredError,
    );
  });
});

describe('createLocalPreviewNoticeRepository', () => {
  it('creates, updates, and deletes notices while enforcing ownership', () => {
    const repo = createLocalPreviewNoticeRepository([], () => FIXED_NOW);
    expect(repo.isLocalPreview).toBe(true);

    const created = repo.createNotice(
      {
        title: '  Placement Briefing  ',
        description: '  Briefing begins at 10:00 in Seminar Hall A.  ',
        category: 'placement',
        expiresAt: new Date(FIXED_NOW + 2 * DAY_MS).toISOString(),
      },
      'owner-1',
    );

    expect(created.title).toBe('Placement Briefing');
    expect(created.description).toBe('Briefing begins at 10:00 in Seminar Hall A.');
    expect(created.createdBy).toBe('owner-1');
    expect(repo.listNotices()).toHaveLength(1);

    expect(() =>
      repo.updateNotice(created.id, { title: 'Hijacked Title' }, 'other-user'),
    ).toThrow(NoticeServiceError);

    expect(() => repo.deleteNotice(created.id, 'other-user')).toThrow(NoticeServiceError);

    const updated = repo.updateNotice(created.id, { title: 'Updated Briefing' }, 'owner-1');
    expect(updated.title).toBe('Updated Briefing');
    expect(updated.createdBy).toBe('owner-1');

    expect(repo.deleteNotice(created.id, 'owner-1')).toBe(true);
    expect(repo.listNotices()).toHaveLength(0);
  });

  it('rejects past expiration times on create', () => {
    const repo = createLocalPreviewNoticeRepository([], () => FIXED_NOW);

    expect(() =>
      repo.createNotice(
        {
          title: 'Expired Draft',
          description: 'This draft already expired before posting.',
          category: 'general',
          expiresAt: new Date(FIXED_NOW - 1000).toISOString(),
        },
        'owner-1',
      ),
    ).toThrow(/future/i);
  });
});
