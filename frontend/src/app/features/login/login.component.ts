import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthStore } from '../../core/auth.store';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  template: `
    <main class="login">
      <p class="brand"><img src="favicon.svg" alt="" />Web Scrapper</p>
      <section class="card">
        <h1>Iniciar sesión</h1>
        <form [formGroup]="form" (ngSubmit)="submit()" class="stack">
          <label>Usuario
            <input formControlName="username" autocomplete="username" required />
          </label>
          <label>Contraseña
            <input type="password" formControlName="password" autocomplete="current-password" required />
          </label>
          @if (auth.error()) {
            <p class="error" role="alert">{{ auth.error() }}</p>
          }
          <button type="submit" class="btn primary" [disabled]="form.invalid || auth.loading()">
            {{ auth.loading() ? 'Entrando…' : 'Entrar' }}
          </button>
        </form>
      </section>
    </main>
  `,
  styles: `
    .login { min-height: 100dvh; display: grid; align-content: center; justify-items: center; gap: 1.4rem; padding: 1rem; }
    .brand { font-size: 1.5rem; }
    .brand img { width: 44px; height: 44px; }
    .card { width: 100%; max-width: 380px; padding: 1.6rem; }
    h1 { font-size: 1.3rem; }
  `,
})
export class LoginComponent {
  readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  readonly form = this.fb.nonNullable.group({
    username: ['', Validators.required],
    password: ['', Validators.required],
  });

  async submit(): Promise<void> {
    if (this.form.invalid) return;
    const { username, password } = this.form.getRawValue();
    const ok = await this.auth.login(username, password);
    if (ok) await this.router.navigateByUrl('/scraps');
  }
}
