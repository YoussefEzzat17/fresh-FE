import { Component, ElementRef, afterNextRender, computed, input, output, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DsPriorityBadge, PRIORITY_META } from '../../../../shared/ui';
import { TicketDto } from '../../../my-tickets/ticket.models';
import { CustomerDetail } from '../../../customer-search/customer.models';
import { ORIGIN_LABEL, titleCase, toDsPriority } from '../../../my-tickets/ticket.service';

/** md breakpoint and up. */
const isWide = () => typeof innerWidth === 'number' && innerWidth >= 768;

/** How far the ticket leans at rest, in degrees. */
const REST = { rx: 10, ry: -14 };

/**
 * "Ticket created" pop-up: the new ticket drawn as a classic ticket with a tear-off stub,
 * tilted in 3D and leaning toward the mouse. Shown over the New ticket page.
 */
@Component({
  selector: 'app-ticket-created-dialog',
  imports: [DatePipe, DsPriorityBadge],
  templateUrl: './ticket-created-dialog.html',
  host: {
    '(document:keydown.escape)': 'closed.emit()',
    '(window:resize)': 'wide.set(isWide())',
  },
})
export class TicketCreatedDialog {
  ticket = input.required<TicketDto>();
  customer = input.required<CustomerDetail>();
  /** An open incident on this ticket's service and platform (INC-7 …), or null. The ticket itself doesn't say whether it joined. */
  incidentId = input<string | null>(null);

  open = output<void>();
  closed = output<void>();

  private openButton = viewChild<ElementRef<HTMLButtonElement>>('openButton');

  // ---------- what the ticket shows ----------
  priority = computed(() => toDsPriority(this.ticket().priority));
  slaHours = computed(() => PRIORITY_META[this.priority()].slaHours);
  platform = computed(() => titleCase(this.ticket().platform));
  platformIcon = computed(() =>
    ({ MOBILE: 'pi pi-mobile', WEB: 'pi pi-desktop', BRANCH: 'pi pi-building' })[this.ticket().platform],
  );
  segment = computed(() => titleCase(this.customer().segment));
  origin = computed(() => ORIGIN_LABEL[this.ticket().origin]);
  /** Printed under the barcode, e.g. DSP-2011-123456. */
  code = computed(() => `DSP-${this.ticket().number.replace('#', '')}-${this.customer().cif}`);

  /** A fixed pattern, so the barcode looks the same every time (decoration, not a real barcode). */
  bars = [2, 1, 3, 1, 1, 2, 4, 1, 2, 1, 1, 3, 2, 1, 4, 2, 1, 1, 3, 1, 2, 2, 1, 4, 1, 2, 1, 3];

  // ---------- 3D tilt ----------
  /** Phones get the ticket flat: tilted, a tall ticket is hard to read on a small screen. */
  wide = signal(isWide());
  isWide = isWide;
  rx = signal(REST.rx);
  ry = signal(REST.ry);
  /** People who turned off animations in their OS get a flat, still ticket. */
  private reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  transform = computed(() =>
    this.reduceMotion || !this.wide() ? 'none' : `rotateX(${this.rx().toFixed(1)}deg) rotateY(${this.ry().toFixed(1)}deg)`,
  );

  // ---------- actions ----------
  copied = signal(false);
  smsSent = signal(false);

  constructor() {
    // Keyboard and screen-reader users land on the main action.
    afterNextRender(() => this.openButton()?.nativeElement.focus());
  }

  /** The ticket leans toward the pointer: its position in the overlay → ±8° up/down, ±14° left/right. */
  tilt(e: MouseEvent) {
    if (this.reduceMotion || !this.wide()) return;
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width - 0.5;
    const y = (e.clientY - box.top) / box.height - 0.5;
    this.rx.set(REST.rx - y * 16);
    this.ry.set(REST.ry + x * 28);
  }

  resetTilt() {
    this.rx.set(REST.rx);
    this.ry.set(REST.ry);
  }

  async copyNumber() {
    try {
      await navigator.clipboard.writeText(this.ticket().number);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      // Clipboard blocked (http or browser setting): nothing to do, the number is on screen.
    }
  }

  sendSms() {
    // TODO: call the SMS endpoint when the API has one.
    this.smsSent.set(true);
  }
}
