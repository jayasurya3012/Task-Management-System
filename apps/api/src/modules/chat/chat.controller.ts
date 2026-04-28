import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Throttle } from '@nestjs/throttler';
import { IsString, MaxLength, IsOptional, IsUUID } from 'class-validator';
import { ChatMessage, ChatRole } from '../../entities/chat-message.entity';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { RagService } from '../ai/rag.service';
import { OllamaService } from '../ai/ollama.service';
import { GuardrailsService } from '../ai/guardrails.service';
import { TasksService } from '../tasks/tasks.service';
import { TaskCategory, TaskPriority, TaskStatus } from '../../entities/task.entity';

interface AgentTask { title: string; description?: string; category?: string; priority?: string; }
interface PendingPlan { tasks: AgentTask[]; summary: string; expiresAt: number; }
interface PendingDelete { taskId: string; taskTitle: string; taskNumber: number | null; expiresAt: number; }
interface TaskPreviewData {
  title: string; description?: string; category?: TaskCategory; priority?: TaskPriority;
  dueDate?: string; assigneeNames?: string[];
}

class AskDto {
  @IsString() @MaxLength(2000) message!: string;
  @IsUUID() @IsOptional() conversationId?: string;
}

// Clear creation intent — bypass Ollama classifyIntent() entirely.
// These patterns indicate the user wants to CREATE a new task, not update one.
// Keeps "change X to Y" inside a task description from being misclassified as update_task.
const CREATE_INTENT_PHRASES = [
  /\bcreate\s+(a\s+|an\s+)?(new\s+)?(task|ticket|order|issue|item|note|work[\s-]item)\b/i,
  /\b(add|log|raise|open)\s+(a\s+|an\s+)?(new\s+)?(task|ticket|order|issue|item)\b/i,
  /\bmake\s+(a\s+|an\s+)?(new\s+)?(task|ticket|order|issue|item)\b/i,
  /\bi\s+(want|need)\s+to\s+create\s+(a\s+|an\s+)?(task|ticket|order)\b/i,
  /\bneed\s+a\s+(task|ticket|order)\s+(to|for|about)\b/i,
];

// Keywords that bypass Ollama and route directly to agent_plan
const AGENT_PHRASES = [
  'set up everything', 'everything we need', 'set everything up',
  'create tasks for', 'create a list of tasks', 'plan for the',
  'tasks for the sprint', 'tasks for the launch', 'tasks for the release',
  'prepare everything', 'multiple tasks', 'several tasks',
  'help me plan', 'break down', 'draft tasks', 'task list for',
];

// Patterns that force a QUERY with createdAfter=today (not a full standup)
const CREATED_TODAY_PATTERNS = [
  /tasks?\s+(that\s+)?(were\s+)?(created|added|made)\s+today/i,
  /created\s+today/i,
  /added\s+today/i,
  /what\s+tasks?\s+(were|are|got)\s+created\s+today/i,
  /show\s+(me\s+)?tasks?\s+created\s+today/i,
  /new\s+tasks?\s+(today|created\s+today)/i,
  /today.{0,30}(created|added)/i,
];

// Patterns that force a QUERY with updatedAfter=today
// Catches "assigned today", "updated today", "completed today", "what tasks today" etc.
const UPDATED_TODAY_PATTERNS = [
  /tasks?\s+(that\s+)?(were\s+)?(assigned|updated|modified|changed|completed|finished|done)\s+today/i,
  /assigned\s+today/i,
  /updated\s+today/i,
  /completed\s+today/i,
  /done\s+today/i,
  /what\s+tasks?\s+(were|are|got)\s+(assigned|updated|completed|done)\s+today/i,
  /show\s+(me\s+)?tasks?\s+(assigned|updated|completed)\s+today/i,
  /what\s+(are|were)\s+the\s+tasks?\s+(assigned|updated|done|completed)?\s*(today|for\s+today)/i,
  /today.{0,20}(assigned|updated|completed|done)/i,
  /tasks?\s+(for|of|on)\s+today/i,
];

// Patterns that force a QUERY with createdAfter=7 days ago
const CREATED_THIS_WEEK_PATTERNS = [
  /tasks?\s+(that\s+)?(were\s+)?(created|added|made)\s+(this\s+week|in\s+the\s+last\s+week)/i,
  /created\s+this\s+week/i,
  /new\s+tasks?\s+this\s+week/i,
];

// Patterns that MUST be a full standup — anything else from Ollama saying status_report is reclassified to query
const EXPLICIT_STANDUP_PATTERNS = [
  /\bstandup\b/i,
  /\bstand[\s-]up\b/i,
  /\bdaily\s+(standup|stand[\s-]up|report|summary|overview)\b/i,
  /\bstatus\s+report\b/i,
  /\bteam\s+(progress|summary|update|overview)\b/i,
  /\boverall\s+(status|progress|summary)\b/i,
  /\bsummarize\s+(all|my|the|team|everything)\b/i,
  /\bgive\s+me\s+(a\s+)?(full\s+)?(summary|overview|report)\b/i,
  /\bwhat.{0,20}(everyone|team|all\s+tasks|overall)\b/i,
];

@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  private readonly pendingPlans = new Map<string, PendingPlan>();
  private readonly pendingDeletes = new Map<string, PendingDelete>();

  constructor(
    @InjectRepository(ChatMessage)
    private readonly chatRepo: Repository<ChatMessage>,
    private readonly ragService: RagService,
    private readonly ollamaService: OllamaService,
    private readonly guardrails: GuardrailsService,
    private readonly tasksService: TasksService,
  ) {}

  @Post('ask')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  async ask(@Body() dto: AskDto, @CurrentUser() user: JwtPayload) {
    const userMsg = this.chatRepo.create({
      userId: user.sub, role: ChatRole.User, content: dto.message, conversationId: dto.conversationId ?? null,
    });
    await this.chatRepo.save(userMsg);

    const history = await this.chatRepo.find({
      where: { userId: user.sub, conversationId: dto.conversationId ?? undefined },
      order: { createdAt: 'DESC' }, take: 10,
    });
    const conversationHistory = history.reverse().map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

    let answer = '';
    let sources: Array<{ taskId: string; taskNumber: number | null; title: string; similarity: number }> = [];
    let agentPlan: AgentTask[] | null = null;
    let intentLabel = 'query';
    let taskPreview: TaskPreviewData | null = null;

    const lowerMsg = dto.message.toLowerCase().trim();

    // ── Layer 1 hard block — runs before any LLM call or intent routing ────────
    // Short confirmation words (yes/no/confirm/cancel) are always allowed through
    // so pending-plan and pending-delete flows are not accidentally blocked.
    const isShortConfirmation = ['confirm', 'yes', 'no', 'cancel', 'abort', 'ok', 'proceed',
      'go ahead', 'create', 'delete it', 'confirm delete', 'never mind'].includes(lowerMsg);

    if (!isShortConfirmation && this.guardrails.shouldBlock(dto.message)) {
      answer = this.guardrails.refusalMessage;
      intentLabel = 'blocked';
      const blockedMsg = this.chatRepo.create({
        userId: user.sub, role: ChatRole.Assistant, content: answer,
        sources: null, conversationId: dto.conversationId ?? null,
      });
      await this.chatRepo.save(blockedMsg);
      return { data: { answer, sources: [], intent: intentLabel, agentPlan: null, taskPreview: null }, error: null, meta: null };
    }

    // ── Check pending confirmations first ──────────────────────────────────────

    // Agent plan confirmation (Module J)
    const pendingPlan = this.pendingPlans.get(user.sub);
    if (pendingPlan && Date.now() < pendingPlan.expiresAt &&
      ['confirm', 'yes', 'proceed', 'create', 'ok', 'go ahead'].includes(lowerMsg)) {
      this.pendingPlans.delete(user.sub);
      const created: string[] = [];
      for (const t of pendingPlan.tasks) {
        try {
          const task = await this.tasksService.create({
            title: t.title,
            description: t.description,
            category: t.category as TaskCategory | undefined,
            priority: t.priority as TaskPriority | undefined,
          }, user);
          created.push(`  #${task.taskNumber} ${task.title}`);
        } catch { /* skip */ }
      }
      answer = created.length
        ? `Done! Created ${created.length} task${created.length > 1 ? 's' : ''}:\n${created.join('\n')}`
        : 'I was unable to create the tasks. Make sure you have an organization set up.';
      intentLabel = 'agent_execute';

    // Delete task confirmation
    } else if (lowerMsg.startsWith('confirm delete') || (this.pendingDeletes.has(user.sub) && ['yes', 'confirm', 'delete it'].includes(lowerMsg))) {
      const pending = this.pendingDeletes.get(user.sub);
      if (pending && Date.now() < pending.expiresAt) {
        this.pendingDeletes.delete(user.sub);
        try {
          await this.tasksService.remove(pending.taskId, user);
          answer = `Deleted task #${pending.taskNumber} ${pending.taskTitle}.`;
        } catch (err) {
          answer = `Could not delete the task: ${(err as Error).message}`;
        }
      } else {
        answer = 'The delete confirmation expired. Please request the deletion again.';
      }
      intentLabel = 'delete_task';

    // Cancellation — clears any pending action
    } else if (['cancel', 'no', 'abort', 'never mind'].includes(lowerMsg) &&
      (this.pendingPlans.has(user.sub) || this.pendingDeletes.has(user.sub))) {
      this.pendingPlans.delete(user.sub);
      this.pendingDeletes.delete(user.sub);
      answer = 'Cancelled. No changes were made.';
      intentLabel = 'unknown';

    // ── Route new requests ─────────────────────────────────────────────────────
    } else {
      const isAgentRequest = AGENT_PHRASES.some((phrase) => lowerMsg.includes(phrase));
      const today = new Date();
      const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());

      if (isAgentRequest) {
        if (user.role === 'viewer') {
          answer = 'You don\'t have permission to create tasks. Contact your admin or owner.';
          intentLabel = 'denied';
        } else {
          intentLabel = 'agent_plan';
          const tasks = await this.ollamaService.planTasks(dto.message);
          if (tasks.length > 0) {
            agentPlan = tasks;
            const planLines = tasks.map((t, i) => `  ${i + 1}. ${t.title} (${t.priority ?? 'medium'} priority)`).join('\n');
            answer = `I have drafted ${tasks.length} tasks:\n${planLines}\n\nReply "confirm" to create them all, or "cancel" to abort.`;
            this.pendingPlans.set(user.sub, { tasks, summary: answer, expiresAt: Date.now() + 5 * 60 * 1000 });
          } else {
            const result = await this.ragService.query(dto.message, user, conversationHistory);
            answer = result.answer; sources = result.sources; intentLabel = 'query';
          }
        }

      } else if (CREATED_TODAY_PATTERNS.some((p) => p.test(lowerMsg))) {
        intentLabel = 'query';
        const r = await this.ragService.query(dto.message, user, conversationHistory, { createdAfter: startOfToday });
        answer = r.answer; sources = r.sources;

      } else if (UPDATED_TODAY_PATTERNS.some((p) => p.test(lowerMsg))) {
        intentLabel = 'query';
        const r = await this.ragService.query(dto.message, user, conversationHistory, { updatedAfter: startOfToday });
        answer = r.answer; sources = r.sources;

      } else if (CREATED_THIS_WEEK_PATTERNS.some((p) => p.test(lowerMsg))) {
        intentLabel = 'query';
        const weekAgo = new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000);
        const r = await this.ragService.query(dto.message, user, conversationHistory, { createdAfter: weekAgo });
        answer = r.answer; sources = r.sources;

      } else if (CREATE_INTENT_PHRASES.some((p) => p.test(lowerMsg))) {
        if (user.role === 'viewer') {
          answer = 'You don\'t have permission to create tasks. Contact your admin or owner.';
          intentLabel = 'denied';
        } else {
          intentLabel = 'create_task_preview';
          const extracted = await this.ollamaService.extractTaskDetails(dto.message);
          const resolvedDue = extracted.dueDate ? this.resolveDate(extracted.dueDate) : undefined;
          taskPreview = {
            title: extracted.title, description: extracted.description,
            category: extracted.category as TaskCategory | undefined,
            priority: extracted.priority as TaskPriority | undefined,
            dueDate: resolvedDue, assigneeNames: extracted.assigneeNames ?? [],
          };
          const allDups = await this.tasksService.checkSimilar(extracted.title, extracted.description ?? '', user);
          const dups = allDups.filter((d) => d.similarity >= 0.95);
          if (dups.length > 0) {
            const dupList = dups.map((d) => `  [REF #${d.taskNumber ?? '?'}] ${d.title} (${Math.min(99, Math.round(d.similarity * 100))}% similar)`).join('\n');
            answer = `Similar tasks already exist:\n${dupList}\n\nOpening task editor so you can review before saving.`;
            sources = dups.map((d) => ({ taskId: d.taskId, taskNumber: d.taskNumber, title: d.title, similarity: d.similarity }));
          } else {
            const assigneeNote = extracted.assigneeNames?.length ? ` Assignees pre-filled: ${extracted.assigneeNames.join(', ')}.` : '';
            answer = `Opening task editor for: ${extracted.title}.${assigneeNote} Review and edit the details before saving.`;
          }
        }

      } else {
        // Ollama intent classification
        const intentResult = await this.ollamaService.classifyIntent(dto.message);
        intentLabel = intentResult.intent;

        if (intentResult.intent === 'status_report' && !EXPLICIT_STANDUP_PATTERNS.some((p) => p.test(lowerMsg))) {
          intentLabel = 'query';
          const r = await this.ragService.query(dto.message, user, conversationHistory);
          answer = r.answer; sources = r.sources;

        } else if (intentResult.intent === 'create_task' && intentResult.params['title']) {
          if (user.role === 'viewer') {
            answer = 'You don\'t have permission to create tasks. Contact your admin or owner.';
            intentLabel = 'denied';
          } else {
            intentLabel = 'create_task_preview';
            const createTitle = String(intentResult.params['title']);
            const createDesc  = intentResult.params['description'] ? String(intentResult.params['description']) : undefined;
            const createCat   = intentResult.params['category'] as TaskCategory | undefined;
            const createPri   = intentResult.params['priority'] as TaskPriority | undefined;
            const createDue   = intentResult.params['dueDate'] ? this.resolveDate(String(intentResult.params['dueDate'])) : undefined;
            taskPreview = { title: createTitle, description: createDesc, category: createCat, priority: createPri, dueDate: createDue };
            const allDups2 = await this.tasksService.checkSimilar(createTitle, createDesc ?? '', user);
            const dups2 = allDups2.filter((d) => d.similarity >= 0.95);
            if (dups2.length > 0) {
              const dupList2 = dups2.map((d) => `  [REF #${d.taskNumber ?? '?'}] ${d.title} (${Math.min(99, Math.round(d.similarity * 100))}% similar)`).join('\n');
              answer = `Similar tasks already exist:\n${dupList2}\n\nOpening task editor so you can review before saving.`;
              sources = dups2.map((d) => ({ taskId: d.taskId, taskNumber: d.taskNumber, title: d.title, similarity: d.similarity }));
            } else {
              answer = `Opening task editor for: ${createTitle}. Review and edit the details before saving.`;
            }
          }

        } else if (intentResult.intent === 'update_task') {
          if (user.role === 'viewer') {
            answer = 'You don\'t have permission to update tasks. Contact your admin or owner.';
            intentLabel = 'denied';
          } else {
            const taskNum = intentResult.params['taskNumber'] ? parseInt(String(intentResult.params['taskNumber']), 10) : null;
            let task = taskNum ? await this.tasksService.findByNumber(taskNum, user) : null;
            if (!task && intentResult.params['taskTitle']) {
              const r = await this.ragService.query(`Find task: ${String(intentResult.params['taskTitle'])}`, user, []);
              if (r.sources.length > 0) task = await this.tasksService.findOne(r.sources[0].taskId, user).catch(() => null);
            }
            if (task) {
              const newStatus   = intentResult.params['newStatus']   as TaskStatus | undefined;
              const newPriority = intentResult.params['newPriority'] as TaskPriority | undefined;
              const newDueDate  = intentResult.params['newDueDate']  ? this.resolveDate(String(intentResult.params['newDueDate'])) : undefined;
              try {
                const updated = await this.tasksService.update(task.id, {
                  ...(newStatus   ? { status: newStatus }     : {}),
                  ...(newPriority ? { priority: newPriority } : {}),
                  ...(newDueDate  ? { dueDate: newDueDate }   : {}),
                }, user);
                const changes = [
                  newStatus   ? `Status: ${updated.status}`   : null,
                  newPriority ? `Priority: ${updated.priority}` : null,
                  newDueDate  ? `Due date: ${new Date(updated.dueDate!).toISOString().split('T')[0]}` : null,
                ].filter(Boolean).join(', ');
                answer = `Updated #${updated.taskNumber} ${updated.title}: ${changes}`;
                sources = [{ taskId: task.id, title: task.title, similarity: 1, taskNumber: task.taskNumber }];
              } catch (err) { answer = `Could not update: ${(err as Error).message}`; }
            } else {
              answer = `Could not find a task matching "${intentResult.params['taskTitle'] ?? `#${taskNum}`}". Try: update #101 to done.`;
            }
          }

        } else if (intentResult.intent === 'delete_task') {
          if (user.role === 'viewer') {
            answer = 'You don\'t have permission to delete tasks. Contact your admin or owner.';
            intentLabel = 'denied';
          } else {
            const taskNum = intentResult.params['taskNumber'] ? parseInt(String(intentResult.params['taskNumber']), 10) : null;
            let task = taskNum ? await this.tasksService.findByNumber(taskNum, user) : null;
            if (!task && intentResult.params['taskTitle']) {
              const r = await this.ragService.query(`Find task: ${String(intentResult.params['taskTitle'])}`, user, []);
              if (r.sources.length > 0) task = await this.tasksService.findOne(r.sources[0].taskId, user).catch(() => null);
            }
            if (task) {
              this.pendingDeletes.set(user.sub, { taskId: task.id, taskTitle: task.title, taskNumber: task.taskNumber, expiresAt: Date.now() + 2 * 60 * 1000 });
              answer = `You want to delete #${task.taskNumber} ${task.title} (${task.status}). This cannot be undone. Reply "confirm delete" to proceed, or "cancel" to abort.`;
              sources = [{ taskId: task.id, title: task.title, similarity: 1, taskNumber: task.taskNumber }];
            } else {
              answer = `Could not find that task. Try: delete #101 or use the task title.`;
            }
          }

        } else if (intentResult.intent === 'status_report') {
          const r = await this.ragService.queryStandup(user);
          answer = r.answer; sources = r.sources;

        } else {
          const r = await this.ragService.query(dto.message, user, conversationHistory);
          answer = r.answer; sources = r.sources; intentLabel = 'query';
        }
      }
    }

    const assistantMsg = this.chatRepo.create({
      userId: user.sub, role: ChatRole.Assistant, content: answer,
      sources: sources.length ? sources : null, conversationId: dto.conversationId ?? null,
    });
    await this.chatRepo.save(assistantMsg);

    return { data: { answer, sources, intent: intentLabel, agentPlan, taskPreview }, error: null, meta: null };
  }

  @Get('standup')
  @HttpCode(HttpStatus.OK)
  async standup(@CurrentUser() user: JwtPayload) {
    const result = await this.ragService.queryStandup(user);
    return { data: result, error: null, meta: null };
  }

  /** Resolve relative date strings (tomorrow, next week) to ISO YYYY-MM-DD */
  private resolveDate(raw: string): string | undefined {
    if (!raw) return undefined;
    const lower = raw.toLowerCase().trim();
    const today = new Date();
    const shift = (days: number) => { const d = new Date(today); d.setDate(d.getDate() + days); return d.toISOString().split('T')[0]; };
    if (lower === 'today') return shift(0);
    if (lower === 'tomorrow') return shift(1);
    if (lower === 'day after tomorrow') return shift(2);
    if (lower === 'next week') return shift(7);
    if (lower === 'next month') return shift(30);
    const parsed = new Date(raw);
    return isNaN(parsed.getTime()) ? undefined : parsed.toISOString().split('T')[0];
  }

  @Delete('history')
  @HttpCode(HttpStatus.NO_CONTENT)
  async clearHistory(
    @CurrentUser() user: JwtPayload,
    @Query('conversationId') conversationId?: string,
  ): Promise<void> {
    // Clear only the specified session; if none given, clear all
    const where = conversationId
      ? { userId: user.sub, conversationId }
      : { userId: user.sub };
    await this.chatRepo.delete(where);
    this.pendingPlans.delete(user.sub);
    this.pendingDeletes.delete(user.sub);
  }

  @Get('sessions')
  async listSessions(@CurrentUser() user: JwtPayload) {
    const sessions = await this.chatRepo.manager.query<Array<{
      conversationId: string; firstMessage: string | null;
      messageCount: number; startedAt: string; lastAt: string;
    }>>(`
      WITH session_stats AS (
        SELECT
          COALESCE(conversation_id, '__legacy__') AS conv_id,
          COUNT(*)::int AS message_count,
          MIN(created_at)  AS started_at,
          MAX(created_at)  AS last_at
        FROM chat_messages
        WHERE user_id = $1
        GROUP BY COALESCE(conversation_id, '__legacy__')
      ),
      first_msgs AS (
        SELECT DISTINCT ON (COALESCE(conversation_id, '__legacy__'))
          COALESCE(conversation_id, '__legacy__') AS conv_id,
          content AS first_message
        FROM chat_messages
        WHERE user_id = $1 AND role = 'user'
        ORDER BY COALESCE(conversation_id, '__legacy__'), created_at ASC
      )
      SELECT
        s.conv_id       AS "conversationId",
        f.first_message AS "firstMessage",
        s.message_count AS "messageCount",
        s.started_at    AS "startedAt",
        s.last_at       AS "lastAt"
      FROM session_stats s
      LEFT JOIN first_msgs f ON s.conv_id = f.conv_id
      ORDER BY s.last_at DESC
      LIMIT 100
    `, [user.sub]);
    return { data: sessions, error: null, meta: null };
  }

  @Get('history')
  async history(
    @CurrentUser() user: JwtPayload,
    @Query('limit') limit = '20',
    @Query('conversationId') conversationId?: string,
    @Query('excludeConversation') excludeConversation?: string,
  ) {
    const qb = this.chatRepo.createQueryBuilder('msg')
      .where('msg.user_id = :userId', { userId: user.sub })
      .orderBy('msg.created_at', 'DESC')
      .take(Math.min(parseInt(limit, 10), 200));

    if (conversationId) {
      if (conversationId === '__legacy__') {
        qb.andWhere('msg.conversation_id IS NULL');
      } else {
        qb.andWhere('msg.conversation_id = :cid', { cid: conversationId });
      }
    }

    if (excludeConversation) {
      qb.andWhere('(msg.conversation_id != :excid OR msg.conversation_id IS NULL)', { excid: excludeConversation });
    }

    const messages = await qb.getMany();
    return { data: messages.reverse(), error: null, meta: { limit } };
  }
}
