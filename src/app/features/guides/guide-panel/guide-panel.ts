import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import { TicketDto, TicketStatus } from '../../my-tickets/ticket.models';
import { readApiError } from '../../my-tickets/ticket.service';
import { CompletedRunDto, GuideRunDto, RecommendedGuideDto } from '../guide.models';
import { GuideService, OUTCOME, RUN_STATUS } from '../guide.service';

/** A guide can start only from these (the server moves the ticket to Troubleshooting). */
const CAN_START: TicketStatus[] = ['NEW', 'TROUBLESHOOTING', 'WAITING_ON_CUSTOMER'];

/**
 * The Work tab's guide: pick a recommended guide, answer one question at a time (with Back),
 * finish on its outcome, then flag a step that was wrong or unclear.
 * An unfinished run (ticket.activeGuideRunId) opens again after a reload.
 */
@Component({
  selector: 'app-guide-panel',
  imports: [DatePipe, ReactiveFormsModule],
  templateUrl: './guide-panel.html',
})
export class GuidePanel {
  private guides = inject(GuideService);

  ticket = input.required<TicketDto>();
  /** The ticket moved (a run started or an outcome was applied): reload it. */
  changed = output<void>();

  recommended = signal<RecommendedGuideDto[]>([]);
  recommendedLoading = signal(false);
  run = signal<GuideRunDto | null>(null);
  runs = signal<GuideRunDto[]>([]);
  /** The last finished run, for the "done" card. */
  completed = signal<CompletedRunDto | null>(null);

  busy = signal(false);
  error = signal('');

  notes = new FormControl('', { nonNullable: true, validators: [Validators.maxLength(2000)] });

  // ---------- flag a step ----------
  flagRunId = signal<number | null>(null);
  flagStep = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  flagComment = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(2000)] });
  flagSending = signal(false);
  flagError = signal('');
  flagDone = signal<number | null>(null);

  outcome = OUTCOME;
  runStatus = RUN_STATUS;

  /** A run is open on screen (answering, or the outcome waits to be applied). */
  active = computed(() => {
    const r = this.run();
    return !!r && (r.status === 'IN_PROGRESS' || r.status === 'OUTCOME_REACHED');
  });
  canStart = computed(() => CAN_START.includes(this.ticket().status) && !this.active());
  /** Finished runs, for "Flag a step". */
  pastRuns = computed(() => this.runs().filter(r => r.status === 'COMPLETED' || r.status === 'ABANDONED'));
  flagRun = computed(() => this.pastRuns().find(r => r.id === this.flagRunId()) ?? null);
  /** Steps that can be flagged: the answered ones, or where an abandoned run stopped. */
  flagSteps = computed(() => {
    const r = this.flagRun();
    if (!r) return [];
    const steps = r.path.map(p => ({ key: p.stepKey, question: p.question }));
    if (r.currentStep && !steps.some(s => s.key === r.currentStep!.stepKey)) {
      steps.push({ key: r.currentStep.stepKey, question: r.currentStep.question });
    }
    return steps;
  });

  constructor() {
    // A new ticket number, status or active run → bring the panel up to date.
    effect(() => {
      const t = this.ticket();
      const key = { number: t.number, status: t.status, active: t.activeGuideRunId };
      untracked(() => this.sync(key.number, key.active));
    });
  }

  private sync(number: string, activeRunId: number | null) {
    if (activeRunId && this.run()?.id !== activeRunId) {
      this.call(this.guides.get(activeRunId), r => this.run.set(r));
    }
    if (!activeRunId && this.run() && this.active()) this.run.set(null); // the ticket moved on by hand
    this.loadRuns(number);
    if (this.canStart()) this.loadRecommended(number);
  }

  private loadRecommended(number: string) {
    this.recommendedLoading.set(true);
    this.guides
      .recommended(number)
      .pipe(finalize(() => this.recommendedLoading.set(false)))
      .subscribe({ next: list => this.recommended.set(list), error: () => this.recommended.set([]) });
  }

  private loadRuns(number: string) {
    this.guides.runs(number).subscribe({ next: list => this.runs.set(list), error: () => this.runs.set([]) });
  }

  // ---------- running ----------
  start(g: RecommendedGuideDto) {
    this.completed.set(null);
    this.call(this.guides.start(g.guideId, this.ticket().number), r => {
      this.run.set(r);
      this.changed.emit(); // New / Waiting on customer → Troubleshooting
    });
  }

  answer(answerKey: string) {
    const r = this.run();
    if (!r?.currentStep) return;
    this.call(this.guides.answer(r.id, r.currentStep.stepKey, answerKey), next => this.run.set(next));
  }

  back(position: number) {
    const r = this.run();
    if (!r) return;
    this.call(this.guides.back(r.id, position), next => this.run.set(next));
  }

  finish() {
    const r = this.run();
    if (!r || this.notes.invalid) return;
    this.call(this.guides.complete(r.id, this.notes.value.trim() || undefined), done => {
      this.completed.set(done);
      this.run.set(null);
      this.notes.reset();
      this.changed.emit(); // Resolved / Waiting on customer / Escalated, and "Told customer: …" in Customer contact
    });
  }

  /** Runs a request with the busy flag and turns its error into the message. */
  private call<T>(req: Observable<T>, next: (v: T) => void) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    req.pipe(finalize(() => this.busy.set(false))).subscribe({
      next,
      error: err => {
        const e = readApiError(err);
        this.error.set(e.message);
        // Someone moved the ticket or the run meanwhile: show the latest state.
        if (['GUIDE_RUN_ALREADY_ACTIVE', 'GUIDE_RUN_NOT_ACTIVE', 'INVALID_GUIDE_ROUTE', 'INVALID_STATUS_TRANSITION'].includes(e.code)) {
          const r = this.run();
          if (r) this.guides.get(r.id).subscribe({ next: x => this.run.set(x), error: () => {} });
          this.changed.emit();
        }
      },
    });
  }

  // ---------- flag a step ----------
  openFlag(runId: number) {
    this.flagRunId.set(this.flagRunId() === runId ? null : runId);
    this.flagStep.reset();
    this.flagComment.reset();
    this.flagError.set('');
    this.flagDone.set(null);
  }

  sendFlag() {
    const runId = this.flagRunId();
    if (!runId) return;
    if (this.flagStep.invalid || this.flagComment.invalid || !this.flagComment.value.trim()) {
      this.flagError.set('Pick the step and say what was wrong or unclear.');
      return;
    }
    if (this.flagSending()) return;
    this.flagSending.set(true);
    this.flagError.set('');
    this.guides
      .flag(runId, this.flagStep.value, this.flagComment.value.trim())
      .pipe(finalize(() => this.flagSending.set(false)))
      .subscribe({
        next: () => {
          this.flagDone.set(runId);
          this.flagRunId.set(null);
        },
        // 409 GUIDE_STEP_ALREADY_FLAGGED, 422 GUIDE_STEP_NOT_TAKEN …
        error: err => this.flagError.set(readApiError(err).message),
      });
  }
}
