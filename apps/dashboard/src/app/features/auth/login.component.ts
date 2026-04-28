import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="min-h-screen bg-tv-black tv-texture flex">

      <!-- Left panel — branding -->
      <div class="hidden lg:flex lg:w-1/2 flex-col justify-between p-12 relative overflow-hidden border-r border-tv-border">
        <!-- Corner accent top-right -->
        <div class="absolute top-0 right-0 w-32 h-32 opacity-20">
          <svg viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M128 0 L128 128 L0 128" stroke="#c8a96e" stroke-width="1" fill="none" opacity="0.4"/>
            <path d="M128 0 L96 0 L96 32 M128 0 L128 32" stroke="#c8a96e" stroke-width="2" fill="none"/>
          </svg>
        </div>
        <!-- Bottom left corner accent -->
        <div class="absolute bottom-0 left-0 w-32 h-32 opacity-20">
          <svg viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M0 128 L0 0 L128 0" stroke="#c8a96e" stroke-width="1" fill="none" opacity="0.4"/>
            <path d="M0 128 L32 128 L32 96 M0 128 L0 96" stroke="#c8a96e" stroke-width="2" fill="none"/>
          </svg>
        </div>

        <div>
          <!-- TurboVets logo mark -->
          <div class="flex items-center gap-3 mb-16">
            <div class="w-10 h-10 bg-tv-gold flex items-center justify-center">
              <span class="text-tv-black font-black text-sm tracking-tight">TV</span>
            </div>
            <div>
              <p class="text-tv-gold text-xs font-bold uppercase tracking-military">TurboVets</p>
              <p class="text-tv-muted text-xs uppercase tracking-military">TaskVault</p>
            </div>
          </div>

          <!-- Section number -->
          <p class="tv-label mb-4">01 — Mission Control</p>

          <h1 class="text-5xl font-black text-tv-text leading-tight mb-6">
            TASK<br/>
            <span class="text-tv-gold">VAULT</span>
          </h1>

          <p class="text-tv-muted text-sm leading-relaxed max-w-sm">
            Secure task management for those who served. Role-based access control,
            audit trails, and AI-powered insights — built for mission-critical teams.
          </p>
        </div>

        <!-- Bottom stats row -->
        <div class="flex items-center gap-8">
          <div>
            <p class="text-tv-gold text-2xl font-black">RBAC</p>
            <p class="tv-label mt-1">Access Control</p>
          </div>
          <div class="w-px h-8 bg-tv-border"></div>
          <div>
            <p class="text-tv-gold text-2xl font-black">JWT</p>
            <p class="tv-label mt-1">Authentication</p>
          </div>
          <div class="w-px h-8 bg-tv-border"></div>
          <div>
            <p class="text-tv-gold text-2xl font-black">AI</p>
            <p class="tv-label mt-1">RAG Assistant</p>
          </div>
        </div>
      </div>

      <!-- Right panel — form -->
      <div class="flex-1 flex items-center justify-center p-8">
        <div class="w-full max-w-md">
          <!-- Mobile logo -->
          <div class="flex items-center gap-3 mb-10 lg:hidden">
            <div class="w-8 h-8 bg-tv-gold flex items-center justify-center">
              <span class="text-tv-black font-black text-xs">TV</span>
            </div>
            <span class="text-tv-gold text-sm font-bold uppercase tracking-military">TaskVault</span>
          </div>

          <!-- Card with corner brackets -->
          <div class="tv-card p-8">
            <div class="mb-8">
              <p class="tv-label mb-2">02 — Authentication</p>
              <h2 class="text-2xl font-black text-tv-text uppercase tracking-wide">Sign In</h2>
              <p class="text-tv-muted text-xs mt-1">Access your mission control dashboard</p>
            </div>

            <form (ngSubmit)="onSubmit()" #form="ngForm" class="space-y-5">
              <div>
                <label class="tv-label block mb-2">Email Address</label>
                <input type="email" name="email" [(ngModel)]="email" required
                  class="tv-input" placeholder="operator@turbovets.com" autocomplete="email" />
              </div>

              <div>
                <label class="tv-label block mb-2">Password</label>
                <input type="password" name="password" [(ngModel)]="password" required minlength="8"
                  class="tv-input" placeholder="••••••••" autocomplete="current-password" />
              </div>

              @if (error()) {
                <div class="flex items-start gap-2 bg-red-950/40 border border-red-800/50 rounded-sm px-3 py-2.5">
                  <span class="text-red-400 text-xs mt-0.5">!</span>
                  <p class="text-red-400 text-xs">{{ error() }}</p>
                </div>
              }

              <button type="submit" [disabled]="loading() || form.invalid" class="tv-btn-primary w-full mt-2">
                @if (loading()) {
                  <span class="w-3.5 h-3.5 border border-tv-black/40 border-t-tv-black rounded-full animate-spin"></span>
                  Authenticating…
                } @else {
                  Sign In
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M17 8l4 4m0 0l-4 4m4-4H3"/>
                  </svg>
                }
              </button>
            </form>

            <hr class="tv-rule my-6" />

            <p class="text-center text-tv-muted text-xs">
              No account yet?
              <a routerLink="/register" class="text-tv-gold hover:text-tv-gold-light font-semibold ml-1 uppercase tracking-military transition-colors">
                Register
              </a>
            </p>
          </div>

          <p class="text-center text-tv-faint text-xs mt-6 uppercase tracking-military">
            TurboVets © 2026 — Tech for Heroes
          </p>
        </div>
      </div>
    </div>
  `,
})
export class LoginComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  email = '';
  password = '';
  loading = signal(false);
  error = signal<string | null>(null);

  onSubmit(): void {
    this.loading.set(true);
    this.error.set(null);
    this.auth.login(this.email, this.password).subscribe({
      next: () => this.router.navigate(['/dashboard']),
      error: (err) => {
        this.error.set(err?.error?.error?.message ?? 'Authentication failed. Verify your credentials.');
        this.loading.set(false);
      },
    });
  }
}
