import { Reflector } from '@nestjs/core';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { RolesGuard } from '../common/guards/roles.guard';
import { Role } from '../entities/role.enum';

function buildCtx(role: Role, requiredRoles: Role[]): ExecutionContext {
  const ctx = {
    switchToHttp: () => ({
      getRequest: () => ({ user: { sub: '1', email: 'test@test.com', role, orgId: 'org1', name: null } }),
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;

  return ctx;
}

describe('RolesGuard', () => {
  let reflector: Reflector;
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  it('allows when no roles required', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    const ctx = buildCtx(Role.Viewer, []);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('allows Owner to access Owner-only route', () => {
    const r = new Reflector();
    const g = new RolesGuard(r);
    jest.spyOn(r, 'getAllAndOverride').mockReturnValue([Role.Owner]);
    const ctx = buildCtx(Role.Owner, [Role.Owner]);
    expect(g.canActivate(ctx)).toBe(true);
  });

  it('allows Owner to access Admin-only route (role inheritance)', () => {
    const r = new Reflector();
    const g = new RolesGuard(r);
    jest.spyOn(r, 'getAllAndOverride').mockReturnValue([Role.Admin]);
    const ctx = buildCtx(Role.Owner, [Role.Admin]);
    expect(g.canActivate(ctx)).toBe(true);
  });

  it('allows Admin to access Viewer route', () => {
    const r = new Reflector();
    const g = new RolesGuard(r);
    jest.spyOn(r, 'getAllAndOverride').mockReturnValue([Role.Viewer]);
    const ctx = buildCtx(Role.Admin, [Role.Viewer]);
    expect(g.canActivate(ctx)).toBe(true);
  });

  it('blocks Viewer from Admin-only route', () => {
    const r = new Reflector();
    const g = new RolesGuard(r);
    jest.spyOn(r, 'getAllAndOverride').mockReturnValue([Role.Admin]);
    const ctx = buildCtx(Role.Viewer, [Role.Admin]);
    expect(() => g.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('blocks Admin from Owner-only route', () => {
    const r = new Reflector();
    const g = new RolesGuard(r);
    jest.spyOn(r, 'getAllAndOverride').mockReturnValue([Role.Owner]);
    const ctx = buildCtx(Role.Admin, [Role.Owner]);
    expect(() => g.canActivate(ctx)).toThrow(ForbiddenException);
  });
});
