import {
  BadRequestException,
  ConflictException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthRepository } from './auth.repository';
import { AuthService } from './auth.service';

describe('AuthService (stockage mémoire)', () => {
  let service: AuthService;

  beforeEach(() => {
    process.env.AUTH_SECRET = 'x'.repeat(40);
    // Repository without onModuleInit → in-memory storage
    service = new AuthService(new AuthRepository());
  });

  const alice = {
    fullName: 'Alice Martin',
    email: 'Alice@Example.com',
    password: 'correct-horse-1',
    role: 'controle_qualite',
  };

  it('hashes passwords with scrypt and verifies them', async () => {
    const h = await service.hashPassword('secret-pass');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(h).not.toContain('secret-pass');
    expect(await service.verifyPassword('secret-pass', h)).toBe(true);
    expect(await service.verifyPassword('wrong-pass', h)).toBe(false);
  });

  it('registers, then logs in with a case-insensitive e-mail', async () => {
    const reg = await service.register(alice);
    expect(reg.user.email).toBe('alice@example.com');
    expect(reg.user.role).toBe('controle_qualite');
    expect(reg.user).not.toHaveProperty('passwordHash');
    const log = await service.login({
      email: 'ALICE@example.com',
      password: alice.password,
      remember: false,
    });
    expect(log.user.id).toBe(reg.user.id);
    expect(log.maxAge).toBeNull();
    expect((await service.me(log.token))?.email).toBe('alice@example.com');
  });

  it('only accepts the technician and quality-control roles at sign-up', async () => {
    for (const role of [undefined, 'admin', 'chef'])
      await expect(
        service.register({ ...alice, email: `x-${role}@example.com`, role }),
      ).rejects.toBeInstanceOf(BadRequestException);
    const tech = await service.register({
      ...alice,
      email: 'tech@example.com',
      role: 'technicien',
    });
    expect(tech.user.role).toBe('technicien');
  });

  it('rejects invalid registrations and duplicate e-mails', async () => {
    await expect(
      service.register({ fullName: 'A', email: 'nope', password: '123' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await service.register(alice);
    await expect(service.register(alice)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('gives the same 401 for an unknown e-mail and a wrong password', async () => {
    await service.register(alice);
    await expect(
      service.login({ email: alice.email, password: 'bad-password' }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password.'));
    await expect(
      service.login({ email: 'ghost@example.com', password: 'whatever' }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password.'));
  });

  it('rejects tampered or expired tokens', async () => {
    const { user, token } = await service.register(alice);
    expect(service.verifyToken(token)).toBe(user.id);
    expect(service.verifyToken(token.slice(0, -2) + 'xx')).toBeNull();
    expect(service.verifyToken(service.sign(user.id, -10))).toBeNull();
    expect(await service.me(undefined)).toBeNull();
  });

  it('locks an e-mail after repeated failures', async () => {
    await service.register(alice);
    for (let i = 0; i < 8; i++)
      await service
        .login({ email: alice.email, password: 'bad-password' })
        .catch(() => undefined);
    const err = await service
      .login({ email: alice.email, password: alice.password })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(429);
  });
});
