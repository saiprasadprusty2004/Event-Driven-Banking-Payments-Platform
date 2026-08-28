import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { transaction, one } from './db.js';
import { ApiError, conflict, sha256, text, uuid, badRequest } from './shared.js';

export const userView = user => ({ id: user.id, email: user.email, fullName: user.full_name, role: user.role });
export async function createAccount(db, userId) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const number = `91${String(randomInt(10000000000)).padStart(10, '0')}`;
    const account = await one(db, `INSERT INTO bank_accounts(id,user_id,account_number,balance,created_at)
      VALUES($1,$2,$3,0,now()) ON CONFLICT(account_number) DO NOTHING RETURNING *`, [randomUUID(), userId, number]);
    if (account) return account;
  }
  throw new Error('Could not allocate account number');
}
export function credentials(body, register = false) {
  const email = text(body.email, 'email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest('VALIDATION_FAILED', 'A valid email is required');
  if (typeof body.password !== 'string' || !body.password.trim() || body.password.length > 1024)
    throw badRequest('VALIDATION_FAILED', 'Password is required');
  if (register && (body.password.length < 10 || Buffer.byteLength(body.password) > 72))
    throw badRequest('VALIDATION_FAILED', 'Password must be at least 10 characters and at most 72 UTF-8 bytes');
  return { email, password: body.password, ...(register ? { fullName: text(body.fullName, 'fullName', 120) } : {}) };
}
export function createAuth(pool, config) {
  async function tokens(db, user) {
    const refreshToken = randomBytes(48).toString('base64url');
    await db.query(`INSERT INTO refresh_tokens(id,user_id,token_hash,expires_at,created_at)
      VALUES($1,$2,$3,now()+($4 * interval '1 day'),now())`, [randomUUID(),user.id,sha256(refreshToken),config.refreshDays]);
    const accessToken = jwt.sign({ email: user.email, role: user.role }, config.secret,
      { subject: user.id, expiresIn: config.accessMinutes * 60, algorithm: 'HS256' });
    return { accessToken, refreshToken, user: userView(user) };
  }
  return {
    async register(command) {
      const hash = await bcrypt.hash(command.password, 12);
      try {
        return await transaction(pool, async db => {
          if (await one(db, 'SELECT id FROM app_users WHERE lower(email)=$1', [command.email])) throw conflict('EMAIL_EXISTS','An account already uses this email');
          const user = await one(db, `INSERT INTO app_users(id,email,password_hash,full_name,role,created_at)
            VALUES($1,$2,$3,$4,'CUSTOMER',now()) RETURNING *`, [randomUUID(),command.email,hash,command.fullName]);
          await createAccount(db, user.id);
          return tokens(db, user);
        });
      } catch (error) {
        if (error.code === '23505') throw conflict('EMAIL_EXISTS','An account already uses this email');
        throw error;
      }
    },
    async login(command) {
      const user = await one(pool, 'SELECT * FROM app_users WHERE lower(email)=$1', [command.email]);
      // A fixed valid hash keeps nonexistent-user comparisons expensive as well.
      const valid = await bcrypt.compare(command.password, user?.password_hash ?? '$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW');
      if (!user?.enabled || !valid) throw new ApiError(401,'UNAUTHORIZED','Authentication failed');
      return transaction(pool, db => tokens(db, user));
    },
    async refresh(raw) {
      if (!raw) throw new ApiError(401,'MISSING_REFRESH_TOKEN','Refresh token is missing');
      return transaction(pool, async db => {
        const stored = await one(db, 'SELECT * FROM refresh_tokens WHERE token_hash=$1 FOR UPDATE', [sha256(raw)]);
        if (!stored || stored.revoked_at || new Date(stored.expires_at) <= new Date())
          throw new ApiError(401,'INVALID_REFRESH_TOKEN','Refresh token is expired, revoked, or invalid');
        const user = await one(db, 'SELECT * FROM app_users WHERE id=$1 AND enabled=true', [stored.user_id]);
        if (!user) throw new ApiError(401,'UNAUTHORIZED','Authentication failed');
        await db.query('UPDATE refresh_tokens SET revoked_at=now() WHERE id=$1', [stored.id]);
        return tokens(db, user);
      });
    },
    async logout(raw) {
      if (raw) await pool.query('UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,now()) WHERE token_hash=$1', [sha256(raw)]);
    },
    async authenticate(req, _res, next) {
      let id;
      try {
        const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
        if (!token) throw new Error('Missing token');
        const claims = jwt.verify(token, config.secret, { algorithms: ['HS256', 'HS384', 'HS512'] });
        id = uuid(claims.sub);
      } catch {
        return next(new ApiError(401,'UNAUTHORIZED','Authentication is required'));
      }
      // Database outages remain operational errors, not invalid credentials.
      const user = await one(pool, 'SELECT * FROM app_users WHERE id=$1 AND enabled=true', [id]);
      if (!user) return next(new ApiError(401,'UNAUTHORIZED','Authentication is required'));
      req.user = user;
      next();
    },
  };
}
