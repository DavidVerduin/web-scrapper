import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { ScrapListItem } from './models';

/** Lista de scraps con estado de carga y error, con signals. */
@Injectable({ providedIn: 'root' })
export class ScrapsStore {
  private readonly api = inject(ApiService);

  readonly scraps = signal<ScrapListItem[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await firstValueFrom(this.api.listScraps());
      this.scraps.set(res.scraps);
    } catch {
      this.error.set('No se pudo cargar la lista de scraps.');
    } finally {
      this.loading.set(false);
    }
  }
}
