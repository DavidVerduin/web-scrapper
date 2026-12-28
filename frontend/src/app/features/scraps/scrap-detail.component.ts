import { Component, OnDestroy, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { nextRun } from '../../core/cron';
import { formatDate, formatWhen, siteName } from '../../core/format';
import { AlertRule, FieldSeries, RawRow, RunRow, Scrap, Summary } from '../../core/models';
import { PriceBoardComponent } from './price-board.component';
import { RunListComponent } from './run-list.component';
import { ConfirmPanelComponent } from './confirm-panel.component';
import { AlertsPanelComponent } from '../alerts/alerts-panel.component';

/** Detalle: precios y su evolución, avisos, ejecuciones y tabla en bruto. */
@Component({
  selector: 'app-scrap-detail',
  imports: [RouterLink, PriceBoardComponent, RunListComponent, ConfirmPanelComponent, AlertsPanelComponent],
  template: `
    @if (scrap(); as s) {
      <header class="page-head">
        <div>
          <h1>{{ s.name }}</h1>
          <p class="facts">
            <a [href]="s.start_url" target="_blank" rel="noopener noreferrer">{{ siteName(s.start_url) }}</a>
            <span>{{ s.enabled ? (next() ? 'Próxima lectura: ' + formatWhen(next()) : 'Sin programar') : 'En pausa' }}</span>
          </p>
        </div>
        <div class="actions">
          <a class="btn" [routerLink]="['/scraps', s.id, 'edit']">Editar</a>
          <button type="button" class="btn primary" (click)="runNow()" [disabled]="running()">{{ running() ? 'Ejecutando…' : 'Ejecutar ahora' }}</button>
        </div>
      </header>

      <div class="stack">
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

        @if (latestError(); as failed) {
          <section class="card notice" data-testid="last-run-error" role="alert">
            <h2>La última ejecución falló</h2>
            <p>{{ failed.error_message ?? 'Error desconocido' }}</p>
            @if (isSiteDenied(failed.error_message)) {
              <p class="small muted">
                El sitio ha denegado el acceso a esta lectura automatizada. Ya se ha repetido una vez con las
                cabeceras de un navegador; la aplicación no reintenta más ni intenta sortear sus controles.
                Puede usar una fuente o API autorizada, o contactar con el titular del sitio.
              </p>
            }
            @if (failed.has_page) {
              <p class="small"><a download [href]="pageUrl(failed)">Descargar la página leída</a> para ver qué respondió el sitio.</p>
            }
            <p class="small muted">Los datos de esta ejecución no se incluyen en el precio ni en el histórico.</p>
          </section>
        }

        <section class="card">
          <div class="section-head">
            <h2>Precios</h2>
            @if (summary()?.lastRunAt; as at) { <span class="muted small">Leído {{ formatWhen(at) }}</span> }
          </div>
          @if (series().length) {
            <app-price-board [series]="series()" [mainId]="summary()?.field?.id ?? null" [alerts]="alerts()" [separator]="s.price_decimal_separator" [currency]="s.currency" />
          } @else {
            <p class="muted">Este scrap no tiene ningún campo de tipo precio. Los datos leídos están más abajo.</p>
          }
        </section>

        <div class="columns">
          <app-alerts-panel [scrapId]="s.id" [series]="series()" [mainId]="summary()?.field?.id ?? null" [separator]="s.price_decimal_separator" [currency]="s.currency" (changed)="alerts.set($event)" />
          <section class="card">
            <div class="section-head">
              <h2>Ejecuciones</h2>
              @if (summary(); as m) { <span class="muted small">{{ m.runsCount }} correctas</span> }
            </div>
            <app-run-list [scrapId]="s.id" [runs]="runs()" />
          </section>
        </div>

        <section class="card">
          <div class="section-head">
            <h2>Datos en bruto</h2>
            <span class="muted small">El texto tal como se leyó, de lo más reciente a lo más antiguo</span>
          </div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="Datos en bruto">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  @for (f of fieldNames(); track f) { <th>{{ f }}</th> }
                  <th>Clave</th><th>Página</th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.id) {
                  <tr>
                    <td>{{ formatDate(row.capturedAt) }}</td>
                    @for (f of fieldNames(); track f) { <td>{{ row.values[f]?.raw ?? '—' }}</td> }
                    <td>{{ row.itemKey ?? '—' }}</td>
                    <td class="small url muted" [title]="row.sourceUrl">{{ row.sourceUrl }}</td>
                  </tr>
                } @empty {
                  <tr><td [attr.colspan]="fieldNames().length + 3" class="muted">Sin datos todavía.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        @if (pending() === 'delete') {
          <app-confirm-panel
            title="¿Borrar este scrap?"
            detail="Se borran su definición, sus ejecuciones, todos sus datos y sus avisos. No se puede deshacer."
            confirmLabel="Sí, borrar scrap"
            (confirmed)="confirmPending()"
            (cancelled)="cancelPending()" />
        } @else if (pending() === 'purge') {
          <app-confirm-panel
            title="¿Purgar los datos de este scrap?"
            detail="Se borran todos los precios y datos leídos. El scrap y sus avisos se conservan."
            confirmLabel="Sí, purgar datos"
            (confirmed)="confirmPending()"
            (cancelled)="cancelPending()">
            <label class="check"><input type="checkbox" data-testid="purge-runs" [checked]="purgeRuns()" (change)="purgeRuns.set(!purgeRuns())" /> Borrar también el historial de ejecuciones</label>
          </app-confirm-panel>
        } @else {
          <div class="actions">
            <button type="button" class="btn quiet" data-testid="ask-purge" (click)="askPurge()">Purgar datos</button>
            <button type="button" class="btn quiet danger" data-testid="ask-delete" (click)="askDelete()">Borrar scrap</button>
          </div>
        }
      </div>
    } @else if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    } @else {
      <p class="muted">Cargando…</p>
    }
  `,
  styles: `
    .columns { display: grid; gap: 1.1rem; grid-template-columns: repeat(auto-fit, minmax(min(380px, 100%), 1fr)); align-items: start; }
  `,
})
export class ScrapDetailComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly scrap = signal<Scrap | null>(null);
  readonly summary = signal<Summary | null>(null);
  readonly series = signal<FieldSeries[]>([]);
  readonly alerts = signal<AlertRule[]>([]);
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
  readonly next = computed(() => nextRun(this.scrap()?.cron_expression ?? null));
  readonly formatDate = formatDate;
  readonly formatWhen = formatWhen;
  readonly siteName = siteName;

  private readonly alertsPanel = viewChild(AlertsPanelComponent);
  private id = 0;
  private poll: ReturnType<typeof setInterval> | null = null;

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
        await this.alertsPanel()?.reload();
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
        await this.alertsPanel()?.reload(); // una lectura puede mover el precio al que salta un aviso
      }
    }, 2000);
  }

  private stopPolling(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
  }
}
