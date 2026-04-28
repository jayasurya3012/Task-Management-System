import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiService } from './api.service';
import { CHAT_SESSION_KEY } from './auth.service';

export interface ChatSource {
  taskId: string;
  title: string;
  similarity: number;
}

export interface ChatMessageModel {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources: ChatSource[] | null;
  conversationId: string | null;
  createdAt: string;
}

export interface TaskPreviewData {
  title: string;
  description?: string;
  category?: string;
  priority?: string;
  dueDate?: string;
  assigneeNames?: string[];
}

export interface AskResponse {
  answer: string;
  sources: ChatSource[];
  intent: string;
  agentPlan?: Array<{ title: string; priority?: string; category?: string }>;
  taskPreview?: TaskPreviewData | null;
}

export interface ChatSession {
  conversationId: string;
  firstMessage: string | null;
  messageCount: number;
  startedAt: string;
  lastAt: string;
}

@Injectable({ providedIn: 'root' })
export class ChatService {
  private api = inject(ApiService);

  /** Returns the session ID for the current login. Creates one if missing (e.g. page refresh). */
  getSessionId(): string {
    let id = localStorage.getItem(CHAT_SESSION_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(CHAT_SESSION_KEY, id);
    }
    return id;
  }

  /** Send a message. Pass sessionId to continue a specific past session. */
  ask(message: string, sessionId?: string): Observable<AskResponse> {
    return this.api.post<AskResponse>('/chat/ask', {
      message,
      conversationId: sessionId ?? this.getSessionId(),
    }).pipe(map((r) => r.data));
  }

  getSessions(): Observable<ChatSession[]> {
    return this.api.get<ChatSession[]>('/chat/sessions').pipe(map((r) => r.data));
  }

  /** Load messages for any session (current or past). */
  getSessionMessages(conversationId: string, limit = 100): Observable<ChatMessageModel[]> {
    return this.api.get<ChatMessageModel[]>('/chat/history', { limit, conversationId }).pipe(map((r) => r.data));
  }

  /** Fetch messages for the CURRENT session only (empty on first login). */
  getHistory(limit = 20): Observable<ChatMessageModel[]> {
    return this.api.get<ChatMessageModel[]>('/chat/history', {
      limit,
      conversationId: this.getSessionId(),
    }).pipe(map((r) => r.data));
  }

  /** Fetch messages from ALL PREVIOUS sessions (everything except current). */
  getPastHistory(limit = 100): Observable<ChatMessageModel[]> {
    return this.api.get<ChatMessageModel[]>('/chat/history', {
      limit,
      excludeConversation: this.getSessionId(),
    }).pipe(map((r) => r.data));
  }

  /** Clear only the current session's messages. Past history is preserved. */
  clearHistory(): Observable<void> {
    return this.api.delete<void>('/chat/history', { conversationId: this.getSessionId() }).pipe(
      map(() => undefined),
    );
  }

  /** Delete any session by its conversationId (or '__legacy__' for null-ID messages). */
  deleteSession(conversationId: string): Observable<void> {
    const params: Record<string, string> = conversationId !== '__legacy__' ? { conversationId } : {};
    return this.api.delete<void>('/chat/history', params).pipe(map(() => undefined));
  }

  getStandup(): Observable<{ answer: string; sources: ChatSource[] }> {
    return this.api.get<{ answer: string; sources: ChatSource[] }>('/chat/standup').pipe(
      map((r) => r.data),
    );
  }
}
