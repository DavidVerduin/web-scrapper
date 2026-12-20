import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api.service';
import { ScrapDetailComponent } from './scrap-detail.component';

describe('ScrapDetailComponent: borrado y purga con confirmación', () => {
  let fixture: ComponentFixture<ScrapDetailComponent>;
  let component: ScrapDetailComponent;
  const scrap = { id: 3, name: 'Auriculares', start_url: 'https://example.com', price_decimal_separator: ',', currency: 'EUR', fields: [], steps: [] };
  const api = {
    getScrap: vi.fn(() => of({ scrap })),
    summary: vi.fn(() => of({ summary: { field: null, currency: 'EUR', separator: ',', runsCount: 0, observations: 0, last: null, min: null, max: null, lastRunAt: null } })),
    series: vi.fn(() => of({ series: [] })),
    listRuns: vi.fn(() => of({ runs: [] })),
    rows: vi.fn(() => of({ fields: [], rows: [] })),
    listAlerts: vi.fn(() => of({ alerts: [] })),
    deleteScrap: vi.fn(() => of(undefined)),
    purgeScrap: vi.fn(() => of({ deletedItems: 0, deletedRuns: 0 })),
  };
  const router = { navigateByUrl: vi.fn(async () => true) };

  const el = () => fixture.nativeElement as HTMLElement;
  const click = (sel: string) => (el().querySelector(sel) as HTMLButtonElement).click();

  beforeEach(async () => {
    Object.values(api).forEach((f) => f.mockClear());
    router.navigateByUrl.mockClear();
    await TestBed.configureTestingModule({
      imports: [ScrapDetailComponent],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '3' } } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ScrapDetailComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();
  });

  it('pedir borrar muestra la confirmación sin llamar a la API', () => {
    click('[data-testid="ask-delete"]');
    fixture.detectChanges();
    expect(el().querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(api.deleteScrap).not.toHaveBeenCalled();
  });

  it('cancelar la confirmación de borrado no borra nada', () => {
    click('[data-testid="ask-delete"]');
    fixture.detectChanges();
    click('[data-testid="cancel"]');
    fixture.detectChanges();
    expect(el().querySelector('[role="alertdialog"]')).toBeNull();
    expect(api.deleteScrap).not.toHaveBeenCalled();
  });

  it('confirmar el borrado llama a la API y vuelve a la lista', async () => {
    click('[data-testid="ask-delete"]');
    fixture.detectChanges();
    click('[data-testid="confirm"]');
    await new Promise((r) => setTimeout(r, 0));
    expect(api.deleteScrap).toHaveBeenCalledWith(3);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/scraps');
  });

  it('purgar sin marcar el historial sólo borra datos (deleteRuns=false)', async () => {
    click('[data-testid="ask-purge"]');
    fixture.detectChanges();
    click('[data-testid="confirm"]');
    await new Promise((r) => setTimeout(r, 0));
    expect(api.purgeScrap).toHaveBeenCalledWith(3, false);
    expect(api.deleteScrap).not.toHaveBeenCalled();
  });

  it('purgar con la opción de historial marcada pasa deleteRuns=true', async () => {
    click('[data-testid="ask-purge"]');
    fixture.detectChanges();
    component.purgeRuns.set(true);
    click('[data-testid="confirm"]');
    await new Promise((r) => setTimeout(r, 0));
    expect(api.purgeScrap).toHaveBeenCalledWith(3, true);
  });
});
