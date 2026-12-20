import { describe, expect, it } from 'vitest';
import {
  isNoticeCategory,
  mapCreateInputToInsertRow,
  mapCreateInputToRow,
  mapRowToNotice,
  mapUpdateInputToRow,
  type NoticeRow,
} from './notice';

describe('Notice model helpers', () => {
  it('validates allowed notice categories', () => {
    expect(isNoticeCategory('academic')).toBe(true);
    expect(isNoticeCategory('placement')).toBe(true);
    expect(isNoticeCategory('events')).toBe(true);
    expect(isNoticeCategory('general')).toBe(true);
    expect(isNoticeCategory('event')).toBe(false);
    expect(isNoticeCategory('maintenance')).toBe(false);
    expect(isNoticeCategory('urgent')).toBe(false);
    expect(isNoticeCategory('unknown')).toBe(false);
  });

  it('maps a PostgreSQL row to the exact 8-field Notice shape', () => {
    const row: NoticeRow = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      title: 'Room Change',
      description: 'Seminar moved to Room 204 for this afternoon.',
      category: 'academic',
      expires_at: '2026-12-22T12:00:00.000Z',
      created_at: '2026-12-20T09:00:00.000Z',
      updated_at: '2026-12-20T09:30:00.000Z',
      created_by: 'user-123',
    };

    const notice = mapRowToNotice(row);

    expect(Object.keys(notice).sort()).toEqual([
      'category',
      'createdAt',
      'createdBy',
      'description',
      'expiresAt',
      'id',
      'title',
      'updatedAt',
    ]);

    expect(notice).toEqual({
      id: row.id,
      title: row.title,
      description: row.description,
      category: row.category,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      createdBy: row.created_by,
    });
  });

  it('omits created_by from database insert payloads so PostgreSQL sets auth.uid()', () => {
    const insertRow = mapCreateInputToInsertRow({
      title: '  Placement Drive Registration  ',
      description: '  Submit resumes before 17:00 on Thursday.  ',
      category: 'placement',
      expiresAt: '2026-12-21T16:00:00.000Z',
    });

    expect(insertRow).toEqual({
      title: 'Placement Drive Registration',
      description: 'Submit resumes before 17:00 on Thursday.',
      category: 'placement',
      expires_at: '2026-12-21T16:00:00.000Z',
    });
    expect('created_by' in insertRow).toBe(false);
  });

  it('maps partial update payloads without including ownership or timestamps', () => {
    const patch = mapUpdateInputToRow({
      title: '  Updated Seminar Room  ',
      category: 'events',
    });

    expect(patch).toEqual({
      title: 'Updated Seminar Room',
      category: 'events',
    });
  });

  it('trims user input when mapping local preview create payload', () => {
    const rowPayload = mapCreateInputToRow(
      {
        title: '  Library Hours  ',
        description: '  Open until 22:30 through Friday evening.  ',
        category: 'general',
        expiresAt: '2026-12-21T16:00:00.000Z',
      },
      'author-456',
    );

    expect(rowPayload).toEqual({
      title: 'Library Hours',
      description: 'Open until 22:30 through Friday evening.',
      category: 'general',
      expires_at: '2026-12-21T16:00:00.000Z',
      created_by: 'author-456',
    });
  });
});
