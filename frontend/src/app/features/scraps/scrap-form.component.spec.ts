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
