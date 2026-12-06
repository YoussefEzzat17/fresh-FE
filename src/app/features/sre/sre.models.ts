import { TicketStatus } from '../my-tickets/ticket.models';

/** How urgent an escalation is. Becomes the Azure DevOps work item priority (CRITICAL = 1 … LOW = 4). */
export type EscalationUrgency = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

/**
 * Where the ticket's Azure DevOps work item stands.
 * PENDING: waiting to be sent or being retried (nothing to do). SYNCED: it exists in Azure. FAILED: sending failed 10 times.
 */
export type SyncStatus = 'PENDING' | 'SYNCED' | 'FAILED';

/** POST /api/tickets/{number}/escalation */
export interface EscalateRequest {
  /** What was tried and what failed, 10 to 500 characters. Customer data is removed before it reaches Azure. */
  reason: string;
  urgency: EscalationUrgency;
}

/** GET /api/tickets/{number}/escalation/preview: what escalating would do. Changes nothing. */
export interface EscalationPreviewDto {
  /** True when an incident is open on the ticket's service and error code: the ticket joins its work item. */
  joinsIncident: boolean;
  incidentId: number | null;
  workItemNumber: number | null;
  /** One sentence for the dialog. */
  message: string;
}

/** The ticket's escalation and sync state (GET or POST /api/tickets/{number}/escalation). */
export interface EscalationDto {
  ticketNumber: string;
  ticketStatus: TicketStatus;
  reason: string;
  urgency: EscalationUrgency;
  escalatedAt: string;
  escalatedBy: string;
  syncStatus: SyncStatus;
  /** Text for the sync chip, e.g. "synced", "pending · retrying". */
  syncLabel: string;
  workItemId: number | null;
  azureState: string | null;
  /** Set when the ticket joined an open incident and follows its work item. */
  incidentId: number | null;
  /** One sentence for the agent. */
  message: string;
}

/** GET /api/tickets/{number}/sre-panel: read only. */
export interface SrePanelDto {
  ticketNumber: string;
  ticketStatus: TicketStatus;
  workItemNumber: number | null;
  syncStatus: SyncStatus;
  syncLabel: string;
  revision: number | null;
  incidentId: number | null;
  sreState: string | null;
  owner: string | null;
  latestPublicUpdate: string | null;
  escalationReason: string;
  urgency: EscalationUrgency;
  rcaSummary: string | null;
  /** With SRE, not in an incident, and not asked in the last hour. */
  canAskForUpdate: boolean;
  /** When the one-hour limit opens again. */
  askAgainAt: string | null;
  lastUpdateRequestedAt: string | null;
  /** In Review: the agent calls the customer and confirms or rejects the fix. */
  canConfirmFix: boolean;
}
