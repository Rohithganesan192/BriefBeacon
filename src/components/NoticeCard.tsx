import { Clock, Pencil, Trash2 } from 'lucide-react';
import { NOTICE_CATEGORY_LABELS, type Notice } from '../types/notice';
import { getNoticeExpirationInfo } from '../utils/expiration';

interface NoticeCardProps {
  notice: Notice;
  now: number;
  currentUserId: string;
  isBusy?: boolean;
  onEdit: (notice: Notice) => void;
  onDelete: (notice: Notice) => void;
}

function formatCreatedAt(value: string): string {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    return 'Unknown date';
  }
  return new Date(parsed).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function NoticeCard({
  notice,
  now,
  currentUserId,
  isBusy = false,
  onEdit,
  onDelete,
}: NoticeCardProps) {
  const expiration = getNoticeExpirationInfo(notice.expiresAt, now);
  const isOwner = notice.createdBy === currentUserId;
  const formattedCreatedAt = formatCreatedAt(notice.createdAt);
  const authorDisplay = isOwner ? 'You' : notice.createdBy;

  return (
    <article
      className={`notice-card ${expiration.isExpired ? 'is-expired' : ''}`}
      aria-label={notice.title}
    >
      <div className="notice-card-top">
        <span className={`badge badge-cat-${notice.category}`}>
          {NOTICE_CATEGORY_LABELS[notice.category]}
        </span>
        <span className={`badge badge-status-${expiration.status}`}>
          <Clock size={12} aria-hidden="true" />
          {expiration.label}
        </span>
      </div>

      <h2 className="notice-title">{notice.title}</h2>
      <p className="notice-description">{notice.description}</p>

      <div className="notice-meta">
        <div className="notice-meta-info">
          <span className="notice-author" title={`Author ID: ${notice.createdBy}`}>
            By {authorDisplay}
          </span>
          <span>Posted {formattedCreatedAt}</span>
        </div>
        {isOwner && (
          <div className="notice-card-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onEdit(notice)}
              disabled={isBusy}
              aria-label={`Edit notice ${notice.title}`}
              title="Edit your notice"
            >
              <Pencil size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn btn-ghost-danger"
              onClick={() => onDelete(notice)}
              disabled={isBusy}
              aria-label={`Delete notice ${notice.title}`}
              title="Delete your notice"
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
