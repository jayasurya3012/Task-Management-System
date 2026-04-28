import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiService } from './api.service';

export interface Organization {
  id: string;
  name: string;
  parentId: string | null;
  ownerId: string;
  adminInviteId: string | null;
  viewerInviteId: string | null;
  createdAt: string;
}

export interface CreateOrgResult {
  org: Organization;
  accessToken: string;
  adminInviteId: string;
  viewerInviteId: string;
}

@Injectable({ providedIn: 'root' })
export class OrganizationService {
  private api = inject(ApiService);

  create(name: string): Observable<CreateOrgResult> {
    return this.api.post<CreateOrgResult>('/organizations', { name }).pipe(map((r) => r.data));
  }

  getOne(id: string): Observable<Organization> {
    return this.api.get<Organization>(`/organizations/${id}`).pipe(map((r) => r.data));
  }
}
