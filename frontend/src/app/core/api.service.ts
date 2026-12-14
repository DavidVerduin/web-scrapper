import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { AlertInput, AlertRule, RawRow, RunRow, Scrap, ScrapDef, ScrapListItem, SeriesPoint, Summary, TelegramSettings, TestResult, User } from './models';

/** Cliente de la API. Las rutas son relativas: el backend sirve la app y la API en el mismo origen. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  login(username: string, password: string): Observable<{ user: User }> {
    return this.http.post<{ user: User }>('/api/auth/login', { username, password });
  }
  logout(): Observable<void> {
    return this.http.post<void>('/api/auth/logout', {});
  }
  me(): Observable<{ user: User }> {
    return this.http.get<{ user: User }>('/api/auth/me');
  }

  listScraps(): Observable<{ scraps: ScrapListItem[] }> {
    return this.http.get<{ scraps: ScrapListItem[] }>('/api/scraps');
  }
  getScrap(id: number): Observable<{ scrap: Scrap }> {
    return this.http.get<{ scrap: Scrap }>(`/api/scraps/${id}`);
  }
  createScrap(body: ScrapDef): Observable<{ scrap: Scrap }> {
    return this.http.post<{ scrap: Scrap }>('/api/scraps', body);
  }
  updateScrap(id: number, body: ScrapDef): Observable<{ scrap: Scrap }> {
    return this.http.put<{ scrap: Scrap }>(`/api/scraps/${id}`, body);
  }
  testScrap(body: ScrapDef): Observable<TestResult> {
    return this.http.post<TestResult>('/api/scraps/test', body);
  }
  runScrap(id: number): Observable<{ runId: number; status: string }> {
    return this.http.post<{ runId: number; status: string }>(`/api/scraps/${id}/run`, {});
  }
  listRuns(id: number): Observable<{ runs: RunRow[] }> {
    return this.http.get<{ runs: RunRow[] }>(`/api/scraps/${id}/runs`);
  }
  summary(id: number): Observable<{ summary: Summary }> {
    return this.http.get<{ summary: Summary }>(`/api/scraps/${id}/summary`);
  }
  series(id: number): Observable<{ series: SeriesPoint[] }> {
    return this.http.get<{ series: SeriesPoint[] }>(`/api/scraps/${id}/series`);
  }
  rows(id: number): Observable<{ fields: { id: number; name: string; value_type: string }[]; rows: RawRow[] }> {
    return this.http.get<{ fields: { id: number; name: string; value_type: string }[]; rows: RawRow[] }>(`/api/scraps/${id}/rows`);
  }

  deleteScrap(id: number): Observable<void> {
    return this.http.delete<void>(`/api/scraps/${id}`);
  }
  purgeScrap(id: number, deleteRuns: boolean): Observable<{ deletedItems: number; deletedRuns: number }> {
    return this.http.post<{ deletedItems: number; deletedRuns: number }>(`/api/scraps/${id}/purge`, { confirm: true, deleteRuns });
  }
  purgeAll(deleteRuns: boolean): Observable<{ deletedItems: number; deletedRuns: number }> {
    return this.http.post<{ deletedItems: number; deletedRuns: number }>('/api/scraps/purge-all', { confirm: true, deleteRuns });
  }

  listAlerts(scrapId: number): Observable<{ alerts: AlertRule[] }> {
    return this.http.get<{ alerts: AlertRule[] }>(`/api/alerts?scrap_id=${scrapId}`);
  }
  createAlert(body: AlertInput & { scrap_id: number }): Observable<{ alert: AlertRule }> {
    return this.http.post<{ alert: AlertRule }>('/api/alerts', body);
  }
  deleteAlert(id: number): Observable<void> {
    return this.http.delete<void>(`/api/alerts/${id}`);
  }
  telegramSettings(): Observable<TelegramSettings> {
    return this.http.get<TelegramSettings>('/api/telegram');
  }
  saveTelegramSettings(body: { chat_id: string; enabled: boolean }): Observable<TelegramSettings> {
    return this.http.put<TelegramSettings>('/api/telegram', body);
  }
  testTelegram(): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>('/api/telegram/test', {});
  }
}
