import { Component, computed, input, signal } from '@angular/core';
import { RunRow } from '../../core/models';
import { formatWhen, runStatus } from '../../core/format';

const FIRST = 6;

/** Historial de ejecuciones: las últimas a la vista y el resto a petición. */
@Component({
  selector: 'app-run-list',
  template: `
    <ul>
      @for (r of visible(); track r.id) {
        <li>
          <span class="status" [class]="r.state.kind">{{ r.state.label }}</span>
          <span>{{ formatWhen(r.started_at) }}</span>
          <span class="muted extra">{{ r.extra }}</span>
          @if (r.error_message || r.has_page) {
            <p class="small muted">{{ r.error_message }} @if (r.has_page) { <a download [href]="'/api/scraps/' + scrapId() + '/runs/' + r.id + '/page'">Descargar página</a> }</p>
          }
        </li>
      } @empty {
        <li class="muted">Aún no hay ejecuciones.</li>
      }
    </ul>
    @if (runs().length > FIRST) {
      <button type="button" class="btn quiet" (click)="all.set(!all())">{{ all() ? 'Ver menos' : 'Ver las ' + runs().length }}</button>
    }
  `,
  styles: `
    :host { display: grid; gap: .6rem; justify-items: start; }
    ul { width: 100%; }
    li { display: grid; grid-template-columns: 6rem auto 1fr; gap: .3rem .7rem; align-items: center; padding: .6rem 0; border-top: 1px solid var(--hair); }
    li:first-child { border-top: 0; padding-top: 0; }
    .extra { text-align: right; font-size: .88rem; white-space: nowrap; }
    p { grid-column: 1 / -1; overflow-wrap: anywhere; }
    .btn { margin-left: -.7rem; }
  `,
})
export class RunListComponent {
  readonly scrapId = input.required<number>();
  readonly runs = input.required<RunRow[]>();

  readonly FIRST = FIRST;
  readonly formatWhen = formatWhen;
  readonly all = signal(false);

  readonly visible = computed(() =>
    (this.all() ? this.runs() : this.runs().slice(0, FIRST)).map((r) => ({ ...r, state: runStatus(r.status), extra: [r.trigger === 'manual' ? 'Manual' : '', duration(r)].filter(Boolean).join(' · ') })),
  );
}

function duration(r: RunRow): string {
  if (!r.finished_at) return '';
  const s = (Date.parse(r.finished_at) - Date.parse(r.started_at)) / 1000;
  return s < 60 ? `${s.toFixed(1).replace('.', ',')} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}
