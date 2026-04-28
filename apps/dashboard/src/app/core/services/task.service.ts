import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiService } from './api.service';

export interface Task {
  id: string;
  taskNumber: number | null;
  title: string;
  description: string | null;
  status: 'todo' | 'in_progress' | 'in_review' | 'done' | 'blocked';
  category: 'work' | 'personal' | 'health' | 'finance' | 'other';
  priority: 'critical' | 'high' | 'medium' | 'low';
  assigneeId: string | null;
  coAssigneeIds: string[] | null;
  orgId: string;
  createdBy: string;
  tags: string[];
  order: number;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  assignee?: { id: string; email: string; name: string | null };
}

export interface CreateTaskPayload {
  title: string;
  description?: string;
  status?: Task['status'];
  category?: Task['category'];
  priority?: Task['priority'];
  assigneeId?: string;
  coAssigneeIds?: string[];
  tags?: string[];
  dueDate?: string;
  assigneeNames?: string[]; // Names from chat — resolved to IDs in the form
}

export interface TasksResponse {
  tasks: Task[];
  total: number;
}

@Injectable({ providedIn: 'root' })
export class TaskService {
  private api = inject(ApiService);

  getTasks(params?: Record<string, string | number>): Observable<{ tasks: Task[]; total: number }> {
    return this.api.get<Task[]>('/tasks', params).pipe(
      map((res) => ({ tasks: res.data, total: res.meta?.total ?? 0 })),
    );
  }

  getTask(id: string): Observable<Task> {
    return this.api.get<Task>(`/tasks/${id}`).pipe(map((r) => r.data));
  }

  createTask(payload: CreateTaskPayload): Observable<Task> {
    return this.api.post<Task>('/tasks', payload).pipe(map((r) => r.data));
  }

  updateTask(id: string, payload: Partial<CreateTaskPayload> & { order?: number }): Observable<Task> {
    return this.api.put<Task>(`/tasks/${id}`, payload).pipe(map((r) => r.data));
  }

  deleteTask(id: string): Observable<void> {
    return this.api.delete<void>(`/tasks/${id}`).pipe(map(() => undefined));
  }
}
