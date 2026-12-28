import { Component, computed, input } from '@angular/core';

const W = 120;
const H = 40;

/** Tendencia de los últimos precios, sin ejes. Es un adorno del número que acompaña. */
@Component({
  selector: 'app-sparkline',
  template: `
    @if (geo(); as g) {
      <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" aria-hidden="true">
        <path [attr.d]="g.d" />
        <circle [attr.cx]="g.x" [attr.cy]="g.y" r="4" />
      </svg>
    }
  `,
  styles: `
    svg { display: block; width: 120px; height: 40px; }
    path { fill: none; stroke: var(--series-1); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
    circle { fill: var(--series-1); stroke: var(--surface); stroke-width: 2; }
  `,
})
export class SparklineComponent {
  readonly values = input.required<number[]>();
  readonly W = W;
  readonly H = H;

  readonly geo = computed(() => {
    const v = this.values();
    if (v.length < 2) return null;
    const lo = Math.min(...v);
    const span = Math.max(...v) - lo;
    const pts = v.map((n, i) => [4 + (i / (v.length - 1)) * (W - 10), span === 0 ? H / 2 : 6 + (1 - (n - lo) / span) * (H - 12)] as const);
    const [x, y] = pts[pts.length - 1];
    return { x, y, d: pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('') };
  });
}
