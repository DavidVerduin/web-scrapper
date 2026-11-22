import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { AuthStore } from './auth.store';
import { authGuard } from './auth.guard';

describe('authGuard', () => {
  let session = false;
  const authStub = { checkSession: vi.fn(async () => session) };

  beforeEach(() => {
    session = false;
    authStub.checkSession.mockClear();
    TestBed.configureTestingModule({ providers: [{ provide: AuthStore, useValue: authStub }] });
  });

  it('sin sesión devuelve un UrlTree a /login', async () => {
    const router = TestBed.inject(Router);
    const guardResult = await TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));
    expect(guardResult).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(guardResult as UrlTree)).toBe('/login');
  });

  it('con sesión permite el acceso', async () => {
    session = true;
    const guardResult = await TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));
    expect(guardResult).toBe(true);
  });
});
