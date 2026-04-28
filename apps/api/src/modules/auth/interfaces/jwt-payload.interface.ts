import { Role } from '../../../entities/role.enum';

export interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
  orgId: string | null;
  name: string | null;
}
