import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { ApiService } from './api.service';
import { AuthStore } from './auth.store';

describe('AuthStore', () => {
  const api = {
    login: vi.fn(),
    logout: vi.fn(),
    me: vi.fn(),
  };

  beforeEach(() => {
    api.login.mockReset();
    api.logout.mockReset();
    api.me.mockReset();
    TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: api }] });
  });

  it('estado inicial: sin usuario, sin error y sin cargar', () => {
    const store = TestBed.inject(AuthStore);
    expect(store.user()).toBeNull();
    expect(store.isLoggedIn()).toBe(false);
    expect(store.error()).toBeNull();
    expect(store.loading()).toBe(false);
  });

  it('login correcto guarda el usuario', async () => {
    api.login.mockReturnValue(of({ user: { id: 1, username: 'admin' } }));
    const store = TestBed.inject(AuthStore);
    const ok = await store.login('admin', 'secreto');
    expect(ok).toBe(true);
    expect(store.user()).toEqual({ id: 1, username: 'admin' });
    expect(store.isLoggedIn()).toBe(true);
    expect(store.loading()).toBe(false);
  });

  it('login incorrecto deja el error y ningún usuario', async () => {
    api.login.mockReturnValue(throwError(() => ({ status: 401 })));
    const store = TestBed.inject(AuthStore);
    const ok = await store.login('admin', 'mal');
    expect(ok).toBe(false);
    expect(store.user()).toBeNull();
    expect(store.error()).toMatch(/incorrectos/);
  });

  it('límite de intentos (429) muestra un mensaje específico', async () => {
    api.login.mockReturnValue(throwError(() => ({ status: 429 })));
    const store = TestBed.inject(AuthStore);
    await store.login('admin', 'mal');
    expect(store.error()).toMatch(/Demasiados intentos/);
  });

  it('checkSession sin sesión devuelve false', async () => {
    api.me.mockReturnValue(throwError(() => ({ status: 401 })));
    expect(await TestBed.inject(AuthStore).checkSession()).toBe(false);
  });
});
