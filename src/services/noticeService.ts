import {
  isNoticeCategory,
  mapCreateInputToInsertRow,
  mapCreateInputToRow,
  mapRowToNotice,
  mapUpdateInputToRow,
  type CreateNoticeInput,
  type Notice,
  type NoticeRow,
  type UpdateNoticeInput,
} from '../types/notice';
import { getAmplifyClient } from './amplifyClient';
import { BackendNotConfiguredError, isNetworkError } from './backendConfig';

const NOTICE_SELECT_COLUMNS =
  'id, title, description, category, expires_at, created_at, updated_at, created_by';

/**
 * Error with explicit semantic code so UI can distinguish session expiration,
 * RLS denial, missing rows, and unreachable backend cleanly.
 */
export class NoticeServiceError extends Error {
  readonly code:
    | 'SESSION_EXPIRED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'VALIDATION'
    | 'NETWORK'
    | 'DATABASE';

  constructor(
    code: NoticeServiceError['code'],
    message: string,
  ) {
    super(message);
    this.name = 'NoticeServiceError';
    this.code = code;
  }
}

/**
 * Async database boundary used by the live AWS Amplify Gen 3 integration.
 */
export interface AsyncNoticeService {
  listNotices(): Promise<Notice[]>;
  createNotice(input: CreateNoticeInput): Promise<Notice>;
  updateNotice(id: string, input: UpdateNoticeInput): Promise<Notice>;
  deleteNotice(id: string): Promise<Notice>;
}

/**
 * Synchronous in-memory repository boundary kept strictly for unit tests and
 * unconnected local UI preview (zero localStorage, zero fake cloud sync).
 */
export interface NoticeRepository {
  readonly isLocalPreview: boolean;
  listNotices(): Notice[];
  createNotice(input: CreateNoticeInput, actorUserId: string): Notice;
  updateNotice(id: string, input: UpdateNoticeInput, actorUserId: string): Notice;
  deleteNotice(id: string, actorUserId: string): boolean;
}

function assertValidTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length < 3 || trimmed.length > 140) {
    throw new NoticeServiceError('VALIDATION', 'Title must be between 3 and 140 characters.');
  }
  return trimmed;
}

function assertValidDescription(description: string): string {
  const trimmed = description.trim();
  if (trimmed.length < 10 || trimmed.length > 2000) {
    throw new NoticeServiceError(
      'VALIDATION',
      'Description must be between 10 and 2000 characters.',
    );
  }
  return trimmed;
}

function validateCreateInput(input: CreateNoticeInput, nowMs: number): CreateNoticeInput {
  const title = assertValidTitle(input.title);
  const description = assertValidDescription(input.description);

  if (!isNoticeCategory(input.category)) {
    throw new NoticeServiceError('VALIDATION', 'Invalid notice category.');
  }

  const expiresMs = Date.parse(input.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    throw new NoticeServiceError('VALIDATION', 'Expiration time must be in the future.');
  }

  return {
    title,
    description,
    category: input.category,
    expiresAt: new Date(expiresMs).toISOString(),
  };
}

function mapDatabaseError(error: unknown, fallback: string): NoticeServiceError {
  if (error instanceof NoticeServiceError) {
    return error;
  }
  if (error instanceof BackendNotConfiguredError) {
    return new NoticeServiceError('NETWORK', error.message);
  }
  if (isNetworkError(error)) {
    return new NoticeServiceError(
      'NETWORK',
      'Unable to reach the local PostgreSQL Data API. Verify the backend is running.',
    );
  }

  const errObj =
    typeof error === 'object' && error !== null
      ? (error as { code?: unknown; status?: unknown; message?: unknown; details?: unknown })
      : {};
  const code = typeof errObj.code === 'string' ? errObj.code : '';
  const status = typeof errObj.status === 'number' ? errObj.status : 0;
  const message = typeof errObj.message === 'string' ? errObj.message : '';
  const lower = message.toLowerCase();

  if (status === 401 || lower.includes('jwt') || lower.includes('not authenticated')) {
    return new NoticeServiceError(
      'SESSION_EXPIRED',
      'Your session has expired. Please sign in again.',
    );
  }
  if (
    status === 403 ||
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('permission denied')
  ) {
    return new NoticeServiceError(
      'FORBIDDEN',
      'Database denied this action. You can only modify or delete notices you created.',
    );
  }
  if (code === 'PGRST116' || status === 404) {
    return new NoticeServiceError(
      'NOT_FOUND',
      'Notice not found or you do not have permission to modify it.',
    );
  }
  if (code === '23514' || lower.includes('check constraint')) {
    return new NoticeServiceError(
      'VALIDATION',
      'Notice values failed database validation. Check length, category, and expiration time.',
    );
  }

  return new NoticeServiceError('DATABASE', message.trim().length > 0 ? message : fallback);
}

function isNoticeRow(value: unknown): value is NoticeRow {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' &&
    typeof row.title === 'string' &&
    typeof row.description === 'string' &&
    typeof row.category === 'string' &&
    isNoticeCategory(row.category) &&
    typeof row.expires_at === 'string' &&
    typeof row.created_at === 'string' &&
    typeof row.updated_at === 'string' &&
    typeof row.created_by === 'string'
  );
}

/**
 * Live AWS Amplify Gen 3 PostgREST Data API service.
 * Never sends created_by on INSERT (PostgreSQL default auth.uid() sets it).
 * Always uses .select().single() on writes to verify the confirmed database row.
 */
export const amplifyNoticeService: AsyncNoticeService = {
  async listNotices(): Promise<Notice[]> {
    const client = getAmplifyClient();
    let result: { data: unknown; error: unknown };
    try {
      result = await client
        .from('notices')
        .select(NOTICE_SELECT_COLUMNS)
        .order('expires_at', { ascending: true });
    } catch (error) {
      throw mapDatabaseError(error, 'Failed to load notices from PostgreSQL.');
    }

    if (result.error) {
      throw mapDatabaseError(result.error, 'Failed to load notices from PostgreSQL.');
    }

    if (!Array.isArray(result.data)) {
      throw new NoticeServiceError('DATABASE', 'Unexpected response format from notices query.');
    }

    const validRows = result.data.filter(isNoticeRow);
    return validRows.map(mapRowToNotice);
  },

  async createNotice(input: CreateNoticeInput): Promise<Notice> {
    const validated = validateCreateInput(input, Date.now());
    const payload = mapCreateInputToInsertRow(validated);

    const client = getAmplifyClient();
    let result: { data: unknown; error: unknown };
    try {
      result = await client
        .from('notices')
        .insert(payload)
        .select(NOTICE_SELECT_COLUMNS)
        .single();
    } catch (error) {
      throw mapDatabaseError(error, 'Failed to create notice.');
    }

    if (result.error) {
      throw mapDatabaseError(result.error, 'Failed to create notice.');
    }

    if (!isNoticeRow(result.data)) {
      throw new NoticeServiceError(
        'DATABASE',
        'Database did not return the created notice row.',
      );
    }

    return mapRowToNotice(result.data);
  },

  async updateNotice(id: string, input: UpdateNoticeInput): Promise<Notice> {
    const sanitized: UpdateNoticeInput = {};
    if (input.title !== undefined) {
      sanitized.title = assertValidTitle(input.title);
    }
    if (input.description !== undefined) {
      sanitized.description = assertValidDescription(input.description);
    }
    if (input.category !== undefined) {
      if (!isNoticeCategory(input.category)) {
        throw new NoticeServiceError('VALIDATION', 'Invalid notice category.');
      }
      sanitized.category = input.category;
    }
    if (input.expiresAt !== undefined) {
      const expiresMs = Date.parse(input.expiresAt);
      if (!Number.isFinite(expiresMs)) {
        throw new NoticeServiceError('VALIDATION', 'Expiration time is invalid.');
      }
      sanitized.expiresAt = new Date(expiresMs).toISOString();
    }

    const patch = mapUpdateInputToRow(sanitized);
    if (Object.keys(patch).length === 0) {
      throw new NoticeServiceError('VALIDATION', 'No changes supplied for update.');
    }

    const client = getAmplifyClient();
    let result: { data: unknown; error: unknown };
    try {
      result = await client
        .from('notices')
        .update(patch)
        .eq('id', id)
        .select(NOTICE_SELECT_COLUMNS)
        .single();
    } catch (error) {
      throw mapDatabaseError(error, 'Failed to update notice.');
    }

    if (result.error) {
      throw mapDatabaseError(result.error, 'Failed to update notice.');
    }

    if (!isNoticeRow(result.data)) {
      throw new NoticeServiceError(
        'NOT_FOUND',
        'Notice was not updated. It may not exist or you do not own it.',
      );
    }

    return mapRowToNotice(result.data);
  },

  async deleteNotice(id: string): Promise<Notice> {
    const client = getAmplifyClient();
    let result: { data: unknown; error: unknown };
    try {
      result = await client
        .from('notices')
        .delete()
        .eq('id', id)
        .select(NOTICE_SELECT_COLUMNS)
        .single();
    } catch (error) {
      throw mapDatabaseError(error, 'Failed to delete notice.');
    }

    if (result.error) {
      throw mapDatabaseError(result.error, 'Failed to delete notice.');
    }

    if (!isNoticeRow(result.data)) {
      throw new NoticeServiceError(
        'NOT_FOUND',
        'Notice was not deleted. It may not exist or you do not own it.',
      );
    }

    return mapRowToNotice(result.data);
  },
};

function generateNoticeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Strictly in-memory preview repository.
 * Does NOT use localStorage and does NOT persist across page reloads or sync to AWS.
 */
export function createLocalPreviewNoticeRepository(
  initialNotices: readonly Notice[] = [],
  clock: () => number = () => Date.now(),
): NoticeRepository {
  let records: Notice[] = initialNotices.map((notice) => ({ ...notice }));

  return {
    isLocalPreview: true,

    listNotices(): Notice[] {
      return records.map((notice) => ({ ...notice }));
    },

    createNotice(input: CreateNoticeInput, actorUserId: string): Notice {
      const owner = actorUserId.trim();
      if (owner.length === 0) {
        throw new Error('Authenticated user ID is required to create a notice.');
      }

      const nowMs = clock();
      const validated = validateCreateInput(input, nowMs);
      const row = mapCreateInputToRow(validated, owner);
      const timestamp = new Date(nowMs).toISOString();

      const created: Notice = {
        id: generateNoticeId(),
        title: row.title,
        description: row.description,
        category: row.category,
        expiresAt: row.expires_at,
        createdAt: timestamp,
        updatedAt: timestamp,
        createdBy: row.created_by,
      };

      records = [created, ...records];
      return { ...created };
    },

    updateNotice(id: string, input: UpdateNoticeInput, actorUserId: string): Notice {
      const existing = records.find((notice) => notice.id === id);
      if (!existing) {
        throw new NoticeServiceError('NOT_FOUND', 'Notice not found.');
      }
      if (existing.createdBy !== actorUserId) {
        throw new NoticeServiceError('FORBIDDEN', 'Only the notice owner can edit this notice.');
      }

      const nextTitle =
        input.title !== undefined ? assertValidTitle(input.title) : existing.title;
      const nextDescription =
        input.description !== undefined
          ? assertValidDescription(input.description)
          : existing.description;
      const nextCategory = input.category !== undefined ? input.category : existing.category;

      if (!isNoticeCategory(nextCategory)) {
        throw new NoticeServiceError('VALIDATION', 'Invalid notice category.');
      }

      let nextExpiresAt = existing.expiresAt;
      if (input.expiresAt !== undefined) {
        const expiresMs = Date.parse(input.expiresAt);
        const createdMs = Date.parse(existing.createdAt);
        if (!Number.isFinite(expiresMs) || (Number.isFinite(createdMs) && expiresMs <= createdMs)) {
          throw new NoticeServiceError(
            'VALIDATION',
            'Expiration time must be after creation time.',
          );
        }
        nextExpiresAt = new Date(expiresMs).toISOString();
      }

      const updated: Notice = {
        ...existing,
        title: nextTitle,
        description: nextDescription,
        category: nextCategory,
        expiresAt: nextExpiresAt,
        updatedAt: new Date(clock()).toISOString(),
      };

      records = records.map((notice) => (notice.id === id ? updated : notice));
      return { ...updated };
    },

    deleteNotice(id: string, actorUserId: string): boolean {
      const existing = records.find((notice) => notice.id === id);
      if (!existing) {
        return false;
      }
      if (existing.createdBy !== actorUserId) {
        throw new NoticeServiceError('FORBIDDEN', 'Only the notice owner can delete this notice.');
      }
      records = records.filter((notice) => notice.id !== id);
      return true;
    },
  };
}
