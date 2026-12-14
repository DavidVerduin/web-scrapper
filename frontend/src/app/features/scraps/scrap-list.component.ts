import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ScrapsStore } from '../../core/scraps.store';
import { ApiService } from '../../core/api.service';
import { formatDate } from '../../core/format';
import { PriceSummaryComponent } from './price-summary.component';

/** Lista de scraps en tarjetas (sirve igual en móvil y en escritorio). */
@Component({
  selector: 'app-scrap-list',
  imports: [RouterLink, PriceSummaryComponent],
  template: `
    <header class="page-head">
      <h1>Scraps</h1>
      <a class="button" routerLink="/scraps/new">Nuevo scrap</a>
    </header>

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

  ngOnInit(): void {
    void this.store.load();
  }
}
