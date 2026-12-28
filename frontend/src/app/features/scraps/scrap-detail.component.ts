import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { formatDate, formatPrice } from '../../core/format';
import { RawRow, RunRow, Scrap, SeriesPoint, Summary } from '../../core/models';
import { PriceChartComponent } from './price-chart.component';
import { ConfirmPanelComponent } from './confirm-panel.component';
import { AlertsPanelComponent } from '../alerts/alerts-panel.component';

/** Detalle: resumen, gráfico, ejecución manual, historial y tabla en bruto. */
@Component({
  selector: 'app-scrap-detail',
  imports: [RouterLink, PriceChartComponent, ConfirmPanelComponent, AlertsPanelComponent],
  template: `
    @if (scrap(); as s) {
      <header class="page-head">
        <div>
          <h1>{{ s.name }}</h1>
          <p class="muted small url">{{ s.start_url }}</p>
        </div>
        <div class="actions">
          <a class="button ghost" [routerLink]="['/scraps', s.id, 'edit']">Editar</a>
          <button type="button" (click)="runNow()" [disabled]="running()">{{ running() ? 'Ejecutando…' : 'Ejecutar ahora' }}</button>
          <button type="button" class="ghost" data-testid="ask-purge" (click)="askPurge()">Purgar datos</button>
          <button type="button" class="ghost danger" data-testid="ask-delete" (click)="askDelete()">Borrar scrap</button>
        </div>
      </header>

      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @if (latestError(); as failed) {
        <section class="card notice" data-testid="last-run-error" role="alert">
          <h2>Última ejecución fallida</h2>
          <p class="error">{{ failed.error_message ?? 'Error desconocido' }}</p>
          @if (isSiteDenied(failed.error_message)) {
            <p class="small muted">
              El sitio ha denegado el acceso a esta lectura automatizada. La aplicación no reintenta ni
              intenta sortear sus controles. Puede usar una fuente o API autorizada, o contactar con el
              titular del sitio.
            </p>
          }
          @if (failed.has_page) {
            <p class="small"><a download [href]="pageUrl(failed)">Descargar la página leída</a> para ver qué respondió el sitio.</p>
          }
          <p class="small muted">Los datos de esta ejecución no se incluyen en el precio ni en el histórico.</p>
        </section>
      }

      @if (pending() === 'delete') {
        <app-confirm-panel
          title="¿Borrar este scrap?"
          detail="Se borran su definición, sus ejecuciones, todos sus datos y sus avisos. No se puede deshacer."
          confirmLabel="Sí, borrar scrap"
          (confirmed)="confirmPending()"
          (cancelled)="cancelPending()" />
      }

      @if (pending() === 'purge') {
        <app-confirm-panel
          title="¿Purgar los datos de este scrap?"
          detail="Se borran todos sus items y valores. El scrap y sus avisos se conservan."
          confirmLabel="Sí, purgar datos"
          (confirmed)="confirmPending()"
          (cancelled)="cancelPending()" />
        <label class="check small"><input type="checkbox" data-testid="purge-runs" [checked]="purgeRuns()" (change)="purgeRuns.set(!purgeRuns())" /> Borrar también el historial de ejecuciones</label>
      }

      @if (summary(); as m) {
        <section class="tiles" aria-label="Resumen de precios">
          <article class="card tile">
            <span class="muted small">Último (última ejecución)</span>
            <strong class="big">{{ fmt(m.last, m) }}</strong>
          </article>
          <article class="card tile">
            <span class="muted small">Mínimo histórico</span>
            <strong class="big">{{ fmt(m.min, m) }}</strong>
          </article>
          <article class="card tile">
            <span class="muted small">Máximo histórico</span>
            <strong class="big">{{ fmt(m.max, m) }}</strong>
          </article>
          <article class="card tile">
            <span class="muted small">Ejecuciones correctas</span>
            <strong class="big">{{ m.runsCount }}</strong>
            <span class="muted small">{{ formatDate(m.lastRunAt) }}</span>
          </article>
        </section>
      }

      <section class="card">
        <h2>Evolución del precio{{ summary()?.field ? ' · ' + summary()!.field!.name : '' }}</h2>
        <app-price-chart [points]="series()" [separator]="s.price_decimal_separator" [currency]="s.currency" />
      </section>

      <app-alerts-panel [scrapId]="s.id" [separator]="s.price_decimal_separator" [currency]="s.currency" />

      <section class="card">
        <h2>Ejecuciones</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Inicio</th><th>Origen</th><th>Estado</th><th>Items</th><th>Detalle</th></tr></thead>
            <tbody>
              @for (r of runs(); track r.id) {
                <tr>
                  <td>{{ formatDate(r.started_at) }}</td>
                  <td>{{ r.trigger }}</td>
                  <td><span class="pill" [class.bad]="r.status === 'error'">{{ r.status }}</span></td>
                  <td>{{ r.items_count }}</td>
                  <td class="small">{{ r.error_message ?? '' }} @if (r.has_page) { <a download [href]="pageUrl(r)">Descargar página</a> }</td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="muted">Aún no hay ejecuciones.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <h2>Datos en bruto</h2>
        <p class="muted small">Todas las ejecuciones, con el texto leído y el valor normalizado.</p>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th><th>Clave</th><th>Página</th>
                @for (f of fieldNames(); track f) { <th>{{ f }}</th> }
              </tr>
            </thead>
            <tbody>
              @for (row of rows(); track row.id) {
                <tr>
                  <td>{{ formatDate(row.capturedAt) }}</td>
                  <td>{{ row.itemKey ?? '—' }}</td>
                  <td class="small url">{{ row.sourceUrl }}</td>
                  @for (f of fieldNames(); track f) { <td>{{ row.values[f]?.raw ?? '—' }}</td> }
                </tr>
              } @empty {
                <tr><td [attr.colspan]="fieldNames().length + 3" class="muted">Sin datos todavía.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    } @else {
      <p class="muted">Cargando…</p>
    }
  `,
})
export class ScrapDetailComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly scrap = signal<Scrap | null>(null);
  readonly summary = signal<Summary | null>(null);
  readonly series = signal<SeriesPoint[]>([]);
  readonly runs = signal<RunRow[]>([]);
  /** La ejecución más reciente, sólo si ha fallado. */
  readonly latestError = computed<RunRow | null>(() => {
    const last = this.runs()[0];
    return last?.status === 'error' ? last : null;
  });
  readonly rows = signal<RawRow[]>([]);
  readonly fieldNames = signal<string[]>([]);
  readonly running = signal(false);
  readonly pending = signal<'delete' | 'purge' | null>(null);
  readonly purgeRuns = signal(false);
  readonly error = signal<string | null>(null);
  readonly formatDate = formatDate;

  private id = 0;
  private poll: ReturnType<typeof setInterval> | null = null;

  fmt(value: number | null, m: Summary): string {
    return formatPrice(value, m.separator, m.currency);
  }

  pageUrl(run: RunRow): string {
    return `/api/scraps/${this.id}/runs/${run.id}/page`;
  }

  /** Denegación del sitio (HTTP 403), distinta de errores de red, timeout o selectores. */
  isSiteDenied(message: string | null): boolean {
    return message !== null && message.includes('acceso denegado por el sitio (HTTP 403)');
  }

  async ngOnInit(): Promise<void> {
    this.id = Number(this.route.snapshot.paramMap.get('id'));
    try {
      this.scrap.set((await firstValueFrom(this.api.getScrap(this.id))).scrap);
      await this.reload();
    } catch {
      this.error.set('No se encontró el scrap.');
    }
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  async reload(): Promise<void> {
    const [s, se, r, rows] = await Promise.all([
      firstValueFrom(this.api.summary(this.id)),
      firstValueFrom(this.api.series(this.id)),
      firstValueFrom(this.api.listRuns(this.id)),
      firstValueFrom(this.api.rows(this.id)),
    ]);
    this.summary.set(s.summary);
    this.series.set(se.series);
    this.runs.set(r.runs);
    this.rows.set(rows.rows);
    this.fieldNames.set(rows.fields.map((f) => f.name));
  }

  askDelete(): void {
    this.pending.set('delete');
  }

  askPurge(): void {
    this.purgeRuns.set(false);
    this.pending.set('purge');
  }

  cancelPending(): void {
    this.pending.set(null);
  }

  /** Sólo se llama al pulsar "confirmar" en el panel. */
  async confirmPending(): Promise<void> {
    const action = this.pending();
    this.pending.set(null);
    this.error.set(null);
    try {
      if (action === 'delete') {
        await firstValueFrom(this.api.deleteScrap(this.id));
        this.stopPolling();
        await this.router.navigateByUrl('/scraps');
      } else if (action === 'purge') {
        await firstValueFrom(this.api.purgeScrap(this.id, this.purgeRuns()));
        await this.reload();
      }
    } catch {
      this.error.set(action === 'delete' ? 'No se pudo borrar el scrap.' : 'No se pudieron purgar los datos.');
    }
  }

  async runNow(): Promise<void> {
    this.error.set(null);
    this.running.set(true);
    try {
      await firstValueFrom(this.api.runScrap(this.id));
      this.startPolling();
    } catch (err) {
      const status = (err as { status?: number }).status;
      this.error.set(status === 409 ? 'Ya hay una ejecución en curso.' : 'No se pudo iniciar la ejecución.');
      this.running.set(false);
    }
  }

  private startPolling(): void {
    this.stopPolling();
    let ticks = 0;
    this.poll = setInterval(async () => {
      ticks += 1;
      await this.reload();
      const active = this.runs().some((r) => r.status === 'running');
      if (!active || ticks > 120) {
        this.stopPolling();
        this.running.set(false);
      }
    }, 2000);
  }

  private stopPolling(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
  }
}
