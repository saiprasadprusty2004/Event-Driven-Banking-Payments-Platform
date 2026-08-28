import { ApiError } from './shared.js';
export const RATE_SCRIPT = `local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return count`;
export function createRateLimiter(redis) {
  return async (bucket, subject, limit, seconds, failClosed) => {
    try {
      if (!redis.isReady) throw new Error('Redis is unavailable');
      const count = await redis.eval(RATE_SCRIPT, { keys: [`rate:${bucket}:${subject}`], arguments: [String(seconds)] });
      if (Number(count) > limit) throw new ApiError(429,'RATE_LIMITED','Too many requests; try again later');
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (failClosed) throw new ApiError(503,'RATE_LIMIT_UNAVAILABLE','The request cannot be safely processed while rate limiting is unavailable');
    }
  };
}
