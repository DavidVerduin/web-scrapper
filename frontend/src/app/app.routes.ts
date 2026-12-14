import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';
import { LoginComponent } from './features/login/login.component';
import { ScrapListComponent } from './features/scraps/scrap-list.component';
import { ScrapFormComponent } from './features/scraps/scrap-form.component';
import { ScrapDetailComponent } from './features/scraps/scrap-detail.component';
import { TelegramSettingsComponent } from './features/telegram/telegram-settings.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  { path: 'scraps', component: ScrapListComponent, canActivate: [authGuard] },
  { path: 'scraps/new', component: ScrapFormComponent, canActivate: [authGuard] },
  { path: 'scraps/:id/edit', component: ScrapFormComponent, canActivate: [authGuard] },
  { path: 'scraps/:id', component: ScrapDetailComponent, canActivate: [authGuard] },
  { path: 'ajustes/telegram', component: TelegramSettingsComponent, canActivate: [authGuard] },
  { path: '', pathMatch: 'full', redirectTo: 'scraps' },
  { path: '**', redirectTo: 'scraps' },
];
