import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../modules/auth/auth.service';

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('$2b$12$hashedpassword'),
  compare: jest.fn(),
}));
import * as bcrypt from 'bcrypt';
import { User } from '../entities/user.entity';
import { Role } from '../entities/role.enum';

const mockUser: Partial<User> = {
  id: 'uuid-1',
  email: 'test@example.com',
  passwordHash: '$2b$12$hashedpassword',
  role: Role.Viewer,
  organizationId: 'org-1',
  name: 'Test User',
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('AuthService', () => {
  let service: AuthService;
  const repoMock = {
    findOne: jest.fn(),
    findOneOrFail: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const jwtMock = {
    sign: jest.fn().mockReturnValue('mock-token'),
    verify: jest.fn(),
  };
  const configMock = {
    getOrThrow: jest.fn().mockReturnValue('test-secret'),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: repoMock },
        { provide: JwtService, useValue: jwtMock },
        { provide: ConfigService, useValue: configMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jest.clearAllMocks();
  });

  describe('register', () => {
    it('throws ConflictException when email already exists', async () => {
      repoMock.findOne.mockResolvedValue(mockUser);
      await expect(
        service.register({ email: 'test@example.com', password: 'password123' }),
      ).rejects.toThrow(ConflictException);
    });

    it('creates user with hashed password', async () => {
      repoMock.findOne.mockResolvedValue(null);
      repoMock.create.mockReturnValue({ ...mockUser });
      repoMock.save.mockResolvedValue({ ...mockUser });

      const result = await service.register({ email: 'new@example.com', password: 'password123' });

      expect(repoMock.create).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'new@example.com' }),
      );
      expect(result.accessToken).toBe('mock-token');
    });
  });

  describe('login', () => {
    it('throws UnauthorizedException for unknown email', async () => {
      repoMock.findOne.mockResolvedValue(null);
      await expect(
        service.login({ email: 'unknown@example.com', password: 'pass' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException for wrong password', async () => {
      repoMock.findOne.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);
      await expect(
        service.login({ email: 'test@example.com', password: 'wrongpass' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('returns tokens on valid credentials', async () => {
      repoMock.findOne.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      const result = await service.login({ email: 'test@example.com', password: 'correctpass' });
      expect(result.accessToken).toBe('mock-token');
      expect(result.user).not.toHaveProperty('passwordHash');
    });
  });
});
