export const NOTICE_CATEGORIES = [
  'academic',
  'placement',
  'events',
  'general',
] as const;

export type NoticeCategory = (typeof NOTICE_CATEGORIES)[number];

export const NOTICE_CATEGORY_LABELS: Record<NoticeCategory, string> = {
  academic: 'Academic',
  placement: 'Placement',
  events: 'Events',
  general: 'General',
};

/**
 * Single domain model for BriefBeacon.
 * Mirrors public.notices in migrations/0001_create_notices.sql.
 */
export interface Notice {
  id: string;
  title: string;
  description: string;
  category: NoticeCategory;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

/**
 * PostgreSQL row shape returned by PostgREST / Data API.
 */
export interface NoticeRow {
  id: string;
  title: string;
  description: string;
  category: NoticeCategory;
  expires_at: string;
  created_at: string;
  updated_at: string;
  created_by: string;
}

export interface CreateNoticeInput {
  title: string;
  description: string;
  category: NoticeCategory;
  expiresAt: string;
}

export interface UpdateNoticeInput {
  title?: string;
  description?: string;
  category?: NoticeCategory;
  expiresAt?: string;
}

export function isNoticeCategory(value: string): value is NoticeCategory {
  return (NOTICE_CATEGORIES as readonly string[]).includes(value);
}

export function mapRowToNotice(row: NoticeRow): Notice {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    createdBy: row.created_by,
  };
}

export interface NoticeInsertRow {
  title: string;
  description: string;
  category: NoticeCategory;
  expires_at: string;
}

export interface NoticeUpdateRow {
  title?: string;
  description?: string;
  category?: NoticeCategory;
  expires_at?: string;
}

export function mapCreateInputToInsertRow(input: CreateNoticeInput): NoticeInsertRow {
  return {
    title: input.title.trim(),
    description: input.description.trim(),
    category: input.category,
    expires_at: input.expiresAt,
  };
}

export function mapUpdateInputToRow(input: UpdateNoticeInput): NoticeUpdateRow {
  const patch: NoticeUpdateRow = {};
  if (input.title !== undefined) {
    patch.title = input.title.trim();
  }
  if (input.description !== undefined) {
    patch.description = input.description.trim();
  }
  if (input.category !== undefined) {
    patch.category = input.category;
  }
  if (input.expiresAt !== undefined) {
    patch.expires_at = input.expiresAt;
  }
  return patch;
}

export function mapCreateInputToRow(
  input: CreateNoticeInput,
  createdBy: string,
): Omit<NoticeRow, 'id' | 'created_at' | 'updated_at'> {
  return {
    ...mapCreateInputToInsertRow(input),
    created_by: createdBy,
  };
}
