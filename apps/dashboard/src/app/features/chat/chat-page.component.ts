import { Component, inject, signal, ViewChild, ElementRef, AfterViewChecked, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ChatService, ChatSource, ChatSession, TaskPreviewData } from '../../core/services/chat.service';
import { TaskFormComponent } from '../dashboard/task-form.component';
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
  'Show me tasks created today',
  'What is the status of the security sprint?',
];

@Component({
  selector: 'app-chat-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TaskFormComponent, TaskDetailComponent],
  template: `
    <div class="flex h-screen bg-tv-black overflow-hidden">

      <!-- App nav sidebar -->
      <aside class="w-56 flex-shrink-0 bg-tv-dark border-r border-tv-border flex flex-col">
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
        <nav class="flex-1 px-3 py-4 space-y-0.5">
          <p class="tv-label px-3 mb-3">Navigation</p>
          <a routerLink="/dashboard" class="tv-nav-item">
            <span class="text-tv-gold-dim text-xs font-mono">01</span>
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7"/>
            </svg>
            Board
          </a>
          <div class="tv-nav-item active">
            <span class="text-tv-gold-dim text-xs font-mono">02</span>
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/>
            </svg>
            AI Assistant
          </div>
        </nav>
      </aside>

      <!-- Session history sidebar (ChatGPT-style) -->
      <div class="w-56 flex-shrink-0 bg-tv-surface border-r border-tv-border flex flex-col">
        <!-- New chat button -->
        <div class="px-4 py-3 border-b border-tv-border">
          <button (click)="newChat()"
            class="w-full flex items-center gap-2 px-3 py-2 border border-tv-border text-tv-muted text-xs rounded-sm hover:border-tv-gold-dim hover:text-tv-gold transition-colors uppercase tracking-military">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/>
            </svg>
            New Chat
          </button>
        </div>

        <!-- Sessions list -->
        <div class="flex-1 overflow-y-auto">
          @if (sessionsLoading()) {
            <div class="flex items-center gap-2 px-4 py-4 text-tv-faint text-xs">
              <div class="w-3 h-3 border border-tv-border border-t-tv-gold rounded-full animate-spin"></div>
              Loading…
            </div>
          }
          @for (session of sessions(); track session.conversationId) {
            <button (click)="loadSession(session)"
              [class]="activeSessionId() === session.conversationId
                ? 'bg-tv-elevated border-l-2 border-tv-gold text-tv-text'
                : 'border-l-2 border-transparent text-tv-muted hover:bg-tv-elevated hover:text-tv-text'"
              class="w-full text-left px-4 py-3 border-b border-tv-border/40 transition-colors group relative">
              <p class="text-xs font-medium truncate leading-relaxed">
                {{ sessionTitle(session) }}
              </p>
              <div class="flex items-center justify-between mt-1">
                <span class="text-tv-faint text-xs font-mono">{{ session.lastAt | date:'MM/dd HH:mm' }}</span>
                <span class="text-tv-faint text-xs">{{ session.messageCount }} msg</span>
              </div>
              <!-- Delete session button (appears on hover) -->
              <button (click)="$event.stopPropagation(); deleteSession(session)"
                class="absolute right-2 top-2 p-1 text-tv-faint hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all rounded-sm"
                title="Delete session">
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                </svg>
              </button>
            </button>
          }
          @if (!sessionsLoading() && sessions().length === 0) {
            <p class="text-tv-faint text-xs px-4 py-6 text-center">No conversations yet.</p>
          }
        </div>
      </div>

      <!-- Chat area -->
      <div class="flex-1 flex flex-col overflow-hidden">
        <!-- Header -->
        <header class="h-14 bg-tv-dark border-b border-tv-border flex items-center justify-between px-6 flex-shrink-0">
          <div class="flex items-center gap-3">
            <div class="w-7 h-7 bg-tv-gold flex items-center justify-center">
              <svg class="w-3.5 h-3.5 text-tv-black" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M13 10V3L4 14h7v7l9-11h-7z"/>
              </svg>
            </div>
            <div>
              <h1 class="text-sm font-bold text-tv-text uppercase tracking-military">AI Assistant</h1>
              <p class="text-tv-muted text-xs">
                @if (activeSessionId() === chatService.getSessionId()) {
                  Current session
                } @else {
                  Viewing past session — messages sent here continue this conversation
                }
              </p>
            </div>
          </div>
          <button (click)="clearCurrentSession()" [disabled]="messages().length === 0"
            class="flex items-center gap-1.5 px-3 py-1.5 text-xs text-tv-muted border border-tv-border rounded-sm hover:border-red-700 hover:text-red-400 transition-colors disabled:opacity-40">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
            </svg>
            Clear
          </button>
        </header>

        <!-- Messages -->
        <div #messagesEl class="flex-1 overflow-y-auto p-6 space-y-5">
          @if (messages().length === 0) {
            <div class="max-w-2xl mx-auto py-12 text-center">
              <div class="w-14 h-14 bg-tv-elevated border border-tv-gold/30 rounded-sm flex items-center justify-center mx-auto mb-4">
                <svg class="w-7 h-7 text-tv-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/>
                </svg>
              </div>
              <p class="text-tv-text text-sm font-bold uppercase tracking-military mb-1">AI Assistant</p>
              <p class="text-tv-muted text-xs mb-8">Ask about your tasks, create tasks, or get a standup report.</p>
              <div class="grid grid-cols-2 gap-2">
                @for (p of suggestions; track p) {
                  <button (click)="sendSuggested(p)"
                    class="text-left px-4 py-3 bg-tv-surface border border-tv-border text-tv-muted text-xs rounded-sm hover:border-tv-gold-dim hover:text-tv-text transition-colors">
                    {{ p }}
                  </button>
                }
              </div>
            </div>
          }

          @for (msg of messages(); track $index) {
            <div class="max-w-3xl mx-auto animate-fade-in">
              <div [class]="msg.role === 'user' ? 'flex justify-end' : 'flex justify-start gap-3'">
                @if (msg.role === 'assistant') {
                  <div class="w-6 h-6 bg-tv-gold flex items-center justify-center flex-shrink-0 mt-0.5">
                    <svg class="w-3 h-3 text-tv-black" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M13 10V3L4 14h7v7l9-11h-7z"/>
                    </svg>
                  </div>
                }
                <div [class]="msg.role === 'user'
                  ? 'max-w-lg bg-tv-gold text-tv-black rounded-sm px-4 py-3'
                  : 'flex-1 bg-tv-surface border border-tv-border rounded-sm px-4 py-3'">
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

              @if (msg.taskPreview) {
                <div class="ml-9 mt-2 p-3 bg-tv-elevated border border-tv-gold/30 rounded-sm space-y-2">
                  <p class="text-tv-gold text-xs font-bold uppercase tracking-military">Task Preview</p>
                  <p class="text-tv-text text-xs font-semibold">{{ msg.taskPreview.title }}</p>
                  @if (msg.taskPreview.description) {
                    <p class="text-tv-muted text-xs">{{ msg.taskPreview.description }}</p>
                  }
                  <div class="flex flex-wrap gap-1.5">
                    @if (msg.taskPreview.priority) {
                      <span class="tv-badge border border-tv-border text-tv-muted text-xs">{{ msg.taskPreview.priority }}</span>
                    }
                    @if (msg.taskPreview.category) {
                      <span class="tv-badge border border-tv-border text-tv-muted text-xs">{{ msg.taskPreview.category }}</span>
                    }
                    @if (msg.taskPreview.dueDate) {
                      <span class="tv-badge border border-tv-border text-tv-muted text-xs">Due: {{ msg.taskPreview.dueDate }}</span>
                    }
                  </div>
                  <button (click)="openTaskFormFromPreview(msg.taskPreview)"
                    class="px-4 py-2 bg-tv-gold text-tv-black text-xs font-bold uppercase tracking-military rounded-sm hover:bg-tv-gold-light transition-colors">
                    Open in Task Editor
                  </button>
                </div>
              }

              @if (msg.awaitingConfirm && msg.agentPlan?.length) {
                <div class="ml-9 mt-2 flex gap-2">
                  <button (click)="confirmPlan()"
                    class="px-4 py-2 bg-tv-gold text-tv-black text-xs font-bold uppercase tracking-military rounded-sm hover:bg-tv-gold-light transition-colors">
                    Confirm — Create {{ msg.agentPlan!.length }} tasks
                  </button>
                  <button (click)="cancelPlan()"
                    class="px-4 py-2 border border-tv-border text-tv-muted text-xs uppercase tracking-military rounded-sm hover:border-red-700 hover:text-red-400 transition-colors">
                    Cancel
                  </button>
                </div>
              }

              @if (relevantSources(msg.sources).length) {
                <div class="ml-9 mt-2 flex flex-wrap gap-1.5">
                  <span class="text-tv-faint text-xs uppercase tracking-military self-center mr-1">Refs:</span>
                  @for (src of relevantSources(msg.sources); track src.taskId) {
                    <button (click)="detailTaskId.set(src.taskId)"
                      class="flex items-center gap-1 px-2 py-1 bg-tv-surface border border-tv-border rounded-sm text-xs text-tv-muted hover:border-tv-gold-dim hover:text-tv-gold transition-colors cursor-pointer">
                      <span class="text-tv-gold-dim">›</span>
                      {{ src.title | slice:0:35 }}
                      <span class="text-tv-faint font-mono">{{ (src.similarity * 100).toFixed(0) }}%</span>
                    </button>
                  }
                </div>
              }
            </div>
          }
        </div>

        <!-- Input -->
        <div class="p-5 border-t border-tv-border bg-tv-dark flex-shrink-0">
          <div class="max-w-3xl mx-auto flex gap-3">
            <input #inputEl [(ngModel)]="inputText"
              (keydown.enter)="send()"
              [disabled]="sending()"
              placeholder="Ask about your tasks…"
              class="flex-1 bg-tv-surface border border-tv-border text-tv-text text-xs px-4 py-2.5 rounded-sm focus:outline-none focus:border-tv-gold-dim placeholder-tv-faint disabled:opacity-50" />
            <button (click)="send()" [disabled]="!inputText.trim() || sending()"
              class="tv-btn-primary px-4 py-2.5">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M17 8l4 4m0 0l-4 4m4-4H3"/>
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>

    @if (detailTaskId()) {
      <app-task-detail [taskId]="detailTaskId()!" (closed)="detailTaskId.set(null)" />
    }

    @if (taskFormPayload()) {
      <app-task-form
        [task]="null"
        [prefill]="taskFormPayload()"
        (saved)="onTaskSaved()"
        (cancelled)="taskFormPayload.set(null)" />
    }
  `,
})
export class ChatPageComponent implements OnInit, AfterViewChecked {
  @ViewChild('messagesEl') messagesEl!: ElementRef<HTMLDivElement>;

  readonly chatService = inject(ChatService);

  messages        = signal<UiMessage[]>([]);
  sessions        = signal<ChatSession[]>([]);
  sessionsLoading = signal(false);
  activeSessionId = signal<string>('');
  detailTaskId    = signal<string | null>(null);
  inputText       = '';
  sending         = signal(false);
  suggestions     = SUGGESTED_PROMPTS;
  taskFormPayload = signal<Partial<CreateTaskPayload> | null>(null);

  ngOnInit(): void {
    this.activeSessionId.set(this.chatService.getSessionId());
    this.loadCurrentSession();
    this.refreshSessionList();
  }

  ngAfterViewChecked(): void {
    const el = this.messagesEl?.nativeElement;
    if (el) el.scrollTop = el.scrollHeight;
  }

  private loadCurrentSession(): void {
    this.chatService.getHistory(100).subscribe({
      next: (h) => this.messages.set(h.map((m) => ({ role: m.role, content: m.content, sources: m.sources ?? [] }))),
      error: () => {},
    });
  }

  refreshSessionList(): void {
    this.sessionsLoading.set(true);
    this.chatService.getSessions().subscribe({
      next: (s) => { this.sessions.set(s); this.sessionsLoading.set(false); },
      error: () => this.sessionsLoading.set(false),
    });
  }

  loadSession(session: ChatSession): void {
    if (this.activeSessionId() === session.conversationId) return;
    this.activeSessionId.set(session.conversationId);
    this.messages.set([]);
    this.chatService.getSessionMessages(session.conversationId, 100).subscribe({
      next: (h) => this.messages.set(h.map((m) => ({ role: m.role, content: m.content, sources: m.sources ?? [] }))),
      error: () => {},
    });
  }

  newChat(): void {
    const id = this.chatService.getSessionId();
    this.activeSessionId.set(id);
    this.messages.set([]);
    this.loadCurrentSession();
  }

  sessionTitle(session: ChatSession): string {
    if (!session.firstMessage) return 'New conversation';
    return session.firstMessage.length > 45
      ? session.firstMessage.slice(0, 45) + '…'
      : session.firstMessage;
  }

  relevantSources(sources?: ChatSource[]): ChatSource[] {
    if (!sources) return [];
    return sources.filter((s) => s.similarity > 0.65).slice(0, 5);
  }

  send(): void {
    const text = this.inputText.trim();
    if (!text || this.sending()) return;
    const sessionId = this.activeSessionId();
    this.messages.update((m) => [...m, { role: 'user', content: text }]);
    this.messages.update((m) => [...m, { role: 'assistant', content: '', loading: true }]);
    this.inputText = '';
    this.sending.set(true);
    this.chatService.ask(text, sessionId).subscribe({
      next: (res) => {
        this.messages.update((m) => {
          const u = [...m];
          u[u.length - 1] = {
            role: 'assistant', content: res.answer, sources: res.sources, loading: false,
            agentPlan: res.agentPlan ?? undefined, awaitingConfirm: res.intent === 'agent_plan',
            taskPreview: res.taskPreview ?? null,
          };
          return u;
        });
        this.sending.set(false);
        this.refreshSessionList();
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

  clearCurrentSession(): void {
    if (!confirm('Clear messages in this session? The session will be removed from history.')) return;
    const sessionId = this.activeSessionId();
    this.chatService.clearHistory().subscribe({
      next: () => {
        this.messages.set([]);
        this.refreshSessionList();
        if (sessionId !== this.chatService.getSessionId()) {
          this.newChat();
        }
      },
      error: () => this.messages.set([]),
    });
  }

  deleteSession(session: ChatSession): void {
    if (!confirm('Delete this conversation? This cannot be undone.')) return;
    this.chatService.deleteSession(session.conversationId).subscribe({
      next: () => {
        this.refreshSessionList();
        if (this.activeSessionId() === session.conversationId) {
          this.newChat();
        }
      },
      error: () => {},
    });
  }

  sendSuggested(p: string): void { this.inputText = p; this.send(); }

  openTaskFormFromPreview(preview: TaskPreviewData): void {
    this.taskFormPayload.set({
      title: preview.title, description: preview.description,
      category: preview.category as CreateTaskPayload['category'],
      priority: preview.priority as CreateTaskPayload['priority'],
      dueDate: preview.dueDate, assigneeNames: preview.assigneeNames ?? [],
    });
  }

  onTaskSaved(): void {
    this.taskFormPayload.set(null);
    this.messages.update((m) => [...m, { role: 'assistant', content: 'Task created successfully.' }]);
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
