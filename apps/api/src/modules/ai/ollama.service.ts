import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

@Injectable()
export class OllamaService {
  private readonly logger = new Logger(OllamaService.name);
  private readonly baseUrl: string;
  private readonly chatModel: string;
  private readonly embeddingModel: string;

  constructor(configService: ConfigService) {
    this.baseUrl = configService.get<string>('LLM_BASE_URL', 'http://localhost:11434');
    this.chatModel = configService.get<string>('LLM_MODEL', 'llama3');
    this.embeddingModel = configService.get<string>('EMBEDDING_MODEL', 'nomic-embed-text');
  }

  async generateEmbedding(text: string): Promise<number[]> {
    const response = await fetch(`${this.baseUrl}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.embeddingModel, prompt: text }),
    });

    if (!response.ok) {
      this.logger.warn(`Ollama embedding failed: ${response.statusText}`);
      // Return zero vector as fallback during dev when Ollama is unavailable
      return new Array(768).fill(0);
    }

    const data = await response.json() as { embedding: number[] };
    return data.embedding;
  }

  async chat(messages: OllamaChatMessage[]): Promise<string> {
    const response = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.chatModel,
        messages,
        stream: false,
      }),
    });

    if (!response.ok) {
      this.logger.warn(`Ollama chat failed: ${response.statusText}`);
      return 'AI service temporarily unavailable. Please ensure Ollama is running.';
    }

    const data = await response.json() as { message: { content: string } };
    return data.message.content;
  }

  async *chatStream(messages: OllamaChatMessage[]): AsyncGenerator<string> {
    const response = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.chatModel,
        messages,
        stream: true,
      }),
    });

    if (!response.ok || !response.body) {
      yield 'AI service temporarily unavailable.';
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const lines = decoder.decode(value, { stream: true }).split('\n').filter(Boolean);
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line) as { message?: { content?: string }; done?: boolean };
            if (parsed.message?.content) {
              yield parsed.message.content;
            }
            if (parsed.done) return;
          } catch {
            // skip malformed chunks
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  /**
   * Focused task-detail extractor — used when create intent is already certain.
   * Separate from classifyIntent() so "create a task to CHANGE X to Y" is never
   * confused with an update_task intent.
   */
  async extractTaskDetails(message: string): Promise<{
    title: string;
    description?: string;
    priority?: string;
    category?: string;
    dueDate?: string;
    assigneeNames?: string[];
  }> {
    const today = new Date().toISOString().split('T')[0];
    const year  = new Date().getFullYear();
    const prompt: OllamaChatMessage[] = [
      {
        role: 'system',
        content: `You extract task details from a user's request. Today is ${today}.

Fields to extract:
- title (required): a concise, action-oriented task title. Remove leading phrases like "create a task to", "add an order to", "make a ticket to". Keep project names EXACTLY as stated — never change "Project C" to "Project B" or alter any name. Example: "create a task to start project C" → title = "Start Project C"
- description (optional): extra context beyond the title
- priority: critical / high / medium / low  (default: medium)
- category: work / personal / health / finance / other  (default: work)
- dueDate: ISO date YYYY-MM-DD. Resolve: "1st of may" → "${year}-05-01", "30th april" → "${year}-04-30", "tomorrow" → next day, "next week" → 7 days from today. Leave empty if no date mentioned.
- assigneeNames: array of person first names or full names mentioned with "with", "assign to", "assigned to", "for", "by". Example: "with bob and eva" → ["bob", "eva"]. Return [] if no names mentioned.

Rules:
- NEVER alter project names, version numbers, or identifiers in the title — copy them exactly.
- The phrase "change X to Y" describes WHAT the task is about, not an update to an existing task.
- Respond ONLY with valid JSON, no explanation: {"title":"...","description":"...","priority":"...","category":"...","dueDate":"...","assigneeNames":[...]}`,
      },
      { role: 'user', content: message },
    ];

    const raw = await this.chat(prompt);
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]) as {
          title: string; description?: string; priority?: string;
          category?: string; dueDate?: string; assigneeNames?: string[];
        };
      }
    } catch {
      this.logger.warn('Task detail extraction parse failed');
    }
    const fallback = message
      .replace(/^(create|add|make|open|log|raise)\s+(a\s+|an\s+)?(task|ticket|order|issue|item|note)?\s*(to\s+|for\s+)?/i, '')
      .trim();
    return { title: fallback || message };
  }

  /** Module J: Dedicated agent planner — extracts a list of tasks from a high-level request */
  async planTasks(message: string): Promise<Array<{ title: string; description: string; category: string; priority: string }>> {
    const prompt: OllamaChatMessage[] = [
      {
        role: 'system',
        content: `You are a project planning assistant. Break the user's request into 3–6 specific, actionable tasks.
Return ONLY valid JSON in this exact format (no explanation, no markdown):
{"tasks":[{"title":"...","description":"...","category":"work","priority":"high"},{"title":"...","description":"...","category":"work","priority":"medium"}]}
Priority must be one of: critical, high, medium, low.
Category must be one of: work, personal, health, finance, other.`,
      },
      { role: 'user', content: message },
    ];

    const raw = await this.chat(prompt);
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as { tasks: Array<{ title: string; description: string; category: string; priority: string }> };
        return parsed.tasks ?? [];
      }
    } catch {
      this.logger.warn('Agent plan parse failed');
    }
    return [];
  }

  async classifyIntent(message: string): Promise<{
    intent: 'query' | 'create_task' | 'update_task' | 'delete_task' | 'status_report' | 'agent_plan' | 'unknown';
    params: Record<string, unknown>;
  }> {
    const prompt: OllamaChatMessage[] = [
      {
        role: 'system',
        content: `You are an intent classifier. Today's date is ${new Date().toISOString().split('T')[0]}.
Classify the user message into ONE of these intents:

- query: user is asking a specific question about tasks (e.g. which tasks are overdue, who is working on X, show tasks with high priority, what tasks are assigned to me, tasks created/added today or this week)
- create_task: user wants to create a single new task
- update_task: user wants to change the status/priority/due-date of a specific task (may reference it by #number or title)
- delete_task: user wants to delete or remove a specific task (may reference it by #number or title)
- status_report: user explicitly wants a FULL standup report or complete overview of ALL tasks across the entire team (e.g. "give me the standup", "daily report", "status report", "summarize all tasks", "team progress overview")
- unknown: cannot determine intent

IMPORTANT DISTINCTION — query vs status_report:
- "what tasks were created today" → query (specific filter, not a full report)
- "show me tasks added this week" → query
- "which tasks are overdue" → query
- "what's blocked" → query
- "give me the standup" / "daily standup" / "summarize all tasks" → status_report

Rules:
- If the user mentions a task number like #101, #102, extract it as taskNumber (integer).
- For create_task extract: title, description (optional), category (work/personal/health/finance/other), priority (critical/high/medium/low), dueDate (ISO YYYY-MM-DD, optional).
- For update_task extract: taskNumber (integer, if mentioned), taskTitle (string, if no number), newStatus (todo/in_progress/in_review/done/blocked, optional), newPriority (critical/high/medium/low, optional), newDueDate (resolve relative dates like "tomorrow" to ISO YYYY-MM-DD).
- For delete_task extract: taskNumber (integer, if mentioned), taskTitle (string, if no number).

Respond ONLY with valid JSON (no explanation): {"intent": "...", "params": {...}}`,
      },
      { role: 'user', content: message },
    ];

    const raw = await this.chat(prompt);

    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]) as {
          intent: 'query' | 'create_task' | 'update_task' | 'status_report' | 'agent_plan' | 'unknown';
          params: Record<string, unknown>;
        };
      }
    } catch {
      this.logger.warn('Intent classification parse failed, defaulting to query');
    }

    return { intent: 'query', params: {} };
  }
}
