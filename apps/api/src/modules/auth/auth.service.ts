import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { User } from '../../entities/user.entity';
import { Organization } from '../../entities/organization.entity';
import { Role } from '../../entities/role.enum';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from './interfaces/jwt-payload.interface';

const BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Organization)
    private readonly orgRepo: Repository<Organization>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async register(dto: RegisterDto): Promise<{ accessToken: string; refreshToken: string; user: Partial<User> }> {
    const existing = await this.userRepo.findOne({ where: { email: dto.email } });
    if (existing) throw new ConflictException('Email already registered');

    let role: Role = Role.Owner; // no invite code = Owner (sets up their own org later)
    let organizationId: string | null = null;

    if (dto.inviteCode) {
      // Resolve the invite code to an org + role
      const org = await this.orgRepo.findOne({
        where: [
          { adminInviteId: dto.inviteCode },
          { viewerInviteId: dto.inviteCode },
        ],
      });

      if (!org) throw new BadRequestException('Invalid invite code. Ask your owner for the correct code.');

      organizationId = org.id;
      role = dto.inviteCode === org.adminInviteId ? Role.Admin : Role.Viewer;
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const user = this.userRepo.create({ email: dto.email, passwordHash, name: dto.name ?? null, role, organizationId });
    await this.userRepo.save(user);

    return { ...this.issueTokens(user), user: this.sanitize(user) };
  }

  async login(dto: LoginDto): Promise<{ accessToken: string; refreshToken: string; user: Partial<User> }> {
    const user = await this.userRepo.findOne({ where: { email: dto.email } });
    if (!user) throw new UnauthorizedException('Invalid credentials');

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    return { ...this.issueTokens(user), user: this.sanitize(user) };
  }

  async refreshToken(token: string): Promise<{ accessToken: string; refreshToken: string }> {
    try {
      const payload = this.jwtService.verify<JwtPayload>(token, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
      const user = await this.userRepo.findOneOrFail({ where: { id: payload.sub } });
      return this.issueTokens(user);
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  private issueTokens(user: User): { accessToken: string; refreshToken: string } {
    const payload: JwtPayload = {
      sub: user.id, email: user.email, role: user.role, orgId: user.organizationId, name: user.name,
    };
    const accessToken  = this.jwtService.sign(payload, { secret: this.configService.getOrThrow<string>('JWT_SECRET'),         expiresIn: '15m' });
    const refreshToken = this.jwtService.sign(payload, { secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'), expiresIn: '7d'  });
    return { accessToken, refreshToken };
  }

  private sanitize(user: User): Partial<User> {
    const { passwordHash: _p, ...rest } = user;
    return rest;
  }
}
