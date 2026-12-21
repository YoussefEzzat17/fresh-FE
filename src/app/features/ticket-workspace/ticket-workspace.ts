import { Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EMPTY, catchError, finalize, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { DsPriorityBadge, DsSlaMeter, DsStatusPill } from '../../shared/ui';
import { CustomerService } from '../customer-search/customer.service';
import {
  ORIGIN_LABEL,
  SLA_STATE,
  STEP_LABEL,
  TICKET_STATUS,
  TicketService,
  historyText,
  isButtonStep,
  isDone,
  readApiError,
  titleCase,
  toDsPriority,
} from '../my-tickets/ticket.service';
import { CustomerActivityEvent } from '../customer-search/customer.models';
import { ContactDto, HistoryItem, TicketDto, TicketStatus, TicketStep } from '../my-tickets/ticket.models';
import { EscalateDialog } from '../sre/escalate-dialog/escalate-dialog';
import { SrePanel } from '../sre/sre-panel/sre-panel';
import { GuidePanel } from '../guides/guide-panel/guide-panel';
import { EscalationDto } from '../sre/sre.models';

type Tab = 'work' | 'timeline' | 'contact' | 'audit';

/** These steps get the filled (primary) button; the others are outlined. */
const PRIMARY: TicketStep[] = ['PICK_UP_TICKET', 'DETAILS_RECEIVED', 'APPLY_FIX', 'ARCHIVE', 'REVIEWER_APPROVES'];
/** The SRE side of the ticket, in order. */
const SRE_STEPS: TicketStatus[] = ['ESCALATED', 'WITH_SRE', 'SRE_FIXED', 'IN_REVIEW', 'RESOLVED'];

@Component({
  selector: 'app-ticket-workspace',
  imports: [DatePipe, RouterLink, ReactiveFormsModule, DsPriorityBadge, DsSlaMeter, DsStatusPill, EscalateDialog, SrePanel, GuidePanel],
  templateUrl: './ticket-workspace.html',
})
export class TicketWorkspace {
  private api = inject(TicketService);
  private customers = inject(CustomerService);

  /** From the URL /tickets/:id — the ticket number without "#". */
  id = input.required<string>();

  // ---------- ticket ----------
  ticket = signal<TicketDto | null>(null);
  state = signal<'loading' | 'ready' | 'not-found' | 'error'>('loading');
  loadError = signal('');

  // ---------- tabs ----------
  tab = signal<Tab>('work');
  timeline = signal<HistoryItem[]>([]);
  audit = signal<HistoryItem[]>([]);
  contacts = signal<ContactDto[]>([]);
  /** True until the first timeline/audit answer for this ticket: the tabs show a spinner, not "No records". */
  historyLoading = signal(true);
  contactsLoading = signal(true);

  // ---------- status change ----------
  busy = signal(false);
  actionError = signal('');
  reason = new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] });

  // ---------- escalation to SRE ----------
  showEscalate = signal(false);
  /** The sentence the server sent back after escalating ("Sent to SRE …" or "pending · retrying"). */
  escalationMessage = signal('');

  // ---------- contact note ----------
  note = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.minLength(5), Validators.maxLength(2000)],
  });
  noteSaving = signal(false);
  noteSaved = signal(false);
  noteError = signal('');

  // ---------- helpers for the template ----------
  statusInfo = TICKET_STATUS;
  originLabel = ORIGIN_LABEL;
  historyText = historyText;
  titleCase = titleCase;
  priority = toDsPriority;

  constructor() {
    // Every time the :id in the URL changes → load that ticket.
    // switchMap cancels the old request if the agent jumps to another ticket.
    toObservable(this.id)
      .pipe(
        tap(() => {
          this.state.set('loading');
          this.ticket.set(null);
          this.timeline.set([]);
          this.audit.set([]);
          this.contacts.set([]);
          // The tabs only need the number from the URL: load them now, at the same time as the ticket.
          this.historyLoading.set(true);
          this.contactsLoading.set(true);
          this.loadHistory();
          this.loadContacts();
        }),
        switchMap(id =>
          this.api.get(id).pipe(
            catchError(err => {
              const e = readApiError(err);
              this.state.set(e.status === 404 || e.status === 400 ? 'not-found' : 'error');
              this.loadError.set(e.message);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(t => {
        this.ticket.set(t);
        this.state.set('ready');
      });

    // Once the ticket is known, load its customer's failed events. A new customer cancels the old request.
    toObservable(computed(() => this.ticket()?.customerCif ?? null))
      .pipe(
        tap(() => {
          this.failedActivity.set([]);
          this.failedState.set('loading');
        }),
        switchMap(cif =>
          cif
            ? this.customers.activity(cif, { range: 'LAST_7_DAYS', failuresOnly: true }).pipe(
                catchError(err => {
                  this.failedState.set(readApiError(err).status === 403 ? 'locked' : 'error');
                  return EMPTY;
                }),
              )
            : EMPTY,
        ),
        takeUntilDestroyed(),
      )
      .subscribe(r => {
        this.failedActivity.set(r.events.filter(e => e.failure).slice(0, 3));
        this.failedState.set('ready');
      });
  }

  // ---------- derived ----------
  verified = computed(() => {
    const t = this.ticket();
    return !!t?.customerCif && this.customers.isVerified(t.customerCif);
  });

  sla = computed(() => {
    const t = this.ticket();
    if (!t) return undefined;
    return { state: SLA_STATE[t.slaState], label: t.slaLabel, progress: t.slaPercentUsed, raw: t.slaState };
  });

  /** The buttons: exactly the steps the server says this user can take now, in the server's order. */
  actions = computed(() => {
    const steps = (this.ticket()?.availableSteps ?? []).filter(isButtonStep);
    return steps.map(step => ({
      step,
      label: STEP_LABEL[step],
      primary: PRIMARY.includes(step) || steps.length === 1,
    }));
  });

  /** Only a ticket in Troubleshooting can be escalated (POST …/escalation). */
  canEscalate = computed(() => this.ticket()?.status === 'TROUBLESHOOTING');
  /** The server's pinned next action is ESCALATE: the Escalate button is the main one. */
  escalateIsNext = computed(() => this.ticket()?.nextAction === 'ESCALATE');
  /** Escalated at some point: the SRE panel has something to show. */
  wasEscalated = computed(() => {
    const s = this.ticket()?.status;
    return !!s && !['NEW', 'TROUBLESHOOTING', 'WAITING_ON_CUSTOMER'].includes(s);
  });

  done = computed(() => {
    const t = this.ticket();
    return !!t && isDone(t.status);
  });

  /** SRE progress, shown while SRE owns the ticket. */
  sreSteps = computed(() => {
    const status = this.ticket()?.status;
    // REOPENED = the reviewer rejected the fix; the system sends it back to SRE (FIX_FAILED → WITH_SRE).
    const current = status === 'REOPENED' ? SRE_STEPS.indexOf('WITH_SRE') : status ? SRE_STEPS.indexOf(status) : -1;
    if (current === -1 || status === 'RESOLVED') return null;
    return SRE_STEPS.map((s, i) => ({
      label: TICKET_STATUS[s].label,
      state: i < current ? 'done' : i === current ? 'current' : 'todo',
    })) as { label: string; state: 'done' | 'current' | 'todo' }[];
  });

  /** The customer's latest failed events (GET /api/customers/{cif}/activity, last 7 days). */
  failedActivity = signal<CustomerActivityEvent[]>([]);
  /** 'locked' = the caller is not verified, so the server refuses (403) to show the logs. */
  failedState = signal<'loading' | 'ready' | 'locked' | 'error'>('loading');

  notePlaceholder = computed(
    () => `e.g. Called ${this.ticket()?.customerName?.split(' ')[0] ?? 'the customer'}, asked them to retry while on the call.`,
  );

  // ---------- actions ----------
  takeStep(step: TicketStep) {
    if (this.busy() || this.reason.invalid) return;
    const reason = this.reason.value.trim() || undefined;

    // The server refuses a rejection without a reason (422 REASON_REQUIRED); say it before sending.
    if (step === 'REVIEWER_REJECTS' && !reason) {
      this.actionError.set('Write why you reject the fix in the reason box.');
      return;
    }

    this.busy.set(true);
    this.actionError.set('');
    this.api
      .takeStep(this.id(), step, reason)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: t => {
          this.ticket.set(t); // the response is the updated ticket — no second GET
          this.reason.reset();
          this.loadHistory();
        },
        error: err => {
          const e = readApiError(err);
          // 409 DATA_CONFLICT: someone else moved the ticket. Show the latest version.
          if (e.code === 'DATA_CONFLICT') this.reload();
          this.actionError.set(e.message);
        },
      });
  }

  onEscalated(e: EscalationDto) {
    this.showEscalate.set(false);
    this.escalationMessage.set(e.message);
    this.refreshAll();
  }

  /** A guide started or finished, or the ticket was escalated: the ticket, its tabs and contacts changed. */
  refreshAll() {
    this.reload();
    this.loadContacts();
  }

  /** Load the ticket again (after someone else changed it). */
  private reload() {
    this.api.get(this.id()).subscribe({ next: t => this.ticket.set(t), error: () => {} });
    this.loadHistory();
  }

  addNote() {
    if (this.note.invalid) {
      this.note.markAsTouched();
      return;
    }
    if (this.noteSaving()) return;
    this.noteSaving.set(true);
    this.noteError.set('');

    this.api
      .addContact(this.id(), this.note.value.trim())
      .pipe(finalize(() => this.noteSaving.set(false)))
      .subscribe({
        next: contact => {
          this.contacts.update(list => [contact, ...list]); // newest first, like the server
          this.note.reset();
          this.noteSaved.set(true);
          this.loadHistory(); // the audit tab gets CUSTOMER_CONTACTED
        },
        error: err => this.noteError.set(readApiError(err).message),
      });
  }

  noteInvalid() {
    return this.note.invalid && this.note.touched;
  }

  // ---------- loading the tabs ----------
  private loadHistory() {
    const id = this.id();
    // Both answers arrive in either order; the spinner stops when both are in.
    forkJoin([
      this.api.timeline(id).pipe(map(r => r.items), catchError(() => of([] as HistoryItem[]))),
      this.api.audit(id).pipe(map(r => r.items), catchError(() => of([] as HistoryItem[]))),
    ]).subscribe(([timeline, audit]) => {
      if (id !== this.id()) return; // the agent already moved to another ticket
      this.timeline.set(timeline);
      this.audit.set(audit);
      this.historyLoading.set(false);
    });
  }

  private loadContacts() {
    const id = this.id();
    this.api
      .contacts(id)
      .pipe(map(r => r.items), catchError(() => of([] as ContactDto[])))
      .subscribe(items => {
        if (id !== this.id()) return;
        this.contacts.set(items);
        this.contactsLoading.set(false);
      });
  }
}