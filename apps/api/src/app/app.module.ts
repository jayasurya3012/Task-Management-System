import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';

import { AuthModule } from '../modules/auth/auth.module';
import { TasksModule } from '../modules/tasks/tasks.module';
import { AuditModule } from '../modules/audit/audit.module';
import { OrganizationsModule } from '../modules/organizations/organizations.module';
import { UsersModule } from '../modules/users/users.module';
import { ChatModule } from '../modules/chat/chat.module';
import { AiModule } from '../modules/ai/ai.module';

import { User } from '../entities/user.entity';
import { Organization } from '../entities/organization.entity';
import { Permission } from '../entities/permission.entity';
import { Task } from '../entities/task.entity';
import { AuditLog } from '../entities/audit-log.entity';
import { ChatMessage } from '../entities/chat-message.entity';

import { GlobalExceptionFilter } from '../common/filters/http-exception.filter';
import { AuditInterceptor } from '../common/interceptors/audit.interceptor';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),

    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.getOrThrow<string>('DATABASE_URL'),
        entities: [User, Organization, Permission, Task, AuditLog, ChatMessage],
        synchronize: config.get<string>('NODE_ENV') !== 'production',
        logging: config.get<string>('NODE_ENV') === 'development',
      }),
      inject: [ConfigService],
    }),

    TypeOrmModule.forFeature([AuditLog]),

    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: 60000,
            limit: parseInt(config.get<string>('MAX_CHAT_REQUESTS_PER_MINUTE', '20'), 10),
          },
        ],
      }),
      inject: [ConfigService],
    }),

    EventEmitterModule.forRoot({ wildcard: false, delimiter: '.' }),

    AuthModule,
    TasksModule,
    AuditModule,
    OrganizationsModule,
    UsersModule,
    ChatModule,
    AiModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
