import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { ApiService } from './api.service';
import { ScrapsStore } from './scraps.store';

describe('ScrapsStore', () => {
  const api = { listScraps: vi.fn() };

  beforeEach(() => {
    api.listScraps.mockReset();
    TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: api }] });
  });

  it('estado inicial vacío', () => {
    const store = TestBed.inject(ScrapsStore);
    expect(store.scraps()).toEqual([]);
    expect(store.error()).toBeNull();
  });

  it('load rellena la lista', async () => {
    const list = [{ id: 1, name: 'A', start_url: 'https://a', cron_expression: null, enabled: false, last_status: null, last_started_at: null }];
    api.listScraps.mockReturnValue(of({ scraps: list }));
    const store = TestBed.inject(ScrapsStore);
    await store.load();
    expect(store.scraps()).toEqual(list);
    expect(store.loading()).toBe(false);
  });

  it('load con error deja el mensaje y la lista intacta', async () => {
    api.listScraps.mockReturnValue(throwError(() => new Error('red')));
    const store = TestBed.inject(ScrapsStore);
    await store.load();
    expect(store.error()).toMatch(/No se pudo cargar/);
    expect(store.scraps()).toEqual([]);
  });
});
