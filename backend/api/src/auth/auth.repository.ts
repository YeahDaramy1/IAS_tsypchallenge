import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { DEFAULT_DATABASE_URL } from '../twin/twin.repository';

/** Same ids as the web app's navigation roles. Sign-up offers the first two only. */
export const SIGNUP_ROLES = ['technicien', 'controle_qualite'] as const;
export type UserRole = (typeof SIGNUP_ROLES)[number] | 'admin';

export interface UserRecord {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  passwordHash: string;
  createdAt: string;
}

const SCHEMA = `
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (
  id            uuid PRIMARY KEY,
  full_name     text NOT NULL,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'technicien';
DO $$ BEGIN
  ALTER TABLE auth.users ADD CONSTRAINT users_role_check
    CHECK (role IN ('technicien', 'controle_qualite', 'admin'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
`;

/** Thrown by `create` when the e-mail is already taken. */
export class EmailTakenError extends Error {}

type Row = {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  password_hash: string;
  created_at: Date;
};

const toRecord = (r: Row): UserRecord => ({
  id: r.id,
  fullName: r.full_name,
  email: r.email,
  role: r.role,
  passwordHash: r.password_hash,
  createdAt: r.created_at.toISOString(),
});

/**
 * Users are kept in PostgreSQL (schema `auth`, created on start-up). When the
 * database is disabled (DATABASE_URL="") or unreachable at start-up, accounts
 * live in memory instead and are lost when the API restarts.
 */
@Injectable()
export class AuthRepository implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('AuthRepository');
  private pool: Pool | null = null;
  private readonly memory = new Map<string, UserRecord>(); // key: e-mail

  get storage(): 'postgres' | 'memory' {
    return this.pool ? 'postgres' : 'memory';
  }

  async onModuleInit(): Promise<void> {
    const url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
    if (!url) {
      this.logger.warn('DATABASE_URL vide : comptes conservés en mémoire.');
      return;
    }
    const pool = new Pool({
      connectionString: url,
      max: 4,
      connectionTimeoutMillis: 3000,
    });
    pool.on('error', (err) => this.logger.warn(`PostgreSQL : ${err.message}`));
    try {
      await pool.query(SCHEMA);
      this.pool = pool;
      this.logger.log('Comptes utilisateurs : PostgreSQL (schéma auth).');
    } catch (err) {
      await pool.end().catch(() => undefined);
      this.logger.warn(
        `PostgreSQL indisponible (${(err as Error).message}) : comptes conservés en mémoire.`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end().catch(() => undefined);
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    if (!this.pool) return this.memory.get(email) ?? null;
    const { rows } = await this.pool.query<Row>(
      'SELECT * FROM auth.users WHERE email = $1',
      [email],
    );
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    if (!this.pool) {
      for (const u of this.memory.values()) if (u.id === id) return u;
      return null;
    }
    const { rows } = await this.pool.query<Row>(
      'SELECT * FROM auth.users WHERE id = $1',
      [id],
    );
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async create(
    user: Pick<UserRecord, 'fullName' | 'email' | 'role' | 'passwordHash'>,
  ): Promise<UserRecord> {
    const id = randomUUID();
    if (!this.pool) {
      if (this.memory.has(user.email)) throw new EmailTakenError();
      const rec = { ...user, id, createdAt: new Date().toISOString() };
      this.memory.set(user.email, rec);
      return rec;
    }
    try {
      const { rows } = await this.pool.query<Row>(
        `INSERT INTO auth.users (id, full_name, email, role, password_hash)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [id, user.fullName, user.email, user.role, user.passwordHash],
      );
      return toRecord(rows[0]);
    } catch (err) {
      if ((err as { code?: string }).code === '23505')
        throw new EmailTakenError();
      throw err;
    }
  }
}
