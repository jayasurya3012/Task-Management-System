import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { IsString, IsOptional, IsUUID, MaxLength } from 'class-validator';
import { Organization } from '../../entities/organization.entity';
import { User } from '../../entities/user.entity';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role } from '../../entities/role.enum';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

class CreateOrgDto {
  @IsString()
  @MaxLength(255)
  name!: string;

  @IsUUID()
  @IsOptional()
  parentId?: string;
}

@Controller('organizations')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OrganizationsController {
  constructor(
    @InjectRepository(Organization)
    private readonly orgRepo: Repository<Organization>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly jwtService: JwtService,
  ) {}

  @Post()
  @Roles(Role.Owner)
  async create(@Body() dto: CreateOrgDto, @CurrentUser() user: JwtPayload) {
    const org = this.orgRepo.create({
      name: dto.name,
      parentId: dto.parentId ?? null,
      ownerId: user.sub,
    });
    const saved = await this.orgRepo.save(org);

    // Auto-assign the creating owner to their new org
    await this.userRepo.update(user.sub, { organizationId: saved.id });

    // Issue a fresh access token — destructure only the claim fields, not iat/exp
    const newPayload: JwtPayload = {
      sub:   user.sub,
      email: user.email,
      role:  user.role,
      name:  user.name,
      orgId: saved.id,
    };
    const accessToken = this.jwtService.sign(newPayload, { expiresIn: '15m' });

    return {
      data: {
        org: saved,
        accessToken,
        adminInviteId:  saved.adminInviteId,
        viewerInviteId: saved.viewerInviteId,
      },
      error: null,
      meta: null,
    };
  }

  @Get()
  async findAll() {
    const orgs = await this.orgRepo.find({ relations: ['children'] });
    return { data: orgs, error: null, meta: null };
  }

  @Get(':id')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const org = await this.orgRepo.findOne({
      where: { id },
      relations: ['children', 'parent'],
    });
    return { data: org, error: null, meta: null };
  }
}
