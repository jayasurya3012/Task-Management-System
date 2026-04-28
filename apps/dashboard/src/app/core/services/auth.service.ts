import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { tap, map } from 'rxjs/operators';
import { Observable } from 'rxjs';

export interface UserProfile {
  sub: string;
  email: string;
  role: 'owner' | 'admin' | 'viewer';
  orgId: string | null;
  name: string | null;
}

interface AuthResponse {
  data: { accessToken: string; refreshToken: string; user: UserProfile };
  error: null;
  meta: null;
}

const BASE = 'http://localhost:3000/api';
const TOKEN_KEY = 'access_token';
const REFRESH_KEY = 'refresh_token';
export const CHAT_SESSION_KEY = 'chat_session_id';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  private _user = signal<UserProfile | null>(this.loadUserFromToken());
  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => this._user() !== null);
  readonly isAdmin = computed(() => {
    const r = this._user()?.role;
    return r === 'admin' || r === 'owner';
  });
  readonly isOwner = computed(() => this._user()?.role === 'owner');

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${BASE}/auth/login`, { email, password }).pipe(
      tap((res) => this.handleAuthResponse(res)),
    );
  }

  register(email: string, password: string, name?: string, inviteCode?: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${BASE}/auth/register`, { email, password, name, inviteCode }).pipe(
      tap((res) => this.handleAuthResponse(res)),
    );
  }

  /** Called by the JWT interceptor when a 401 is received — silently swaps in a new access token. */
  refreshTokenSilently(): Observable<string> {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    return this.http.post<AuthResponse>(`${BASE}/auth/refresh`, { refreshToken }).pipe(
      tap((res) => this.handleAuthResponse(res)),
      map((res) => res.data.accessToken),
    );
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
    this._user.set(null);
    this.router.navigate(['/login']);
  }

  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  /** Called after org creation to update the stored token and user signal without a full re-login */
  applyNewToken(accessToken: string): void {
    localStorage.setItem(TOKEN_KEY, accessToken);
    const profile = this.loadUserFromToken();
    if (profile) this._user.set(profile);
  }

  private handleAuthResponse(res: AuthResponse): void {
    localStorage.setItem(TOKEN_KEY, res.data.accessToken);
    localStorage.setItem(REFRESH_KEY, res.data.refreshToken);
    // Fresh session ID on every login — chat starts empty, old messages go to history
    localStorage.setItem(CHAT_SESSION_KEY, crypto.randomUUID());
    this._user.set(res.data.user);
  }

  private loadUserFromToken(): UserProfile | null {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return null;
    try {
      const payload = JSON.parse(atob(token.split('.')[1])) as { sub: string; email: string; role: 'owner' | 'admin' | 'viewer'; orgId: string | null; name: string | null; exp: number };
      if (payload.exp * 1000 < Date.now()) {
        localStorage.removeItem(TOKEN_KEY);
        return null;
      }
      return { sub: payload.sub, email: payload.email, role: payload.role, orgId: payload.orgId, name: payload.name };
    } catch {
      return null;
    }
  }
}
