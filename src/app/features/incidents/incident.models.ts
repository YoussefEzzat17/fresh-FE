import { ApiPlatform, ApiPriority, TicketStatus } from '../my-tickets/ticket.models';

// ---------- incidents (GET /api/incidents) ----------

/**
 * Where a grouped outage stands.
 * OPEN: customers are still hitting it, and new matching tickets join it. SRE_FIXED: SRE reported a fix. RESOLVED: over.
 */
export type IncidentStatus = 'OPEN' | 'SRE_FIXED' | 'RESOLVED';
/** The status filter of GET /api/incidents. */
export type IncidentFilter = IncidentStatus | 'ALL';

/** One outage: many customers hitting the same error on the same service and platform. */
export interface IncidentDto {
  id: number;
  errorCode: string;
  platform: ApiPlatform;
  /** AUTH, PAYMENTS, CARDS or TRANSFERS. */
  service: string;
  status: IncidentStatus;
  /** Different customers behind the linked tickets. */
  affectedCustomerCount: number;
  /** Tickets linked to this incident. */
  ticketCount: number;
  firstOccurredAt: string;
  lastOccurredAt: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

/** A ticket linked to an incident (GET /api/incidents/{id}/tickets). */
export interface IncidentTicketDto {
  ticketNumber: number;
  title: string;
  customerCif: string;
  customerName: string;
  categoryCode: string;
  priority: ApiPriority;
  status: TicketStatus;
  createdAt: string;
  linkedAt: string;
}

// ---------- service health (GET /api/service-health) ----------

/**
 * DOWN: an open incident still has a ticket that is not resolved or closed.
 * DEGRADED: at least minCustomers different customers hit an error in the last windowMinutes.
 * UNKNOWN: neither, and the monitor job has not run in the last 5 minutes.
 * OPERATIONAL: no reported problem.
 */
export type ServiceHealthStatus = 'OPERATIONAL' | 'DEGRADED' | 'DOWN' | 'UNKNOWN';

/** An open auto-created ticket that is CRITICAL or past its SLA: shown so the agent notices it. */
export interface ServiceHealthNotice {
  ticketNumber: number;
  critical: boolean;
  slaBreached: boolean;
}

/** One service on one platform. */
export interface ServiceHealthRow {
  service: string;
  platform: ApiPlatform;
  status: ServiceHealthStatus;
  /** Different customers with any error in the window. */
  distinctCustomers: number;
  openIncidentIds: number[];
  notices: ServiceHealthNotice[];
}

/** Always eight rows (4 services × MOBILE/WEB), worst status first. */
export interface ServiceHealthResponse {
  services: ServiceHealthRow[];
  /** When this answer was built. */
  evaluatedAt: string;
  /** True when the monitor job has not run in the last 5 minutes: healthy-looking rows are UNKNOWN. */
  dataStale: boolean;
  monitorLastActivityAt: string | null;
  /** The DEGRADED window, in minutes. */
  windowMinutes: number;
  /** Customers in that window that make a row DEGRADED. */
  minCustomers: number;
}
