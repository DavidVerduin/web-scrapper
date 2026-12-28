import { Component, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AlertRule, FieldSeries } from '../../core/models';
import { formatPrice, formatWhen } from '../../core/format';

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
      <ul>
        @for (a of rules(); track a.id) {
          <li>
            <div>
              <p><strong>{{ a.name }}</strong> {{ a.direction === 'below' ? 'baja de' : 'sube de' }} <strong>{{ fmt(a.threshold) }}</strong></p>
              <p class="muted small">{{ a.enabled ? a.distance : 'En pausa' }}{{ a.last_triggered_at ? ' · último aviso ' + formatWhen(a.last_triggered_at) : '' }}</p>
            </div>
            <button type="button" class="btn quiet danger" (click)="remove(a.id)" [attr.aria-label]="'Borrar el aviso de ' + a.name">Borrar</button>
          </li>
        } @empty {
          <li class="muted">Sin avisos. Añada uno y recibirá un mensaje de Telegram cuando el precio cruce el umbral.</li>
        }
      </ul>

      <form [formGroup]="form" (ngSubmit)="add()" aria-label="Nuevo aviso">
        @if (series().length > 1) {
          <label class="wide">Precio
            <select formControlName="field_id">
              @for (s of series(); track s.field.id) { <option [ngValue]="s.field.id">{{ s.field.name }}</option> }
            </select>
          </label>
        }
        <label>Avisar si
          <select formControlName="direction">
            <option value="below">baja de</option>
            <option value="above">sube de</option>
          </select>
        </label>
        <label>Umbral{{ currency() ? ' (' + currency() + ')' : '' }}<input type="number" step="any" inputmode="decimal" formControlName="threshold" /></label>
        <label class="wide">Horas mínimas entre avisos<input type="number" formControlName="cooldown_hours" min="0" max="8760" /></label>
        <button type="submit" class="btn" [disabled]="form.invalid || busy()">Añadir aviso</button>
      </form>
      @if (error()) { <p class="error small" role="alert">{{ error() }}</p> }
    </section>
  `,
  styles: `
    li { display: flex; gap: 1rem; align-items: center; justify-content: space-between; padding: .5rem 0; border-top: 1px solid var(--hair); }
    li:first-child { border-top: 0; padding-top: 0; }
    form { display: grid; grid-template-columns: 1fr 1fr; gap: .9rem; padding-top: 1.1rem; border-top: 1px solid var(--hair); }
    .wide, form .btn { grid-column: 1 / -1; }
    form .btn { justify-self: start; }
  `,
})
export class AlertsPanelComponent implements OnInit {
  readonly scrapId = input.required<number>();
  readonly separator = input<',' | '.'>(',');
  readonly currency = input<string | null>(null);
  /** Campos de precio del scrap, para elegir cuál se vigila y decir cuánto le falta. */
  readonly series = input<FieldSeries[]>([]);
  readonly mainId = input<number | null>(null);
  /** Reglas vigentes, cada vez que se cargan. */
  readonly changed = output<AlertRule[]>();

  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  readonly alerts = signal<AlertRule[]>([]);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly formatWhen = formatWhen;

  readonly rules = computed(() =>
    this.alerts().map((a) => {
      const s = this.series().find((x) => x.field.id === a.field_id);
      return { ...a, name: s?.field.name ?? 'El precio', distance: this.distance(a, s?.last ?? null) };
    }),
  );

  readonly form = this.fb.nonNullable.group({
    field_id: [null as number | null],
    direction: ['below' as 'below' | 'above'],
    threshold: [null as number | null, [Validators.required]],
    cooldown_hours: [24, [Validators.required, Validators.min(0), Validators.max(8760)]],
  });

  constructor() {
    // Por defecto se propone el precio de interés, sin pisar lo que ya se haya elegido.
    effect(() => {
      const id = this.mainId();
      if (id !== null && this.form.controls.field_id.value === null) this.form.controls.field_id.setValue(id);
    });
  }

  fmt(v: number): string {
    return formatPrice(v, this.separator(), this.currency());
  }

  private distance(a: AlertRule, last: number | null): string {
    if (last === null) return 'Vigilando';
    const left = a.direction === 'below' ? last - a.threshold : a.threshold - last;
    return left > 0 ? `Faltan ${this.fmt(left)}` : 'El precio ya ha cruzado el umbral';
  }

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    const res = await firstValueFrom(this.api.listAlerts(this.scrapId()));
    this.alerts.set(res.alerts);
    this.changed.emit(res.alerts);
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
        ...(v.field_id === null ? {} : { field_id: v.field_id }),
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
