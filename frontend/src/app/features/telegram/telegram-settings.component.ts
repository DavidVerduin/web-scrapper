import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';

/** Ajustes de Telegram: chat de destino, activación y mensaje de prueba. El token no se muestra nunca. */
@Component({
  selector: 'app-telegram-settings',
  imports: [ReactiveFormsModule],
  template: `
    <header class="page-head"><div><h1>Telegram</h1></div></header>
    <section class="card">
      @if (tokenConfigured()) {
        <p class="status ok">El bot está configurado en el servidor</p>
      } @else {
        <p class="error" role="alert">No hay token de bot configurado en el servidor (TELEGRAM_BOT_TOKEN). Los avisos se registrarán sin enviarse.</p>
      }
      <form [formGroup]="form" (ngSubmit)="save()" class="stack">
        <label>Chat de destino (id numérico o @usuario)<input formControlName="chat_id" placeholder="123456789" /></label>
        <label class="check"><input type="checkbox" formControlName="enabled" /> Enviar avisos a Telegram</label>
        <div class="actions">
          <button type="submit" class="btn primary" [disabled]="form.invalid || busy()">Guardar</button>
          <button type="button" class="btn" (click)="test()" [disabled]="busy() || !tokenConfigured()">Enviar mensaje de prueba</button>
        </div>
      </form>
      @if (message()) { <p class="small" role="status">{{ message() }}</p> }
      @if (error()) { <p class="error small" role="alert">{{ error() }}</p> }
    </section>
  `,
  styles: `
    .card { max-width: 560px; }
    .status { white-space: normal; }
  `,
})
export class TelegramSettingsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);

  readonly tokenConfigured = signal(false);
  readonly busy = signal(false);
  readonly message = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    chat_id: ['', [Validators.required, Validators.pattern(/^\s*(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})\s*$/)]],
    enabled: [false],
  });

  async ngOnInit(): Promise<void> {
    const s = await firstValueFrom(this.api.telegramSettings());
    this.tokenConfigured.set(s.token_configured);
    this.form.patchValue({ chat_id: s.chat_id ?? '', enabled: s.enabled });
  }

  async save(): Promise<void> {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    this.message.set(null);
    try {
      const v = this.form.getRawValue();
      await firstValueFrom(this.api.saveTelegramSettings({ chat_id: v.chat_id.trim(), enabled: v.enabled }));
      this.message.set('Ajustes guardados.');
    } catch {
      this.error.set('No se pudieron guardar los ajustes. Revise el chat de destino.');
    } finally {
      this.busy.set(false);
    }
  }

  async test(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.message.set(null);
    try {
      await firstValueFrom(this.api.testTelegram());
      this.message.set('Mensaje de prueba enviado.');
    } catch (err) {
      const body = (err as { error?: { error?: string } }).error;
      this.error.set(body?.error ?? 'No se pudo enviar el mensaje de prueba.');
    } finally {
      this.busy.set(false);
    }
  }
}
