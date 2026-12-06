import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ticketNo } from '../my-tickets/ticket.service';
import { EscalateRequest, EscalationDto, EscalationPreviewDto, EscalationUrgency, SrePanelDto, SyncStatus } from './sre.models';

/** Urgency buttons, highest first. */
export const URGENCIES: { id: EscalationUrgency; label: string }[] = [
  { id: 'CRITICAL', label: 'Critical' },
  { id: 'HIGH', label: 'High' },
  { id: 'MEDIUM', label: 'Medium' },
  { id: 'LOW', label: 'Low' },
];

/** Colours of the sync chip. */
export const SYNC_TONE: Record<SyncStatus, string> = {
  SYNCED: 'bg-success-tint text-success',
  PENDING: 'bg-warning-tint text-warning',
  FAILED: 'bg-danger-tint text-danger',
};

/** Escalation to SRE in Azure DevOps (Agents only). */
@Injectable({ providedIn: 'root' })
export class SreService {
  private http = inject(HttpClient);

  private url(number: string | number) {
    return `/api/tickets/${encodeURIComponent(ticketNo(String(number)))}`;
  }

  /** For the dialog, before the agent confirms: will it join an open incident's work item? */
  preview(number: string | number) {
    return this.http.get<EscalationPreviewDto>(`${this.url(number)}/escalation/preview`);
  }

  /** Troubleshooting → Escalated; the work item is queued in the background. */
  escalate(number: string | number, body: EscalateRequest) {
    return this.http.post<EscalationDto>(`${this.url(number)}/escalation`, body);
  }

  /** The escalation and its sync state (404 ESCALATION_NOT_FOUND when not escalated). */
  escalation(number: string | number) {
    return this.http.get<EscalationDto>(`${this.url(number)}/escalation`);
  }

  /** The read-only SRE panel (404 ESCALATION_NOT_FOUND when not escalated). */
  panel(number: string | number) {
    return this.http.get<SrePanelDto>(`${this.url(number)}/sre-panel`);
  }

  /** "Ask SRE for update": once an hour, With SRE and not in an incident. Returns the panel. */
  askForUpdate(number: string | number, note?: string) {
    return this.http.post<SrePanelDto>(`${this.url(number)}/sre-update-requests`, { note: note || null });
  }
}
