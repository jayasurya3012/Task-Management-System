import { Controller, Get, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../entities/user.entity';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  /** Returns all members of the caller's organization (for assignee picker) */
  @Get('org-members')
  async orgMembers(@CurrentUser() user: JwtPayload) {
    if (!user.orgId) return { data: [], error: null, meta: null };

    const members = await this.userRepo.find({
      where: { organizationId: user.orgId },
      select: ['id', 'email', 'name', 'role'],
      order: { name: 'ASC' },
    });

    return { data: members, error: null, meta: null };
  }
}
