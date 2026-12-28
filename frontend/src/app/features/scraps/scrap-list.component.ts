import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { RouterLink } from '@angular/router';
import { ScrapsStore } from '../../core/scraps.store';
import { ApiService } from '../../core/api.service';
import { nextRun } from '../../core/cron';
import { formatWhen, runStatus, siteName } from '../../core/format';
import { PriceSummaryComponent } from './price-summary.component';
import { ConfirmPanelComponent } from './confirm-panel.component';
import { SparklineComponent } from './sparkline.component';

/** Lista de scraps en tarjetas (sirve igual en móvil y en escritorio). */
@Component({
  selector: 'app-scrap-list',
  imports: [RouterLink, PriceSummaryComponent, ConfirmPanelComponent, SparklineComponent],
  template: `
    <header class="page-head">
      <div><h1>Scraps</h1></div>
      <a class="btn primary" routerLink="/scraps/new">Nuevo scrap</a>
    </header>

    <div class="stack">
      @if (store.error()) {
        <p class="error" role="alert">{{ store.error() }}</p>
      }

      @if (store.loading() && cards().length === 0) {
        <p class="muted">Cargando…</p>
      } @else if (cards().length === 0) {
        @if (!store.error()) {
          <section class="card empty">
            <h2>Todavía no hay scraps</h2>
            <p class="muted">Un scrap lee una web cada cierto tiempo y guarda los datos que le indique. Necesita la URL y el selector de cada dato.</p>
            <div><a class="btn primary" routerLink="/scraps/new">Crear el primero</a></div>
          </section>
        }
      } @else {
        <ul class="cards">
          @for (s of cards(); track s.id) {
            <li class="card" [class.paused]="!s.enabled">
              <div class="title">
                <h2><a [routerLink]="['/scraps', s.id]">{{ s.name }}</a></h2>
                <p class="muted small ell">{{ s.site }}</p>
              </div>
              <div class="price">
                <p class="field">{{ s.price.field ?? 'Sin campo de precio' }}</p>
                <app-price-summary [min]="s.price.min" [last]="s.price.last" [separator]="s.price.separator" [currency]="s.price.currency" />
                <app-sparkline [values]="s.price.trend" />
              </div>
              <div class="foot">
                <span class="status" [class]="s.status.kind">{{ s.status.label }}</span>
                @if (s.last_started_at) { <span>{{ formatWhen(s.last_started_at) }}</span> }
                <span class="next">{{ s.enabled ? (s.next ? 'Próxima: ' + formatWhen(s.next) : 'Sin programar') : 'En pausa' }}</span>
              </div>
            </li>
          }
        </ul>

        @if (purgeAskOpen()) {
          <app-confirm-panel
            title="¿Purgar los datos de todos los scraps?"
            detail="Se borran todos los precios y datos leídos de todos sus scraps. Las definiciones se conservan."
            confirmLabel="Sí, purgar todo"
            (confirmed)="purgeAll()"
            (cancelled)="purgeAskOpen.set(false)" />
        } @else {
          <div><button type="button" class="btn quiet" data-testid="ask-purge-all" (click)="purgeAskOpen.set(true)">Purgar datos de todos</button></div>
        }
      }
    </div>
  `,
  styles: `
    .empty { justify-items: start; }
    .cards { display: grid; gap: 1.1rem; grid-template-columns: repeat(auto-fill, minmax(min(420px, 100%), 1fr)); }
    .cards .card { position: relative; display: grid; gap: 1.1rem; grid-template-columns: minmax(0, 1fr); align-content: space-between; border: 1px solid transparent; }
    .cards .card:hover { border-color: var(--line); }
    .title { display: grid; gap: .2rem; min-width: 0; }
    h2 { font-size: 1.3rem; overflow-wrap: anywhere; }
    h2 a { color: inherit; text-decoration: none; }
    h2 a::after { content: ''; position: absolute; inset: 0; border-radius: var(--r); }
    h2 a:focus-visible { outline: none; }
    h2 a:focus-visible::after { outline: 3px solid var(--accent); }
    .price { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .2rem 1.5rem; align-items: center; }
    .field { font-weight: 600; }
    app-sparkline { grid-area: 1 / 2 / 3; }
    .foot { display: flex; flex-wrap: wrap; gap: .4rem .8rem; align-items: center; padding-top: .9rem; border-top: 1px solid var(--hair); color: var(--muted); font-size: .92rem; }
    .next { margin-left: auto; }
    .paused .price { opacity: .65; }
    @media (max-width: 767px) {
      app-price-summary { grid-column: 1 / -1; }
      app-sparkline { grid-area: 1 / 2; }
      .foot, .foot .status { font-size: .86rem; }
      .foot { gap: .4rem .6rem; }
    }
  `,
})
export class ScrapListComponent implements OnInit {
  readonly store = inject(ScrapsStore);
  readonly formatWhen = formatWhen;
  readonly purgeAskOpen = signal(false);
  private readonly api = inject(ApiService);

  readonly cards = computed(() =>
    this.store.scraps().map((s) => ({
      ...s,
      site: siteName(s.start_url),
      status: runStatus(s.last_status),
      next: s.enabled ? nextRun(s.cron_expression) : null,
    })),
  );

  async purgeAll(): Promise<void> {
    this.purgeAskOpen.set(false);
    try {
      await firstValueFrom(this.api.purgeAll(false));
      await this.store.load();
    } catch {
      this.store.error.set('No se pudieron purgar los datos.');
    }
  }

  ngOnInit(): void {
    void this.store.load();
  }
}
