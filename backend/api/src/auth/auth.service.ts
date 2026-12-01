import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createHmac,
  randomBytes,
  scrypt as scryptCb,
  timingSafeEqual,
} from 'node:crypto';
import {
  AuthRepository,
  EmailTakenError,
  SIGNUP_ROLES,
  UserRecord,
  UserRole,
} from './auth.repository';

const scrypt = (
  password: string,
  salt: Buffer,
  keylen: number,
): Promise<Buffer> =>
  new Promise((resolve, reject) =>
    scryptCb(password, salt, keylen, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface Session {
  user: PublicUser;
  token: string;
  /** Cookie lifetime in seconds; null = browser-session cookie. */
  maxAge: number | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KEY_LEN = 64;
const REMEMBER_S = 30 * 24 * 3600; // "Remember me": 30 days
const SESSION_S = 12 * 3600; // otherwise: token valid 12 h, cookie dies with the browser
const MAX_FAILS = 8; // failed logins per e-mail…
const FAIL_WINDOW_MS = 15 * 60 * 1000; // …within 15 minutes

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export const toPublic = (u: UserRecord): PublicUser => ({
  id: u.id,
  fullName: u.fullName,
  email: u.email,
  role: u.role,
  createdAt: u.createdAt,
});

@Injectable()
export class AuthService {
  private readonly logger = new Logger('AuthService');
  private readonly secret: string;
  private readonly fails = new Map<string, { count: number; since: number }>();

  constructor(private readonly repo: AuthRepository) {
    const fromEnv = process.env.AUTH_SECRET;
    if (fromEnv && fromEnv.length >= 32) {
      this.secret = fromEnv;
    } else if (process.env.NODE_ENV !== 'production') {
      // Development only: a fixed secret so sessions survive API restarts (watch mode).
      this.secret = 'milkscan-dev-only-secret-do-not-use-in-production';
      this.logger.warn(
        'AUTH_SECRET absent : secret de développement fixe (à définir en production).',
      );
    } else {
      this.secret = randomBytes(32).toString('hex');
      this.logger.warn(
        'AUTH_SECRET absent ou trop court (< 32 caractères) : secret aléatoire, les sessions seront perdues au redémarrage.',
      );
    }
  }

  /* ───── passwords ───── */

  async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    const key = await scrypt(password, salt, KEY_LEN);
    return `scrypt$${b64url(salt)}$${b64url(key)}`;
  }

  async verifyPassword(password: string, stored: string): Promise<boolean> {
    const [algo, salt, hash] = stored.split('$');
    if (algo !== 'scrypt' || !salt || !hash) return false;
    const expected = Buffer.from(hash, 'base64url');
    const key = await scrypt(
      password,
      Buffer.from(salt, 'base64url'),
      expected.length,
    );
    return key.length === expected.length && timingSafeEqual(key, expected);
  }

  /* ───── signed session tokens (HMAC-SHA256) ───── */

  sign(userId: string, ttlSeconds: number): string {
    const payload = b64url(
      JSON.stringify({
        sub: userId,
        exp: Math.floor(Date.now() / 1000) + ttlSeconds,
      }),
    );
    const sig = b64url(
      createHmac('sha256', this.secret).update(payload).digest(),
    );
    return `${payload}.${sig}`;
  }

  /** Returns the user id when the token is authentic and not expired. */
  verifyToken(token: string | undefined): string | null {
    if (!token) return null;
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = createHmac('sha256', this.secret).update(payload).digest();
    const given = Buffer.from(sig, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
      return null;
    try {
      const { sub, exp } = JSON.parse(
        Buffer.from(payload, 'base64url').toString(),
      ) as {
        sub?: string;
        exp?: number;
      };
      if (!sub || !exp || exp * 1000 < Date.now()) return null;
      return sub;
    } catch {
      return null;
    }
  }

  /* ───── use cases ───── */

  async register(body: unknown): Promise<Session> {
    const b = (body ?? {}) as Record<string, unknown>;
    const fullName = typeof b.fullName === 'string' ? b.fullName.trim() : '';
    const email =
      typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const password = typeof b.password === 'string' ? b.password : '';
    const role = SIGNUP_ROLES.find((r) => r === b.role);

    const problems: string[] = [];
    if (!role) problems.push('Choose a role: technician or quality control.');
    if (fullName.length < 2 || fullName.length > 100)
      problems.push('Full name must be between 2 and 100 characters.');
    if (!EMAIL_RE.test(email) || email.length > 254)
      problems.push('Enter a valid email address.');
    if (password.length < 8 || password.length > 128)
      problems.push('Password must be between 8 and 128 characters.');
    if (problems.length || !role) throw new BadRequestException(problems);

    try {
      const user = await this.repo.create({
        fullName,
        email,
        role,
        passwordHash: await this.hashPassword(password),
      });
      return {
        user: toPublic(user),
        token: this.sign(user.id, REMEMBER_S),
        maxAge: REMEMBER_S,
      };
    } catch (err) {
      if (err instanceof EmailTakenError)
        throw new ConflictException(
          'An account with this email already exists.',
        );
      throw err;
    }
  }

  async login(body: unknown): Promise<Session> {
    const b = (body ?? {}) as Record<string, unknown>;
    const email =
      typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const password = typeof b.password === 'string' ? b.password : '';
    const remember = b.remember !== false;
    if (!email || !password)
      throw new BadRequestException('Email and password are required.');

    this.assertNotLocked(email);
    const user = await this.repo.findByEmail(email);
    // Same message whether the e-mail exists or not (no account enumeration).
    const ok = user
      ? await this.verifyPassword(password, user.passwordHash)
      : false;
    if (!user || !ok) {
      this.recordFail(email);
      throw new UnauthorizedException('Invalid email or password.');
    }
    this.fails.delete(email);
    const ttl = remember ? REMEMBER_S : SESSION_S;
    return {
      user: toPublic(user),
      token: this.sign(user.id, ttl),
      maxAge: remember ? REMEMBER_S : null,
    };
  }

  /** Signed-in user, or null when there is no valid session. */
  async me(token: string | undefined): Promise<PublicUser | null> {
    const id = this.verifyToken(token);
    const user = id ? await this.repo.findById(id) : null;
    return user ? toPublic(user) : null;
  }

  /* ───── brute-force guard (per e-mail, in memory) ───── */

  private assertNotLocked(email: string) {
    const f = this.fails.get(email);
    if (!f) return;
    if (Date.now() - f.since > FAIL_WINDOW_MS) {
      this.fails.delete(email);
      return;
    }
    if (f.count >= MAX_FAILS)
      throw new HttpException(
        'Too many failed attempts. Try again in a few minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
  }

  private recordFail(email: string) {
    const f = this.fails.get(email);
    if (!f || Date.now() - f.since > FAIL_WINDOW_MS)
      this.fails.set(email, { count: 1, since: Date.now() });
    else f.count++;
  }
}
