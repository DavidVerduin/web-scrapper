import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthStore } from '../../core/auth.store';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  template: `
    <section class="login card">
      <h1>Iniciar sesión</h1>
      <form [formGroup]="form" (ngSubmit)="submit()">
        <label>Usuario
          <input formControlName="username" autocomplete="username" required />
        </label>
        <label>Contraseña
          <input type="password" formControlName="password" autocomplete="current-password" required />
        </label>
        @if (auth.error()) {
          <p class="error" role="alert">{{ auth.error() }}</p>
        }
        <button type="submit" [disabled]="form.invalid || auth.loading()">
          {{ auth.loading() ? 'Entrando…' : 'Entrar' }}
        </button>
      </form>
    </section>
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
