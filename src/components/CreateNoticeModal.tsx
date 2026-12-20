import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { X } from 'lucide-react';
import {
  NOTICE_CATEGORIES,
  NOTICE_CATEGORY_LABELS,
  type CreateNoticeInput,
  type Notice,
  type NoticeCategory,
} from '../types/notice';
import { DAY_MS } from '../utils/expiration';

interface CreateNoticeModalProps {
  mode: 'create' | 'edit';
  editingNotice?: Notice | null;
  onClose: () => void;
  onSubmit: (input: CreateNoticeInput) => Promise<void> | void;
}

function toDateTimeLocalValue(timestampMs: number): string {
  const date = new Date(timestampMs);
  const offsetMs = date.getTimezoneOffset() * 60 * 1000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function getInitialExpirationInput(editingNotice?: Notice | null): string {
  if (editingNotice) {
    const parsed = Date.parse(editingNotice.expiresAt);
    if (Number.isFinite(parsed)) {
      return toDateTimeLocalValue(parsed);
    }
  }
  return toDateTimeLocalValue(Date.now() + 2 * DAY_MS);
}

export function CreateNoticeModal({
  mode,
  editingNotice = null,
  onClose,
  onSubmit,
}: CreateNoticeModalProps) {
  const [title, setTitle] = useState(editingNotice?.title ?? '');
  const [description, setDescription] = useState(editingNotice?.description ?? '');
  const [category, setCategory] = useState<NoticeCategory>(editingNotice?.category ?? 'academic');
  const [expiresAtInput, setExpiresAtInput] = useState(() =>
    getInitialExpirationInput(editingNotice),
  );
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSubmittingRef = useRef(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    titleInputRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmittingRef.current) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && !isSubmittingRef.current) {
      onClose();
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isSubmittingRef.current) {
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    const expiresMs = expiresAtInput.trim().length > 0 ? Date.parse(expiresAtInput) : Number.NaN;

    if (trimmedTitle.length < 3 || trimmedTitle.length > 140) {
      setError('Title must be between 3 and 140 characters.');
      return;
    }
    if (trimmedDescription.length < 10 || trimmedDescription.length > 2000) {
      setError('Description must be between 10 and 2000 characters.');
      return;
    }
    if (!Number.isFinite(expiresMs)) {
      setError('Enter a valid expiration date and time.');
      return;
    }

    if (mode === 'create' && expiresMs <= Date.now()) {
      setError('Expiration time must be in the future.');
      return;
    }
    if (mode === 'edit' && editingNotice) {
      const createdMs = Date.parse(editingNotice.createdAt);
      if (Number.isFinite(createdMs) && expiresMs <= createdMs) {
        setError('Expiration time must be after the notice creation time.');
        return;
      }
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setError(null);

    try {
      await onSubmit({
        title: trimmedTitle,
        description: trimmedDescription,
        category,
        expiresAt: new Date(expiresMs).toISOString(),
      });
      onClose();
    } catch (submitError) {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setError(submitError instanceof Error ? submitError.message : 'Unable to save notice.');
    }
  };

  const errorId = error ? 'create-notice-error' : undefined;
  const heading = mode === 'edit' ? 'Edit Notice' : 'Publish Notice';
  const submitLabel =
    mode === 'edit'
      ? isSubmitting
        ? 'Saving...'
        : 'Save Changes'
      : isSubmitting
        ? 'Publishing...'
        : 'Publish Notice';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-notice-heading"
      onClick={handleBackdropClick}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="create-notice-heading">{heading}</h2>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form className="form-grid" onSubmit={handleSubmit} noValidate aria-describedby={errorId}>
          <div className="field">
            <label htmlFor="notice-title">Title</label>
            <input
              ref={titleInputRef}
              id="notice-title"
              type="text"
              maxLength={140}
              placeholder="e.g. Placement drive briefing on Friday"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-invalid={error?.includes('Title') ? true : undefined}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="notice-category">Category</label>
            <select
              id="notice-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as NoticeCategory)}
              disabled={isSubmitting}
            >
              {NOTICE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {NOTICE_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="notice-expires">Expires at</label>
            <input
              id="notice-expires"
              type="datetime-local"
              value={expiresAtInput}
              onChange={(e) => setExpiresAtInput(e.target.value)}
              aria-invalid={error?.includes('Expiration') ? true : undefined}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="notice-description">Description</label>
            <textarea
              id="notice-description"
              maxLength={2000}
              placeholder="Share concise details, timing, and any action readers should take."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-invalid={error?.includes('Description') ? true : undefined}
              disabled={isSubmitting}
              required
            />
          </div>

          {error && (
            <p id="create-notice-error" className="field-error" role="alert">
              {error}
            </p>
          )}

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
