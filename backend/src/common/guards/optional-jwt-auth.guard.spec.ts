import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Model } from 'mongoose';
import { OptionalJwtAuthGuard } from './optional-jwt-auth.guard';
import { SessionDocument } from '../../auth/schemas/session.schema';
import { AccountStatus, UserDocument, UserRole } from '../../users/schemas/user.schema';

// BE-6 (BLG-03, BLG-04): GET /api/posts/:id reads the login cookie if present. A missing or invalid cookie
// must never fail the request (the viewer is a guest, never 401); a valid one identifies the viewer.
describe('OptionalJwtAuthGuard (BE-6)', () => {
  const jwt = { verifyAsync: jest.fn() };
  const sessions = { findOneAndUpdate: jest.fn(), updateOne: jest.fn() };
  const users = { findById: jest.fn() };
  const reflector = { getAllAndOverride: jest.fn() };
  const guard = new OptionalJwtAuthGuard(
    jwt as unknown as JwtService,
    new ConfigService({ JWT_ACCESS_SECRET: 'test' }),
    sessions as unknown as Model<SessionDocument>,
    users as unknown as Model<UserDocument>,
    reflector as unknown as Reflector,
  );
  const req: { cookies: Record<string, string>; user?: { sub: string; sid: string; role: string } } = { cookies: {} };
  const context = {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => 'handler',
    getClass: () => 'controller',
  } as unknown as ExecutionContext;
  const withUser = (user: object) =>
    users.findById.mockReturnValue({ select: () => ({ lean: async () => user }) });

  beforeEach(() => {
    jest.resetAllMocks();
    req.cookies = { access_token: 'token' };
    delete req.user;
    jwt.verifyAsync.mockResolvedValue({ sub: 'user-1', sid: 'session-1', role: UserRole.USER });
    sessions.findOneAndUpdate.mockResolvedValue({ _id: 'session-1' });
    withUser({ status: AccountStatus.ACTIVE, role: UserRole.USER });
  });

  it('BE-6: a valid cookie identifies the viewer (sets req.user)', async () => {
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.user).toEqual({ sub: 'user-1', sid: 'session-1', role: UserRole.USER });
  });

  it('BE-6: no cookie lets the request through as a guest without querying sessions', async () => {
    req.cookies = {};
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.user).toBeUndefined();
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
    expect(sessions.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('BE-6: a request without a cookies object is still treated as a guest', async () => {
    (req as { cookies?: Record<string, string> }).cookies = undefined;
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });

  it.each([
    ['garbage', new Error('jwt malformed')],
    ['expired', Object.assign(new Error('jwt expired'), { name: 'TokenExpiredError' })],
    ['wrongly signed', new Error('invalid signature')],
  ])('BE-6: a %s token lets the request through as a guest, never 401', async (_kind, error) => {
    jwt.verifyAsync.mockRejectedValue(error);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.user).toBeUndefined();
    expect(sessions.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('BE-6: a missing, revoked, idle or expired session is a guest', async () => {
    sessions.findOneAndUpdate.mockResolvedValue(null);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });

  it.each([AccountStatus.SUSPENDED, AccountStatus.DEACTIVATED])(
    'BE-6, ACC-12: a %s account is a guest and its session is still revoked',
    async (status) => {
      withUser({ status, role: UserRole.USER });
      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(req.user).toBeUndefined();
      expect(sessions.updateOne).toHaveBeenCalledWith({ _id: 'session-1' }, { $set: { revokedAt: expect.any(Date) } });
    },
  );

  it('BE-6: a user who must change a temporary password is a guest here, not 403', async () => {
    withUser({ status: AccountStatus.ACTIVE, role: UserRole.USER, mustChangePassword: true });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });

  it('BE-6: a failed check never leaves an identity set on the request', async () => {
    req.user = { sub: 'someone-else', sid: 'old', role: UserRole.ADMIN };
    jwt.verifyAsync.mockRejectedValue(new Error('jwt malformed'));
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });
});
