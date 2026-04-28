import { Component, Output, EventEmitter, OnInit, inject, signal, ViewChild, ElementRef, AfterViewChecked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChatService, ChatSource, ChatSession, TaskPreviewData } from '../../core/services/chat.service';
import { CreateTaskPayload } from '../../core/services/task.service';
import { TaskDetailComponent } from '../../shared/task-detail.component';

interface UiMessage {
  role: 'user' | 'assistant';
  content: string;
  sources?: ChatSource[];
  loading?: boolean;
  agentPlan?: Array<{ title: string; priority?: string; category?: string }>;
  awaitingConfirm?: boolean;
  taskPreview?: TaskPreviewData | null;
}

const SUGGESTED_PROMPTS = [
  'What tasks are overdue?',
  "Summarize my team's progress",
  'What high-priority work is blocked?',
  'Create a task to review the auth module',
];

@Component({
  selector: 'app-chat-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, TaskDetailComponent],
  template: `
    <div class="fixed right-0 top-0 h-full w-96 bg-tv-dark border-l border-tv-border flex flex-col z-50 animate-slide-in-right">

      <!-- Header -->
      <div class="px-5 py-4 border-b border-tv-border flex items-center justify-between flex-shrink-0">
        <div class="flex items-center gap-3">
          <div class="w-8 h-8 bg-tv-gold flex items-center justify-center">
            <svg class="w-4 h-4 text-tv-black" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M13 10V3L4 14h7v7l9-11h-7z"/>
            </svg>
          </div>
          <div>
            <p class="text-tv-text text-xs font-bold uppercase tracking-military">AI Assistant</p>
            <p class="text-tv-muted text-xs">Task-aware chat</p>
          </div>
        </div>
        <div class="flex items-center gap-1">
          <!-- History toggle -->
          <button (click)="toggleHistory()" [class.text-tv-gold]="showHistory()"
            title="View previous sessions"
            class="p-1.5 text-tv-muted hover:text-tv-gold rounded-sm transition-colors">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
            </svg>
          </button>
          <!-- Clear current session -->
          <button (click)="clear()" title="Clear current session"
            class="p-1.5 text-tv-muted hover:text-red-400 rounded-sm transition-colors"
            [disabled]="messages().length === 0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
            </svg>
          </button>
          <button (click)="close.emit()" class="p-1.5 text-tv-muted hover:text-tv-text rounded-sm transition-colors">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>
      </div>

      <!-- History Drawer — shows session list -->
      @if (showHistory()) {
        <div class="flex-shrink-0 border-b border-tv-border bg-tv-black max-h-64 overflow-y-auto">
          <div class="px-4 py-2.5 flex items-center justify-between sticky top-0 bg-tv-black border-b border-tv-border z-10">
            <p class="text-tv-gold text-xs font-bold uppercase tracking-military">Previous Sessions</p>
            @if (historyLoading()) {
              <div class="w-3 h-3 border border-tv-gold border-t-transparent rounded-full animate-spin"></div>
            }
          </div>
          @if (!historyLoading() && pastSessions().length === 0) {
            <p class="text-tv-faint text-xs px-4 py-4 text-center">No previous sessions.</p>
          }
          @for (session of pastSessions(); track session.conversationId) {
            <button (click)="loadHistorySession(session)"
              class="w-full text-left px-4 py-3 border-b border-tv-border/40 hover:bg-tv-elevated transition-colors">
              <p class="text-tv-text text-xs font-medium truncate">{{ sessionTitle(session) }}</p>
              <div class="flex items-center justify-between mt-0.5">
                <span class="text-tv-faint text-xs font-mono">{{ session.lastAt | date:'MM/dd HH:mm' }}</span>
                <span class="text-tv-faint text-xs">{{ session.messageCount }} msg</span>
              </div>
            </button>
          }
        </div>
      }

      <!-- Viewing a past session banner -->
      @if (viewingSessionId()) {
        <div class="flex-shrink-0 bg-tv-elevated border-b border-tv-gold/30 px-4 py-2 flex items-center justify-between">
          <p class="text-tv-gold text-xs uppercase tracking-military">Viewing past session</p>
          <button (click)="backToCurrentSession()" class="text-tv-muted text-xs hover:text-tv-gold transition-colors">
            Back to current
          </button>
        </div>
      }

      <!-- Current session messages -->
      <div #messagesEl class="flex-1 overflow-y-auto p-4 space-y-4">
        @if (messages().length === 0) {
          <div class="py-6 text-center">
            <div class="w-8 h-8 bg-tv-elevated border border-tv-border rounded-sm flex items-center justify-center mx-auto mb-3">
              <svg class="w-4 h-4 text-tv-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M13 10V3L4 14h7v7l9-11h-7z"/>
              </svg>
            </div>
            <p class="text-tv-muted text-xs font-bold uppercase tracking-military mb-1">New session</p>
            <p class="text-tv-faint text-xs mb-4">Ask anything about your tasks.</p>
            <div class="space-y-1.5">
              @for (p of suggestions; track p) {
                <button (click)="sendSuggested(p)"
                  class="block w-full text-left px-3 py-2 bg-tv-surface border border-tv-border text-tv-muted text-xs rounded-sm hover:border-tv-gold-dim hover:text-tv-text transition-colors">
                  {{ p }}
                </button>
              }
            </div>
          </div>
        }

        @for (msg of messages(); track $index) {
          <div class="animate-fade-in">
            <div [class]="msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'">
              <div [class]="msg.role === 'user'
                ? 'max-w-xs bg-tv-gold text-tv-black rounded-sm px-3 py-2'
                : 'max-w-full bg-tv-surface border border-tv-border rounded-sm px-3 py-2'">
                @if (msg.loading) {
                  <div class="flex gap-1 items-center py-1">
                    <span class="w-1.5 h-1.5 bg-tv-muted rounded-full animate-bounce" style="animation-delay:0ms"></span>
                    <span class="w-1.5 h-1.5 bg-tv-muted rounded-full animate-bounce" style="animation-delay:150ms"></span>
                    <span class="w-1.5 h-1.5 bg-tv-muted rounded-full animate-bounce" style="animation-delay:300ms"></span>
                  </div>
                } @else {
                  <p class="text-xs leading-relaxed whitespace-pre-wrap font-mono">{{ msg.content }}</p>
                }
              </div>
            </div>

            <!-- Task preview — open in form -->
            @if (msg.taskPreview) {
              <div class="mt-2 ml-1 p-2.5 bg-tv-elevated border border-tv-gold/30 rounded-sm space-y-1.5">
                <p class="text-tv-gold text-xs font-bold uppercase tracking-military">Task Preview</p>
                <p class="text-tv-text text-xs font-semibold">{{ msg.taskPreview.title }}</p>
                @if (msg.taskPreview.description) {
                  <p class="text-tv-muted text-xs">{{ msg.taskPreview.description }}</p>
                }
                <div class="flex flex-wrap gap-1.5 text-xs">
                  @if (msg.taskPreview.priority) {
                    <span class="tv-badge border border-tv-border text-tv-muted">{{ msg.taskPreview.priority }}</span>
                  }
                  @if (msg.taskPreview.category) {
                    <span class="tv-badge border border-tv-border text-tv-muted">{{ msg.taskPreview.category }}</span>
                  }
                  @if (msg.taskPreview.dueDate) {
                    <span class="tv-badge border border-tv-border text-tv-muted">Due: {{ msg.taskPreview.dueDate }}</span>
                  }
                </div>
                <button (click)="openTaskFormFromPreview(msg.taskPreview)"
                  class="mt-1 px-3 py-1.5 bg-tv-gold text-tv-black text-xs font-bold uppercase tracking-military rounded-sm hover:bg-tv-gold-light transition-colors w-full">
                  Open in Task Editor
                </button>
              </div>
            }

            <!-- Agent plan confirm/cancel -->
            @if (msg.awaitingConfirm && msg.agentPlan?.length) {
              <div class="mt-2 ml-1 flex gap-2">
                <button (click)="confirmPlan()"
                  class="px-3 py-1.5 bg-tv-gold text-tv-black text-xs font-bold uppercase tracking-military rounded-sm hover:bg-tv-gold-light transition-colors">
                  Confirm — Create {{ msg.agentPlan!.length }} tasks
                </button>
                <button (click)="cancelPlan()"
                  class="px-3 py-1.5 border border-tv-border text-tv-muted text-xs uppercase tracking-military rounded-sm hover:border-red-700 hover:text-red-400 transition-colors">
                  Cancel
                </button>
              </div>
            }

            <!-- Sources — clickable to open task detail -->
            @if (relevantSources(msg.sources).length) {
              <div class="mt-2 ml-1 flex flex-wrap gap-1.5">
                @for (src of relevantSources(msg.sources); track src.taskId) {
                  <button (click)="openDetail(src.taskId)"
                    class="flex items-center gap-1 px-2 py-1 bg-tv-surface border border-tv-border rounded-sm text-xs text-tv-muted hover:border-tv-gold-dim hover:text-tv-gold transition-colors cursor-pointer">
                    <span class="text-tv-gold-dim">›</span>
                    {{ src.title | slice:0:28 }}
                    <span class="text-tv-faint font-mono">{{ (src.similarity * 100).toFixed(0) }}%</span>
                  </button>
                }
              </div>
            }
          </div>
        }
      </div>

      <!-- Task Detail Modal -->
      @if (detailTaskId()) {
        <app-task-detail [taskId]="detailTaskId()!" (closed)="detailTaskId.set(null)" />
      }

      <!-- Input -->
      <div class="p-4 border-t border-tv-border flex-shrink-0">
        <div class="flex gap-2">
          <input #inputEl [(ngModel)]="inputText"
            (keydown.enter)="send()"
            [disabled]="sending()"
            placeholder="Ask about your tasks…"
            class="flex-1 bg-tv-surface border border-tv-border text-tv-text text-xs px-3 py-2 rounded-sm focus:outline-none focus:border-tv-gold-dim placeholder-tv-faint disabled:opacity-50" />
          <button (click)="send()" [disabled]="!inputText.trim() || sending()"
            class="tv-btn-primary px-3 py-2">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M17 8l4 4m0 0l-4 4m4-4H3"/>
            </svg>
          </button>
        </div>
      </div>
    </div>
  `,
})
export class ChatPanelComponent implements OnInit, AfterViewChecked {
  @Output() close = new EventEmitter<void>();
  @Output() openTaskForm = new EventEmitter<Partial<CreateTaskPayload>>();
  @ViewChild('messagesEl') messagesEl!: ElementRef<HTMLDivElement>;

  private chatService = inject(ChatService);

  messages = signal<UiMessage[]>([]);
  pastSessions = signal<ChatSession[]>([]);
  showHistory = signal(false);
  historyLoading = signal(false);
  viewingSessionId = signal<string | null>(null);
  detailTaskId = signal<string | null>(null);
  inputText = '';
  sending = signal(false);
  suggestions = SUGGESTED_PROMPTS;

  ngOnInit(): void {
    // Load only current session messages — empty on fresh login
    this.chatService.getHistory(20).subscribe({
      next: (h) => this.messages.set(h.map((m) => ({
        role: m.role, content: m.content, sources: m.sources ?? [],
      }))),
      error: () => {},
    });
  }

  ngAfterViewChecked(): void {
    const el = this.messagesEl?.nativeElement;
    if (el) el.scrollTop = el.scrollHeight;
  }

  toggleHistory(): void {
    if (this.showHistory()) {
      this.showHistory.set(false);
      this.viewingSessionId.set(null);
      return;
    }
    this.showHistory.set(true);
    if (this.pastSessions().length === 0) {
      this.historyLoading.set(true);
      this.chatService.getSessions().subscribe({
        next: (sessions) => {
          // Exclude current session from the history list
          const currentId = this.chatService.getSessionId();
          this.pastSessions.set(sessions.filter((s) => s.conversationId !== currentId));
          this.historyLoading.set(false);
        },
        error: () => this.historyLoading.set(false),
      });
    }
  }

  loadHistorySession(session: ChatSession): void {
    this.viewingSessionId.set(session.conversationId);
    this.historyLoading.set(true);
    this.chatService.getSessionMessages(session.conversationId, 50).subscribe({
      next: (msgs) => {
        this.messages.set(msgs.map((m) => ({ role: m.role, content: m.content, sources: m.sources ?? [] })));
        this.historyLoading.set(false);
        this.showHistory.set(false);
      },
      error: () => this.historyLoading.set(false),
    });
  }

  sessionTitle(session: ChatSession): string {
    if (!session.firstMessage) return 'New conversation';
    return session.firstMessage.length > 38 ? session.firstMessage.slice(0, 38) + '…' : session.firstMessage;
  }

  backToCurrentSession(): void {
    this.viewingSessionId.set(null);
    this.ngOnInit();
  }

  relevantSources(sources?: ChatSource[]): ChatSource[] {
    if (!sources) return [];
    return sources.filter((s) => s.similarity > 0.65).slice(0, 5);
  }

  send(): void {
    const text = this.inputText.trim();
    if (!text || this.sending()) return;
    this.messages.update((m) => [...m, { role: 'user', content: text }]);
    this.messages.update((m) => [...m, { role: 'assistant', content: '', loading: true }]);
    this.inputText = '';
    this.sending.set(true);
    this.chatService.ask(text).subscribe({
      next: (res) => {
        this.messages.update((m) => {
          const u = [...m];
          u[u.length - 1] = {
            role: 'assistant',
            content: res.answer,
            sources: res.sources,
            loading: false,
            agentPlan: res.agentPlan ?? undefined,
            awaitingConfirm: res.intent === 'agent_plan',
            taskPreview: res.taskPreview ?? null,
          };
          return u;
        });
        this.sending.set(false);
      },
      error: () => {
        this.messages.update((m) => {
          const u = [...m];
          u[u.length - 1] = { role: 'assistant', content: 'Ensure Ollama is running locally.', loading: false };
          return u;
        });
        this.sending.set(false);
      },
    });
  }

  clear(): void {
    if (!confirm('Clear this session\'s messages? Previous sessions remain in History.')) return;
    this.chatService.clearHistory().subscribe({
      next: () => { this.messages.set([]); this.pastSessions.set([]); this.viewingSessionId.set(null); },
      error: () => this.messages.set([]),
    });
  }

  openDetail(taskId: string): void { this.detailTaskId.set(taskId); }

  sendSuggested(p: string): void { this.inputText = p; this.send(); }

  openTaskFormFromPreview(preview: TaskPreviewData): void {
    this.openTaskForm.emit({
      title: preview.title,
      description: preview.description,
      category: preview.category as CreateTaskPayload['category'],
      priority: preview.priority as CreateTaskPayload['priority'],
      dueDate: preview.dueDate,
      assigneeNames: preview.assigneeNames ?? [],
    });
  }

  confirmPlan(): void {
    this.messages.update((m) => {
      const u = [...m];
      if (u.length) u[u.length - 1] = { ...u[u.length - 1], awaitingConfirm: false };
      return u;
    });
    this.inputText = 'confirm';
    this.send();
  }

  cancelPlan(): void {
    this.messages.update((m) => {
      const u = [...m];
      if (u.length) u[u.length - 1] = { ...u[u.length - 1], awaitingConfirm: false };
      return u;
    });
    this.messages.update((m) => [...m, { role: 'assistant', content: 'Plan cancelled. No tasks were created.' }]);
  }
}
