import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, LogOut, Plus, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CreateNoticeModal } from './components/CreateNoticeModal';
import { NoticeCard } from './components/NoticeCard';
import { createSampleNotices } from './data/sampleNotices';
import { amplifyAuthService, type AuthSession } from './services/authService';
import {
  AMPLIFY_POLICY,
  LOCAL_PREVIEW_USER_ID,
  NOTICE_POLL_INTERVAL_MS,
  isAmplifyConfigured,
} from './services/backendConfig';
import {
  NoticeServiceError,
  amplifyNoticeService,
  createLocalPreviewNoticeRepository,
} from './services/noticeService';
import {
  NOTICE_CATEGORIES,
  NOTICE_CATEGORY_LABELS,
  type CreateNoticeInput,
  type Notice,
  type NoticeCategory,
} from './types/notice';
import {
  MINUTE_MS,
  getNoticeExpirationInfo,
  sortNoticesByUrgency,
} from './utils/expiration';

const BACKEND_CONNECTED = isAmplifyConfigured();

export function App() {
  const [previewRepo] = useState(() =>
    BACKEND_CONNECTED ? null : createLocalPreviewNoticeRepository(createSampleNotices()),
  );

  const [session, setSession] = useState<AuthSession | null>(() =>
    BACKEND_CONNECTED
      ? null
      : {
          userId: LOCAL_PREVIEW_USER_ID,
          email: LOCAL_PREVIEW_USER_ID,
          isLocalPreview: true,
        },
  );
  const [authChecking, setAuthChecking] = useState<boolean>(BACKEND_CONNECTED);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [notices, setNotices] = useState<Notice[]>(() =>
    previewRepo ? previewRepo.listNotices() : [],
  );
  const [isLoadingNotices, setIsLoadingNotices] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [busyNoticeId, setBusyNoticeId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<NoticeCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showExpired, setShowExpired] = useState(false);

  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingNotice, setEditingNotice] = useState<Notice | null>(null);
  const [now, setNow] = useState<number>(() => Date.now());

  const pollInFlightRef = useRef(false);

  const handleSessionExpired = useCallback(() => {
    setSession(null);
    setNotices([]);
    setModalMode(null);
    setEditingNotice(null);
    setSyncError(null);
    setActionError(null);
    setAuthNotice('Your session expired. Please sign in again.');
  }, []);

  // Restore real session when Amplify backend environment variables are present.
  useEffect(() => {
    if (!BACKEND_CONNECTED) {
      return;
    }

    let cancelled = false;

    amplifyAuthService
      .getCurrentSession()
      .then((activeSession) => {
        if (!cancelled) {
          setSession(activeSession);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setAuthNotice(
            error instanceof Error ? error.message : 'Unable to restore authentication session.',
          );
          setSession(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAuthChecking(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Keep relative expiration badges fresh every minute.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => window.clearInterval(timer);
  }, []);

  const fetchNoticesFromBackend = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!BACKEND_CONNECTED || !session || session.isLocalPreview) {
        return;
      }
      if (pollInFlightRef.current) {
        return;
      }

      pollInFlightRef.current = true;
      const silent = options?.silent === true;
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoadingNotices(true);
      }

      try {
        const rows = await amplifyNoticeService.listNotices();
        setNotices(rows);
        setSyncError(null);
        const syncedAt = Date.now();
        setLastSyncedAt(syncedAt);
        setNow(syncedAt);
      } catch (error) {
        if (error instanceof NoticeServiceError && error.code === 'SESSION_EXPIRED') {
          handleSessionExpired();
          return;
        }
        setSyncError(
          error instanceof Error
            ? `Showing last loaded notices. Sync failed: ${error.message}`
            : 'Showing last loaded notices. Sync failed.',
        );
      } finally {
        pollInFlightRef.current = false;
        setIsLoadingNotices(false);
        setIsRefreshing(false);
      }
    },
    [handleSessionExpired, session],
  );

  // Initial load + 20-second polling while tab is visible + refresh on focus/visibility.
  useEffect(() => {
    if (!BACKEND_CONNECTED || !session || session.isLocalPreview) {
      return;
    }

    void fetchNoticesFromBackend({ silent: false });

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchNoticesFromBackend({ silent: true });
      }
    }, NOTICE_POLL_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void fetchNoticesFromBackend({ silent: true });
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [fetchNoticesFromBackend, session]);

  const summary = useMemo(() => {
    let activeCount = 0;
    let expiringSoonCount = 0;
    let expiredCount = 0;

    for (const notice of notices) {
      const info = getNoticeExpirationInfo(notice.expiresAt, now);
      if (info.status === 'active') {
        activeCount += 1;
      } else if (info.status === 'expiring-soon') {
        activeCount += 1;
        expiringSoonCount += 1;
      } else if (info.status === 'expired') {
        expiredCount += 1;
      }
    }

    return {
      activeCount,
      expiringSoonCount,
      expiredCount,
      totalCount: notices.length,
    };
  }, [notices, now]);

  const hasActiveFilters =
    selectedCategory !== 'all' || searchQuery.trim().length > 0 || showExpired;

  const visibleNotices = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const filtered = notices.filter((notice) => {
      if (!showExpired && getNoticeExpirationInfo(notice.expiresAt, now).isExpired) {
        return false;
      }
      if (selectedCategory !== 'all' && notice.category !== selectedCategory) {
        return false;
      }
      if (normalizedQuery.length > 0) {
        const haystack = `${notice.title} ${notice.description} ${notice.createdBy}`.toLowerCase();
        return haystack.includes(normalizedQuery);
      }
      return true;
    });

    return sortNoticesByUrgency(filtered, now);
  }, [notices, showExpired, selectedCategory, searchQuery, now]);

  const openCreateModal = () => {
    setEditingNotice(null);
    setModalMode('create');
  };

  const openEditModal = (notice: Notice) => {
    setEditingNotice(notice);
    setModalMode('edit');
  };

  const closeModal = () => {
    setModalMode(null);
    setEditingNotice(null);
  };

  const handleModalSubmit = async (input: CreateNoticeInput) => {
    if (!session) {
      throw new Error('You must be signed in to modify notices.');
    }

    if (BACKEND_CONNECTED && !session.isLocalPreview) {
      try {
        if (modalMode === 'edit' && editingNotice) {
          await amplifyNoticeService.updateNotice(editingNotice.id, input);
        } else {
          await amplifyNoticeService.createNotice(input);
        }
        setActionError(null);
        await fetchNoticesFromBackend({ silent: true });
        return;
      } catch (error) {
        if (error instanceof NoticeServiceError && error.code === 'SESSION_EXPIRED') {
          handleSessionExpired();
          throw error;
        }
        throw error;
      }
    }

    if (!previewRepo) {
      throw new Error('Local preview repository is unavailable.');
    }

    if (modalMode === 'edit' && editingNotice) {
      previewRepo.updateNotice(editingNotice.id, input, session.userId);
    } else {
      previewRepo.createNotice(input, session.userId);
    }
    setNotices(previewRepo.listNotices());
    setActionError(null);
    setNow(Date.now());
  };

  const handleDeleteNotice = async (notice: Notice) => {
    if (!session) {
      return;
    }

    if (BACKEND_CONNECTED && !session.isLocalPreview) {
      setBusyNoticeId(notice.id);
      try {
        await amplifyNoticeService.deleteNotice(notice.id);
        setActionError(null);
        await fetchNoticesFromBackend({ silent: true });
      } catch (error) {
        if (error instanceof NoticeServiceError && error.code === 'SESSION_EXPIRED') {
          handleSessionExpired();
          return;
        }
        setActionError(error instanceof Error ? error.message : 'Could not delete notice.');
      } finally {
        setBusyNoticeId(null);
      }
      return;
    }

    if (!previewRepo) {
      return;
    }
    try {
      previewRepo.deleteNotice(notice.id, session.userId);
      setNotices(previewRepo.listNotices());
      setActionError(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not delete notice.');
    }
  };

  const handleSignOut = async () => {
    if (!BACKEND_CONNECTED) {
      return;
    }
    try {
      await amplifyAuthService.signOut();
      setSession(null);
      setNotices([]);
      setSyncError(null);
      setActionError(null);
      setAuthNotice('You have signed out.');
      setLastSyncedAt(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Sign-out failed.');
    }
  };

  const handleClearFilters = () => {
    setSelectedCategory('all');
    setSearchQuery('');
    setShowExpired(false);
  };

  if (authChecking) {
    return (
      <div className="auth-shell">
        <div className="auth-card auth-loading">Checking session...</div>
      </div>
    );
  }

  if (BACKEND_CONNECTED && !session) {
    return (
      <AuthScreen
        initialMessage={authNotice}
        onAuthenticated={(activeSession) => {
          setAuthNotice(null);
          setSession(activeSession);
        }}
      />
    );
  }

  const currentUserId = session?.userId ?? LOCAL_PREVIEW_USER_ID;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            <Bell size={22} />
          </div>
          <div>
            <h1 className="brand-title">BriefBeacon</h1>
            <p className="brand-subtitle">
              Time-bounded campus notices with automatic expiration tracking
            </p>
          </div>
        </div>

        <div className="header-actions">
          <span className="mode-pill">
            <ShieldCheck size={14} aria-hidden="true" />
            {BACKEND_CONNECTED
              ? `Local Amplify Gen 3 · ${AMPLIFY_POLICY.plan} (INR ${AMPLIFY_POLICY.monthlyPriceInr}/mo)`
              : `Local UI Preview (Backend Not Connected)`}
          </span>
          {BACKEND_CONNECTED && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void fetchNoticesFromBackend({ silent: true })}
              disabled={isRefreshing || isLoadingNotices}
              title="Refresh notices from PostgreSQL"
            >
              <RefreshCw
                size={15}
                className={isRefreshing ? 'spin' : undefined}
                aria-hidden="true"
              />
              Refresh
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} aria-hidden="true" />
            New Notice
          </button>
          {BACKEND_CONNECTED && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void handleSignOut()}
            >
              <LogOut size={15} aria-hidden="true" />
              Sign Out
            </button>
          )}
        </div>
      </header>

      <div className="policy-banner" role="note">
        {BACKEND_CONNECTED ? (
          <div className="sync-bar">
            <span>
              Signed in as <strong>{session?.email}</strong> · Connected to PostgreSQL{' '}
              <code>public.notices</code> (RLS enforced, polls every 20s while visible).
            </span>
            <span className="sync-timestamp">
              {lastSyncedAt
                ? `Last synced ${new Date(lastSyncedAt).toLocaleTimeString()}`
                : 'Not yet synced'}
            </span>
          </div>
        ) : (
          <div>
            <strong>Backend Not Connected (Local UI Preview):</strong>{' '}
            <code>AMPLIFY_BACKEND_URL</code> and <code>AMPLIFY_BACKEND_PUBLISHABLE_KEY</code> are
            not set, so in-memory sample notices are shown (no LocalStorage or cloud sync). Run{' '}
            <code>aws amplifygen3 local run</code> to connect to PostgreSQL and real authentication.
          </div>
        )}
      </div>

      {syncError && (
        <div className="field-error action-error" role="alert">
          <span>{syncError}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void fetchNoticesFromBackend({ silent: true })}
          >
            Retry
          </button>
        </div>
      )}

      {actionError && (
        <div className="field-error action-error" role="alert">
          <span>{actionError}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setActionError(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      <section className="stats-row" aria-label="Notice summary">
        <div className="stat-card">
          <div className="stat-label">Active Notices</div>
          <div className="stat-value">{summary.activeCount}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Expiring Within 24h</div>
          <div className="stat-value">{summary.expiringSoonCount}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Expired Notices</div>
          <div className="stat-value">{summary.expiredCount}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Showing</div>
          <div className="stat-value">{visibleNotices.length}</div>
        </div>
      </section>

      <section className="controls-bar" aria-label="Filter notices">
        <div className="controls-top">
          <div className="search-wrap">
            <Search size={16} className="search-icon" aria-hidden="true" />
            <input
              type="search"
              className="search-input"
              placeholder="Search notices by title, details, or author..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search notices"
            />
          </div>
          <label className="toggle-expired">
            <input
              type="checkbox"
              checked={showExpired}
              onChange={(e) => setShowExpired(e.target.checked)}
            />
            Show expired
          </label>
        </div>

        <div className="filter-pills" role="group" aria-label="Category filters">
          <button
            type="button"
            className={`pill-btn ${selectedCategory === 'all' ? 'active' : ''}`}
            aria-pressed={selectedCategory === 'all'}
            onClick={() => setSelectedCategory('all')}
          >
            All ({summary.totalCount})
          </button>
          {NOTICE_CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              className={`pill-btn ${selectedCategory === category ? 'active' : ''}`}
              aria-pressed={selectedCategory === category}
              onClick={() => setSelectedCategory(category)}
            >
              {NOTICE_CATEGORY_LABELS[category]}
            </button>
          ))}
        </div>
      </section>

      {isLoadingNotices && notices.length === 0 ? (
        <div className="empty-state">
          <h3>Loading notices...</h3>
          <p>Fetching announcements from local PostgreSQL.</p>
        </div>
      ) : visibleNotices.length === 0 ? (
        <div className="empty-state">
          <h3>No matching notices</h3>
          <p>Try clearing filters, enabling expired notices, or publishing a new notice.</p>
          {hasActiveFilters && (
            <button type="button" className="btn btn-secondary" onClick={handleClearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <main className="notice-grid" aria-label="Notices list">
          {visibleNotices.map((notice) => (
            <NoticeCard
              key={notice.id}
              notice={notice}
              now={now}
              currentUserId={currentUserId}
              isBusy={busyNoticeId === notice.id}
              onEdit={openEditModal}
              onDelete={(item) => void handleDeleteNotice(item)}
            />
          ))}
        </main>
      )}

      <footer className="app-footer">
        <span>Single data model: Notice (8 fields) · PostgreSQL RLS enforced</span>
        <span>Strictly local · INR 0 · No AWS cloud resources provisioned</span>
      </footer>

      {modalMode !== null && (
        <CreateNoticeModal
          mode={modalMode}
          editingNotice={editingNotice}
          onClose={closeModal}
          onSubmit={handleModalSubmit}
        />
      )}
    </div>
  );
}
export default App;
