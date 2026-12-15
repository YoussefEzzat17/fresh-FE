import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { BACKGROUND } from '../../core/theme/auth/auth.interceptor';
import { PageResponse } from '../my-tickets/ticket.models';
import { titleCase } from '../my-tickets/ticket.service';
import {
  IncidentDto,
  IncidentFilter,
  IncidentTicketDto,
  ServiceHealthResponse,
  ServiceHealthStatus,
} from './incident.models';

/** How each service reads on screen. Any other code is title-cased. */
const SERVICE_LABEL: Record<string, string> = {
  AUTH: 'Login',
  OTP: 'OTP',
  PAYMENTS: 'Payments',
  CARDS: 'Cards',
  TRANSFERS: 'Transfers',
};

/**
 * The order of the rows in the Service health card: always the same, so agents learn where to look.
 * OTP is not in GET /api/service-health yet: until the server sends it, its row says "Not monitored".
 */
export const HEALTH_SERVICES: { id: string; icon: string }[] = [
  { id: 'AUTH', icon: 'pi-sign-in' },
  { id: 'OTP', icon: 'pi-key' },
  { id: 'PAYMENTS', icon: 'pi-wallet' },
  { id: 'CARDS', icon: 'pi-credit-card' },
  { id: 'TRANSFERS', icon: 'pi-arrow-right-arrow-left' },
];

/** "AUTH" → "Login", "CARDS" → "Cards". */
export function serviceLabel(service: string): string {
  return SERVICE_LABEL[service] ?? titleCase(service);
}

/** 7 → "INC-7": keeps incident ids apart from ticket numbers (#2001). */
export function incidentNo(id: number): string {
  return `INC-${id}`;
}

/** Label and colours for each health status. */
export const HEALTH_STATUS: Record<
  ServiceHealthStatus,
  { label: string; dot: string; text: string; row: string; icon: string; pill: string; meaning: string }
> = {
  DOWN: {
    label: 'Down', dot: 'bg-danger', text: 'text-danger', row: 'bg-danger-tint', icon: 'pi-times-circle',
    pill: 'bg-danger text-white', meaning: 'Known outage (open incident). Tell the caller the team is on it.',
  },
  DEGRADED: {
    label: 'Degraded', dot: 'bg-warning', text: 'text-warning', row: 'bg-warning-tint', icon: 'pi-exclamation-triangle',
    pill: 'bg-warning-tint text-warning ring-1 ring-warning/40', meaning: 'Many customers are getting errors. Watch for more calls.',
  },
  UNKNOWN: {
    label: 'No data', dot: 'bg-ink-3', text: 'text-ink-3', row: '', icon: 'pi-question-circle',
    pill: 'bg-page text-ink-3 ring-1 ring-line-2', meaning: "The monitor hasn't checked recently. Don't rely on it.",
  },
  OPERATIONAL: {
    label: 'Normal', dot: 'bg-success', text: 'text-ink-3', row: '', icon: 'pi-check-circle',
    pill: 'bg-success-tint text-success', meaning: 'Working. A problem is likely on the caller\'s side.',
  },
};

/** Incidents and service health. Agents only (403 for the other roles). */
@Injectable({ providedIn: 'root' })
export class IncidentService {
  private http = inject(HttpClient);

  /**
   * GET /api/incidents: newest first, OPEN by default.
   * background = true when a timer calls it: a 401 then won't refresh the session.
   */
  incidents(status: IncidentFilter = 'OPEN', background = false, page = 0, size = 20) {
    return this.http.get<PageResponse<IncidentDto>>(`/api/incidents`, {
      params: { status, page, size },
      context: new HttpContext().set(BACKGROUND, background),
    });
  }

  /** GET /api/incidents/{id} */
  incident(id: number) {
    return this.http.get<IncidentDto>(`/api/incidents/${id}`);
  }

  /** GET /api/incidents/{id}/tickets: in the order they were linked. */
  incidentTickets(id: number) {
    return this.http.get<IncidentTicketDto[]>(`/api/incidents/${id}/tickets`);
  }

  /** GET /api/service-health: eight rows, worst first. */
  serviceHealth(background = false) {
    return this.http.get<ServiceHealthResponse>(`/api/service-health`, {
      context: new HttpContext().set(BACKGROUND, background),
    });
  }
}
