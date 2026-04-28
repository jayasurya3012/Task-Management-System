import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiService } from './api.service';

export interface OrgMember {
  id: string;
  email: string;
  name: string | null;
  role: 'owner' | 'admin' | 'viewer';
}

@Injectable({ providedIn: 'root' })
export class UserService {
  private api = inject(ApiService);

  getOrgMembers(): Observable<OrgMember[]> {
    return this.api.get<OrgMember[]>('/users/org-members').pipe(map((r) => r.data));
  }
}
