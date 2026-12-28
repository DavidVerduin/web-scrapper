import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from '../../core/api.service';
import { ScrapDetailComponent } from './scrap-detail.component';

const run = (id: number, status: string, error: string | null, has_page = false) => ({
  id,
  status,
  trigger: 'manual',
  started_at: '2027-07-01T10:00:00.000Z',
  finished_at: '2027-07-01T10:00:01.000Z',
  items_count: 0,
  error_message: error,
  has_page,
});

const DENIED = 'acceso denegado por el sitio (HTTP 403) al leer https://www.example.com/booking: el sitio no permite esta lectura automatizada';

describe('ScrapDetailComponent: última ejecución fallida', () => {
  let fixture: ComponentFixture<ScrapDetailComponent>;
  let component: ScrapDetailComponent;
  const scrap = { id: 9, name: 'Hotel', start_url: 'https://www.example.com/', price_decimal_separator: ',', currency: 'EUR', fields: [], steps: [] };
  const api = {
    getScrap: vi.fn(() => of({ scrap })),
    summary: vi.fn(() => of({ summary: { field: null, currency: 'EUR', separator: ',', runsCount: 0, observations: 0, last: null, min: null, max: null, lastRunAt: null } })),
    series: vi.fn(() => of({ series: [] })),
    listRuns: vi.fn(() => of({ runs: [] })),
    rows: vi.fn(() => of({ fields: [], rows: [] })),
    listAlerts: vi.fn(() => of({ alerts: [] })),
  };
  const router = { navigateByUrl: vi.fn(async () => true) };

  const el = () => fixture.nativeElement as HTMLElement;
  const banner = () => el().querySelector('[data-testid="last-run-error"]');

  async function showRuns(runs: ReturnType<typeof run>[]): Promise<void> {
    api.listRuns.mockReturnValueOnce(of({ runs }) as never);
    await component.reload();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    Object.values(api).forEach((f) => f.mockClear());
    await TestBed.configureTestingModule({
      imports: [ScrapDetailComponent],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '9' } } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ScrapDetailComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();
  });

  it('una denegación 403 se presenta como tal, con la explicación y sin datos de precio', async () => {
    await showRuns([run(3, 'error', DENIED)]);
    expect(banner()).not.toBeNull();
    expect(banner()!.textContent).toContain('acceso denegado por el sitio (HTTP 403)');
    expect(banner()!.textContent).toContain('no reintenta');
    expect(banner()!.textContent).toContain('no se incluyen en el precio');
  });

  it('ofrece descargar la página leída sólo en las ejecuciones que la tienen', async () => {
    await showRuns([run(7, 'error', 'ningún selector devolvió resultados', true), run(6, 'error', 'fetch failed')]);
    const links = [...el().querySelectorAll<HTMLAnchorElement>('a[download]')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/api/scraps/9/runs/7/page', '/api/scraps/9/runs/7/page']); // aviso y lista
    await showRuns([run(6, 'error', 'fetch failed')]);
    expect(el().querySelector('a[download]')).toBeNull();
  });

  it('un error de red se muestra sin la explicación de denegación', async () => {
    await showRuns([run(4, 'error', 'fetch failed')]);
    expect(banner()!.textContent).toContain('fetch failed');
    expect(banner()!.textContent).not.toContain('denegado');
  });

  it('un selector sin resultados se muestra sin la explicación de denegación', async () => {
    await showRuns([run(5, 'error', 'ningún selector devolvió resultados; revise los selectores de los campos')]);
    expect(banner()!.textContent).toContain('ningún selector');
    expect(banner()!.textContent).not.toContain('denegado');
  });

  it('no hay aviso si la última ejecución fue correcta, aunque una anterior fallara', async () => {
    await showRuns([run(7, 'ok', null), run(6, 'error', DENIED)]);
    expect(banner()).toBeNull();
  });

  it('no hay aviso sin ejecuciones', async () => {
    await showRuns([]);
    expect(banner()).toBeNull();
  });
});
