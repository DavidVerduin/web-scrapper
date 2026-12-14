import { Component, OnInit, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { RouterLink } from '@angular/router';
import { ScrapsStore } from '../../core/scraps.store';
import { ApiService } from '../../core/api.service';
import { formatDate } from '../../core/format';
import { PriceSummaryComponent } from './price-summary.component';
import { ConfirmPanelComponent } from './confirm-panel.component';

/** Lista de scraps en tarjetas (sirve igual en móvil y en escritorio). */
@Component({
  selector: 'app-scrap-list',
  imports: [RouterLink, PriceSummaryComponent, ConfirmPanelComponent],
  template: `
    <header class="page-head">
      <h1>Scraps</h1>
      <div class="actions">
        <button type="button" class="ghost" data-testid="ask-purge-all" (click)="purgeAskOpen.set(true)" [disabled]="store.scraps().length === 0">Purgar datos de todos</button>
        <a class="button" routerLink="/scraps/new">Nuevo scrap</a>
      </div>
    </header>

    @if (purgeAskOpen()) {
      <app-confirm-panel
        title="¿Purgar los datos de todos los scraps?"
        detail="Se borran todos los items y valores de todos sus scraps. Las definiciones se conservan."
        confirmLabel="Sí, purgar todo"
        (confirmed)="purgeAll()"
        (cancelled)="purgeAskOpen.set(false)" />
    }

    @if (store.error()) {
      <p class="error" role="alert">{{ store.error() }}</p>
    }

    @if (store.loading()) {
      <p class="muted">Cargando…</p>
    } @else if (store.scraps().length === 0) {
      <section class="empty card">
        <h2>Todavía no hay scraps</h2>
        <p class="muted">Cree uno indicando la URL, los pasos de navegación y los campos a extraer.</p>
        <a class="button" routerLink="/scraps/new">Crear el primero</a>
      </section>
    } @else {
      <ul class="cards">
        @for (s of store.scraps(); track s.id) {
          <li class="card">
            <a [routerLink]="['/scraps', s.id]" class="card-title">{{ s.name }}</a>
            <p class="muted small url">{{ s.start_url }}</p>
            <app-price-summary [min]="s.price.min" [last]="s.price.last" [separator]="s.price.separator" [currency]="s.price.currency" />
            <dl class="meta">
              <dt>Estado</dt>
              <dd>
                <span class="pill" [class.on]="s.enabled">{{ s.enabled ? 'Activo' : 'Deshabilitado' }}</span>
              </dd>
              <dt>Última ejecución</dt>
              <dd>{{ s.last_status ?? 'nunca' }} · {{ formatDate(s.last_started_at) }}</dd>
            </dl>
          </li>
        }
      </ul>
    }
  `,
})
export class ScrapListComponent implements OnInit {
  readonly store = inject(ScrapsStore);
  readonly formatDate = formatDate;
  readonly purgeAskOpen = signal(false);
  private readonly api = inject(ApiService);

  async purgeAll(): Promise<void> {
    this.purgeAskOpen.set(false);
    try {
      await firstValueFrom(this.api.purgeAll(false));
    } catch {
      this.store.error.set('No se pudieron purgar los datos.');
    }
  }

  ngOnInit(): void {
    void this.store.load();
  }
}
