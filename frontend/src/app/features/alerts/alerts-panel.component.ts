import { Component, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AlertKind, AlertRule, FieldSeries } from '../../core/models';
import { formatPrice, formatWhen } from '../../core/format';

type Condition = 'below' | 'above' | 'percent' | 'minimum';

/**
 * Avisos de precio de un scrap: lista, alta y borrado. Un aviso salta por un
 * precio fijo, por una bajada en porcentaje o por un mínimo histórico; en los dos
 * últimos el servidor dice a qué precio saltaría ahora.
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
              <p><strong>{{ a.name }}</strong> {{ a.verb }} <strong>{{ a.amount }}</strong></p>
              <p class="muted small">{{ a.enabled ? a.distance : 'En pausa' }}{{ a.last_triggered_at ? ' · último aviso ' + formatWhen(a.last_triggered_at) : '' }}</p>
            </div>
            <button type="button" class="btn quiet danger" (click)="remove(a.id)" [attr.aria-label]="'Borrar el aviso de ' + a.name">Borrar</button>
          </li>
        } @empty {
          <li class="muted">Sin avisos. Añada uno y recibirá un mensaje de Telegram cuando el precio baje.</li>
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
        <label class="wide">Avisar si
          <select formControlName="condition">
            <option value="below">baja de un precio</option>
            <option value="above">sube de un precio</option>
            <option value="percent">baja un porcentaje</option>
            <option value="minimum">marca un mínimo histórico</option>
          </select>
        </label>
        @if (condition() !== 'minimum') {
          <label>{{ condition() === 'percent' ? 'Porcentaje (%)' : 'Umbral' + (currency() ? ' (' + currency() + ')' : '') }}<input type="number" step="any" inputmode="decimal" formControlName="threshold" /></label>
        }
        <label>Horas mínimas entre avisos<input type="number" formControlName="cooldown_hours" min="0" max="8760" /></label>
        @if (preview(); as p) { <p class="wide small muted" data-testid="alert-preview">{{ p }}</p> }
        <button type="submit" class="btn" [disabled]="form.invalid || busy()">Añadir aviso</button>
      </form>
      @if (error()) { <p class="error small" role="alert">{{ error() }}</p> }
    </section>
  `,
  styles: `
    li { display: flex; gap: 1rem; align-items: center; justify-content: space-between; padding: .5rem 0; border-top: 1px solid var(--hair); }
    li:first-child { border-top: 0; padding-top: 0; }
    form { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(130px, 100%), 1fr)); gap: .9rem; align-items: end; padding-top: 1.1rem; border-top: 1px solid var(--hair); }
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
      return { ...a, name: s?.field.name ?? 'El precio', ...this.wording(a), distance: this.distance(a, s?.last ?? null) };
    }),
  );

  readonly form = this.fb.nonNullable.group({
    field_id: [null as number | null],
    condition: ['below' as Condition],
    threshold: [null as number | null],
    cooldown_hours: [24, [Validators.required, Validators.min(0), Validators.max(8760)]],
  });

  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  readonly condition = computed(() => this.value().condition ?? 'below');

  /** A qué precio saltaría lo que se está escribiendo, con los datos de ahora. */
  readonly preview = computed(() => {
    const { field_id, threshold } = this.value();
    const s = this.series().find((x) => x.field.id === field_id) ?? this.series()[0];
    if (this.condition() === 'minimum' && s?.min != null) return `Saltaría por debajo de ${this.fmt(s.min)}, el más bajo hasta ahora.`;
    if (this.condition() === 'percent' && s?.last != null && threshold && threshold > 0 && threshold < 100) {
      return `Ahora vale ${this.fmt(s.last)}: saltaría a ${this.fmt(s.last * (1 - threshold / 100))}.`;
    }
    return null;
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

  private wording(a: AlertRule): { verb: string; amount: string } {
    if (a.kind === 'minimum') return { verb: 'marca un', amount: 'mínimo histórico' };
    if (a.kind === 'percent') return { verb: 'baja un', amount: `${String(a.threshold).replace('.', this.separator())} %` };
    return { verb: a.direction === 'below' ? 'baja de' : 'sube de', amount: this.fmt(a.threshold) };
  }

  private distance(a: AlertRule, last: number | null): string {
    if (a.trigger_price === null) return 'Empezará a contar con la próxima lectura';
    const at = a.kind === 'fixed' ? '' : `Salta ${a.kind === 'percent' ? 'a' : 'por debajo de'} ${this.fmt(a.trigger_price)}`;
    if (last === null) return at || 'Vigilando';
    const left = a.direction === 'below' ? last - a.trigger_price : a.trigger_price - last;
    // Un mínimo histórico salta por debajo: estar justo en él no es haberlo cruzado.
    if (left < 0 || (left === 0 && a.kind !== 'minimum')) return 'El precio ya ha cruzado el umbral';
    if (left === 0) return at;
    return at ? `${at} · faltan ${this.fmt(left)}` : `Faltan ${this.fmt(left)}`;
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
    const minimum = v.condition === 'minimum';
    if (!minimum && (v.threshold === null || !Number.isFinite(v.threshold))) {
      this.error.set('El umbral debe ser un número.');
      return;
    }
    if (v.condition === 'percent' && (v.threshold! <= 0 || v.threshold! >= 100)) {
      this.error.set('El porcentaje debe estar entre 0 y 100.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.api.createAlert({
        scrap_id: this.scrapId(),
        ...(v.field_id === null ? {} : { field_id: v.field_id }),
        kind: v.condition === 'percent' || minimum ? (v.condition as AlertKind) : 'fixed',
        direction: v.condition === 'above' ? 'above' : 'below',
        threshold: minimum ? 0 : v.threshold!,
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
