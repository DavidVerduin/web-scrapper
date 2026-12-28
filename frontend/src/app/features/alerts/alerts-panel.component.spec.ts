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

  it('con varios precios avisa del de interés salvo que se elija otro', async () => {
    const price = (id: number, name: string, last: number) => ({ field: { id, name }, last, min: last, max: last, points: [] });
    fixture.componentRef.setInput('series', [price(4, 'Desayuno', 1666), price(6, 'Todo Incluido', 3278)]);
    fixture.componentRef.setInput('mainId', 6);
    fixture.detectChanges();
    component.form.patchValue({ threshold: 1900 });
    await component.add();
    expect(api.createAlert).toHaveBeenLastCalledWith(expect.objectContaining({ field_id: 6, threshold: 1900 }));
    component.form.patchValue({ field_id: 4, threshold: 1500 });
    await component.add();
    expect(api.createAlert).toHaveBeenLastCalledWith(expect.objectContaining({ field_id: 4, threshold: 1500 }));
  });

  it('dice qué precio vigila y cuánto le falta', () => {
    fixture.componentRef.setInput('series', [{ field: { id: 6, name: 'Todo Incluido' }, last: 3278, min: 3278, max: 3278, points: [] }]);
    component.alerts.set([{ id: 1, scrap_id: 5, field_id: 6, direction: 'below', threshold: 1900, cooldown_hours: 24, enabled: true, last_triggered_at: null }]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('li')?.textContent).toMatch(/Todo Incluido baja de 1\.900,00.*Faltan 1\.378,00/s);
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
