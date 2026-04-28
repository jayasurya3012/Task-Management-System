import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../../entities/audit-log.entity';

export interface AuditLogParams {
  userId: string | null;
  action: string;
  resource: string;
  resourceId?: string | null;
  orgId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
  ) {}

  async log(params: AuditLogParams): Promise<void> {
    try {
      const entry = this.auditRepo.create({
        userId: params.userId,
        action: params.action,
        resource: params.resource,
        resourceId: params.resourceId ?? null,
        orgId: params.orgId ?? null,
        metadata: params.metadata ?? null,
        ipAddress: params.ipAddress ?? null,
      });
      await this.auditRepo.save(entry);
    } catch {
      // Audit failures must never break the main flow
    }
  }
}
