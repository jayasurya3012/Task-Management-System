export enum Role {
  Owner = 'owner',
  Admin = 'admin',
  Viewer = 'viewer',
}

export const ROLE_HIERARCHY: Record<Role, number> = {
  [Role.Owner]: 3,
  [Role.Admin]: 2,
  [Role.Viewer]: 1,
};

export function hasRoleOrHigher(userRole: Role, required: Role): boolean {
  return ROLE_HIERARCHY[userRole] >= ROLE_HIERARCHY[required];
}
