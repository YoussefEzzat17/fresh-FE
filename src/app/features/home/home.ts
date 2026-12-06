import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { EMPTY, catchError, switchMap, tap, timer } from 'rxjs';
import { DsPriorityBadge, DsSlaState } from '../../shared/ui';
import { AuthService } from '../../core/theme/auth/auth.service';
import {
  ORIGIN_LABEL,
  SLA_STATE,
  TICKET_STATUS,
  TicketService,
  readApiError,
  ticketNo,
  titleCase,
  toDsPriority,
} from '../my-tickets/ticket.service';
import { OpenByCategoryResponse, QueueChip, QueueResponse, QueueTicket } from '../my-tickets/ticket.models';
import { HEALTH_STATUS, IncidentService, incidentNo, serviceLabel } from '../incidents/incident.service';
import { IncidentDto, ServiceHealthResponse, ServiceHealthRow } from '../incidents/incident.models';

/** Refresh the queue every minute so SLA labels stay fresh. */
const REFRESH_MS = 60_000;

const CHIPS: { id: QueueChip; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'AT_RISK', label: 'At risk' },
  { id: 'IN_REVIEW', label: 'Confirm fix' }, // the API calls this chip IN_REVIEW
  { id: 'AUTO_CREATED', label: 'Auto-created' },
];

@Component({
  selector: 'app-home',
  imports: [DatePipe, RouterLink, DsPriorityBadge],
  templateUrl: './home.html',
})
export class Home {
  private auth = inject(AuthService);
  private incidentApi = inject(IncidentService);
  private api = inject(TicketService);

  /** "mona" → "Mona": the first name with a capital first letter. */
  firstName = computed(() => {
    const first = this.auth.user()?.name.split(' ')[0] ?? '';
    return first.charAt(0).toUpperCase() + first.slice(1);
  });
  greeting = signal(greetingFor(new Date().getHours()));

  // ---------- known issue banner (GET /api/incidents, OPEN only) ----------
  /** Open incidents, newest first. */
  incidents = signal<IncidentDto[]>([]);
  /** The newest one is the banner; the others are counted under it. */
  incident = computed(() => this.incidents()[0]);
  moreIncidents = computed(() => Math.max(0, this.incidents().length - 1));

  // ---------- my open tickets by category (GET /api/tickets/open-by-category) ----------
  byCategory = signal<OpenByCategoryResponse | null>(null);
  /** The biggest count, for the bar widths. */
  maxCategory = computed(() => Math.max(1, ...(this.byCategory()?.categories ?? []).map(c => c.openCount)));

  // ---------- service health (GET /api/service-health) ----------
  health = signal<ServiceHealthResponse | null>(null);
  healthError = signal('');

  // ---------- queue (from the server) ----------
  filter = signal<QueueChip>('ALL');
  queue = signal<QueueResponse | null>(null);
  loading = signal(true);
  error = signal('');

  constructor() {
    // A new chip → load it now, then again every minute.
    // switchMap drops the old chip's timer when the agent picks another chip.
    toObservable(this.filter)
      .pipe(
        tap(() => this.loading.set(true)),
        switchMap(chip =>
          timer(0, REFRESH_MS).pipe(
            // i = 0: the agent opened Home or picked a chip. i > 0: the timer, in the background.
            switchMap(i =>
              this.api.queue(chip, i > 0).pipe(
                catchError(err => {
                  // A failed background refresh keeps the last queue on screen, with no red message.
                  if (i === 0) this.error.set(readApiError(err).message);
                  this.loading.set(false);
                  return EMPTY;
                }),
              ),
            ),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(res => {
        this.queue.set(res);
        this.error.set('');
        this.loading.set(false);
      });

    // Incidents and service health: now, then every minute (the monitor job runs every minute).
    // After the first load they are background requests, so an idle agent's session still ends.
    timer(0, REFRESH_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(i => {
        const background = i > 0;
        this.incidentApi.incidents('OPEN', background).subscribe({
          next: page => this.incidents.set(page.items),
          error: () => {}, // no banner is the safe fallback; the queue still works
        });
        this.api.openByCategory(background).subscribe({
          next: r => this.byCategory.set(r),
          error: () => {}, // the card just stays hidden
        });
        this.incidentApi.serviceHealth(background).subscribe({
          next: h => {
            this.health.set(h);
            this.healthError.set('');
          },
          // A failed refresh keeps the last rows; only the first load shows the error.
          error: err => {
            if (!this.health()) this.healthError.set(readApiError(err).message);
          },
        });
      });
  }

  /** Chip counts come from the server and stay the same whichever chip is selected. */
  filters = computed(() => {
    const counts = this.queue()?.counts;
    return CHIPS.map(c => ({ ...c, count: counts?.[c.id] ?? 0 }));
  });

  /** Already ordered by the server: confirm-fix first, paused last, highest SLA % in between. */
  visible = computed(() => this.queue()?.tickets ?? []);
  shown = computed(() => this.visible().slice(0, 8));

  // ---------- side ----------
  healthStatus = HEALTH_STATUS;
  serviceLabel = serviceLabel;
  incidentNo = incidentNo;
  platformLabel = titleCase;

  /** What a health row says on the right. */
  healthDetail(row: ServiceHealthRow): string {
    switch (row.status) {
      case 'DOWN':
        return row.openIncidentIds.length ? `Down · ${row.openIncidentIds.map(incidentNo).join(', ')}` : 'Down';
      case 'DEGRADED':
        return `${row.distinctCustomers} ${row.distinctCustomers === 1 ? 'customer' : 'customers'} / ${this.health()?.windowMinutes ?? 15}m`;
      default:
        return HEALTH_STATUS[row.status].label;
    }
  }

  attention = computed(() => {
    const items: { text: string; tone: 'bad' | 'info'; link: string }[] = [];
    for (const t of this.visible()) {
      if (t.slaState === 'BREACHED') items.push({ text: `SLA breached on ${t.number}`, tone: 'bad', link: this.link(t) });
    }
    for (const t of this.visible()) {
      if (t.status === 'IN_REVIEW') items.push({ text: `SRE fixed ${t.number} — confirm the fix`, tone: 'info', link: this.link(t) });
    }
    // Auto-created tickets the health panel flags (CRITICAL or past SLA), unless the queue already listed them.
    const listed = new Set(items.map(a => a.link));
    for (const row of this.health()?.services ?? []) {
      for (const n of row.notices) {
        const link = `/tickets/${n.ticketNumber}`;
        if (listed.has(link)) continue;
        listed.add(link);
        const why = n.slaBreached ? 'SLA breached' : 'critical';
        items.push({ text: `Auto-created #${n.ticketNumber} is ${why} (${serviceLabel(row.service)} · ${titleCase(row.platform)})`, tone: 'bad', link });
      }
    }
    for (const inc of this.incidents()) {
      items.push({
        text: `Known issue ${incidentNo(inc.id)}: ${inc.errorCode} on ${serviceLabel(inc.service)} · ${titleCase(inc.platform)}`,
        tone: 'bad',
        link: '/tickets',
      });
    }
    return items;
  });

  /** How many attention items show before "Read more". */
  private readonly ATTENTION_LIMIT = 4;
  /** True after "Read more": every item shows. */
  attentionExpanded = signal(false);

  /** The items on screen: the first 4, or all of them once expanded. */
  shownAttention = computed(() =>
    this.attentionExpanded() ? this.attention() : this.attention().slice(0, this.ATTENTION_LIMIT),
  );
  /** How many are hidden behind "Read more". */
  hiddenAttention = computed(() => Math.max(0, this.attention().length - this.ATTENTION_LIMIT));

  status = TICKET_STATUS;
  originLabel = ORIGIN_LABEL;
  priority = toDsPriority;
  slaState = (t: QueueTicket): DsSlaState => SLA_STATE[t.slaState];

  link(t: QueueTicket) {
    return `/tickets/${ticketNo(t.number)}`;
  }

  customerLine(t: QueueTicket) {
    return [t.customerName, titleCase(t.segment), titleCase(t.platform)].join(' · ');
  }

  slaClass(state: DsSlaState) {
    return {
      ok: 'bg-success-tint text-success',
      'at-risk': 'bg-warning-tint text-warning',
      breached: 'bg-danger-tint text-danger',
      paused: 'bg-page text-ink-3',
    }[state];
  }

  /** Icon tile colour: red for breached, purple while SRE owns it, amber to confirm, blue otherwise. */
  tileClass(t: QueueTicket) {
    if (t.slaState === 'BREACHED') return 'bg-danger-tint text-danger';
    if (t.status === 'ESCALATED' || t.status === 'WITH_SRE') return 'bg-sre-tint text-sre';
    if (t.status === 'IN_REVIEW') return 'bg-warning-tint text-warning';
    return 'bg-blue-50 text-brand';
  }
}

function greetingFor(hour: number) {
  return hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
}
