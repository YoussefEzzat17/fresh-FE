import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ticketNo } from '../my-tickets/ticket.service';
import { CompletedRunDto, GuideRunDto, GuideRunStatus, OutcomeType, RecommendedGuideDto } from './guide.models';

/** Label and colours for each outcome. */
export const OUTCOME: Record<OutcomeType, { label: string; result: string; tone: string; icon: string }> = {
  RESOLVED: { label: 'Resolved', result: 'The ticket moves to Resolved.', tone: 'bg-success-tint text-success', icon: 'pi-check-circle' },
  FOLLOW_UP: { label: 'Follow up', result: 'The ticket waits on the customer; the SLA pauses.', tone: 'bg-warning-tint text-warning', icon: 'pi-clock' },
  ESCALATE: { label: 'Escalate', result: 'The ticket is handed to SRE.', tone: 'bg-sre-tint text-sre', icon: 'pi-server' },
};

export const RUN_STATUS: Record<GuideRunStatus, string> = {
  IN_PROGRESS: 'In progress',
  OUTCOME_REACHED: 'Outcome reached',
  COMPLETED: 'Completed',
  ABANDONED: 'Abandoned',
};

/** Troubleshooting guides, run one question at a time on a ticket (Agents only). */
@Injectable({ providedIn: 'root' })
export class GuideService {
  private http = inject(HttpClient);
  private base = '/api/guide-runs';

  /** Live guides that fit the ticket, error-code matches first. Empty: follow the ticket's next action. */
  recommended(ticketNumber: string) {
    return this.http.get<RecommendedGuideDto[]>('/api/guides/recommended', { params: { ticket: ticketNo(ticketNumber) } });
  }

  /** Every run on the ticket, newest first. */
  runs(ticketNumber: string) {
    return this.http.get<GuideRunDto[]>(this.base, { params: { ticket: ticketNo(ticketNumber) } });
  }

  /** Starts the guide's live version; the ticket moves to Troubleshooting. */
  start(guideId: number, ticketNumber: string) {
    return this.http.post<GuideRunDto>(this.base, { guideId, ticketNumber: Number(ticketNo(ticketNumber)) });
  }

  get(id: number) {
    return this.http.get<GuideRunDto>(`${this.base}/${id}`);
  }

  answer(id: number, stepKey: string, answerKey: string) {
    return this.http.post<GuideRunDto>(`${this.base}/${id}/answers`, { stepKey, answerKey });
  }

  /** Back to the step at this 1-based position (its answer and the ones after it are dropped). */
  back(id: number, position: number) {
    return this.http.delete<GuideRunDto>(`${this.base}/${id}/answers/${position}`);
  }

  /** Applies the outcome to the ticket and logs the customer script. */
  complete(id: number, notes?: string) {
    return this.http.post<CompletedRunDto>(`${this.base}/${id}/complete`, notes ? { notes } : {});
  }

  /** After a run: report one of its steps as wrong or unclear (for the Guide Admin). */
  flag(id: number, stepKey: string, comment: string) {
    return this.http.post<unknown>(`${this.base}/${id}/flags`, { stepKey, comment });
  }
}
