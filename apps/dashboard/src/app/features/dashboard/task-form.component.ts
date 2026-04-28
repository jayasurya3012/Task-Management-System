import { Component, Input, Output, EventEmitter, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TaskService, Task, CreateTaskPayload } from '../../core/services/task.service';
import { UserService, OrgMember } from '../../core/services/user.service';
import { ApiService } from '../../core/services/api.service';
import { DatePickerComponent } from '../../shared/date-picker.component';

const STATUS_OPTIONS = [
  { value: 'todo',        label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'in_review',   label: 'In Review' },
  { value: 'done',        label: 'Done' },
  { value: 'blocked',     label: 'Blocked' },
] as const;

const PRIORITY_OPTIONS = [
  { value: 'critical', label: 'Critical', color: 'text-red-400 border-red-800/60 bg-red-950/40' },
  { value: 'high',     label: 'High',     color: 'text-orange-400 border-orange-800/60 bg-orange-950/40' },
  { value: 'medium',   label: 'Medium',   color: 'text-tv-gold border-yellow-700/40 bg-yellow-950/30' },
  { value: 'low',      label: 'Low',      color: 'text-green-400 border-green-800/40 bg-green-950/30' },
] as const;

const CATEGORY_OPTIONS = [
  { value: 'work',     label: 'Work',     icon: '💼' },
  { value: 'personal', label: 'Personal', icon: '👤' },
  { value: 'health',   label: 'Health',   icon: '⚕️' },
  { value: 'finance',  label: 'Finance',  icon: '💰' },
  { value: 'other',    label: 'Other',    icon: '◈' },
] as const;

type StatusValue   = typeof STATUS_OPTIONS[number]['value'];
type PriorityValue = typeof PRIORITY_OPTIONS[number]['value'];
type CategoryValue = typeof CATEGORY_OPTIONS[number]['value'];

const ROLE_FILTERS = [
  { id: 'all',    label: 'All' },
  { id: 'admin',  label: 'Admin' },
  { id: 'viewer', label: 'Employee' },
] as const;

type RoleFilter = typeof ROLE_FILTERS[number]['id'];

@Component({
  selector: 'app-task-form',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePickerComponent],
  template: `
    <div class="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in"
      (click)="$event.target === $event.currentTarget && cancelled.emit()">
      <div class="bg-tv-surface border border-tv-border rounded-sm w-full max-w-lg tv-card max-h-[90vh] flex flex-col">

        <!-- Header -->
        <div class="px-6 py-4 border-b border-tv-border flex items-center justify-between flex-shrink-0">
          <div>
            <p class="tv-label mb-1">{{ task ? 'Edit' : 'New' }} Task</p>
            <h2 class="text-sm font-bold text-tv-text uppercase tracking-military">
              {{ task ? 'Update Mission Objective' : 'Create Mission Objective' }}
            </h2>
          </div>
          <button (click)="cancelled.emit()" class="p-1.5 text-tv-muted hover:text-tv-text rounded-sm transition-colors">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>

        <!-- Form — scrollable -->
        <form (ngSubmit)="onSubmit()" class="flex-1 overflow-y-auto px-6 py-5 space-y-5">

          <!-- Title -->
          <div>
            <label class="tv-label block mb-1.5">Title *</label>
            <input [(ngModel)]="form.title" name="title" required maxlength="500"
              (blur)="checkDuplicates()"
              class="tv-input" placeholder="Objective title" />
            @if (duplicates().length && !forceCreate()) {
              <div class="mt-2 bg-yellow-950/40 border border-yellow-700/50 rounded-sm p-3">
                <p class="text-yellow-400 text-xs font-semibold uppercase tracking-military mb-2">
                  Similar tasks found
                </p>
                <div class="space-y-1.5 mb-3">
                  @for (dup of duplicates(); track dup.taskId) {
                    <div class="flex items-center justify-between text-xs">
                      <span class="text-tv-muted">{{ dup.title }}</span>
                      <span class="text-yellow-500 font-mono">{{ (dup.similarity * 100).toFixed(0) }}% match</span>
                    </div>
                  }
                </div>
                <button type="button" (click)="forceCreate.set(true)"
                  class="text-xs text-tv-gold hover:text-tv-gold-light uppercase tracking-military transition-colors">
                  Create anyway
                </button>
              </div>
            }
          </div>

          <!-- Description -->
          <div>
            <label class="tv-label block mb-1.5">Description</label>
            <textarea [(ngModel)]="form.description" name="description" rows="2"
              class="tv-input resize-none" placeholder="Mission details (optional)"></textarea>
          </div>

          <!-- Status -->
          <div>
            <label class="tv-label block mb-2">Status</label>
            <div class="flex flex-wrap gap-1.5">
              @for (opt of statusOptions; track opt.value) {
                <button type="button" (click)="form.status = opt.value"
                  [class]="form.status === opt.value
                    ? 'border-tv-gold text-tv-gold bg-tv-elevated'
                    : 'border-tv-border text-tv-muted hover:border-tv-border-hi hover:text-tv-text'"
                  class="px-3 py-1.5 text-xs border rounded-sm uppercase tracking-military transition-colors">
                  {{ opt.label }}
                </button>
              }
            </div>
          </div>

          <!-- Priority -->
          <div>
            <label class="tv-label block mb-2">Priority</label>
            <div class="flex gap-1.5">
              @for (opt of priorityOptions; track opt.value) {
                <button type="button" (click)="form.priority = opt.value"
                  [class]="form.priority === opt.value
                    ? opt.color + ' border'
                    : 'border-tv-border text-tv-muted hover:border-tv-border-hi'"
                  class="flex-1 py-2 text-xs border rounded-sm uppercase tracking-military font-semibold transition-colors">
                  {{ opt.label }}
                </button>
              }
            </div>
          </div>

          <!-- Category -->
          <div>
            <label class="tv-label block mb-2">Category</label>
            <div class="flex flex-wrap gap-1.5">
              @for (opt of categoryOptions; track opt.value) {
                <button type="button" (click)="form.category = opt.value"
                  [class]="form.category === opt.value
                    ? 'border-tv-gold text-tv-gold bg-tv-elevated'
                    : 'border-tv-border text-tv-muted hover:border-tv-border-hi hover:text-tv-text'"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs border rounded-sm uppercase tracking-military transition-colors">
                  <span>{{ opt.icon }}</span>
                  {{ opt.label }}
                </button>
              }
            </div>
          </div>

          <!-- Assignees with role filter -->
          <div>
            <label class="tv-label block mb-2">
              Assignees
              <span class="text-tv-faint normal-case ml-1">
                ({{ selectedAssigneeIds().length }} selected — first is primary)
              </span>
            </label>

            <!-- Role filter tabs -->
            <div class="flex gap-1 mb-2">
              @for (f of roleFilters; track f.id) {
                <button type="button" (click)="roleFilter.set(f.id)"
                  [class]="roleFilter() === f.id
                    ? 'border-tv-gold text-tv-gold bg-tv-elevated'
                    : 'border-tv-border text-tv-muted hover:border-tv-border-hi'"
                  class="px-2.5 py-1 text-xs border rounded-sm uppercase tracking-military transition-colors">
                  {{ f.label }}
                </button>
              }
            </div>

            <div class="flex flex-wrap gap-1.5">
              @for (member of filteredMembers(); track member.id) {
                <button type="button" (click)="toggleAssignee(member.id)"
                  [class]="selectedAssigneeIds().includes(member.id)
                    ? 'border-tv-gold text-tv-gold bg-tv-elevated'
                    : 'border-tv-border text-tv-muted hover:border-tv-border-hi hover:text-tv-text'"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs border rounded-sm transition-colors relative">
                  @if (selectedAssigneeIds()[0] === member.id) {
                    <span class="absolute -top-1.5 -right-1.5 text-tv-black bg-tv-gold text-xs px-1 rounded-sm leading-4 font-bold">P</span>
                  }
                  <span class="w-5 h-5 bg-tv-dark border border-tv-border rounded-sm flex items-center justify-center text-xs font-bold uppercase flex-shrink-0">
                    {{ (member.name || member.email).charAt(0) }}
                  </span>
                  <span>{{ member.name || member.email }}</span>
                  <span class="tv-label normal-case lowercase">{{ displayRole(member.role) }}</span>
                </button>
              }
              @if (filteredMembers().length === 0) {
                <p class="text-tv-faint text-xs py-1.5">No members found for this filter.</p>
              }
            </div>
            @if (selectedAssigneeIds().length > 0) {
              <button type="button" (click)="selectedAssigneeIds.set([])"
                class="mt-1.5 text-xs text-tv-muted hover:text-red-400 transition-colors">
                Clear all
              </button>
            }
          </div>

          <!-- Due Date -->
          <div>
            <label class="tv-label block mb-1.5">Due Date</label>
            <app-date-picker
              [value]="form.dueDate || ''"
              (valueChange)="form.dueDate = $event" />
          </div>

          <!-- Tags -->
          <div>
            <label class="tv-label block mb-1.5">Tags <span class="text-tv-faint normal-case">(comma-separated)</span></label>
            <input [(ngModel)]="tagsInput" name="tags" class="tv-input" placeholder="auth, bug, frontend" />
          </div>

          @if (error()) {
            <div class="flex items-start gap-2 bg-red-950/40 border border-red-800/50 rounded-sm px-3 py-2.5">
              <span class="text-red-400 text-xs">!</span>
              <p class="text-red-400 text-xs">{{ error() }}</p>
            </div>
          }
        </form>

        <!-- Footer -->
        <div class="px-6 py-4 border-t border-tv-border flex gap-3 flex-shrink-0">
          <button type="button" (click)="cancelled.emit()" class="tv-btn-ghost flex-1">Cancel</button>
          <button type="button" (click)="onSubmit()"
            [disabled]="saving() || !form.title || (duplicates().length > 0 && !forceCreate())"
            [title]="duplicates().length > 0 && !forceCreate() ? 'Resolve similar tasks first or click Create anyway' : ''"
            class="tv-btn-primary flex-1">
            @if (saving()) {
              <span class="w-3 h-3 border border-tv-black/40 border-t-tv-black rounded-full animate-spin"></span>
            }
            {{ task ? 'Update' : 'Deploy' }}
          </button>
        </div>
      </div>
    </div>
  `,
})
export class TaskFormComponent implements OnInit {
  @Input() task: Task | null = null;
  @Input() prefill: Partial<CreateTaskPayload> | null = null;
  @Output() saved = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  private taskService = inject(TaskService);
  private userService = inject(UserService);
  private api = inject(ApiService);

  statusOptions   = STATUS_OPTIONS;
  priorityOptions = PRIORITY_OPTIONS;
  categoryOptions = CATEGORY_OPTIONS;
  roleFilters     = ROLE_FILTERS;

  orgMembers          = signal<OrgMember[]>([]);
  selectedAssigneeIds = signal<string[]>([]);
  duplicates          = signal<Array<{ taskId: string; title: string; similarity: number }>>([]);
  forceCreate         = signal(false);
  roleFilter          = signal<RoleFilter>('all');

  filteredMembers = computed(() => {
    const filter = this.roleFilter();
    if (filter === 'all') return this.orgMembers();
    return this.orgMembers().filter((m) => m.role === filter);
  });

  form: CreateTaskPayload & { status?: StatusValue; priority?: PriorityValue; category?: CategoryValue } = {
    title: '', status: 'todo', priority: 'medium', category: 'work',
  };
  tagsInput = '';
  saving = signal(false);
  error  = signal<string | null>(null);

  displayRole(role: string): string {
    return role === 'viewer' ? 'employee' : role;
  }

  ngOnInit(): void {
    this.userService.getOrgMembers().subscribe({
      next: (members) => {
        this.orgMembers.set(members);
        // Resolve prefill assignee names → IDs after members are loaded
        const names = this.prefill?.assigneeNames ?? [];
        if (names.length > 0) {
          const ids = this.resolveNamedAssignees(members, names);
          if (ids.length > 0) this.selectedAssigneeIds.set(ids);
        }
      },
      error: () => {},
    });

    if (this.task) {
      this.form = {
        title:       this.task.title,
        description: this.task.description ?? undefined,
        status:      this.task.status      as StatusValue,
        priority:    this.task.priority    as PriorityValue,
        category:    this.task.category    as CategoryValue,
        dueDate:     this.task.dueDate ? new Date(this.task.dueDate).toISOString().split('T')[0] : undefined,
      };
      this.tagsInput = (this.task.tags ?? []).join(', ');
      const ids = [
        ...(this.task.assigneeId ? [this.task.assigneeId] : []),
        ...(this.task.coAssigneeIds ?? []),
      ];
      this.selectedAssigneeIds.set(ids);
    } else if (this.prefill) {
      this.form = {
        title:       this.prefill.title ?? '',
        description: this.prefill.description,
        status:      'todo',
        priority:    (this.prefill.priority as PriorityValue) ?? 'medium',
        category:    (this.prefill.category as CategoryValue) ?? 'work',
        dueDate:     this.prefill.dueDate,
      };
    }
  }

  /** Match extracted name strings (e.g. "bob", "eva") to actual org member IDs. */
  private resolveNamedAssignees(members: OrgMember[], names: string[]): string[] {
    const matched: string[] = [];
    for (const raw of names) {
      const needle = raw.toLowerCase().trim();
      if (!needle) continue;
      const found = members.find((m) => {
        const fullName = (m.name ?? '').toLowerCase();
        const email    = m.email.toLowerCase();
        const firstName = fullName.split(' ')[0];
        return fullName === needle ||
               firstName === needle ||
               fullName.includes(needle) ||
               needle.includes(firstName) ||
               email.startsWith(needle);
      });
      if (found && !matched.includes(found.id)) matched.push(found.id);
    }
    return matched;
  }

  toggleAssignee(id: string): void {
    this.selectedAssigneeIds.update((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
    );
  }

  checkDuplicates(): void {
    if (!this.form.title || this.form.title.length < 5 || this.task) return;
    this.duplicates.set([]);
    this.forceCreate.set(false);
    this.api.post<{ hasDuplicates: boolean; candidates: Array<{ taskId: string; title: string; similarity: number }> }>(
      '/tasks/check-similar',
      { title: this.form.title, description: this.form.description ?? '' },
    ).subscribe({
      next: (res) => this.duplicates.set(res.data.candidates),
      error: () => {},
    });
  }

  onSubmit(): void {
    if (!this.form.title) return;
    if (this.duplicates().length > 0 && !this.forceCreate()) return;
    this.saving.set(true);
    this.error.set(null);
    const ids = this.selectedAssigneeIds();
    const payload: CreateTaskPayload = {
      ...this.form,
      assigneeId:    ids[0] ?? undefined,
      coAssigneeIds: ids.length > 1 ? ids.slice(1) : [],
      tags: this.tagsInput ? this.tagsInput.split(',').map((t) => t.trim()).filter(Boolean) : [],
    };
    const op$ = this.task
      ? this.taskService.updateTask(this.task.id, payload)
      : this.taskService.createTask(payload);
    op$.subscribe({
      next:  () => { this.saving.set(false); this.saved.emit(); },
      error: (err) => { this.error.set(err?.error?.error?.message ?? 'Failed to save.'); this.saving.set(false); },
    });
  }
}
