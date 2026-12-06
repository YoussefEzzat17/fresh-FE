import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { catchError, finalize, of, switchMap, tap } from 'rxjs';
import { TicketStatus } from '../../my-tickets/ticket.models';
import { readApiError, titleCase } from '../../my-tickets/ticket.service';
import { incidentNo } from '../../incidents/incident.service';
import { SrePanelDto } from '../sre.models';
import { SreService, SYNC_TONE } from '../sre.service';

/**
 * The read-only SRE panel (GET …/sre-panel): work item, sync state, SRE state and owner,
 * SRE's latest public update and RCA. Also "Ask SRE for update" (once an hour).
 * Shows nothing for a ticket that was never escalated.
 */
@Component({
  selector: 'app-sre-panel',
  imports: [DatePipe, ReactiveFormsModule],
  templateUrl: './sre-panel.html',
})
export class SrePanel {
  private sre = inject(SreService);

  ticketNumber = input.required<string>();
  /** Reload when the ticket moves (e.g. Escalated → With SRE). */
  status = input.required<TicketStatus>();

  panel = signal<SrePanelDto | null>(null);
  state = signal<'loading' | 'ready' | 'none' | 'error'>('loading');
  loadError = signal('');

  // ---------- Ask SRE for update ----------
  asking = signal(false);
  showAsk = signal(false);
  askError = signal('');
  askSent = signal(false);
  /** From a 429: when asking opens again. */
  retryAt = signal<string | null>(null);
  note = new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] });

  syncTone = SYNC_TONE;
  incidentNo = incidentNo;
  titleCase = titleCase;

  /** When the button opens again: from the panel, or from the last 429. */
  askAgainAt = computed(() => this.retryAt() ?? this.panel()?.askAgainAt ?? null);

  private key = computed(() => `${this.ticketNumber()}|${this.status()}`);

  constructor() {
    toObservable(this.key)
      .pipe(
        tap(() => this.state.set(this.panel() ? 'ready' : 'loading')),
        switchMap(() =>
          this.sre.panel(this.ticketNumber()).pipe(
            catchError(err => {
              const e = readApiError(err);
              // Not escalated: no panel, not an error.
              this.state.set(e.status === 404 ? 'none' : 'error');
              this.loadError.set(e.message);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(p => {
        if (!p) return;
        this.panel.set(p);
        this.state.set('ready');
      });
  }

  ask() {
    if (this.note.invalid || this.asking()) return;
    this.asking.set(true);
    this.askError.set('');
    this.sre
      .askForUpdate(this.ticketNumber(), this.note.value.trim())
      .pipe(finalize(() => this.asking.set(false)))
      .subscribe({
        next: p => {
          this.panel.set(p);
          this.note.reset();
          this.showAsk.set(false);
          this.askSent.set(true);
        },
        error: err => {
          const e = readApiError(err);
          // 429 SRE_UPDATE_TOO_SOON carries retryAt; 422 SRE_UPDATE_NOT_ALLOWED says why.
          if (err instanceof HttpErrorResponse && err.error?.retryAt) this.retryAt.set(err.error.retryAt);
          this.askError.set(e.message);
        },
      });
  }
}
