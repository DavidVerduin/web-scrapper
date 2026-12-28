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
  it('renombrar un campo envía su id, para que conserve su histórico', async () => {
    const field = (id: number, name: string) => ({ id, name, selector: '.p', attribute: 'textContent', value_type: 'price', is_item_key: false, is_price_of_interest: false });
    const scrap = {
      id: 3, name: 'Hotel', start_url: 'https://example.com/', cron_expression: null, enabled: false, retention_days: 90, request_delay_ms: 1000,
      price_decimal_separator: ',', currency: 'EUR', steps: [], fields: [field(11, 'Desayuno'), field(12, 'Media Pension')],
    };
    const updateScrap = vi.fn((_id: number, _body: { fields: { id?: number | null; name: string }[] }) => of({ scrap: { id: 3 } }));
    await TestBed.configureTestingModule({
      imports: [ScrapFormComponent],
      providers: [
        { provide: ApiService, useValue: { getScrap: () => of({ scrap }), updateScrap, listScraps: () => of({ scraps: [] }) } },
        { provide: Router, useValue: { navigateByUrl: async () => true } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '3' } } } },
      ],
    }).overrideComponent(ScrapFormComponent, { set: { template: '' , imports: [] } }).compileComponents();
    const component = TestBed.createComponent(ScrapFormComponent).componentInstance;
    await component.ngOnInit();
    component.fields.at(1).patchValue({ name: 'Media Pensión' });
    component.addField();
    component.fields.at(2).patchValue({ name: 'Todo incluido', selector: '.t' });
    await component.save();
    const sent = updateScrap.mock.calls[0][1].fields;
    expect(sent.map((f) => [f.id ?? null, f.name])).toEqual([[11, 'Desayuno'], [12, 'Media Pensión'], [null, 'Todo incluido']]);
  });
});
