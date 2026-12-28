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
import { ConfirmPanelComponent } from './confirm-panel.component';

const LIST = new Intl.ListFormat('es');

/** Alta y edición de un scrap: URL, cron, pasos de navegación y campos. */
@Component({
  selector: 'app-scrap-form',
  imports: [ReactiveFormsModule, RouterLink, ConfirmPanelComponent],
  template: `
    <header class="page-head">
      <div><h1>{{ editId() ? 'Editar scrap' : 'Nuevo scrap' }}</h1></div>
      <a class="btn" [routerLink]="editId() ? ['/scraps', editId()] : ['/scraps']">Volver</a>
    </header>

    <form [formGroup]="form" (ngSubmit)="save()" class="stack">
      <section class="card">
        <h2>Qué leer</h2>
        <div class="grid-2">
          <label>Nombre<input formControlName="name" /></label>
          <label>URL inicial<input formControlName="start_url" type="url" placeholder="https://" /></label>
        </div>
      </section>

      <section class="card">
        <h2>Cuándo</h2>
        <div class="stack" data-testid="schedule-block">
          <div class="grid-2">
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
              <label>Expresión cron (mínimo 5 min)
                <input formControlName="cron_expression" data-testid="schedule-cron" placeholder="0 */2 * * *" aria-describedby="schedule-status" />
              </label>
            }
          </div>
          <p id="schedule-status" class="small muted" data-testid="schedule-status" [class.error]="!scheduleStatus().ok">{{ scheduleText() }}</p>
        </div>
        <label class="check"><input type="checkbox" formControlName="enabled" /> Habilitado: se ejecuta según la programación</label>
      </section>

      <section class="card">
        <div class="section-head">
          <h2>Pasos de navegación</h2>
          <button type="button" class="btn" (click)="addStep()">Añadir paso</button>
        </div>
        @for (s of steps.controls; track $index) {
          <div class="item" role="group" [attr.aria-label]="'Paso ' + ($index + 1)" [formGroup]="asGroup(s)">
            <div class="item-head"><h3>Paso {{ $index + 1 }}</h3><button type="button" class="btn quiet danger" (click)="steps.removeAt($index)">Quitar</button></div>
            <label>Acción
              <select formControlName="action">
                <option value="paginate">Pasar página</option>
                <option value="follow">Entrar en enlaces</option>
              </select>
            </label>
            <label class="grow">Selector del enlace<input formControlName="selector" [placeholder]="asGroup(s).value.action === 'follow' ? '.producto a' : 'a.next'" /></label>
            <label>Máximo de páginas<input type="number" formControlName="max_pages" min="1" max="500" /></label>
          </div>
        } @empty {
          <p class="muted small">Sin pasos solo se lee la URL inicial. Añada uno para entrar en los enlaces de un listado o para pasar de página.</p>
        }
      </section>

      <section class="card">
        <div class="section-head">
          <h2>Campos a extraer</h2>
          <button type="button" class="btn" (click)="addField()">Añadir campo</button>
        </div>
        <p class="muted small">Si la página tiene varios productos, el primero toma la primera coincidencia de cada selector, y así sucesivamente. La clave los identifica entre ejecuciones; el precio de interés es el que se destaca.</p>
        @for (f of fields.controls; track $index) {
          <div class="item" role="group" [attr.aria-label]="'Campo ' + ($index + 1)" [formGroup]="asGroup(f)">
            <div class="item-head"><h3>Campo {{ $index + 1 }}</h3><button type="button" class="btn quiet danger" (click)="fields.removeAt($index)">Quitar</button></div>
            <label>Nombre<input formControlName="name" placeholder="Precio" /></label>
            <label class="grow">Selector<input formControlName="selector" placeholder=".precio" /></label>
            <label>Atributo<input formControlName="attribute" placeholder="textContent" /></label>
            <label>Tipo
              <select formControlName="value_type">
                <option value="text">texto</option>
                <option value="price">precio</option>
                <option value="number">número</option>
              </select>
            </label>
            <div class="options">
              <label class="check"><input type="checkbox" formControlName="is_item_key" /> Clave</label>
              <label class="check"><input type="checkbox" formControlName="is_price_of_interest" /> Precio de interés</label>
            </div>
          </div>
        }
      </section>

      <section class="card">
        <h2>Formato y conservación</h2>
        <div class="grid-2">
          <label>Moneda<input formControlName="currency" maxlength="10" placeholder="EUR" /></label>
          <label>Separador decimal de precios
            <select formControlName="price_decimal_separator"><option value=",">coma (1.234,56)</option><option value=".">punto (1,234.56)</option></select>
          </label>
          <label>Días de retención<input type="number" formControlName="retention_days" min="1" max="3650" /></label>
          <label>Pausa entre peticiones (ms)<input type="number" formControlName="request_delay_ms" min="0" max="60000" /></label>
        </div>
      </section>

      @if (!editId()) {
        <section class="card" aria-label="Aviso legal">
          <h2>Antes de guardar</h2>
          <p class="small muted">Usted es responsable del uso que haga de las webs: revise su <code>robots.txt</code> y sus términos de uso. La aplicación no evita captchas ni protecciones.</p>
          <label class="check"><input type="checkbox" formControlName="acceptTerms" /> He revisado robots.txt y los términos de uso de esta web</label>
        </section>
      }

      @if (testResult(); as t) {
        <section class="card" aria-label="Resultado de la prueba">
          <h2>Prueba: {{ t.itemsCount }} {{ t.itemsCount === 1 ? 'resultado' : 'resultados' }} en {{ t.pagesFetched }} {{ t.pagesFetched === 1 ? 'página' : 'páginas' }}</h2>
          <div class="table-wrap">
            <table>
              <thead><tr>@for (k of sampleKeys(t); track k) { <th>{{ k }}</th> }<th>Clave</th><th>Página</th></tr></thead>
              <tbody>
                @for (row of t.sample; track $index) {
                  <tr>
                    @for (k of sampleKeys(t); track k) { <td>{{ row.values[k]?.raw ?? '—' }}</td> }
                    <td>{{ row.itemKey ?? '—' }}</td>
                    <td class="small url muted" [title]="row.sourceUrl">{{ row.sourceUrl }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      <div class="bar">
        @if (errors().length) {
          <ul class="error" role="alert">
            @for (e of errors(); track e.field) { <li><code>{{ e.field }}</code>: {{ e.message }}</li> }
          </ul>
        }
        @if (lost().length) {
          <app-confirm-panel
            [title]="lossTitle()"
            [detail]="lossDetail()"
            confirmLabel="Sí, quitar y guardar"
            [cancelLabel]="lost().length === 1 ? 'No, recuperarlo' : 'No, recuperarlos'"
            (confirmed)="save(lost())"
            (cancelled)="restoreLost()" />
        } @else {
          <div class="actions">
            <button type="submit" class="btn primary" [disabled]="busy()">Guardar</button>
            <button type="button" class="btn" (click)="test()" [disabled]="busy()">{{ busy() ? 'Un momento…' : 'Probar sin guardar' }}</button>
          </div>
        }
      </div>
    </form>
  `,
  styles: `
    .item { display: flex; flex-wrap: wrap; gap: .8rem; align-items: end; padding-top: .8rem; border-top: 1px solid var(--hair); }
    .item > * { flex: 1 1 130px; }
    .item > .grow { flex: 3 1 260px; }
    .item > .item-head, .item > .options { flex: 1 1 100%; }
    .item-head { display: flex; align-items: center; justify-content: space-between; }
    .options { display: flex; flex-wrap: wrap; gap: 0 1.6rem; }
    .bar { position: sticky; bottom: 0; z-index: 2; display: grid; gap: .7rem; padding: .9rem 0; background: var(--bg); border-top: 1px solid var(--hair); }
    @media (max-width: 767px) { .bar { bottom: calc(64px + env(safe-area-inset-bottom)); } }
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
  /** Campos quitados que tienen datos: no se guarda hasta que se confirme. */
  readonly lost = signal<FieldDef[]>([]);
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
      id: [f?.id ?? null],
      name: [f?.name ?? '', Validators.required],
      selector: [f?.selector ?? '', Validators.required],
      attribute: [f?.attribute ?? 'textContent'],
      value_type: [f?.value_type ?? 'text' as FieldDef['value_type']],
      is_item_key: [f?.is_item_key ?? false],
      is_price_of_interest: [f?.is_price_of_interest ?? false],
    }));
  }

  lossTitle(): string {
    return `¿Quitar ${LIST.format(this.lost().map((f) => f.name))}?`;
  }

  lossDetail(): string {
    const readings = this.lost().reduce((n, f) => n + (f.readings ?? 0), 0);
    const alerts = this.lost().reduce((n, f) => n + (f.alerts ?? 0), 0);
    const parts = [
      readings ? `${readings} ${readings === 1 ? 'lectura' : 'lecturas'}` : '',
      alerts ? `${alerts} ${alerts === 1 ? 'aviso' : 'avisos'}` : '',
    ].filter(Boolean);
    return `Al guardar se ${readings + alerts === 1 ? 'borra' : 'borran'} ${LIST.format(parts)}. No se puede deshacer.`;
  }

  /** Devuelve al formulario los campos que se iban a quitar. */
  restoreLost(): void {
    this.lost().forEach((f) => this.addField(f));
    this.lost.set([]);
  }

  /**
   * Campos con datos que se borrarían al guardar. Se pregunta al servidor en ese
   * momento: puede haber lecturas nuevas desde que se abrió el formulario.
   */
  private async findLost(id: number, fields: FieldDef[]): Promise<FieldDef[]> {
    const { scrap } = await firstValueFrom(this.api.getScrap(id));
    const ids = new Set(fields.map((f) => f.id));
    // Un campo nuevo con el nombre de uno quitado se queda con sus datos.
    const names = new Set(fields.filter((f) => !f.id).map((f) => f.name.trim()));
    return scrap.fields.filter((f) => !ids.has(f.id) && !names.has(f.name) && (f.readings || f.alerts));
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

  /** `confirmed`: campos con datos que se ha aceptado quitar. */
  async save(confirmed: FieldDef[] = []): Promise<void> {
    this.errors.set([]);
    this.lost.set([]);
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
      if (id !== null) {
        const lost = await this.findLost(id, body.fields);
        if (lost.some((f) => !confirmed.some((c) => c.id === f.id))) {
          this.lost.set(lost);
          return;
        }
      }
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
