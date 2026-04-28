import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="min-h-screen bg-tv-black tv-texture flex items-center justify-center p-6">
      <div class="w-full max-w-md animate-fade-in">
        <!-- Logo -->
        <div class="flex items-center gap-3 mb-10">
          <div class="w-9 h-9 bg-tv-gold flex items-center justify-center">
            <span class="text-tv-black font-black text-xs">TV</span>
          </div>
          <div>
            <p class="text-tv-gold text-xs font-bold uppercase tracking-military">TurboVets</p>
            <p class="text-tv-muted text-xs uppercase tracking-military">TaskVault</p>
          </div>
        </div>

        <div class="tv-card p-8">
          <div class="mb-8">
            <p class="tv-label mb-2">03 — Enlistment</p>
            <h2 class="text-2xl font-black text-tv-text uppercase tracking-wide">Create Account</h2>
            <p class="text-tv-muted text-xs mt-1">Join your team's mission control</p>
          </div>

          <form (ngSubmit)="onSubmit()" #form="ngForm" class="space-y-4">
            <div>
              <label class="tv-label block mb-2">Full Name</label>
              <input type="text" name="name" [(ngModel)]="name"
                class="tv-input" placeholder="Operator name" />
            </div>
            <div>
              <label class="tv-label block mb-2">Email Address</label>
              <input type="email" name="email" [(ngModel)]="email" required
                class="tv-input" placeholder="operator@turbovets.com" />
            </div>
            <div>
              <label class="tv-label block mb-2">Password</label>
              <input type="password" name="password" [(ngModel)]="password" required minlength="8"
                class="tv-input" placeholder="Min. 8 characters" />
            </div>
            <div>
              <label class="tv-label block mb-2">Invite Code <span class="normal-case text-tv-faint">(paste the code shared by your owner)</span></label>
              <input type="text" name="orgId" [(ngModel)]="orgId"
                class="tv-input font-mono text-xs" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
              <p class="text-tv-faint text-xs mt-1.5 leading-relaxed">Admin code → Admin role. Employee code → Employee role. Leave blank to register as Owner.</p>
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
                Creating account…
              } @else {
                Enlist
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M17 8l4 4m0 0l-4 4m4-4H3"/>
                </svg>
              }
            </button>
          </form>

          <hr class="tv-rule my-6" />

          <p class="text-center text-tv-muted text-xs">
            Already enlisted?
            <a routerLink="/login" class="text-tv-gold hover:text-tv-gold-light font-semibold ml-1 uppercase tracking-military transition-colors">
              Sign In
            </a>
          </p>
        </div>

        <p class="text-center text-tv-faint text-xs mt-6 uppercase tracking-military">
          TurboVets © 2026 — Tech for Heroes
        </p>
      </div>
    </div>
  `,
})
export class RegisterComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  email = '';
  password = '';
  name = '';
  orgId = '';
  loading = signal(false);
  error = signal<string | null>(null);

  onSubmit(): void {
    this.loading.set(true);
    this.error.set(null);
    this.auth.register(this.email, this.password, this.name, this.orgId.trim() || undefined).subscribe({
      next: () => this.router.navigate(['/dashboard']),
      error: (err) => {
        this.error.set(err?.error?.error?.message ?? 'Registration failed.');
        this.loading.set(false);
      },
    });
  }
}
