import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api.service';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  const api = { login: vi.fn(() => of({ user: { id: 1, username: 'admin' } })), me: vi.fn(), logout: vi.fn() };
  const router = { navigateByUrl: vi.fn(async () => true) };

  beforeEach(async () => {
    api.login.mockClear();
    router.navigateByUrl.mockClear();
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
  });

  it('enviar con datos válidos llama al servicio y navega a la lista', async () => {
    const component = fixture.componentInstance;
    component.form.setValue({ username: 'admin', password: 'secreto' });
    await component.submit();
    expect(api.login).toHaveBeenCalledWith('admin', 'secreto');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/scraps');
  });

  it('no envía si el formulario está incompleto', async () => {
    const component = fixture.componentInstance;
    component.form.setValue({ username: '', password: '' });
    await component.submit();
    expect(api.login).not.toHaveBeenCalled();
  });
});
