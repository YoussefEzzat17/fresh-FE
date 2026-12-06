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
  PAYMENTS: 'Payments',
  CARDS: 'Cards',
  TRANSFERS: 'Transfers',
};

/** "AUTH" → "Login", "CARDS" → "Cards". */
export function serviceLabel(service: string): string {
  return SERVICE_LABEL[service] ?? titleCase(service);
}

/** 7 → "INC-7": keeps incident ids apart from ticket numbers (#2001). */
export function incidentNo(id: number): string {
  return `INC-${id}`;
}

/** Label and colours for each health status. */
export const HEALTH_STATUS: Record<ServiceHealthStatus, { label: string; dot: string; text: string; row: string }> = {
  DOWN: { label: 'Down', dot: 'bg-danger', text: 'text-danger', row: 'bg-danger-tint' },
  DEGRADED: { label: 'Degraded', dot: 'bg-warning', text: 'text-warning', row: 'bg-warning-tint' },
  UNKNOWN: { label: 'No data', dot: 'bg-ink-3', text: 'text-ink-3', row: '' },
  OPERATIONAL: { label: 'Normal', dot: 'bg-success', text: 'text-ink-3', row: '' },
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
