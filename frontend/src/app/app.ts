import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStore } from './core/auth.store';

/** Raíz: sin sesión muestra sólo la pantalla de login; con sesión, el shell con navegación. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    @if (auth.isLoggedIn()) {
      <div class="shell">
        <aside class="sidebar" aria-label="Navegación principal">
          <div class="brand">Web Scrapper</div>
          <nav>
            <a routerLink="/scraps" routerLinkActive="active">Scraps</a>
            <a routerLink="/scraps/new" routerLinkActive="active">Nuevo scrap</a>
            <a routerLink="/ajustes/telegram" routerLinkActive="active">Telegram</a>
          </nav>
          <button type="button" class="ghost logout" (click)="logout()">Salir</button>
        </aside>
        <main class="content">
          <router-outlet />
        </main>
        <nav class="bottom-nav" aria-label="Navegación móvil">
          <a routerLink="/scraps" routerLinkActive="active">Scraps</a>
          <a routerLink="/scraps/new" routerLinkActive="active">Nuevo</a>
          <button type="button" class="ghost" (click)="logout()">Salir</button>
        </nav>
      </div>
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
