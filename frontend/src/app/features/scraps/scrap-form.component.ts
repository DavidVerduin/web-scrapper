import { Component, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CronCheck, SCHEDULE_PRESETS, SchedulePreset, checkCron, cronForPreset, presetFromCron } from '../../core/cron';
import { formatDate } from '../../core/format';
import { ApiErrorBody, FieldDef, ScrapDef, StepDef, TestResult } from '../../core/models';
import { ScrapsStore } from '../../core/scraps.store';

/** Alta y edición de un scrap: URL, cron, pasos de navegación y campos. */
@Component({
  selector: 'app-scrap-form',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <header class="page-head">
      <h1>{{ editId() ? 'Editar scrap' : 'Nuevo scrap' }}</h1>
      <a class="button ghost" routerLink="/scraps">Volver</a>
    </header>

    <form [formGroup]="form" (ngSubmit)="save()" class="stack">
      <section class="card grid-2">
        <label>Nombre<input formControlName="name" /></label>
        <label>URL inicial<input formControlName="start_url" type="url" placeholder="https://" /></label>
        <div class="stack" data-testid="schedule-block">
          <label>Programación
            <select formControlName="schedule" data-testid="schedule-preset">
              @for (p of presets; track p.key) { <option [value]="p.key">{{ p.label }}</option> }
            </select>
          </label>
          @if (mode === 'daily') {
            <label>Hora de ejecución
              <select formControlName="daily_hour" data-testid="schedule-hour">
                @for (h of hours; track h) { <option [ngValue]="h">{{ pad(h) }}:00</option> }
              </select>
            </label>
          }
          @if (mode === 'custom') {
            <label>Expresión cron (minuto hora día mes día-de-la-semana, mínimo 5 min)
              <input formControlName="cron_expression" data-testid="schedule-cron" placeholder="0 */2 * * *" aria-describedby="schedule-status" />
            </label>
          }
          <p id="schedule-status" class="small" data-testid="schedule-status" [class.error]="!scheduleStatus().ok">{{ scheduleText() }}</p>
        </div>
        <label class="check"><input type="checkbox" formControlName="enabled" /> Habilitado</label>
        <label>Días de retención<input type="number" formControlName="retention_days" min="1" max="3650" /></label>
        <label>Pausa entre peticiones (ms)<input type="number" formControlName="request_delay_ms" min="0" max="60000" /></label>
        <label>Separador decimal de precios
          <select formControlName="price_decimal_separator"><option value=",">coma (1.234,56)</option><option value=".">punto (1,234.56)</option></select>
        </label>
        <label>Moneda<input formControlName="currency" maxlength="10" placeholder="EUR" /></label>
      </section>

      @if (!editId()) {
        <section class="card notice" aria-label="Aviso legal">
          <h2>Antes de guardar</h2>
          <p class="small">Usted es responsable del uso que haga de las webs: revise su <code>robots.txt</code> y sus términos de uso. La aplicación no evita captchas ni protecciones.</p>
          <label class="check"><input type="checkbox" formControlName="acceptTerms" /> He revisado robots.txt y los términos de uso de esta web</label>
        </section>
      }

      <section class="card">
        <div class="section-head">
          <h2>Pasos de navegación</h2>
          <button type="button" class="ghost" (click)="addStep()">Añadir paso</button>
        </div>
        <p class="muted small">follow: sigue enlaces que casen con el selector. paginate: sigue el enlace "siguiente" hasta max_pages páginas.</p>
        @for (s of steps.controls; track $index) {
          <div class="row" [formGroup]="asGroup(s)">
            <select formControlName="action" aria-label="Acción">
              <option value="paginate">paginate</option>
              <option value="follow">follow</option>
            </select>
            <input formControlName="selector" placeholder="a.next" aria-label="Selector del paso" />
            <input type="number" formControlName="max_pages" min="1" max="500" aria-label="Máximo de páginas" />
            <button type="button" class="ghost danger" (click)="steps.removeAt($index)">Quitar</button>
          </div>
        } @empty {
          <p class="muted small">Sin pasos: sólo se lee la URL inicial.</p>
        }
      </section>

      <section class="card">
        <div class="section-head">
          <h2>Campos a extraer</h2>
          <button type="button" class="ghost" (click)="addField()">Añadir campo</button>
        </div>
        <p class="muted small">El item i toma la coincidencia i de cada selector. Marque un campo como clave para identificar el producto entre ejecuciones.</p>
        @for (f of fields.controls; track $index) {
          <div class="field-block" [formGroup]="asGroup(f)">
            <div class="row">
              <input formControlName="name" placeholder="nombre" aria-label="Nombre del campo" />
              <input formControlName="selector" placeholder=".precio" aria-label="Selector del campo" />
              <input formControlName="attribute" placeholder="textContent" aria-label="Atributo" />
              <select formControlName="value_type" aria-label="Tipo">
                <option value="text">texto</option>
                <option value="price">precio</option>
                <option value="number">número</option>
              </select>
            </div>
            <div class="row">
              <label class="check"><input type="checkbox" formControlName="is_item_key" /> Clave del item</label>
              <label class="check"><input type="checkbox" formControlName="is_price_of_interest" /> Precio de interés</label>
              <button type="button" class="ghost danger" (click)="fields.removeAt($index)">Quitar campo</button>
            </div>
          </div>
        }
      </section>

      @if (errors().length) {
        <ul class="error card" role="alert">
          @for (e of errors(); track e.field) { <li><code>{{ e.field }}</code>: {{ e.message }}</li> }
        </ul>
      }

      @if (testResult(); as t) {
        <section class="card" aria-label="Resultado de la prueba">
          <h2>Prueba: {{ t.itemsCount }} items en {{ t.pagesFetched }} página(s)</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Clave</th><th>Página</th>@for (k of sampleKeys(t); track k) { <th>{{ k }}</th> }</tr></thead>
              <tbody>
                @for (row of t.sample; track $index) {
                  <tr>
                    <td>{{ row.itemKey ?? '—' }}</td>
                    <td class="small url">{{ row.sourceUrl }}</td>
                    @for (k of sampleKeys(t); track k) { <td>{{ row.values[k]?.raw ?? '—' }}</td> }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      <div class="actions">
        <button type="button" class="ghost" (click)="test()" [disabled]="busy()">Probar sin guardar</button>
        <button type="submit" [disabled]="busy()">Guardar</button>
      </div>
    </form>
  `,
})
export class ScrapFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly store = inject(ScrapsStore);

  readonly editId = signal<number | null>(null);
  readonly busy = signal(false);
  readonly errors = signal<{ field: string; message: string }[]>([]);
  readonly testResult = signal<TestResult | null>(null);
  readonly scheduleStatus = signal<CronCheck>({ ok: true, nextRun: null });

  readonly presets = SCHEDULE_PRESETS;
  readonly hours = Array.from({ length: 24 }, (_, i) => i);

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    start_url: ['', [Validators.required]],
    schedule: ['none' as SchedulePreset],
    daily_hour: [8],
    cron_expression: [''],
    enabled: [false],
    retention_days: [90, [Validators.required, Validators.min(1), Validators.max(3650)]],
    request_delay_ms: [1000, [Validators.required, Validators.min(0), Validators.max(60000)]],
    price_decimal_separator: [',' as ',' | '.'],
    currency: ['EUR'],
    acceptTerms: [false],
    steps: this.fb.array<FormGroup>([]),
    fields: this.fb.array<FormGroup>([]),
  });

  get steps(): FormArray<FormGroup> { return this.form.controls.steps; }
  get fields(): FormArray<FormGroup> { return this.form.controls.fields; }
  asGroup(c: unknown): FormGroup { return c as FormGroup; }

  /** Frecuencia elegida en el selector. */
  get mode(): SchedulePreset { return this.form.controls.schedule.value; }

  constructor() {
    // Cambiar la frecuencia o la hora reescribe el cron; escribir en el cron personalizado sólo revalida.
    this.form.controls.schedule.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.applySchedule());
    this.form.controls.daily_hour.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => { if (this.mode === 'daily') this.applySchedule(); });
    this.form.controls.cron_expression.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.refreshSchedule());
  }

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.addField();
      return;
    }
    this.editId.set(Number(id));
    const { scrap } = await firstValueFrom(this.api.getScrap(Number(id)));
    const sched = presetFromCron(scrap.cron_expression);
    this.form.patchValue({
      name: scrap.name,
      start_url: scrap.start_url,
      schedule: sched.preset,
      daily_hour: sched.dailyHour,
      cron_expression: scrap.cron_expression ?? '',
      enabled: scrap.enabled,
      retention_days: scrap.retention_days,
      request_delay_ms: scrap.request_delay_ms,
      price_decimal_separator: scrap.price_decimal_separator,
      currency: scrap.currency ?? '',
    }, { emitEvent: false });
    this.refreshSchedule();
    scrap.steps.forEach((s) => this.addStep(s));
    scrap.fields.forEach((f) => this.addField(f));
  }

  pad(h: number): string {
    return String(h).padStart(2, '0');
  }

  /** Texto bajo el selector: frecuencia resultante, próxima ejecución o error. */
  scheduleText(): string {
    const st = this.scheduleStatus();
    if (!st.ok) return st.error;
    if (this.mode === 'none') return 'Sin programación: el scrap sólo se ejecuta cuando lo pida.';
    const label = this.mode === 'daily'
      ? `Cada día a las ${this.pad(this.form.controls.daily_hour.value)}:00`
      : (SCHEDULE_PRESETS.find((p) => p.key === this.mode)?.label ?? 'Personalizada');
    const cron = this.form.controls.cron_expression.value.trim();
    const next = st.nextRun ? ` Próxima ejecución: ${formatDate(st.nextRun.toISOString())}.` : '';
    return `Frecuencia: ${label}. Cron: ${cron}.${next}`;
  }

  /** Escribe en el cron la expresión de la frecuencia elegida (la personalizada se conserva). */
  private applySchedule(): void {
    if (this.mode !== 'custom') {
      this.form.controls.cron_expression.setValue(
        cronForPreset(this.mode, this.form.controls.daily_hour.value) ?? '',
        { emitEvent: false },
      );
    }
    this.refreshSchedule();
  }

  private refreshSchedule(): void {
    if (this.mode === 'none') {
      this.scheduleStatus.set({ ok: true, nextRun: null });
      return;
    }
    this.scheduleStatus.set(checkCron(this.form.controls.cron_expression.value));
  }

  addStep(s?: StepDef): void {
    this.steps.push(this.fb.nonNullable.group({
      action: [s?.action ?? 'paginate' as StepDef['action']],
      selector: [s?.selector ?? '', Validators.required],
      max_pages: [s?.max_pages ?? 1, [Validators.min(1), Validators.max(500)]],
    }));
  }

  addField(f?: FieldDef): void {
    this.fields.push(this.fb.nonNullable.group({
      name: [f?.name ?? '', Validators.required],
      selector: [f?.selector ?? '', Validators.required],
      attribute: [f?.attribute ?? 'textContent'],
      value_type: [f?.value_type ?? 'text' as FieldDef['value_type']],
      is_item_key: [f?.is_item_key ?? false],
      is_price_of_interest: [f?.is_price_of_interest ?? false],
    }));
  }

  sampleKeys(t: TestResult): string[] {
    return Object.keys(t.sample[0]?.values ?? {});
  }

  private toDefinition(): ScrapDef {
    const v = this.form.getRawValue();
    return {
      name: v.name,
      start_url: v.start_url,
      cron_expression: v.cron_expression.trim() || null,
      enabled: v.enabled,
      retention_days: v.retention_days,
      request_delay_ms: v.request_delay_ms,
      price_decimal_separator: v.price_decimal_separator,
      currency: v.currency.trim() || null,
      steps: this.steps.getRawValue() as StepDef[],
      fields: this.fields.getRawValue() as FieldDef[],
    };
  }

  private showError(err: unknown): void {
    const body = (err as { error?: ApiErrorBody }).error;
    this.errors.set(body?.errors ?? [{ field: '—', message: body?.error ?? 'Error inesperado' }]);
  }

  async test(): Promise<void> {
    this.busy.set(true);
    this.errors.set([]);
    this.testResult.set(null);
    try {
      this.testResult.set(await firstValueFrom(this.api.testScrap(this.toDefinition())));
    } catch (err) {
      this.showError(err);
    } finally {
      this.busy.set(false);
    }
  }

  async save(): Promise<void> {
    this.errors.set([]);
    if (this.form.invalid) {
      this.errors.set([{ field: 'formulario', message: 'Revise los campos marcados.' }]);
      return;
    }
    this.refreshSchedule();
    const sched = this.scheduleStatus();
    if (!sched.ok) {
      this.errors.set([{ field: 'cron_expression', message: sched.error }]);
      return;
    }
    if (this.form.controls.enabled.value && this.mode === 'none') {
      this.errors.set([{ field: 'cron_expression', message: 'obligatoria para habilitar el scrap' }]);
      return;
    }
    if (this.editId() === null && !this.form.controls.acceptTerms.value) {
      this.errors.set([{ field: 'acceptTerms', message: 'Confirme que ha revisado robots.txt y los términos de uso.' }]);
      return;
    }
    this.busy.set(true);
    try {
      const body = this.toDefinition();
      const id = this.editId();
      const res = id === null
        ? await firstValueFrom(this.api.createScrap(body))
        : await firstValueFrom(this.api.updateScrap(id, body));
      void this.store.load();
      await this.router.navigateByUrl(`/scraps/${res.scrap.id}`);
    } catch (err) {
      this.showError(err);
    } finally {
      this.busy.set(false);
    }
  }
}
