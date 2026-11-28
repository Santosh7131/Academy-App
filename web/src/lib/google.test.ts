// Signing in with Google: the three answers the server gives (GET /auth/google's existing login, no_account then a role, a new
// login made at once), and what reaches the server.
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';
import { googleFlow } from './google';

const noAccount = () => new ApiError(404, 'no_account', 'This Google account has no login yet. Choose whether you are a student or a tutor.');

describe('googleFlow', () => {
  it('signs in an existing login without asking', async () => {
    const signIn = vi.fn().mockResolvedValue(undefined);
    const ask = vi.fn();
    await expect(googleFlow('tok', null, ask, signIn)).resolves.toBe(true);
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenCalledWith('tok', null);
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks a new Google account student or tutor, then sends the same token with the answer', async () => {
    const signIn = vi.fn().mockRejectedValueOnce(noAccount()).mockResolvedValueOnce(undefined);
    const ask = vi.fn().mockResolvedValue('teacher');
    await expect(googleFlow('tok', null, ask, signIn)).resolves.toBe(true);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenNthCalledWith(2, 'tok', 'teacher');
  });

  it('stops when the question is closed', async () => {
    const signIn = vi.fn().mockRejectedValueOnce(noAccount());
    await expect(googleFlow('tok', null, async () => null, signIn)).resolves.toBe(false);
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('passes a sign-up page\'s role on the first try', async () => {
    const signIn = vi.fn().mockResolvedValue(undefined);
    await googleFlow('tok', 'student', vi.fn(), signIn);
    expect(signIn).toHaveBeenCalledWith('tok', 'student');
  });

  it('shows any other failure, such as Google sign-in being off', async () => {
    const off = new ApiError(403, 'google_off', 'Google sign-in is not set up yet.');
    const ask = vi.fn();
    await expect(googleFlow('tok', null, ask, vi.fn().mockRejectedValue(off))).rejects.toBe(off);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('session.signInWithGoogle', () => {
  it('posts the token, and the role only when there is one', async () => {
    vi.resetModules();
    const post = vi.fn().mockResolvedValue({ token: 't', user: { id: 'u', role: 'teacher', username: 'priya', display_name: 'Priya', class_level: null }, tuitions: [], created: true });
    vi.doMock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), api: { post } }));
    const { session } = await import('./session');
    await expect(session.signInWithGoogle('tok', 'teacher')).resolves.toBe(true);
    expect(post).toHaveBeenLastCalledWith('/auth/google', { id_token: 'tok', role: 'teacher' });
    await session.signInWithGoogle('tok');
    expect(post).toHaveBeenLastCalledWith('/auth/google', { id_token: 'tok' });
    vi.doUnmock('./api');
  });
});
