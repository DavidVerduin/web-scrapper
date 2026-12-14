import { Component, input, output } from '@angular/core';

/** Confirmación explícita para acciones destructivas. Nada se borra sin pulsar "confirmar". */
@Component({
  selector: 'app-confirm-panel',
  template: `
    <div class="confirm card" role="alertdialog" aria-live="assertive" [attr.aria-label]="title()">
      <p><strong>{{ title() }}</strong></p>
      <p class="small muted">{{ detail() }}</p>
      <div class="actions">
        <button type="button" class="ghost" data-testid="cancel" (click)="cancelled.emit()">Cancelar</button>
        <button type="button" class="danger-solid" data-testid="confirm" (click)="confirmed.emit()">{{ confirmLabel() }}</button>
      </div>
    </div>
  `,
  styles: `
    .confirm { border-color: var(--danger); display: grid; gap: 8px; }
    .danger-solid { background: var(--danger); color: #0d0d0d; }
  `,
})
export class ConfirmPanelComponent {
  readonly title = input.required<string>();
  readonly detail = input<string>('Esta acción no se puede deshacer.');
  readonly confirmLabel = input<string>('Confirmar');
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
}
