import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Role } from '@prisma/client';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';

describe('AuthService', () => {
  let service: AuthService;
  let users: jest.Mocked<Pick<UsersService, 'findByEmail' | 'create'>>;

  beforeEach(async () => {
    users = {
      findByEmail: jest.fn(),
      create: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: JwtService, useValue: { sign: () => 'signed.jwt.token' } },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  describe('register', () => {
    it('creates a user and returns a token', async () => {
      users.findByEmail.mockResolvedValue(null);
      users.create.mockResolvedValue({
        id: 'u1',
        email: 'jane@example.com',
        name: 'Jane',
        role: Role.CUSTOMER,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.register({
        email: 'jane@example.com',
        name: 'Jane',
        password: 'Password123!',
      });

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(result.user.email).toBe('jane@example.com');
      expect(users.create).toHaveBeenCalledTimes(1);
    });

    it('rejects a duplicate email', async () => {
      users.findByEmail.mockResolvedValue({
        id: 'u1',
        email: 'jane@example.com',
      } as any);

      await expect(
        service.register({
          email: 'jane@example.com',
          name: 'Jane',
          password: 'Password123!',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('login', () => {
    it('rejects an unknown email', async () => {
      users.findByEmail.mockResolvedValue(null);

      await expect(
        service.login({
          email: 'nobody@example.com',
          password: 'Password123!',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects a wrong password', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 4);
      users.findByEmail.mockResolvedValue({
        id: 'u1',
        email: 'jane@example.com',
        name: 'Jane',
        role: Role.CUSTOMER,
        passwordHash,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await expect(
        service.login({
          email: 'jane@example.com',
          password: 'wrong-password',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('returns a token for valid credentials', async () => {
      const passwordHash = await bcrypt.hash('Password123!', 4);
      users.findByEmail.mockResolvedValue({
        id: 'u1',
        email: 'jane@example.com',
        name: 'Jane',
        role: Role.CUSTOMER,
        passwordHash,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.login({
        email: 'jane@example.com',
        password: 'Password123!',
      });

      expect(result.accessToken).toBe('signed.jwt.token');
      expect((result.user as any).passwordHash).toBeUndefined();
    });
  });
});
