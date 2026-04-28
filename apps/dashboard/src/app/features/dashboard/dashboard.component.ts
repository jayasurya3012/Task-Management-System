import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TaskService, Task, CreateTaskPayload } from '../../core/services/task.service';
import { AuthService } from '../../core/services/auth.service';
import { OrganizationService, Organization } from '../../core/services/organization.service';
import { UserService, OrgMember } from '../../core/services/user.service';
import { ChatService } from '../../core/services/chat.service';
import { TaskFormComponent } from './task-form.component';
import { ChatPanelComponent } from '../chat/chat-panel.component';

type KanbanStatus = 'todo' | 'in_progress' | 'in_review' | 'done';
type SortField = 'none' | 'due_date' | 'priority';

interface ColumnFilter {
  search: string;
  sortField: SortField;
  sortDir: 'asc' | 'desc';
  searchOpen: boolean;
}

const PRIORITY_ORDER: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };

const COLUMNS: { id: KanbanStatus; label: string; index: string }[] = [
  { id: 'todo',        label: 'To Do',      index: '01' },
  { id: 'in_progress', label: 'In Progress', index: '02' },
  { id: 'in_review',   label: 'In Review',   index: '03' },
  { id: 'done',        label: 'Done',        index: '04' },
];

const PRIORITY_CONFIG: Record<string, { color: string; dot: string }> = {
  critical: { color: 'text-red-400 bg-red-950/50 border-red-800/40',   dot: 'bg-red-500' },
  high:     { color: 'text-orange-400 bg-orange-950/50 border-orange-800/40', dot: 'bg-orange-500' },
  medium:   { color: 'text-tv-gold bg-yellow-950/30 border-yellow-800/30',   dot: 'bg-tv-gold' },
  low:      { color: 'text-green-400 bg-green-950/40 border-green-800/30',   dot: 'bg-green-500' },
};

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TaskFormComponent, ChatPanelComponent],
  template: `
    <div class="flex h-screen bg-tv-black overflow-hidden">

      <!-- Sidebar -->
      <aside class="w-56 flex-shrink-0 bg-tv-dark border-r border-tv-border flex flex-col">
        <!-- Logo -->
        <div class="px-5 py-5 border-b border-tv-border">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 bg-tv-gold flex items-center justify-center flex-shrink-0">
              <span class="text-tv-black font-black text-xs">TV</span>
            </div>
            <div>
              <p class="text-tv-gold text-xs font-bold uppercase tracking-military leading-none">TurboVets</p>
              <p class="text-tv-muted text-xs uppercase tracking-military leading-none mt-0.5">TaskVault</p>
            </div>
          </div>
        </div>

        <!-- Nav -->
        <nav class="flex-1 px-3 py-4 space-y-0.5">
          <p class="tv-label px-3 mb-3">Navigation</p>

          <div class="tv-nav-item active">
            <span class="text-tv-gold-dim text-xs font-mono">01</span>
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7"/>
            </svg>
            Board
          </div>

          <a routerLink="/chat" class="tv-nav-item">
            <span class="text-tv-gold-dim text-xs font-mono">02</span>
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/>
            </svg>
            AI Assistant
          </a>

          @if (auth.isAdmin()) {
            <a routerLink="/audit" class="tv-nav-item">
              <span class="text-tv-gold-dim text-xs font-mono">03</span>
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
              </svg>
              Audit Log
            </a>
          }
        </nav>

        <!-- Create Org prompt for owners with no org -->
        @if (auth.isOwner() && !auth.user()?.orgId) {
          <div class="mx-3 mb-3 p-3 bg-tv-elevated border border-tv-gold/30 rounded-sm">
            <p class="tv-label mb-1 text-tv-gold">No Organization</p>
            <p class="text-tv-muted text-xs mb-2 leading-relaxed">Create an org to start managing tasks.</p>
            <button (click)="showOrgModal.set(true)" class="tv-btn-primary w-full text-xs py-2">
              + Create Org
            </button>
          </div>
        }

        <!-- Invite codes — Owner/Admin only -->
        @if (auth.isAdmin() && currentOrg()) {
          <div class="mx-3 mb-3 p-3 bg-tv-surface border border-tv-border rounded-sm space-y-3">
            <p class="tv-label">Invite Codes</p>

            <!-- Admin invite -->
            <div>
              <p class="text-xs text-tv-muted mb-1 flex items-center gap-1.5">
                <span class="w-1.5 h-1.5 rounded-full bg-tv-blue inline-block"></span>
                Admin Code
              </p>
              <div class="flex items-center gap-1">
                <code class="flex-1 text-xs text-tv-muted font-mono bg-tv-dark border border-tv-border rounded-sm px-2 py-1 truncate">
                  {{ currentOrg()?.adminInviteId || '—' }}
                </code>
                <button (click)="copyCode(currentOrg()?.adminInviteId || '', 'admin')" title="Copy Admin invite code"
                  class="p-1.5 text-tv-muted hover:text-tv-blue border border-tv-border rounded-sm transition-colors flex-shrink-0">
                  @if (copiedCode() === 'admin') {
                    <svg class="w-3.5 h-3.5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
                  } @else {
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
                  }
                </button>
              </div>
            </div>

            <!-- Employee invite -->
            <div>
              <p class="text-xs text-tv-muted mb-1 flex items-center gap-1.5">
                <span class="w-1.5 h-1.5 rounded-full bg-tv-gold inline-block"></span>
                Employee Code
              </p>
              <div class="flex items-center gap-1">
                <code class="flex-1 text-xs text-tv-muted font-mono bg-tv-dark border border-tv-border rounded-sm px-2 py-1 truncate">
                  {{ currentOrg()?.viewerInviteId || '—' }}
                </code>
                <button (click)="copyCode(currentOrg()?.viewerInviteId || '', 'viewer')" title="Copy Employee invite code"
                  class="p-1.5 text-tv-muted hover:text-tv-gold border border-tv-border rounded-sm transition-colors flex-shrink-0">
                  @if (copiedCode() === 'viewer') {
                    <svg class="w-3.5 h-3.5 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
                  } @else {
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
                  }
                </button>
              </div>
            </div>

            <p class="text-tv-faint text-xs leading-relaxed">Share the right code with new members. They paste it on the Register page and get the correct role automatically.</p>
          </div>
        }

        <!-- Progress summary -->
        @if (totalTasks() > 0) {
          <div class="mx-3 mb-3 p-3 bg-tv-surface border border-tv-border rounded-sm">
            <div class="flex justify-between items-center mb-2">
              <p class="tv-label">Progress</p>
              <span class="text-tv-gold text-xs font-bold font-mono">{{ progressPct() }}%</span>
            </div>
            <div class="w-full bg-tv-border rounded-full h-1">
              <div class="bg-tv-gold h-1 rounded-full transition-all duration-700"
                [style.width.%]="progressPct()"></div>
            </div>
            <p class="text-tv-muted text-xs mt-2">{{ doneTasks() }} / {{ totalTasks() }} complete</p>
          </div>
        }

        <!-- User + actions -->
        <div class="border-t border-tv-border px-4 py-4">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2 min-w-0">
              <div class="w-7 h-7 bg-tv-elevated border border-tv-border flex items-center justify-center flex-shrink-0">
                <span class="text-tv-gold text-xs font-bold uppercase">{{ userInitial() }}</span>
              </div>
              <div class="min-w-0">
                <p class="text-tv-text text-xs font-semibold truncate">{{ auth.user()?.name || auth.user()?.email }}</p>
                <p class="text-tv-muted text-xs uppercase tracking-military">{{ displayRole(auth.user()?.role) }}</p>
              </div>
            </div>
            <button (click)="auth.logout()" title="Sign out"
              class="p-1.5 rounded-sm text-tv-muted hover:text-red-400 transition-colors flex-shrink-0">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/>
              </svg>
            </button>
          </div>
        </div>
      </aside>

      <!-- Main -->
      <div class="flex-1 flex flex-col overflow-hidden transition-[margin-right] duration-300 ease-out"
           [style.margin-right]="chatOpen() ? '384px' : '0'">
        <!-- Top bar -->
        <header class="h-14 bg-tv-dark border-b border-tv-border flex items-center px-6 gap-4 flex-shrink-0">
          <div class="flex-1 flex items-center gap-4">
            <div>
              <h1 class="text-sm font-bold text-tv-text uppercase tracking-military">Mission Board</h1>
              <p class="text-tv-muted text-xs">{{ totalTasks() }} task{{ totalTasks() !== 1 ? 's' : '' }}</p>
            </div>
            <div class="w-px h-6 bg-tv-border"></div>
            <!-- Category filters -->
            <div class="flex gap-1.5">
              @for (cat of categories; track cat.id) {
                <button (click)="toggleCategory(cat.id)"
                  [class.border-tv-gold]="selectedCategory() === cat.id"
                  [class.text-tv-gold]="selectedCategory() === cat.id"
                  class="px-2.5 py-1 text-xs uppercase tracking-military border border-tv-border text-tv-muted rounded-sm hover:border-tv-gold-dim hover:text-tv-muted transition-colors">
                  {{ cat.label }}
                </button>
              }
            </div>
          </div>

          <div class="flex items-center gap-3">
            <!-- Search -->
            <div class="relative">
              <svg class="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-tv-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0"/>
              </svg>
              <input [(ngModel)]="searchQuery" (ngModelChange)="loadTasks()"
                placeholder="Search tasks"
                class="bg-tv-surface border border-tv-border text-tv-text text-xs pl-8 pr-3 py-1.5 rounded-sm w-40 focus:outline-none focus:border-tv-gold-dim placeholder-tv-faint" />
            </div>

            <!-- Dark mode -->
            <button (click)="toggleDark()" class="p-1.5 text-tv-muted hover:text-tv-gold transition-colors rounded-sm">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/>
              </svg>
            </button>

            @if (auth.isAdmin()) {
              <button (click)="newTask()" class="tv-btn-primary">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 4v16m8-8H4"/>
                </svg>
                New Task
              </button>
            }
          </div>
        </header>

        <!-- Daily Standup Card -->
        @if (standupOpen()) {
          <div class="flex-shrink-0 border-b border-tv-border bg-tv-dark px-6 py-4">
            <div class="flex items-center justify-between mb-3">
              <div class="flex items-center gap-2">
                <div class="w-1.5 h-1.5 rounded-full bg-tv-gold animate-pulse"></div>
                <p class="text-xs font-bold text-tv-text uppercase tracking-military">Daily Standup</p>
                <span class="text-tv-faint text-xs">{{ today() }}</span>
              </div>
              <div class="flex items-center gap-2">
                <button (click)="loadStandup()" [disabled]="standupLoading()"
                  class="p-1 text-tv-muted hover:text-tv-gold transition-colors rounded-sm" title="Refresh">
                  <svg class="w-3.5 h-3.5" [class.animate-spin]="standupLoading()" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
                  </svg>
                </button>
                <button (click)="standupOpen.set(false)"
                  class="p-1 text-tv-muted hover:text-tv-text transition-colors rounded-sm">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                  </svg>
                </button>
              </div>
            </div>
            @if (standupLoading()) {
              <div class="flex items-center gap-2 text-tv-muted text-xs">
                <div class="w-3 h-3 border border-tv-gold border-t-transparent rounded-full animate-spin"></div>
                Generating standup report…
              </div>
            } @else if (standupText()) {
              <pre class="text-tv-muted text-xs leading-relaxed whitespace-pre-wrap font-mono max-h-48 overflow-y-auto">{{ standupText() }}</pre>
            } @else {
              <p class="text-tv-faint text-xs">No standup data available. Make sure Ollama is running.</p>
            }
          </div>
        }

        <!-- Standup toggle button (when closed) -->
        @if (!standupOpen()) {
          <div class="flex-shrink-0 px-6 py-2 border-b border-tv-border">
            <button (click)="openStandup()"
              class="flex items-center gap-1.5 text-xs text-tv-muted hover:text-tv-gold transition-colors">
              <div class="w-1.5 h-1.5 rounded-full bg-tv-gold-dim"></div>
              View Daily Standup
            </button>
          </div>
        }

        <!-- Kanban body -->
        <main class="flex-1 overflow-x-auto overflow-y-hidden p-5">
          @if (loading()) {
            <div class="flex items-center justify-center h-full">
              <div class="text-center">
                <div class="w-8 h-8 border border-tv-gold border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                <p class="tv-label">Loading tasks…</p>
              </div>
            </div>
          } @else {
            <div class="flex gap-4 h-full min-w-max pb-2">
              @for (col of columns; track col.id) {
                <div class="w-72 flex flex-col bg-tv-surface border border-tv-border rounded-sm overflow-hidden"
                  (dragover)="$event.preventDefault()"
                  (drop)="onDrop($event, col.id)">

                  <!-- Column header -->
                  <div class="px-3 py-2.5 border-b border-tv-border flex-shrink-0">
                    <div class="flex items-center justify-between">
                      <div class="flex items-center gap-2">
                        <span class="text-tv-gold-dim text-xs font-mono font-bold">{{ col.index }}</span>
                        <span class="text-tv-text text-xs font-bold uppercase tracking-military">{{ col.label }}</span>
                        <span class="text-tv-muted text-xs font-mono bg-tv-elevated px-1.5 py-0.5 rounded-sm">{{ tasksByStatus(col.id).length }}</span>
                      </div>
                      <div class="flex items-center gap-1">
                        <!-- Search toggle -->
                        <button (click)="updateColFilter(col.id, { searchOpen: !getColFilter(col.id).searchOpen })"
                          [class.text-tv-gold]="getColFilter(col.id).searchOpen || getColFilter(col.id).search"
                          class="p-1 text-tv-faint hover:text-tv-gold transition-colors rounded-sm" title="Search in column">
                          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0"/>
                          </svg>
                        </button>
                        <!-- Sort by due date -->
                        <button (click)="toggleSort(col.id, 'due_date')"
                          [class.text-tv-gold]="getColFilter(col.id).sortField === 'due_date'"
                          class="p-1 text-tv-faint hover:text-tv-gold transition-colors rounded-sm" title="Sort by due date">
                          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                          </svg>
                          @if (getColFilter(col.id).sortField === 'due_date') {
                            <span class="text-tv-gold text-xs">{{ getColFilter(col.id).sortDir === 'asc' ? '↑' : '↓' }}</span>
                          }
                        </button>
                        <!-- Sort by priority -->
                        <button (click)="toggleSort(col.id, 'priority')"
                          [class.text-tv-gold]="getColFilter(col.id).sortField === 'priority'"
                          class="p-1 text-tv-faint hover:text-tv-gold transition-colors rounded-sm" title="Sort by priority">
                          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12"/>
                          </svg>
                          @if (getColFilter(col.id).sortField === 'priority') {
                            <span class="text-tv-gold text-xs">{{ getColFilter(col.id).sortDir === 'asc' ? '↑' : '↓' }}</span>
                          }
                        </button>
                        <!-- Clear sort/search -->
                        @if (getColFilter(col.id).sortField !== 'none' || getColFilter(col.id).search) {
                          <button (click)="updateColFilter(col.id, { sortField: 'none', search: '', searchOpen: false })"
                            class="p-1 text-tv-muted hover:text-red-400 transition-colors rounded-sm" title="Clear filters">
                            <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                            </svg>
                          </button>
                        }
                      </div>
                    </div>
                    <!-- Search input (collapsible) -->
                    @if (getColFilter(col.id).searchOpen) {
                      <input
                        [value]="getColFilter(col.id).search"
                        (input)="updateColFilter(col.id, { search: $any($event.target).value })"
                        placeholder="Search tasks…"
                        class="mt-2 w-full bg-tv-dark border border-tv-border text-tv-text text-xs px-2.5 py-1.5 rounded-sm focus:outline-none focus:border-tv-gold-dim placeholder-tv-faint" />
                    }
                  </div>

                  <!-- Cards -->
                  <div class="flex-1 overflow-y-auto p-3 space-y-2">
                    @for (task of tasksByStatus(col.id); track task.id) {
                      <div class="tv-task-card group animate-fade-in"
                        [class.cursor-default]="!auth.isAdmin()"
                        draggable="true"
                        (dragstart)="onDragStart($event, task)"
                        (click)="auth.isAdmin() && editTask(task)">

                        <!-- Priority bar top -->
                        <div [class]="'absolute top-0 left-0 right-0 h-0.5 ' + getPriorityDot(task.priority)"></div>

                        <div class="flex items-start justify-between gap-2 mt-1">
                          <div class="flex-1 min-w-0">
                            @if (task.taskNumber) {
                              <span class="text-tv-gold-dim text-xs font-mono font-bold">#{{ task.taskNumber }}</span>
                            }
                            <h4 class="text-tv-text text-xs font-semibold line-clamp-2 leading-relaxed mt-0.5">
                              {{ task.title }}
                            </h4>
                          </div>
                          <span [class]="'tv-badge border text-xs flex-shrink-0 ' + getPriorityClass(task.priority)">
                            {{ task.priority }}
                          </span>
                        </div>

                        @if (task.description) {
                          <p class="text-tv-muted text-xs mt-1.5 line-clamp-2 leading-relaxed">{{ task.description }}</p>
                        }

                        <div class="flex items-center justify-between mt-2.5 pt-2 border-t border-tv-border">
                          <div class="flex items-center gap-1.5">
                            <span class="tv-label capitalize">{{ task.category }}</span>
                            <!-- Multi-assignee avatars -->
                            @if (allAssigneeIds(task).length) {
                              <div class="flex items-center -space-x-1">
                                @for (id of allAssigneeIds(task).slice(0,3); track id) {
                                  <div class="w-4 h-4 rounded-sm bg-tv-dark border border-tv-border flex items-center justify-center text-xs font-bold text-tv-gold"
                                    [title]="id">
                                    {{ memberName(id) }}
                                  </div>
                                }
                                @if (allAssigneeIds(task).length > 3) {
                                  <div class="w-4 h-4 rounded-sm bg-tv-elevated border border-tv-border flex items-center justify-center text-xs text-tv-muted">
                                    +{{ allAssigneeIds(task).length - 3 }}
                                  </div>
                                }
                              </div>
                            }
                          </div>
                          <div class="flex items-center gap-1.5">
                            @if (task.dueDate) {
                              <span [class]="'text-xs font-mono ' + (isOverdue(task) ? 'text-red-400' : 'text-tv-muted')">
                                {{ task.dueDate | date:'MM/dd' }}
                              </span>
                            }
                            @if (isOverdue(task)) {
                              <span class="text-xs bg-red-950/60 text-red-400 border border-red-800/50 px-1 py-0.5 rounded-sm uppercase tracking-military font-bold leading-none">
                                OVERDUE
                              </span>
                            }
                          </div>
                        </div>

                        @if (task.tags && task.tags.length) {
                          <div class="flex flex-wrap gap-1 mt-2">
                            @for (tag of task.tags.slice(0, 3); track tag) {
                              <span class="text-xs bg-tv-dark text-tv-muted border border-tv-border px-1.5 py-0.5 rounded-sm">
                                #{{ tag }}
                              </span>
                            }
                          </div>
                        }

                        @if (canDelete(task)) {
                          <button (click)="$event.stopPropagation(); deleteTask(task.id)"
                            class="mt-2 text-xs text-tv-faint hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100">
                            Delete
                          </button>
                        }
                      </div>
                    }

                    @if (tasksByStatus(col.id).length === 0) {
                      <div class="flex flex-col items-center justify-center py-10 text-center">
                        <div class="w-8 h-8 border border-dashed border-tv-border rounded-sm flex items-center justify-center mb-2">
                          <span class="text-tv-faint text-xs">—</span>
                        </div>
                        <p class="tv-label">No tasks</p>
                      </div>
                    }
                  </div>
                </div>
              }
            </div>
          }
        </main>
      </div>

      <!-- Task Form Modal -->
      @if (showForm()) {
        <app-task-form
          [task]="selectedTask()"
          [prefill]="taskPrefill()"
          (saved)="onTaskSaved()"
          (cancelled)="closeForm()" />
      }

      <!-- Floating Chat Button -->
      @if (!chatOpen()) {
        <button (click)="chatOpen.set(true)"
          class="fixed bottom-6 right-6 z-40 w-12 h-12 bg-tv-gold hover:bg-tv-gold-light text-tv-black rounded-sm shadow-lg flex items-center justify-center transition-all duration-200 hover:scale-105 group"
          title="Open AI Assistant">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M13 10V3L4 14h7v7l9-11h-7z"/>
          </svg>
          <!-- Pulse ring -->
          <span class="absolute inset-0 rounded-sm ring-2 ring-tv-gold/40 animate-ping opacity-60"></span>
        </button>
      }

      <!-- Slide-out Chat Panel -->
      @if (chatOpen()) {
        <app-chat-panel
          (close)="chatOpen.set(false)"
          (openTaskForm)="openFormFromChat($event)" />
      }

      <!-- Create Organization Modal -->
      @if (showOrgModal()) {
        <div class="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in"
          (click)="$event.target === $event.currentTarget && showOrgModal.set(false)">
          <div class="bg-tv-surface border border-tv-border rounded-sm w-full max-w-sm tv-card">
            <div class="px-6 py-4 border-b border-tv-border flex items-center justify-between">
              <div>
                <p class="tv-label mb-1">Setup</p>
                <h2 class="text-sm font-bold text-tv-text uppercase tracking-military">Create Organization</h2>
              </div>
              <button (click)="showOrgModal.set(false)" class="p-1.5 text-tv-muted hover:text-tv-text rounded-sm transition-colors">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                </svg>
              </button>
            </div>
            <div class="px-6 py-5 space-y-4">
              <div>
                <label class="tv-label block mb-1.5">Organization Name *</label>
                <input [(ngModel)]="orgName" name="orgName"
                  class="tv-input" placeholder="e.g. Acme Corp"
                  (keydown.enter)="createOrg()" />
              </div>
              @if (orgError()) {
                <div class="flex items-start gap-2 bg-red-950/40 border border-red-800/50 rounded-sm px-3 py-2">
                  <span class="text-red-400 text-xs">!</span>
                  <p class="text-red-400 text-xs">{{ orgError() }}</p>
                </div>
              }
              <div class="flex gap-3 pt-1">
                <button type="button" (click)="showOrgModal.set(false)" class="tv-btn-ghost flex-1">Cancel</button>
                <button type="button" (click)="createOrg()" [disabled]="orgSaving() || !orgName.trim()" class="tv-btn-primary flex-1">
                  @if (orgSaving()) {
                    <span class="w-3 h-3 border border-tv-black/40 border-t-tv-black rounded-full animate-spin"></span>
                  }
                  Create
                </button>
              </div>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class DashboardComponent implements OnInit {
  protected auth = inject(AuthService);
  private taskService = inject(TaskService);
  protected orgService = inject(OrganizationService);
  private userService = inject(UserService);
  private chatService = inject(ChatService);

  tasks = signal<Task[]>([]);
  loading = signal(false);
  showForm = signal(false);
  selectedTask = signal<Task | null>(null);
  taskPrefill = signal<Partial<CreateTaskPayload> | null>(null);
  chatOpen = signal(false);
  searchQuery = '';
  selectedCategory = signal<string | null>(null);
  darkMode = signal(true);

  // Standup card
  standupOpen = signal(false);
  standupLoading = signal(false);
  standupText = signal<string | null>(null);

  // Per-column search/sort state
  columnFilters = signal<Map<string, ColumnFilter>>(new Map([
    ['todo',        { search: '', sortField: 'none', sortDir: 'asc', searchOpen: false }],
    ['in_progress', { search: '', sortField: 'none', sortDir: 'asc', searchOpen: false }],
    ['in_review',   { search: '', sortField: 'none', sortDir: 'asc', searchOpen: false }],
    ['done',        { search: '', sortField: 'none', sortDir: 'asc', searchOpen: false }],
  ]));

  // Org members (for assignee avatar lookup on cards)
  orgMembers = signal<OrgMember[]>([]);

  // Org creation
  showOrgModal = signal(false);
  orgName = '';
  orgSaving = signal(false);
  orgError = signal<string | null>(null);
  copiedCode = signal<string | null>(null);
  currentOrg = signal<Organization | null>(null);

  columns = COLUMNS;
  categories = [
    { id: 'work',     label: 'Work' },
    { id: 'personal', label: 'Personal' },
    { id: 'health',   label: 'Health' },
    { id: 'finance',  label: 'Finance' },
  ];

  totalTasks = computed(() => this.tasks().length);
  doneTasks  = computed(() => this.tasks().filter((t) => t.status === 'done').length);
  progressPct = computed(() =>
    this.totalTasks() ? Math.round((this.doneTasks() / this.totalTasks()) * 100) : 0,
  );

  userInitial = computed(() => {
    const u = this.auth.user();
    return (u?.name || u?.email || 'U').charAt(0).toUpperCase();
  });

  private draggedTask: Task | null = null;

  ngOnInit(): void {
    this.loadTasks();
    this.loadOrg();
    this.userService.getOrgMembers().subscribe({ next: (m) => this.orgMembers.set(m), error: () => {} });
    document.addEventListener('keydown', this.handleKeyboard.bind(this));
  }

  private loadOrg(): void {
    const orgId = this.auth.user()?.orgId;
    if (!orgId) return;
    this.orgService.getOne(orgId).subscribe({
      next: (org) => this.currentOrg.set(org),
      error: () => {},
    });
  }

  loadTasks(): void {
    this.loading.set(true);
    const params: Record<string, string | number> = {};
    if (this.selectedCategory()) params['category'] = this.selectedCategory()!;
    if (this.searchQuery)        params['search']   = this.searchQuery;
    this.taskService.getTasks(params).subscribe({
      next: ({ tasks }) => { this.tasks.set(tasks); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  tasksByStatus(status: KanbanStatus): Task[] {
    const f = this.columnFilters().get(status) ?? { search: '', sortField: 'none', sortDir: 'asc', searchOpen: false };
    let tasks = this.tasks().filter((t) => t.status === status);

    // Column-level search
    if (f.search.trim()) {
      const q = f.search.toLowerCase();
      tasks = tasks.filter((t) =>
        t.title.toLowerCase().includes(q) ||
        (t.description ?? '').toLowerCase().includes(q) ||
        (t.tags ?? []).some((tag) => tag.toLowerCase().includes(q)),
      );
    }

    // Sort
    if (f.sortField === 'due_date') {
      tasks = [...tasks].sort((a, b) => {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        const diff = new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
        return f.sortDir === 'asc' ? diff : -diff;
      });
    } else if (f.sortField === 'priority') {
      tasks = [...tasks].sort((a, b) => {
        const diff = (PRIORITY_ORDER[b.priority] ?? 0) - (PRIORITY_ORDER[a.priority] ?? 0);
        return f.sortDir === 'asc' ? -diff : diff;
      });
    }

    return tasks;
  }

  getColFilter(status: string): ColumnFilter {
    return this.columnFilters().get(status) ?? { search: '', sortField: 'none', sortDir: 'asc', searchOpen: false };
  }

  updateColFilter(status: string, patch: Partial<ColumnFilter>): void {
    this.columnFilters.update((m) => {
      const cur = m.get(status) ?? { search: '', sortField: 'none', sortDir: 'asc', searchOpen: false };
      m.set(status, { ...cur, ...patch });
      return new Map(m);
    });
  }

  toggleSort(status: string, field: SortField): void {
    const cur = this.getColFilter(status);
    if (cur.sortField === field) {
      this.updateColFilter(status, { sortDir: cur.sortDir === 'asc' ? 'desc' : 'asc' });
    } else {
      this.updateColFilter(status, { sortField: field, sortDir: 'asc' });
    }
  }

  memberName(id: string | null): string {
    if (!id) return '?';
    const m = this.orgMembers().find((x) => x.id === id);
    return (m?.name || m?.email || '?').charAt(0).toUpperCase();
  }

  allAssigneeIds(task: Task): string[] {
    return [
      ...(task.assigneeId ? [task.assigneeId] : []),
      ...(task.coAssigneeIds ?? []),
    ];
  }

  newTask(): void { this.selectedTask.set(null); this.taskPrefill.set(null); this.showForm.set(true); }
  editTask(task: Task): void { this.selectedTask.set(task); this.taskPrefill.set(null); this.showForm.set(true); }
  onTaskSaved(): void { this.closeForm(); this.loadTasks(); }
  closeForm(): void { this.showForm.set(false); this.taskPrefill.set(null); this.selectedTask.set(null); }

  openFormFromChat(payload: Partial<CreateTaskPayload>): void {
    this.selectedTask.set(null);
    this.taskPrefill.set(payload);
    this.showForm.set(true);
  }

  canDelete(task: Task): boolean {
    if (this.auth.isAdmin()) return true;
    // Viewer can delete only tasks assigned to them that are Done
    return task.status === 'done' && task.assigneeId === this.auth.user()?.sub;
  }

  deleteTask(id: string): void {
    if (!confirm('Delete this task?')) return;
    this.taskService.deleteTask(id).subscribe(() => this.loadTasks());
  }

  onDragStart(event: DragEvent, task: Task): void {
    this.draggedTask = task;
    event.dataTransfer?.setData('text/plain', task.id);
  }
  onDrop(event: DragEvent, status: KanbanStatus): void {
    event.preventDefault();
    if (!this.draggedTask) return;
    this.taskService.updateTask(this.draggedTask.id, { status }).subscribe(() => this.loadTasks());
    this.draggedTask = null;
  }

  toggleCategory(id: string): void {
    this.selectedCategory.set(this.selectedCategory() === id ? null : id);
    this.loadTasks();
  }

  createOrg(): void {
    if (!this.orgName.trim()) return;
    this.orgSaving.set(true);
    this.orgError.set(null);
    this.orgService.create(this.orgName.trim()).subscribe({
      next: ({ accessToken }) => {
        // Apply the new token (contains orgId) and update the user signal
        this.auth.applyNewToken(accessToken);
        this.orgSaving.set(false);
        this.showOrgModal.set(false);
        this.orgName = '';
      },
      error: (err) => {
        this.orgError.set(err?.error?.error?.message ?? 'Failed to create organization.');
        this.orgSaving.set(false);
      },
    });
  }

  copyCode(code: string, key: string): void {
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
      this.copiedCode.set(key);
      setTimeout(() => this.copiedCode.set(null), 2000);
    });
  }

  toggleDark(): void { this.darkMode.update((v) => !v); }

  isOverdue(task: Task): boolean {
    return !!task.dueDate && new Date(task.dueDate) < new Date() && task.status !== 'done';
  }

  displayRole(role?: string | null): string {
    if (!role) return '';
    return role === 'viewer' ? 'employee' : role;
  }

  today(): string { return new Date().toISOString().split('T')[0]; }

  openStandup(): void {
    this.standupOpen.set(true);
    if (!this.standupText()) this.loadStandup();
  }

  loadStandup(): void {
    this.standupLoading.set(true);
    this.standupText.set(null);
    this.chatService.getStandup().subscribe({
      next: (res) => { this.standupText.set(res.answer); this.standupLoading.set(false); },
      error: () => { this.standupText.set(null); this.standupLoading.set(false); },
    });
  }

  getPriorityClass(p: string): string {
    return PRIORITY_CONFIG[p]?.color ?? 'text-tv-muted bg-tv-surface border-tv-border';
  }
  getPriorityDot(p: string): string {
    return PRIORITY_CONFIG[p]?.dot ?? 'bg-tv-faint';
  }

  private handleKeyboard(e: KeyboardEvent): void {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'n' && this.auth.isAdmin()) this.newTask();
    if (e.key === 'Escape') {
      if (this.showForm()) { this.closeForm(); return; }
      if (this.chatOpen()) { this.chatOpen.set(false); return; }
      this.standupOpen.set(false);
    }
  }
}
