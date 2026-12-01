import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService, type PublicUser, type Session } from './auth.service';

export const SESSION_COOKIE = 'milkscan_session';

/** Reads one cookie from the raw header (no cookie-parser dependency). */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name)
      return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

function setSession(res: Response, s: Session) {
  res.cookie(SESSION_COOKIE, s.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    ...(s.maxAge ? { maxAge: s.maxAge * 1000 } : {}),
  });
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Creates an account and signs the user in. 201 · 400 invalid · 409 e-mail taken. */
  @Post('register')
  async register(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: PublicUser }> {
    const s = await this.auth.register(body);
    setSession(res, s);
    return { user: s.user };
  }

  /** 200 · 400 missing fields · 401 wrong credentials · 429 too many failures. */
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: PublicUser }> {
    const s = await this.auth.login(body);
    setSession(res, s);
    return { user: s.user };
  }

  /** Current user from the session cookie; `user: null` when signed out (200, not an error). */
  @Get('me')
  async me(@Req() req: Request): Promise<{ user: PublicUser | null }> {
    return { user: await this.auth.me(readCookie(req, SESSION_COOKIE)) };
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }
}
