import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AlertRule } from '../../core/models';
import { formatDate, formatPrice } from '../../core/format';

/**
 * Avisos de precio de un scrap: lista, alta y borrado. El umbral se envía como
 * número; "below" avisa si el precio baja o iguala el umbral, "above" si lo sube o iguala.
 */
@Component({
  selector: 'app-alerts-panel',
  imports: [ReactiveFormsModule],
  template: `
    <section class="card" aria-label="Avisos de precio">
      <h2>Avisos de precio</h2>
      <p class="small muted">Recibirá un aviso de Telegram cuando el precio de interés cruce el umbral. Como mucho uno por cruce y por periodo de enfriamiento.</p>

      @if (alerts().length === 0) {
        <p class="muted small">Sin avisos configurados.</p>
      }
      <ul class="rules">
        @for (a of alerts(); track a.id) {
          <li class="row">
            <span>{{ a.direction === 'below' ? 'Baja de' : 'Sube a' }} <strong>{{ fmt(a.threshold) }}</strong></span>
            <span class="pill" [class.on]="a.enabled">{{ a.enabled ? 'Activo' : 'Pausado' }}</span>
            <span class="muted small">enfriamiento {{ a.cooldown_hours }} h{{ a.last_triggered_at ? ' · último aviso ' + formatDate(a.last_triggered_at) : '' }}</span>
            <button type="button" class="ghost danger" (click)="remove(a.id)">Borrar aviso</button>
          </li>
        }
      </ul>

      <form [formGroup]="form" (ngSubmit)="add()" class="row" aria-label="Nuevo aviso">
        <select formControlName="direction" aria-label="Dirección">
          <option value="below">avisar si baja de</option>
          <option value="above">avisar si sube de</option>
        </select>
        <input type="number" step="any" formControlName="threshold" placeholder="umbral" aria-label="Umbral" />
        <input type="number" formControlName="cooldown_hours" min="0" max="8760" aria-label="Enfriamiento en horas" />
        <button type="submit" [disabled]="form.invalid || busy()">Añadir aviso</button>
      </form>
      @if (error()) { <p class="error small" role="alert">{{ error() }}</p> }
    </section>
  `,
})
export class AlertsPanelComponent implements OnInit {
  readonly scrapId = input.required<number>();
  readonly separator = input<',' | '.'>(',');
  readonly currency = input<string | null>(null);

  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  readonly alerts = signal<AlertRule[]>([]);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly formatDate = formatDate;

  readonly form = this.fb.nonNullable.group({
    direction: ['below' as 'below' | 'above'],
    threshold: [null as number | null, [Validators.required]],
    cooldown_hours: [24, [Validators.required, Validators.min(0), Validators.max(8760)]],
  });

  fmt(v: number): string {
    return formatPrice(v, this.separator(), this.currency());
  }

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    const res = await firstValueFrom(this.api.listAlerts(this.scrapId()));
    this.alerts.set(res.alerts);
  }

  async add(): Promise<void> {
    const v = this.form.getRawValue();
    if (v.threshold === null || !Number.isFinite(v.threshold)) {
      this.error.set('El umbral debe ser un número.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.api.createAlert({
        scrap_id: this.scrapId(),
        direction: v.direction,
        threshold: v.threshold,
        cooldown_hours: v.cooldown_hours,
        enabled: true,
      }));
      this.form.patchValue({ threshold: null });
      await this.reload();
    } catch (err) {
      const body = (err as { error?: { error?: string } }).error;
      this.error.set(body?.error ?? 'No se pudo crear el aviso.');
    } finally {
      this.busy.set(false);
    }
  }

  async remove(id: number): Promise<void> {
    await firstValueFrom(this.api.deleteAlert(id));
    await this.reload();
  }
}
