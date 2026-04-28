import { Component, Input, Output, EventEmitter, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TaskService, Task } from '../core/services/task.service';
import { UserService, OrgMember } from '../core/services/user.service';
import { AuthService } from '../core/services/auth.service';

@Component({
  selector: 'app-task-detail',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[70] p-4 animate-fade-in"
      (click)="$event.target === $event.currentTarget && closed.emit()">
      <div class="bg-tv-surface border border-tv-border rounded-sm w-full max-w-md tv-card max-h-[85vh] flex flex-col">

        <!-- Header -->
        <div class="px-5 py-4 border-b border-tv-border flex items-center justify-between flex-shrink-0">
          <div class="flex items-center gap-3">
            @if (task()?.taskNumber) {
              <span class="text-tv-gold font-mono font-bold text-sm">#{{ task()?.taskNumber }}</span>
            }
            <p class="tv-label">Task Details</p>
          </div>
          <button (click)="closed.emit()" class="p-1.5 text-tv-muted hover:text-tv-text rounded-sm transition-colors">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>

        <!-- Content -->
        <div class="flex-1 overflow-y-auto px-5 py-5 space-y-4">
          @if (loading()) {
            <div class="flex items-center gap-2 text-tv-muted text-xs py-6 justify-center">
              <div class="w-4 h-4 border border-tv-gold border-t-transparent rounded-full animate-spin"></div>
              Loading task…
            </div>
          } @else if (task()) {
            <!-- Title -->
            <div>
              <h2 class="text-tv-text text-sm font-bold leading-relaxed">{{ task()!.title }}</h2>
              @if (task()!.description) {
                <p class="text-tv-muted text-xs mt-1.5 leading-relaxed">{{ task()!.description }}</p>
              }
            </div>

            <!-- Status / Priority / Category row -->
            <div class="flex flex-wrap gap-2">
              <span class="tv-badge border border-tv-border text-tv-muted text-xs uppercase">{{ task()!.status }}</span>
              <span [class]="'tv-badge border text-xs uppercase ' + priorityClass(task()!.priority)">{{ task()!.priority }}</span>
              <span class="tv-badge border border-tv-border text-tv-muted text-xs capitalize">{{ task()!.category }}</span>
            </div>

            <!-- Due Date -->
            @if (task()!.dueDate) {
              <div class="flex items-center gap-2">
                <svg class="w-3.5 h-3.5 text-tv-muted flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                </svg>
                <span [class]="'text-xs font-mono ' + (isOverdue() ? 'text-red-400' : 'text-tv-muted')">
                  Due: {{ task()!.dueDate | date:'MMM d, yyyy' }}
                </span>
                @if (isOverdue()) {
                  <span class="text-xs bg-red-950/60 text-red-400 border border-red-800/50 px-1.5 py-0.5 rounded-sm uppercase tracking-military font-bold">OVERDUE</span>
                }
              </div>
            }

            <!-- Assignees -->
            @if (allAssignees().length) {
              <div>
                <p class="tv-label mb-2">Assignees</p>
                <div class="flex flex-wrap gap-1.5">
                  @for (a of allAssignees(); track a.id; let i = $index) {
                    <div class="flex items-center gap-1.5 px-2.5 py-1.5 bg-tv-elevated border border-tv-border rounded-sm text-xs">
                      <span class="w-5 h-5 bg-tv-dark border border-tv-border rounded-sm flex items-center justify-center font-bold text-tv-gold uppercase">
                        {{ (a.name || a.email).charAt(0) }}
                      </span>
                      <span class="text-tv-text">{{ a.name || a.email }}</span>
                      <span class="text-tv-faint lowercase">{{ i === 0 ? 'primary' : 'co' }}</span>
                    </div>
                  }
                </div>
              </div>
            }

            <!-- Tags -->
            @if (task()!.tags?.length) {
              <div>
                <p class="tv-label mb-2">Tags</p>
                <div class="flex flex-wrap gap-1">
                  @for (tag of task()!.tags; track tag) {
                    <span class="text-xs bg-tv-dark text-tv-muted border border-tv-border px-2 py-0.5 rounded-sm">#{{ tag }}</span>
                  }
                </div>
              </div>
            }

            <!-- Dates -->
            <div class="pt-3 border-t border-tv-border space-y-1">
              <p class="text-tv-faint text-xs font-mono">Created: {{ task()!.createdAt | date:'MMM d, yyyy HH:mm' }}</p>
              <p class="text-tv-faint text-xs font-mono">Updated: {{ task()!.updatedAt | date:'MMM d, yyyy HH:mm' }}</p>
            </div>
          } @else {
            <p class="text-tv-faint text-xs text-center py-6">Could not load task details.</p>
          }
        </div>
      </div>
    </div>
  `,
})
export class TaskDetailComponent implements OnInit {
  @Input({ required: true }) taskId!: string;
  @Output() closed = new EventEmitter<void>();

  private taskService = inject(TaskService);
  private userService = inject(UserService);
  protected auth = inject(AuthService);

  task    = signal<Task | null>(null);
  loading = signal(true);
  orgMembers = signal<OrgMember[]>([]);

  ngOnInit(): void {
    this.userService.getOrgMembers().subscribe({ next: (m) => this.orgMembers.set(m), error: () => {} });
    this.taskService.getTask(this.taskId).subscribe({
      next: (t) => { this.task.set(t); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  allAssignees(): OrgMember[] {
    const t = this.task();
    if (!t) return [];
    const ids = [...(t.assigneeId ? [t.assigneeId] : []), ...(t.coAssigneeIds ?? [])];
    return ids.map((id) => this.orgMembers().find((m) => m.id === id)).filter(Boolean) as OrgMember[];
  }

  isOverdue(): boolean {
    const t = this.task();
    return !!t?.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'done';
  }

  priorityClass(p: string): string {
    return {
      critical: 'text-red-400 border-red-800/60',
      high:     'text-orange-400 border-orange-800/60',
      medium:   'text-tv-gold border-yellow-700/40',
      low:      'text-green-400 border-green-800/40',
    }[p] ?? 'text-tv-muted border-tv-border';
  }
}
