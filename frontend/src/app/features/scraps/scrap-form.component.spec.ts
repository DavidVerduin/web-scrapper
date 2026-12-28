import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api.service';
import { ScrapFormComponent } from './scrap-form.component';

describe('ScrapFormComponent: aviso de robots.txt y términos', () => {
  let fixture: ComponentFixture<ScrapFormComponent>;
  let component: ScrapFormComponent;
  const api = {
    createScrap: vi.fn(() => of({ scrap: { id: 7 } })),
    updateScrap: vi.fn(),
    getScrap: vi.fn(),
    listScraps: vi.fn(() => of({ scraps: [] })),
  };
  const router = { navigateByUrl: vi.fn(async () => true) };

  beforeEach(async () => {
    api.createScrap.mockClear();
    router.navigateByUrl.mockClear();
    await TestBed.configureTestingModule({
      imports: [ScrapFormComponent],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => null } } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ScrapFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.form.patchValue({ name: 'Auriculares', start_url: 'https://example.com/' });
    // ngOnInit ya añadió un campo vacío: lo rellenamos en lugar de añadir otro.
    component.fields.at(0).patchValue({ name: 'sku', selector: '.sku', is_item_key: true });
  });

  it('muestra el aviso en la creación', () => {
    expect(fixture.nativeElement.querySelector('[aria-label="Aviso legal"]')).not.toBeNull();
  });

  it('no guarda un scrap nuevo sin aceptar el aviso', async () => {
    await component.save();
    expect(api.createScrap).not.toHaveBeenCalled();
    expect(component.errors()[0].field).toBe('acceptTerms');
  });

  it('guarda cuando el aviso está aceptado', async () => {
    component.form.controls.acceptTerms.setValue(true);
    await component.save();
    expect(api.createScrap).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/scraps/7');
  });
});

describe('ScrapFormComponent: edición de campos', () => {
  const field = (id: number, name: string, readings = 0, alerts = 0) =>
    ({ id, name, selector: '.p', attribute: 'textContent', value_type: 'price', is_item_key: false, is_price_of_interest: false, readings, alerts });
  let saved: ReturnType<typeof field>[];
  let fixture: ComponentFixture<ScrapFormComponent>;
  let component: ScrapFormComponent;
  const updateScrap = vi.fn((_id: number, _body: { fields: { id?: number | null; name: string }[] }) => of({ scrap: { id: 3 } }));
  const getScrap = vi.fn(() => of({
    scrap: {
      id: 3, name: 'Hotel', start_url: 'https://example.com/', cron_expression: null, enabled: false, retention_days: 90, request_delay_ms: 1000,
      price_decimal_separator: ',', currency: 'EUR', steps: [], fields: saved,
    },
  }));
  const sent = () => updateScrap.mock.calls[0][1].fields.map((f) => [f.id ?? null, f.name]);
  const names = () => component.fields.getRawValue().map((f) => f['name']);
  const dialog = () => (fixture.nativeElement as HTMLElement).querySelector('[role="alertdialog"]');
  const click = async (testId: string) => {
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const save = async () => { await component.save(); fixture.detectChanges(); };

  beforeEach(async () => {
    updateScrap.mockClear();
    saved = [field(11, 'Desayuno', 12, 1), field(12, 'Media Pension', 12, 2), field(13, 'Notas')];
    await TestBed.configureTestingModule({
      imports: [ScrapFormComponent],
      providers: [
        { provide: ApiService, useValue: { getScrap, updateScrap, listScraps: () => of({ scraps: [] }) } },
        { provide: Router, useValue: { navigateByUrl: async () => true, createUrlTree: () => ({}), serializeUrl: () => '', events: of() } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '3' } } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ScrapFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('renombrar un campo envía su id, para que conserve su histórico', async () => {
    component.fields.at(1).patchValue({ name: 'Media Pensión' });
    component.addField();
    component.fields.at(3).patchValue({ name: 'Todo incluido', selector: '.t' });
    await save();
    expect(dialog()).toBeNull();
    expect(sent()).toEqual([[11, 'Desayuno'], [12, 'Media Pensión'], [13, 'Notas'], [null, 'Todo incluido']]);
  });

  it('quitar un campo con datos no se guarda sin confirmar, y dice qué se pierde', async () => {
    component.fields.removeAt(0);
    await save();
    expect(updateScrap).not.toHaveBeenCalled();
    expect(dialog()?.textContent).toContain('¿Quitar Desayuno?');
    expect(dialog()?.textContent).toContain('Al guardar se borran 12 lecturas y 1 aviso. No se puede deshacer.');
    await click('confirm');
    expect(sent()).toEqual([[12, 'Media Pension'], [13, 'Notas']]);
  });

  it('al rechazarlo, los campos vuelven al formulario y no se guarda nada', async () => {
    component.fields.removeAt(0);
    component.fields.removeAt(0);
    await save();
    expect(dialog()?.textContent).toContain('¿Quitar Desayuno y Media Pension?');
    expect(dialog()?.textContent).toContain('24 lecturas y 3 avisos');
    await click('cancel');
    expect(dialog()).toBeNull();
    expect(updateScrap).not.toHaveBeenCalled();
    expect(names()).toEqual(['Notas', 'Desayuno', 'Media Pension']);
  });

  it('no pregunta si el campo no tiene datos, o si otro con su nombre los conserva', async () => {
    component.fields.removeAt(2);
    component.fields.removeAt(0);
    component.addField();
    component.fields.at(1).patchValue({ name: 'Desayuno', selector: '.nuevo' });
    await save();
    expect(dialog()).toBeNull();
    expect(sent()).toEqual([[12, 'Media Pension'], [null, 'Desayuno']]);
  });

  it('cuenta los datos al guardar, no al abrir el formulario', async () => {
    component.fields.removeAt(2);
    saved = [saved[0], saved[1], field(13, 'Notas', 1)];
    await save();
    expect(updateScrap).not.toHaveBeenCalled();
    expect(dialog()?.textContent).toContain('Al guardar se borra 1 lectura.');
  });

  it('si tras preguntar se quita otro campo con datos, vuelve a preguntar', async () => {
    component.fields.removeAt(0);
    await save();
    component.fields.removeAt(0);
    await click('confirm');
    expect(updateScrap).not.toHaveBeenCalled();
    expect(dialog()?.textContent).toContain('¿Quitar Desayuno y Media Pension?');
  });
});
