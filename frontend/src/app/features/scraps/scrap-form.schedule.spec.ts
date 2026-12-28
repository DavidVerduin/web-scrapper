import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api.service';
import { ScrapFormComponent } from './scrap-form.component';

const flush = () => new Promise((r) => setTimeout(r, 0));

const savedScrap = (cron: string | null) => ({
  id: 5,
  user_id: 1,
  name: 'Monitor',
  start_url: 'https://example.com/',
  cron_expression: cron,
  enabled: true,
  retention_days: 90,
  request_delay_ms: 1000,
  price_decimal_separator: ',' as const,
  currency: 'EUR',
  steps: [],
  fields: [{ name: 'sku', selector: '.sku', attribute: 'textContent', value_type: 'text' as const, is_item_key: true, is_price_of_interest: false }],
});

describe('ScrapFormComponent: programación', () => {
  let fixture: ComponentFixture<ScrapFormComponent>;
  let component: ScrapFormComponent;
  const api = {
    createScrap: vi.fn(() => of({ scrap: { id: 7 } })),
    updateScrap: vi.fn(() => of({ scrap: { id: 5 } })),
    getScrap: vi.fn(),
    listScraps: vi.fn(() => of({ scraps: [] })),
  };
  const router = { navigateByUrl: vi.fn(async () => true) };

  const el = () => fixture.nativeElement as HTMLElement;
  const control = (testid: string) => el().querySelector(`[data-testid="${testid}"]`) as HTMLElement | null;
  const status = () => control('schedule-status')!;

  /** Elige una opción de un select (por valor). */
  function choose(testid: string, value: string): void {
    const s = control(testid) as HTMLSelectElement;
    s.value = value;
    s.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  /** Elige la hora (0-23) del selector de hora, cuyas opciones usan ngValue. */
  function chooseHour(hour: number): void {
    const s = control('schedule-hour') as HTMLSelectElement;
    s.selectedIndex = hour;
    s.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function typeCron(value: string): void {
    const i = control('schedule-cron') as HTMLInputElement;
    i.value = value;
    i.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  async function mount(routeId: string | null): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [ScrapFormComponent],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => routeId } } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ScrapFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
  }

  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockClear());
    router.navigateByUrl.mockClear();
  });

  describe('crear', () => {
    beforeEach(async () => {
      await mount(null);
      component.form.patchValue({ name: 'Auriculares', start_url: 'https://example.com/' });
      component.fields.at(0).patchValue({ name: 'sku', selector: '.sku', is_item_key: true });
      component.form.controls.acceptTerms.setValue(true);
      fixture.detectChanges();
    });

    it('por defecto no programa y lo indica sin mostrar cron', () => {
      expect((control('schedule-preset') as HTMLSelectElement).value).toBe('none');
      expect(status().textContent).toContain('Sin programación');
      expect(control('schedule-cron')).toBeNull();
    });

    it('elegir una frecuencia habitual genera el cron sin pedir sintaxis', () => {
      choose('schedule-preset', 'every-2h');
      expect(component.form.controls.cron_expression.value).toBe('0 */2 * * *');
      expect(control('schedule-cron')).toBeNull();
      expect(status().textContent).toContain('Cada 2 horas');
      expect(status().textContent).toContain('0 */2 * * *');
      expect(status().textContent).toContain('Próxima ejecución');
    });

    it('la frecuencia diaria usa la hora elegida', () => {
      choose('schedule-preset', 'daily');
      expect(control('schedule-hour')).not.toBeNull();
      chooseHour(6);
      expect(component.form.controls.cron_expression.value).toBe('0 6 * * *');
      expect(status().textContent).toContain('Cada día a las 06:00');
    });

    it('la opción personalizada muestra el campo y acepta una expresión válida', () => {
      choose('schedule-preset', 'custom');
      expect(control('schedule-cron')).not.toBeNull();
      typeCron('0 */3 * * *');
      expect(component.form.controls.cron_expression.value).toBe('0 */3 * * *');
      expect(status().classList.contains('error')).toBe(false);
    });

    it('la opción personalizada muestra el error de una expresión inválida', () => {
      choose('schedule-preset', 'custom');
      typeCron('no es cron');
      expect(status().classList.contains('error')).toBe(true);
      expect(status().textContent).toContain('debe tener 5 campos');
      typeCron('61 * * * *');
      expect(status().textContent).toContain('valor no válido en el campo minuto');
    });

    it('la opción personalizada avisa del intervalo mínimo y no guarda', async () => {
      choose('schedule-preset', 'custom');
      typeCron('* * * * *');
      expect(status().classList.contains('error')).toBe(true);
      expect(status().textContent).toContain('intervalo mínimo es de 5 minutos');

      await component.save();
      expect(api.createScrap).not.toHaveBeenCalled();
      expect(component.errors()[0]).toEqual({ field: 'cron_expression', message: 'el intervalo mínimo es de 5 minutos' });
    });

    it('acepta exactamente 5 minutos (límite inclusivo)', () => {
      choose('schedule-preset', 'custom');
      typeCron('*/5 * * * *');
      expect(status().classList.contains('error')).toBe(false);
    });

    it('guardar envía la frecuencia elegida tal como la usa la API', async () => {
      choose('schedule-preset', 'every-30m');
      await component.save();
      expect(api.createScrap).toHaveBeenCalledWith(expect.objectContaining({ cron_expression: '*/30 * * * *' }));
      expect(router.navigateByUrl).toHaveBeenCalledWith('/scraps/7');
    });

    it('sin programación se guarda sin cron', async () => {
      await component.save();
      expect(api.createScrap).toHaveBeenCalledWith(expect.objectContaining({ cron_expression: null }));
    });

    it('un scrap habilitado sin programación no se envía a la API', async () => {
      component.form.controls.enabled.setValue(true);
      await component.save();
      expect(api.createScrap).not.toHaveBeenCalled();
      expect(component.errors()[0].field).toBe('cron_expression');
    });
  });

  describe('editar', () => {
    it('muestra la frecuencia habitual guardada', async () => {
      api.getScrap.mockReturnValueOnce(of({ scrap: savedScrap('0 */6 * * *') }) as never);
      await mount('5');
      expect((control('schedule-preset') as HTMLSelectElement).value).toBe('every-6h');
      expect(control('schedule-cron')).toBeNull();
    });

    it('muestra la hora de una frecuencia diaria guardada', async () => {
      api.getScrap.mockReturnValueOnce(of({ scrap: savedScrap('0 7 * * *') }) as never);
      await mount('5');
      expect((control('schedule-preset') as HTMLSelectElement).value).toBe('daily');
      expect(component.form.controls.daily_hour.value).toBe(7);
      expect(status().textContent).toContain('Cada día a las 07:00');
    });

    it('muestra una expresión personalizada guardada en el campo cron', async () => {
      api.getScrap.mockReturnValueOnce(of({ scrap: savedScrap('0,30 8-20 * * *') }) as never);
      await mount('5');
      expect((control('schedule-preset') as HTMLSelectElement).value).toBe('custom');
      expect((control('schedule-cron') as HTMLInputElement).value).toBe('0,30 8-20 * * *');
    });

    it('guardar sin tocar la programación conserva el cron guardado', async () => {
      api.getScrap.mockReturnValueOnce(of({ scrap: savedScrap('0,30 8-20 * * *') }) as never);
      await mount('5');
      api.getScrap.mockReturnValueOnce(of({ scrap: savedScrap('0,30 8-20 * * *') }) as never);
      await component.save();
      expect(api.updateScrap).toHaveBeenCalledWith(5, expect.objectContaining({ cron_expression: '0,30 8-20 * * *' }));
    });
  });
});
