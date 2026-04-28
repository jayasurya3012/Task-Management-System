import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TasksService } from '../modules/tasks/tasks.service';
import { Task, TaskStatus, TaskCategory, TaskPriority } from '../entities/task.entity';
import { Role } from '../entities/role.enum';
import { JwtPayload } from '../modules/auth/interfaces/jwt-payload.interface';

const ownerUser: JwtPayload = { sub: 'user-1', email: 'owner@test.com', role: Role.Owner, orgId: 'org-1', name: 'Owner' };
const adminUser: JwtPayload = { sub: 'user-2', email: 'admin@test.com', role: Role.Admin, orgId: 'org-1', name: 'Admin' };
const viewerUser: JwtPayload = { sub: 'user-3', email: 'viewer@test.com', role: Role.Viewer, orgId: 'org-1', name: 'Viewer' };

const mockTask: Partial<Task> = {
  id: 'task-1',
  title: 'Test Task',
  description: 'A test task',
  status: TaskStatus.Todo,
  category: TaskCategory.Work,
  priority: TaskPriority.Medium,
  orgId: 'org-1',
  createdBy: 'user-1',
  assigneeId: 'user-3',
  tags: [],
  order: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('TasksService', () => {
  let service: TasksService;
  const qbMock = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue([[mockTask], 1]),
  };
  const repoMock = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    findOneOrFail: jest.fn(),
    remove: jest.fn(),
    createQueryBuilder: jest.fn().mockReturnValue(qbMock),
    update: jest.fn(),
  };
  const emitterMock = { emit: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: getRepositoryToken(Task), useValue: repoMock },
        { provide: EventEmitter2, useValue: emitterMock },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
    jest.clearAllMocks();
    repoMock.createQueryBuilder.mockReturnValue(qbMock);
    qbMock.getManyAndCount.mockResolvedValue([[mockTask], 1]);
  });

  describe('create', () => {
    it('throws ForbiddenException when user has no org', async () => {
      const noOrgUser: JwtPayload = { ...ownerUser, orgId: null };
      await expect(
        service.create({ title: 'Test' }, noOrgUser),
      ).rejects.toThrow(ForbiddenException);
    });

    it('creates task and emits event', async () => {
      repoMock.create.mockReturnValue(mockTask);
      repoMock.save.mockResolvedValue(mockTask);
      await service.create({ title: 'Test task' }, ownerUser);
      expect(emitterMock.emit).toHaveBeenCalledWith('task.created', mockTask);
    });
  });

  describe('findAll - RBAC scoping', () => {
    it('Owner query includes child org subquery', async () => {
      await service.findAll(ownerUser);
      expect(qbMock.where).toHaveBeenCalledWith(
        expect.stringContaining('parent_id'),
        expect.objectContaining({ orgId: 'org-1' }),
      );
    });

    it('Admin query scopes to own org only', async () => {
      await service.findAll(adminUser);
      expect(qbMock.where).toHaveBeenCalledWith(
        'task.org_id = :orgId',
        { orgId: 'org-1' },
      );
    });

    it('Viewer query scopes to assigned tasks only', async () => {
      await service.findAll(viewerUser);
      expect(qbMock.where).toHaveBeenCalledWith(
        'task.assignee_id = :userId',
        { userId: 'user-3' },
      );
    });
  });

  describe('access control', () => {
    it('Viewer cannot read task they are not assigned to', async () => {
      const unassignedTask = { ...mockTask, assigneeId: 'other-user', createdBy: 'other-user' } as Task;
      repoMock.findOne.mockResolvedValue(unassignedTask);
      await expect(service.findOne('task-1', viewerUser)).rejects.toThrow(ForbiddenException);
    });

    it('Viewer can read task assigned to them', async () => {
      const assignedTask = { ...mockTask, assigneeId: viewerUser.sub } as Task;
      repoMock.findOne.mockResolvedValue(assignedTask);
      const result = await service.findOne('task-1', viewerUser);
      expect(result.id).toBe('task-1');
    });

    it('Admin can write to tasks in their org', async () => {
      repoMock.findOneOrFail.mockResolvedValue({ ...mockTask } as Task);
      repoMock.save.mockResolvedValue({ ...mockTask, title: 'Updated' } as Task);
      const result = await service.update('task-1', { title: 'Updated' }, adminUser);
      expect(result.title).toBe('Updated');
    });

    it('Viewer cannot delete task they did not create', async () => {
      const othersTask = { ...mockTask, createdBy: 'other', assigneeId: 'other' } as Task;
      repoMock.findOneOrFail.mockResolvedValue(othersTask);
      await expect(service.remove('task-1', viewerUser)).rejects.toThrow(ForbiddenException);
    });
  });
});
