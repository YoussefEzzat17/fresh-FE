import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { TicketDto } from '../../my-tickets/ticket.models';
import { readApiError } from '../../my-tickets/ticket.service';
import { incidentNo } from '../../incidents/incident.service';
import { EscalationDto, EscalationPreviewDto, EscalationUrgency } from '../sre.models';
import { SreService, URGENCIES } from '../sre.service';

/**
 * "Escalate to SRE": shows what escalating will do (GET …/escalation/preview), then asks for the reason
 * and the urgency and sends POST …/escalation. Only a ticket in Troubleshooting can be escalated.
 */
@Component({
  selector: 'app-escalate-dialog',
  imports: [ReactiveFormsModule],
  templateUrl: './escalate-dialog.html',
  host: { '(document:keydown.escape)': 'close()' }, // Esc closes the popup
})
export class EscalateDialog implements OnInit {
  private sre = inject(SreService);

  ticket = input.required<TicketDto>();
  /** The escalation the server made. */
  escalated = output<EscalationDto>();
  closed = output<void>();

  urgencies = URGENCIES;
  incidentNo = incidentNo;

  preview = signal<EscalationPreviewDto | null>(null);
  previewError = signal('');

  reason = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.minLength(10), Validators.maxLength(500)],
  });
  urgency = new FormControl<EscalationUrgency>('HIGH', { nonNullable: true });

  sending = signal(false);
  error = signal('');
  /** Characters typed, for the "12 / 500" counter. */
  length = signal(0);

  reasonInvalid = computed(() => this.length() > 0 && this.length() < 10);

  ngOnInit() {
    // Start from the ticket's own priority: the usual answer.
    this.urgency.setValue(this.ticket().priority);
    this.reason.valueChanges.subscribe(v => {
      this.length.set(v.trim().length);
      this.error.set(''); // typing again clears the last message
    });

    this.sre.preview(this.ticket().number).subscribe({
      next: p => this.preview.set(p),
      // The preview only informs; escalating still works without it.
      error: err => this.previewError.set(readApiError(err).message),
    });
  }

  send() {
    if (this.reason.invalid) {
      this.reason.markAsTouched();
      this.length.set(this.reason.value.trim().length);
      this.error.set('Write at least 10 characters: what you tried and what failed.');
      return;
    }
    if (this.sending()) return;
    this.sending.set(true);
    this.error.set('');

    this.sre
      .escalate(this.ticket().number, { reason: this.reason.value.trim(), urgency: this.urgency.value })
      .pipe(finalize(() => this.sending.set(false)))
      .subscribe({
        next: e => this.escalated.emit(e),
        // 409 ALREADY_ESCALATED, 422 INVALID_STATUS_TRANSITION, 400 VALIDATION_FAILED …
        error: err => {
          const e = readApiError(err);
          this.error.set(e.fieldErrors['reason'] ?? e.message);
        },
      });
  }

  close() {
    if (!this.sending()) this.closed.emit();
  }
}
