import mysql from 'mysql2/promise';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { randomBytes, createHash } from 'node:crypto';
import { pool } from '../db.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { issueRefreshToken, consumeRefreshToken } from '../auth/tokens.js';
import { config } from '../config.js';

const registerSchema = z.object({
  email: z.string().email(),
  username: z.string().min(2).max(100),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const refreshSchema = z.object({
  refresh_token: z.string().min(1),
});

const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1),
  new_password: z.string().min(8).max(128),
});

const authRoutes: FastifyPluginAsync = async (app) => {
  app.post('/register', async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }
    const { email, username, password } = parsed.data;
    const passwordHash = await hashPassword(password);
    try {
      const [result] = await pool.execute<mysql.ResultSetHeader>(
        'INSERT INTO users (email, username, password_hash) VALUES (:email, :username, :hash)',
        { email, username, hash: passwordHash },
      );
      const userId = result.insertId;
      const accessToken = app.jwt.sign({ sub: userId, email });
      const refreshToken = await issueRefreshToken(userId);
      return reply.code(201).send({ access_token: accessToken, refresh_token: refreshToken, user: { id: userId, email, username } });
    } catch (err: unknown) {
      if (err instanceof Error && 'code' in err && (err as { code: string }).code === 'ER_DUP_ENTRY') {
        return reply.code(409).send({ error: 'Email already registered' });
      }
      throw err;
    }
  });

  app.post('/login', async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input' });
    }
    const { email, password } = parsed.data;
    const [rows] = await pool.execute<mysql.RowDataPacket[]>(
      'SELECT id, email, username, password_hash FROM users WHERE email = :email LIMIT 1',
      { email },
    );
    const user = rows[0];
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return reply.code(401).send({ error: 'Invalid credentials' });
    }
    const accessToken = app.jwt.sign({ sub: user.id, email: user.email });
    const refreshToken = await issueRefreshToken(Number(user.id));
    return reply.send({ access_token: accessToken, refresh_token: refreshToken, user: { id: user.id, email: user.email, username: user.username } });
  });

  // POST /auth/forgot-password - request a password reset token
  app.post('/forgot-password', async (req, reply) => {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }
    const { email } = parsed.data;

    // Always return success to avoid leaking whether the email exists
    const [rows] = await pool.execute<mysql.RowDataPacket[]>(
      'SELECT id FROM users WHERE email = :email LIMIT 1',
      { email },
    );
    if (!rows.length) {
      return reply.send({ ok: true });
    }

    // Generate a reset token
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + config.RESET_TOKEN_TTL * 1000);
    await pool.execute(
      'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (:uid, :hash, :exp)',
      { uid: Number(rows[0].id), hash: tokenHash, exp: expiresAt },
    );

    // Return the token for testing/dev purposes. In production, send via email.
    return reply.send({ ok: true, reset_token: rawToken });
  });

  // POST /auth/reset-password - reset password using a token
  app.post('/reset-password', async (req, reply) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }
    const { token, new_password } = parsed.data;

    // Find the token
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const [rows] = await pool.execute<mysql.RowDataPacket[]>(
      'SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = :hash LIMIT 1',
      { hash: tokenHash },
    );
    if (!rows.length) {
      return reply.code(400).send({ error: 'Invalid or expired reset token' });
    }
    if (rows[0].used_at) {
      return reply.code(400).send({ error: 'Token already used' });
    }
    if (new Date(rows[0].expires_at).getTime() < Date.now()) {
      return reply.code(400).send({ error: 'Token expired' });
    }

    // Update the password
    const passwordHash = await hashPassword(new_password);
    await pool.execute(
      'UPDATE users SET password_hash = :hash WHERE id = :id',
      { hash: passwordHash, id: Number(rows[0].user_id) },
    );

    // Mark the token as used
    await pool.execute('UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = :id', {
      id: rows[0].id,
    });

    return reply.send({ ok: true });
  });

  app.post('/refresh', async (req, reply) => {
    const parsed = refreshSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input' });
    }
    const userId = await consumeRefreshToken(parsed.data.refresh_token);
    if (!userId) {
      return reply.code(401).send({ error: 'Invalid or expired refresh token' });
    }
    const [rows] = await pool.execute<mysql.RowDataPacket[]>(
      'SELECT id, email FROM users WHERE id = :id LIMIT 1',
      { id: userId },
    );
    const user = rows[0];
    if (!user) {
      return reply.code(401).send({ error: 'User not found' });
    }
    const accessToken = app.jwt.sign({ sub: user.id, email: user.email });
    const refreshToken = await issueRefreshToken(Number(user.id));
    return reply.send({ access_token: accessToken, refresh_token: refreshToken });
  });

  app.get('/me', { onRequest: [app.authenticate] }, async (req, reply) => {
    const userId = req.user.sub;
    const [rows] = await pool.execute<mysql.RowDataPacket[]>(
      `SELECT u.id, u.email, u.username, u.opt_out_leaderboard, u.streak,
              u.country_id, c.iso_code AS country_iso, c.name AS country_name,
              u.city_id, ci.name AS city_name,
              GROUP_CONCAT(b.code ORDER BY b.code) AS badge_codes
         FROM users u
         LEFT JOIN countries c ON c.id = u.country_id
         LEFT JOIN cities ci ON ci.id = u.city_id
         LEFT JOIN user_badges ub ON ub.user_id = u.id
         LEFT JOIN badges b ON b.code = ub.badge_code
        WHERE u.id = :id
        GROUP BY u.id LIMIT 1`,
      { id: userId },
    );
    const user = rows[0];
    if (!user) {
      return reply.code(404).send({ error: 'User not found' });
    }
    return reply.send({
      user: {
        ...user,
        badge_codes: user.badge_codes ? user.badge_codes.split(',') : [],
        streak: Number(user.streak) || 0,
      },
    });
  });
};

export default authRoutes;
