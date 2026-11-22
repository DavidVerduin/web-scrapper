import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { User } from './models';

/** Estado de sesión con signals. `checkSession` consulta /api/auth/me al cargar la app. */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly api = inject(ApiService);

  readonly user = signal<User | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly isLoggedIn = computed(() => this.user() !== null);

  async login(username: string, password: string): Promise<boolean> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await firstValueFrom(this.api.login(username, password));
      this.user.set(res.user);
      return true;
    } catch (err) {
      const status = (err as { status?: number }).status;
      this.error.set(status === 429 ? 'Demasiados intentos. Espere unos minutos.' : 'Usuario o contraseña incorrectos.');
      this.user.set(null);
      return false;
    } finally {
      this.loading.set(false);
    }
  }

  async checkSession(): Promise<boolean> {
    if (this.isLoggedIn()) return true;
    try {
      const res = await firstValueFrom(this.api.me());
      this.user.set(res.user);
      return true;
    } catch {
      this.user.set(null);
      return false;
    }
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.api.logout());
    } finally {
      this.user.set(null);
    }
  }
}
