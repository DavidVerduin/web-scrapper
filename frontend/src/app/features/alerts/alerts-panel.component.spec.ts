import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api.service';
import { AlertsPanelComponent } from './alerts-panel.component';

describe('AlertsPanelComponent', () => {
  let fixture: ComponentFixture<AlertsPanelComponent>;
  let component: AlertsPanelComponent;
  const api = {
    listAlerts: vi.fn(() => of({ alerts: [] })),
    createAlert: vi.fn(() => of({ alert: {} })),
    deleteAlert: vi.fn(() => of(undefined)),
  };

  beforeEach(async () => {
    Object.values(api).forEach((f) => f.mockClear());
    await TestBed.configureTestingModule({
      imports: [AlertsPanelComponent],
      providers: [{ provide: ApiService, useValue: api }],
    }).compileComponents();
    fixture = TestBed.createComponent(AlertsPanelComponent);
    fixture.componentRef.setInput('scrapId', 5);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await component.ngOnInit();
  });

  it('carga las reglas del scrap', () => {
    expect(api.listAlerts).toHaveBeenCalledWith(5);
  });

  it('añadir un aviso envía el scrap, la dirección, el umbral y el enfriamiento', async () => {
    component.form.patchValue({ direction: 'below', threshold: 50, cooldown_hours: 24 });
    await component.add();
    expect(api.createAlert).toHaveBeenCalledWith({ scrap_id: 5, direction: 'below', threshold: 50, cooldown_hours: 24, enabled: true });
  });

  it('sin umbral no llama a la API y explica el error', async () => {
    component.form.patchValue({ threshold: null });
    await component.add();
    expect(api.createAlert).not.toHaveBeenCalled();
    expect(component.error()).toMatch(/umbral/);
  });

  it('borrar un aviso llama a la API con su id', async () => {
    await component.remove(9);
    expect(api.deleteAlert).toHaveBeenCalledWith(9);
  });
});
