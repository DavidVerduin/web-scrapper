import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { RunRow } from '../../core/models';
import { RunListComponent } from './run-list.component';

const run = (id: number, over: Partial<RunRow> = {}): RunRow => ({
  id, status: 'ok', trigger: 'cron', started_at: '2026-12-28T09:00:00.000Z', finished_at: '2026-12-28T09:00:07.800Z', items_count: 1, error_message: null, has_page: false, ...over,
});

describe('RunListComponent', () => {
  it('traduce el estado, y enseña las últimas hasta que se piden todas', () => {
    const fixture = TestBed.createComponent(RunListComponent);
    fixture.componentRef.setInput('scrapId', 2);
    fixture.componentRef.setInput('runs', [run(9, { status: 'error', trigger: 'manual', error_message: 'fetch failed' }), ...[8, 7, 6, 5, 4, 3, 2, 1].map((i) => run(i))]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('li')?.textContent).toMatch(/Falló.*Manual · 7,8 s.*fetch failed/s);
    expect(el.querySelectorAll('li').length).toBe(6);
    const more = el.querySelector('button')!;
    expect(more.textContent).toBe('Ver las 9');
    more.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('li').length).toBe(9);
  });
});
