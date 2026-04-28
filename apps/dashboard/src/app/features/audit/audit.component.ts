import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/services/api.service';

interface AuditLog {
  id: string;
  userId: string | null;
  action: string;
  resource: string;
  resourceId: string | null;
  orgId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

@Component({
  selector: 'app-audit',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="flex h-screen bg-tv-black overflow-hidden">
      <!-- Sidebar stub -->
      <aside class="w-56 flex-shrink-0 bg-tv-dark border-r border-tv-border flex flex-col">
        <div class="px-5 py-5 border-b border-tv-border">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 bg-tv-gold flex items-center justify-center">
              <span class="text-tv-black font-black text-xs">TV</span>
            </div>
            <div>
              <p class="text-tv-gold text-xs font-bold uppercase tracking-military leading-none">TurboVets</p>
              <p class="text-tv-muted text-xs uppercase tracking-military leading-none mt-0.5">TaskVault</p>
            </div>
          </div>
        </div>
        <nav class="flex-1 px-3 py-4 space-y-0.5">
          <p class="tv-label px-3 mb-3">Navigation</p>
          <a routerLink="/dashboard" class="tv-nav-item">
            <span class="text-tv-gold-dim text-xs font-mono">01</span>
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7"/>
            </svg>
            Board
          </a>
          <a routerLink="/chat" class="tv-nav-item">
            <span class="text-tv-gold-dim text-xs font-mono">02</span>
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/>
            </svg>
            AI Assistant
          </a>
          <div class="tv-nav-item active">
            <span class="text-tv-gold-dim text-xs font-mono">03</span>
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
            </svg>
            Audit Log
          </div>
        </nav>
      </aside>

      <!-- Content -->
      <div class="flex-1 flex flex-col overflow-hidden">
        <header class="h-14 bg-tv-dark border-b border-tv-border flex items-center px-6">
          <div>
            <p class="tv-label mb-1">03 — Security</p>
            <h1 class="text-sm font-bold text-tv-text uppercase tracking-military">Audit Log</h1>
          </div>
        </header>

        <main class="flex-1 overflow-auto p-6">
          <div class="tv-card overflow-hidden">
            <table class="w-full text-xs">
              <thead>
                <tr class="border-b border-tv-border">
                  <th class="text-left px-4 py-3 tv-label">Timestamp</th>
                  <th class="text-left px-4 py-3 tv-label">Action</th>
                  <th class="text-left px-4 py-3 tv-label">Details</th>
                  <th class="text-left px-4 py-3 tv-label">User</th>
                  <th class="text-left px-4 py-3 tv-label">IP</th>
                </tr>
              </thead>
              <tbody>
                @for (log of logs(); track log.id) {
                  <tr class="border-b border-tv-border hover:bg-tv-elevated transition-colors">
                    <td class="px-4 py-3 text-tv-muted font-mono whitespace-nowrap">{{ log.createdAt | date:'MM/dd HH:mm:ss' }}</td>
                    <td class="px-4 py-3">
                      <span [class]="'tv-badge border text-xs ' + actionClass(log.action)">{{ log.action }}</span>
                    </td>
                    <td class="px-4 py-3 text-tv-muted text-xs max-w-xs truncate">
                      @if (log.metadata?.['title']) {
                        <span class="text-tv-text">{{ log.metadata!['title'] }}</span>
                      } @else {
                        <span class="text-tv-faint">{{ log.resource }}</span>
                      }
                    </td>
                    <td class="px-4 py-3 text-tv-muted font-mono text-xs">{{ log.userId?.slice(0, 8) || '—' }}</td>
                    <td class="px-4 py-3 text-tv-muted font-mono text-xs">{{ log.ipAddress || '—' }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="text-center py-12 text-tv-muted uppercase tracking-military text-xs">No audit events</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </main>
      </div>
    </div>
  `,
})
export class AuditComponent implements OnInit {
  private api = inject(ApiService);
  logs = signal<AuditLog[]>([]);

  ngOnInit(): void {
    this.api.get<AuditLog[]>('/audit-log').subscribe({
      next: (res) => this.logs.set(res.data),
      error: () => {},
    });
  }

  actionClass(action: string): string {
    if (action.includes('delete')) return 'border-red-800/50 text-red-400';
    if (action.includes('create')) return 'border-green-800/50 text-green-400';
    if (action.includes('login') || action.includes('register')) return 'border-blue-800/50 text-blue-400';
    if (action.includes('assign')) return 'border-yellow-700/50 text-tv-gold';
    return 'border-tv-border text-tv-muted';
  }
}
