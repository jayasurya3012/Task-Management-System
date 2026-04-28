import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Task } from '../../entities/task.entity';
import { User } from '../../entities/user.entity';
import { Organization } from '../../entities/organization.entity';
import { OllamaService } from './ollama.service';

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);

  constructor(
    @InjectRepository(Task)
    private readonly taskRepo: Repository<Task>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Organization)
    private readonly orgRepo: Repository<Organization>,
    private readonly ollamaService: OllamaService,
  ) {}

  /** Build rich composite text matching the spec's data pipeline format */
  async buildTaskText(task: Task): Promise<string> {
    const today = new Date().toISOString().split('T')[0];

    // Resolve assignee name
    let assigneeLine = 'Unassigned';
    if (task.assigneeId) {
      const assignee = await this.userRepo.findOne({ where: { id: task.assigneeId }, select: ['name', 'email', 'role'] });
      if (assignee) assigneeLine = `${assignee.name ?? assignee.email} (${assignee.role})`;
    }

    // Resolve org name
    let orgName = 'Unknown Org';
    if (task.orgId) {
      const org = await this.orgRepo.findOne({ where: { id: task.orgId }, select: ['name'] });
      if (org) orgName = org.name;
    }

    // Due date + overdue flag
    let dueLine = 'Not set';
    if (task.dueDate) {
      const dueStr = new Date(task.dueDate).toISOString().split('T')[0];
      const isOverdue = new Date(task.dueDate) < new Date() && task.status !== 'done';
      dueLine = `${dueStr}${isOverdue ? ' (OVERDUE)' : ''}`;
    }

    return [
      `[Task #${task.taskNumber ?? 'N/A'}]: ${task.title}`,
      `[Title]: ${task.title}`,
      `[Description]: ${task.description ?? 'N/A'}`,
      `[Category]: ${task.category}`,
      `[Status]: ${task.status}`,
      `[Priority]: ${task.priority}`,
      `[Due Date]: ${dueLine}`,
      `[Created]: ${task.createdAt?.toISOString().split('T')[0] ?? 'unknown'}`,
      `[Assignee]: ${assigneeLine}, Org: ${orgName}`,
      `[Co-Assignees]: ${(task.coAssigneeIds ?? []).length} additional`,
      `[Tags]: ${(task.tags ?? []).join(', ') || 'none'}`,
      `[Today]: ${today}`,
    ].join('\n');
  }

  async embedTask(taskId: string): Promise<void> {
    try {
      const task = await this.taskRepo.findOne({ where: { id: taskId } });
      if (!task) return;
      const text = await this.buildTaskText(task);
      const vector = await this.ollamaService.generateEmbedding(text);
      await this.taskRepo.update(taskId, { embedding: JSON.stringify(vector) });
      this.logger.debug(`Embedded task ${taskId}`);
    } catch (err) {
      this.logger.warn(`Failed to embed task ${taskId}`, err);
    }
  }

  @OnEvent('task.created')
  async onTaskCreated(task: Task): Promise<void> {
    await this.embedTask(task.id);
  }

  @OnEvent('task.updated')
  async onTaskUpdated(task: Task): Promise<void> {
    await this.embedTask(task.id);
  }

  /** Re-embed all tasks visible to this user (admin/owner scope) */
  async reindexAll(orgId: string, userRole: string): Promise<number> {
    let tasks: Task[];
    if (userRole === 'owner') {
      const childOrgs = await this.orgRepo.manager.query(
        `SELECT id FROM organizations WHERE parent_id = $1`,
        [orgId],
      ) as Array<{ id: string }>;
      const orgIds = [orgId, ...childOrgs.map((r) => r.id)];
      tasks = await this.taskRepo.createQueryBuilder('task')
        .where('task.org_id IN (:...orgIds)', { orgIds })
        .getMany();
    } else {
      tasks = await this.taskRepo.find({ where: { orgId } });
    }

    let count = 0;
    for (const task of tasks) {
      await this.embedTask(task.id);
      count++;
    }
    return count;
  }

  /**
   * Spec §2 Retrieval Strategy — RBAC metadata filter applied BEFORE semantic matching.
   * Optional temporal pre-filter (updatedAfter, createdAfter) also runs in SQL
   * before cosine similarity so only authorized, in-scope docs reach the LLM.
   * Falls back to all RBAC-scoped tasks if the time window yields < minResults.
   */
  async findSimilar(
    queryVector: number[],
    orgId: string,
    userRole: string,
    userId: string,
    topK = 8,
    options?: { updatedAfter?: Date; createdAfter?: Date; minResults?: number },
  ): Promise<Array<{ task: Task; similarity: number }>> {
    const fetchTasks = async (withDateFilter: boolean) => {
      const qb = this.taskRepo
        .createQueryBuilder('task')
        .addSelect('task.embedding')
        .where('task.embedding IS NOT NULL');

      // RBAC metadata filter — always applied first (spec requirement)
      if (userRole === 'owner') {
        qb.andWhere(
          `(task.org_id = :orgId OR task.org_id IN (SELECT id FROM organizations WHERE parent_id = :orgId))`,
          { orgId },
        );
      } else if (userRole === 'admin') {
        qb.andWhere('task.org_id = :orgId', { orgId });
      } else {
        qb.andWhere('task.assignee_id = :userId', { userId });
      }

      // Temporal pre-filter (applied in SQL before cosine similarity)
      if (withDateFilter) {
        if (options?.updatedAfter) {
          qb.andWhere('task.updated_at >= :updatedAfter', { updatedAfter: options.updatedAfter });
        }
        if (options?.createdAfter) {
          qb.andWhere('task.created_at >= :createdAfter', { createdAfter: options.createdAfter });
        }
      }

      return qb.getMany();
    };

    let tasks = await fetchTasks(true);

    // Fallback: if date filter yields too few results, include all RBAC-scoped tasks
    const min = options?.minResults ?? 3;
    if (tasks.length < min && (options?.updatedAfter || options?.createdAfter)) {
      this.logger.debug(`Temporal filter returned ${tasks.length} tasks — falling back to all RBAC-scoped tasks`);
      tasks = await fetchTasks(false);
    }

    return tasks
      .map((task) => {
        const taskVec = this.parseVector(task.embedding);
        const similarity = taskVec.length ? this.cosineSimilarity(queryVector, taskVec) : 0;
        return { task, similarity };
      })
      .filter((r) => r.similarity > 0)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);
  }

  private parseVector(raw: string | null): number[] {
    if (!raw) return [];
    try { return JSON.parse(raw) as number[]; } catch { return []; }
  }

  cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length || a.length === 0) return 0;
    const dot = a.reduce((sum, ai, i) => sum + ai * (b[i] ?? 0), 0);
    const magA = Math.sqrt(a.reduce((s, v) => s + v * v, 0));
    const magB = Math.sqrt(b.reduce((s, v) => s + v * v, 0));
    return magA && magB ? dot / (magA * magB) : 0;
  }
}
