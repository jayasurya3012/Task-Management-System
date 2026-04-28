import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindManyOptions, ILike, In, Repository } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Task, TaskStatus } from '../../entities/task.entity';
import { Role, hasRoleOrHigher } from '../../entities/role.enum';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { CreateTaskDto } from './dto/create-task.dto';
import { OllamaService } from '../ai/ollama.service';
import { EmbeddingService } from '../ai/embedding.service';
import { UpdateTaskDto } from './dto/update-task.dto';
import { AuditService } from '../audit/audit.service';

export interface TaskQuery {
  status?: TaskStatus;
  category?: string;
  search?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task)
    private readonly taskRepo: Repository<Task>,
    private readonly eventEmitter: EventEmitter2,
    private readonly ollamaService: OllamaService,
    private readonly embeddingService: EmbeddingService,
    private readonly auditService: AuditService,
  ) {}

  async create(dto: CreateTaskDto, user: JwtPayload): Promise<Task> {
    if (!user.orgId) {
      throw new ForbiddenException('User must belong to an organization to create tasks');
    }

    // Assign next sequential task number (starts at 100 → always 3+ digits)
    const maxRow = await this.taskRepo
      .createQueryBuilder('t')
      .select('MAX(t.taskNumber)', 'max')
      .getRawOne() as { max: number | null };
    const taskNumber = (maxRow?.max ?? 99) + 1;

    const task = this.taskRepo.create({
      ...dto,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
      orgId: user.orgId,
      createdBy: user.sub,
      tags: dto.tags ?? [],
      taskNumber,
      coAssigneeIds: dto.coAssigneeIds ?? null,
    });

    const saved = await this.taskRepo.save(task);
    this.eventEmitter.emit('task.created', saved);
    void this.auditService.log({
      userId: user.sub, action: 'task.created', resource: 'task', resourceId: saved.id, orgId: user.orgId,
      metadata: { title: saved.title, assigneeId: saved.assigneeId, coAssigneeIds: saved.coAssigneeIds },
    });
    return saved;
  }

  async findAll(user: JwtPayload, query: TaskQuery = {}): Promise<{ tasks: Task[]; total: number }> {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 50, 100);

    // Build where clause per role — enforced at DB layer
    let where: FindManyOptions<Task>['where'] = {};

    if (hasRoleOrHigher(user.role, Role.Owner)) {
      // Owner: own org + child orgs — use a subquery via raw where
      const childOrgs = await this.taskRepo.manager.query(
        `SELECT id FROM organizations WHERE parent_id = $1`,
        [user.orgId],
      ) as Array<{ id: string }>;
      const orgIds = [user.orgId, ...childOrgs.map((r) => r.id)].filter(Boolean) as string[];
      where = { orgId: In(orgIds) };
    } else if (hasRoleOrHigher(user.role, Role.Admin)) {
      where = { orgId: user.orgId ?? undefined };
    } else {
      // Viewer: primary assignee OR co-assignee — load org tasks and filter in memory
      // (jsonb array containment is safer than SQL LIKE with UUIDs)
      const orgTasks = await this.taskRepo.find({ where: { orgId: user.orgId ?? undefined } });
      const viewerTasks = orgTasks.filter(
        (t) => t.assigneeId === user.sub || (t.coAssigneeIds ?? []).includes(user.sub),
      );
      const vPage = query.page ?? 1;
      const vLimit = Math.min(query.limit ?? 50, 100);
      return { tasks: viewerTasks.slice((vPage - 1) * vLimit, vPage * vLimit), total: viewerTasks.length };
    }

    if (query.status) (where as Record<string, unknown>)['status'] = query.status;
    if (query.category) (where as Record<string, unknown>)['category'] = query.category;
    if (query.search) {
      // search is handled separately — use a raw query for ILIKE
      return this.searchTasks(where, query.search, page, limit);
    }

    const [tasks, total] = await this.taskRepo.findAndCount({
      where,
      order: { order: 'ASC', createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { tasks, total };
  }

  private async searchTasks(
    where: FindManyOptions<Task>['where'],
    search: string,
    page: number,
    limit: number,
  ): Promise<{ tasks: Task[]; total: number }> {
    const [tasks, total] = await this.taskRepo.findAndCount({
      where: [
        { ...where as object, title: ILike(`%${search}%`) },
        { ...where as object, description: ILike(`%${search}%`) },
      ],
      order: { order: 'ASC', createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { tasks, total };
  }

  /** Find a task by its short numeric tag (e.g. #101) */
  async findByNumber(taskNumber: number, user: JwtPayload): Promise<Task | null> {
    const task = await this.taskRepo.findOne({ where: { taskNumber } });
    if (!task) return null;
    try { this.assertCanRead(task, user); } catch { return null; }
    return task;
  }

  async findOne(id: string, user: JwtPayload): Promise<Task> {
    const task = await this.taskRepo.findOne({ where: { id } });
    if (!task) throw new NotFoundException(`Task ${id} not found`);
    this.assertCanRead(task, user);
    return task;
  }

  async update(id: string, dto: UpdateTaskDto, user: JwtPayload): Promise<Task> {
    const task = await this.taskRepo.findOneOrFail({ where: { id } });
    this.assertCanUpdate(task, user);
    const prevAssigneeId = task.assigneeId;
    const prevCoAssignees = task.coAssigneeIds ? [...task.coAssigneeIds] : [];
    Object.assign(task, { ...dto, dueDate: dto.dueDate ? new Date(dto.dueDate) : task.dueDate });
    const saved = await this.taskRepo.save(task);
    this.eventEmitter.emit('task.updated', saved);
    const assignmentChanged = saved.assigneeId !== prevAssigneeId ||
      JSON.stringify(saved.coAssigneeIds ?? []) !== JSON.stringify(prevCoAssignees);
    void this.auditService.log({
      userId: user.sub,
      action: assignmentChanged ? 'task.assigned' : 'task.updated',
      resource: 'task', resourceId: saved.id, orgId: user.orgId,
      metadata: { title: saved.title, changes: dto, assignmentChanged },
    });
    return saved;
  }

  async remove(id: string, user: JwtPayload): Promise<void> {
    const task = await this.taskRepo.findOneOrFail({ where: { id } });
    this.assertCanDelete(task, user);
    const { title, taskNumber, orgId } = task;
    await this.taskRepo.remove(task);
    this.eventEmitter.emit('task.deleted', { id });
    void this.auditService.log({
      userId: user.sub, action: 'task.deleted', resource: 'task', resourceId: id,
      orgId: orgId ?? user.orgId, metadata: { title, taskNumber },
    });
  }

  /** Module B: Check for semantically similar tasks before creation.
   *  Uses vector similarity (cosine >= 0.82) AND keyword overlap as fallback.
   *  Returns candidates above threshold sorted by highest similarity first.
   */
  async checkSimilar(
    title: string,
    description: string,
    user: JwtPayload,
  ): Promise<Array<{ taskId: string; taskNumber: number | null; title: string; similarity: number }>> {
    const candidates = new Map<string, { taskId: string; taskNumber: number | null; title: string; similarity: number }>();

    // 1. Vector similarity (works when Ollama is running and tasks are indexed)
    try {
      const text = `[Title]: ${title}\n[Description]: ${description ?? 'N/A'}`;
      const vector = await this.ollamaService.generateEmbedding(text);
      const isZeroVector = vector.every((v) => v === 0);

      if (!isZeroVector) {
        const similar = await this.embeddingService.findSimilar(vector, user.orgId ?? '', user.role, user.sub, 5);
        similar
          .filter((r) => r.similarity >= 0.82)
          .forEach((r) => candidates.set(r.task.id, {
            taskId: r.task.id,
            taskNumber: r.task.taskNumber,
            title: r.task.title,
            similarity: Math.round(r.similarity * 1000) / 1000,
          }));
      }
    } catch { /* Ollama unavailable — fall through to keyword check */ }

    // 2. Keyword overlap fallback (always runs — catches obvious exact/near-exact titles)
    const existingTasks = await this.findAll(user);
    const newTokens = this.tokenize(title);
    for (const task of existingTasks.tasks) {
      if (candidates.has(task.id)) continue; // already found by vector
      const existingTokens = this.tokenize(task.title);
      const overlap = this.jaccardSimilarity(newTokens, existingTokens);
      if (overlap >= 0.55) {
        candidates.set(task.id, {
          taskId: task.id,
          taskNumber: task.taskNumber,
          title: task.title,
          similarity: Math.round(overlap * 1000) / 1000,
        });
      }
    }

    // Enrich with taskNumber by fetching from DB
    const enriched = await Promise.all(
      [...candidates.values()].map(async (c) => {
        const t = await this.taskRepo.findOne({ where: { id: c.taskId }, select: ['id', 'taskNumber', 'title'] });
        return { ...c, taskNumber: t?.taskNumber ?? null };
      }),
    );
    return enriched.sort((a, b) => b.similarity - a.similarity).slice(0, 5);
  }

  private tokenize(text: string): Set<string> {
    return new Set(
      text.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter((w) => w.length > 2),
    );
  }

  private jaccardSimilarity(a: Set<string>, b: Set<string>): number {
    const intersection = new Set([...a].filter((x) => b.has(x)));
    const union = new Set([...a, ...b]);
    return union.size === 0 ? 0 : intersection.size / union.size;
  }

  /** Module C: Standup data — tasks created/updated in the last 24h, RBAC scoped */
  async getStandupData(user: JwtPayload): Promise<{
    createdToday: Task[];
    updatedToday: Task[];
    overdue: Task[];
    byStatus: Record<string, Task[]>;
    totalActive: number;
  }> {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);

    // Get all accessible tasks (respecting RBAC)
    const { tasks: all } = await this.findAll(user);

    const createdToday = all.filter((t) => t.createdAt >= todayStart);
    const updatedToday = all.filter((t) => t.updatedAt >= since24h && t.createdAt < todayStart);
    const overdue = all.filter(
      (t) => t.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'done',
    );

    const byStatus: Record<string, Task[]> = {
      done: all.filter((t) => t.status === 'done'),
      in_progress: all.filter((t) => t.status === 'in_progress'),
      in_review: all.filter((t) => t.status === 'in_review'),
      blocked: all.filter((t) => t.status === 'blocked'),
      todo: all.filter((t) => t.status === 'todo'),
    };

    return {
      createdToday,
      updatedToday,
      overdue,
      byStatus,
      totalActive: all.filter((t) => t.status !== 'done').length,
    };
  }

  /** Re-embed all tasks in the org (call after seeding or when Ollama was offline) */
  async reindexAll(user: JwtPayload): Promise<number> {
    return this.embeddingService.reindexAll(user.orgId ?? '', user.role);
  }

  private isAssigned(task: Task, userId: string): boolean {
    return task.assigneeId === userId || (task.coAssigneeIds ?? []).includes(userId);
  }

  private assertCanRead(task: Task, user: JwtPayload): void {
    if (hasRoleOrHigher(user.role, Role.Admin)) return;
    if (this.isAssigned(task, user.sub) || task.createdBy === user.sub) return;
    throw new ForbiddenException('You do not have access to this task');
  }

  /** Only Admin/Owner can edit task fields */
  private assertCanUpdate(task: Task, user: JwtPayload): void {
    if (hasRoleOrHigher(user.role, Role.Owner)) return;
    if (hasRoleOrHigher(user.role, Role.Admin) && task.orgId === user.orgId) return;
    throw new ForbiddenException('Only Admins and Owners can edit tasks');
  }

  /** Admin/Owner can delete any task in their org; Viewer can delete only their own DONE tasks */
  private assertCanDelete(task: Task, user: JwtPayload): void {
    if (hasRoleOrHigher(user.role, Role.Owner)) return;
    if (hasRoleOrHigher(user.role, Role.Admin) && task.orgId === user.orgId) return;
    if (this.isAssigned(task, user.sub) && task.status === TaskStatus.Done) return;
    throw new ForbiddenException(
      task.assigneeId === user.sub
        ? 'You can only delete tasks assigned to you that are marked Done'
        : 'You do not have permission to delete this task',
    );
  }
}
