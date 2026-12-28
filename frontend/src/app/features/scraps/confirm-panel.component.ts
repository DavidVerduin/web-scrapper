import { Component, input, output } from '@angular/core';

/** Confirmación explícita para acciones destructivas. Nada se borra sin pulsar "confirmar". */
@Component({
  selector: 'app-confirm-panel',
  template: `
    <div class="confirm" role="alertdialog" aria-live="assertive" [attr.aria-label]="title()">
      <p><strong>{{ title() }}</strong></p>
      <p class="small muted">{{ detail() }}</p>
      <ng-content />
      <div class="actions">
        <button type="button" class="btn" data-testid="cancel" (click)="cancelled.emit()">{{ cancelLabel() }}</button>
        <button type="button" class="btn solid" data-testid="confirm" (click)="confirmed.emit()">{{ confirmLabel() }}</button>
      </div>
    </div>
  `,
  styles: `
    .confirm { display: grid; gap: .7rem; padding: 1.1rem; border-radius: var(--r); background: color-mix(in srgb, var(--bad) 12%, var(--surface)); }
    .solid { background: var(--bad); border-color: var(--bad); color: var(--bg); }
  `,
})
export class ConfirmPanelComponent {
  readonly title = input.required<string>();
  readonly detail = input<string>('Esta acción no se puede deshacer.');
  readonly confirmLabel = input<string>('Confirmar');
  readonly cancelLabel = input<string>('Cancelar');
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
}
