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
    component.form.patchValue({ condition: 'below', threshold: 50, cooldown_hours: 24 });
    await component.add();
    expect(api.createAlert).toHaveBeenCalledWith({ scrap_id: 5, kind: 'fixed', direction: 'below', threshold: 50, cooldown_hours: 24, enabled: true });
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
    component.alerts.set([{ id: 1, scrap_id: 5, field_id: 6, kind: 'fixed', direction: 'below', threshold: 1900, cooldown_hours: 24, enabled: true, last_triggered_at: null, trigger_price: 1900 }]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('li')?.textContent).toMatch(/Todo Incluido baja de 1\.900,00.*Faltan 1\.378,00/s);
  });

  it('porcentaje y mínimo: enseñan a qué precio saltarían antes de guardarlos', async () => {
    fixture.componentRef.setInput('currency', 'EUR');
    fixture.componentRef.setInput('series', [{ field: { id: 6, name: 'Todo Incluido' }, last: 3278, min: 3100, max: 3300, points: [] }]);
    const preview = () => { fixture.detectChanges(); return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="alert-preview"]')?.textContent; };
    component.form.patchValue({ condition: 'percent', threshold: 5 });
    expect(preview()).toBe('Ahora vale 3.278,00 EUR: saltaría a 3.114,10 EUR.');
    await component.add();
    expect(api.createAlert).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'percent', direction: 'below', threshold: 5 }));

    component.form.patchValue({ condition: 'minimum', threshold: null });
    expect(preview()).toBe('Saltaría por debajo de 3.100,00 EUR, el más bajo hasta ahora.');
    await component.add();
    expect(api.createAlert).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'minimum', direction: 'below' }));
    expect(component.error()).toBeNull();
  });

  it('un porcentaje imposible no llama a la API', async () => {
    component.form.patchValue({ condition: 'percent', threshold: 100 });
    await component.add();
    expect(api.createAlert).not.toHaveBeenCalled();
    expect(component.error()).toMatch(/entre 0 y 100/);
  });

  it('explica cada tipo de aviso y cuánto le falta', () => {
    fixture.componentRef.setInput('series', [{ field: { id: 6, name: 'Todo Incluido' }, last: 3278, min: 3278, max: 3278, points: [] }]);
    const rule = { scrap_id: 5, field_id: 6, direction: 'below' as const, cooldown_hours: 24, enabled: true, last_triggered_at: null };
    component.alerts.set([
      { ...rule, id: 1, kind: 'percent', threshold: 2.5, trigger_price: 3196.05 },
      { ...rule, id: 2, kind: 'minimum', threshold: 0, trigger_price: 3278 },
      { ...rule, id: 3, kind: 'percent', threshold: 5, trigger_price: null },
    ]);
    fixture.detectChanges();
    const texts = [...(fixture.nativeElement as HTMLElement).querySelectorAll('li > div')].map((e) => [...e.children].map((p) => p.textContent!.trim()).join(' | '));
    expect(texts).toEqual([
      'Todo Incluido baja un 2,5 % | Salta a 3.196,05 · faltan 81,95',
      'Todo Incluido marca un mínimo histórico | Salta por debajo de 3.278,00',
      'Todo Incluido baja un 5 % | Empezará a contar con la próxima lectura',
    ]);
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
