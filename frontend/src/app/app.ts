import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStore } from './core/auth.store';

/** Raíz: sin sesión muestra sólo la pantalla de login; con sesión, el shell con navegación. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    @if (auth.isLoggedIn()) {
      <header class="topbar">
        <a class="brand" routerLink="/scraps"><img src="favicon.svg" alt="" />Web Scrapper</a>
        <nav aria-label="Navegación principal">
          <a routerLink="/scraps" routerLinkActive="active">Scraps</a>
          <a routerLink="/ajustes/telegram" routerLinkActive="active">Telegram</a>
        </nav>
        <button type="button" class="btn quiet" (click)="logout()">Salir</button>
      </header>
      <main class="page">
        <router-outlet />
      </main>
      <nav class="bottom-nav" aria-label="Navegación móvil">
        <a routerLink="/scraps" routerLinkActive="active"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h5l6 10h5M4 17h3M17 7h3" /></svg>Scraps</a>
        <a routerLink="/scraps/new"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>Nuevo</a>
        <a routerLink="/ajustes/telegram" routerLinkActive="active"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 4L3 11l6 2.500M21 4l-3 16-9-6.500M21 4L9 13.500V20l3.500-4" /></svg>Telegram</a>
        <button type="button" (click)="logout()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4H5v16h9M10 12h11M17 8l4 4-4 4" /></svg>Salir</button>
      </nav>
    } @else {
      <router-outlet />
    }
  `,
})
export class App {
  readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
