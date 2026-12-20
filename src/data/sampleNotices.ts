import type { Notice } from '../types/notice';
import { DAY_MS, HOUR_MS } from '../utils/expiration';

/**
 * In-memory sample notices shown ONLY when AMPLIFY_BACKEND_URL /
 * AMPLIFY_BACKEND_PUBLISHABLE_KEY are not configured (unconnected UI preview).
 * Never used when the AWS Amplify Gen 3 backend is connected.
 */
export function createSampleNotices(referenceNow: number = Date.now()): Notice[] {
  const iso = (offsetMs: number): string => new Date(referenceNow + offsetMs).toISOString();

  return [
    {
      id: 'local-notice-001',
      title: 'Campus Placement Drive: Pre-Placement Talk',
      description:
        'Final-year students registered for the December drive should assemble in Auditorium B by 09:30 with college ID cards.',
      category: 'placement',
      expiresAt: iso(6 * HOUR_MS),
      createdAt: iso(-5 * HOUR_MS),
      updatedAt: iso(-5 * HOUR_MS),
      createdBy: 'placement-cell@local.preview',
    },
    {
      id: 'local-notice-002',
      title: 'Database Systems Project Milestone 1 Submission Window',
      description:
        'Upload your ER diagram PDF and SQL migration script to the course portal before the deadline. Late submissions follow the syllabus rubric.',
      category: 'academic',
      expiresAt: iso(2 * DAY_MS + 4 * HOUR_MS),
      createdAt: iso(-1 * DAY_MS),
      updatedAt: iso(-1 * DAY_MS),
      createdBy: 'cs-dept@local.preview',
    },
    {
      id: 'local-notice-003',
      title: 'Open Source Study Jam: Local PostgreSQL & RLS',
      description:
        'Hands-on walkthrough covering row-level security policies, least-privilege SQL grants, and containerized local backends with Docker.',
      category: 'events',
      expiresAt: iso(4 * DAY_MS + 2 * HOUR_MS),
      createdAt: iso(-12 * HOUR_MS),
      updatedAt: iso(-12 * HOUR_MS),
      createdBy: 'acm-chapter@local.preview',
    },
    {
      id: 'local-notice-004',
      title: 'Library Reading Room Extended Hours',
      description:
        'The quiet wing on Floor 2 will remain open until 22:30 through Friday to support mid-semester project teams.',
      category: 'general',
      expiresAt: iso(18 * HOUR_MS),
      createdAt: iso(-2 * DAY_MS),
      updatedAt: iso(-2 * DAY_MS),
      createdBy: 'library-desk@local.preview',
    },
    {
      id: 'local-notice-005',
      title: 'Semester Hackathon Team Registration (Closed)',
      description:
        'Team registrations for the winter hackathon have concluded. Shortlisted teams will receive schedule updates via email.',
      category: 'events',
      expiresAt: iso(-3 * HOUR_MS),
      createdAt: iso(-3 * DAY_MS),
      updatedAt: iso(-6 * HOUR_MS),
      createdBy: 'student-council@local.preview',
    },
  ];
}
