import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../../entities/audit-log.entity';
import { JwtPayload } from '../../modules/auth/interfaces/jwt-payload.interface';
import { Request } from 'express';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user as JwtPayload | undefined;

    const action = `${request.method}:${request.route?.path ?? request.url}`;
    const resource = this.extractResource(request.url);
    const resourceId = request.params?.['id'] ?? null;

    return next.handle().pipe(
      tap({
        next: () => {
          if (user) {
            this.writeLog(user, action, resource, resourceId, request).catch(
              (err) => this.logger.warn('Audit log write failed', err),
            );
          }
        },
        error: (err) => {
          this.logger.warn(`Request failed: ${action}`, err?.message);
        },
      }),
    );
  }

  private extractResource(url: string): string {
    const segments = url.split('/').filter(Boolean);
    return segments[0] ?? 'unknown';
  }

  private async writeLog(
    user: JwtPayload,
    action: string,
    resource: string,
    resourceId: string | null,
    request: Request,
  ): Promise<void> {
    const log = this.auditRepo.create({
      userId: user.sub,
      action,
      resource,
      resourceId,
      orgId: user.orgId,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
      metadata: { method: request.method, url: request.url },
    });
    await this.auditRepo.save(log);
  }
}
