import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ConfirmPanelComponent } from './confirm-panel.component';

describe('ConfirmPanelComponent', () => {
  let fixture: ComponentFixture<ConfirmPanelComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ConfirmPanelComponent] }).compileComponents();
    fixture = TestBed.createComponent(ConfirmPanelComponent);
    fixture.componentRef.setInput('title', '¿Borrar el scrap?');
    fixture.componentRef.setInput('confirmLabel', 'Sí, borrar');
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('muestra el título y la etiqueta del botón de confirmación', () => {
    expect(el.textContent).toContain('¿Borrar el scrap?');
    expect(el.querySelector('[data-testid="confirm"]')?.textContent?.trim()).toBe('Sí, borrar');
  });

  it('confirmar emite confirmed una vez y no emite cancelled', () => {
    let confirmed = 0;
    let cancelled = 0;
    fixture.componentInstance.confirmed.subscribe(() => confirmed++);
    fixture.componentInstance.cancelled.subscribe(() => cancelled++);
    (el.querySelector('[data-testid="confirm"]') as HTMLButtonElement).click();
    expect(confirmed).toBe(1);
    expect(cancelled).toBe(0);
  });

  it('cancelar emite cancelled y no confirma nada', () => {
    let confirmed = 0;
    let cancelled = 0;
    fixture.componentInstance.confirmed.subscribe(() => confirmed++);
    fixture.componentInstance.cancelled.subscribe(() => cancelled++);
    (el.querySelector('[data-testid="cancel"]') as HTMLButtonElement).click();
    expect(cancelled).toBe(1);
    expect(confirmed).toBe(0);
  });
});
