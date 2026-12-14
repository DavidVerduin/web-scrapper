import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api.service';
import { TelegramSettingsComponent } from './telegram-settings.component';

describe('TelegramSettingsComponent', () => {
  let fixture: ComponentFixture<TelegramSettingsComponent>;
  let component: TelegramSettingsComponent;
  const api = {
    telegramSettings: vi.fn(() => of({ chat_id: '123', enabled: true, token_configured: true })),
    saveTelegramSettings: vi.fn(() => of({ chat_id: '456', enabled: true, token_configured: true })),
    testTelegram: vi.fn(() => of({ ok: true })),
  };

  beforeEach(async () => {
    Object.values(api).forEach((f) => f.mockClear());
    await TestBed.configureTestingModule({
      imports: [TelegramSettingsComponent],
      providers: [{ provide: ApiService, useValue: api }],
    }).compileComponents();
    fixture = TestBed.createComponent(TelegramSettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await component.ngOnInit();
  });

  it('carga el chat y el estado sin mostrar ningún token', () => {
    expect(component.form.controls.chat_id.value).toBe('123');
    expect(component.tokenConfigured()).toBe(true);
    expect(JSON.stringify(api.telegramSettings.mock.results)).not.toMatch(/token":\s*"/);
  });

  it('guardar envía el chat sin espacios y la activación', async () => {
    component.form.patchValue({ chat_id: '  456 ', enabled: true });
    await component.save();
    expect(api.saveTelegramSettings).toHaveBeenCalledWith({ chat_id: '456', enabled: true });
  });

  it('un chat con formato inválido no se guarda', async () => {
    component.form.patchValue({ chat_id: 'no válido' });
    await component.save();
    expect(api.saveTelegramSettings).not.toHaveBeenCalled();
  });

  it('la prueba muestra el resultado; un error del servidor se muestra tal cual', async () => {
    await component.test();
    expect(component.message()).toMatch(/enviado/);
    api.testTelegram.mockReturnValueOnce(throwError(() => ({ error: { error: 'chat not found' } })));
    await component.test();
    expect(component.error()).toBe('chat not found');
  });
});
