  if (IS_PRODUCTION) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }

  next();
};

// ---------------------------------------------------------------------------
// Body size cap
// ---------------------------------------------------------------------------
export const BODY_LIMIT = '256kb';

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

interface RateBucket {
  count: number;
  resetsAt: number;
}

function createRateLimiter(
  windowMs: number,
  max: number,
  message: { error: string },
): RequestHandler {
  const buckets = new Map<string, RateBucket>();

  return (req, res, next): void => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = buckets.get(key);
    const bucket = !existing || existing.resetsAt <= now
      ? { count: 0, resetsAt: now + windowMs }
      : existing;

    bucket.count += 1;
    buckets.set(key, bucket);

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - bucket.count)));
    res.setHeader('RateLimit-Reset', String(Math.ceil(bucket.resetsAt / 1_000)));

    if (bucket.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.resetsAt - now) / 1_000))));
      res.status(429).json(message);
      return;
    }

    next();
  };
}

/** 5 magic-link requests per 15 min per process/IP. */
export const rateLimitMagicLink = createRateLimiter(
  15 * 60 * 1_000,
  5,
  { error: 'Too many magic-link requests, please try again later.' },
);

/**
 * 120 dynamic/API requests per minute per process/IP.
 *
 * The broad baseline must leave headroom for a normal founder workflow, which
 * can combine UI navigation, dashboard refreshes, and signed server ingress in
 * one minute. Static Control Room GET/HEAD assets are still audited, but they
 * do not consume this API security budget; otherwise a legitimate browser load
 * can spend the bucket on HTML/JS/CSS and then fail to render the cockpit.
 * Sensitive or expensive routes keep their stricter local limits.
 * Some routes also reference rateLimitGeneral explicitly, so the wrapper is
 * idempotent for the lifetime of a single Express Request and counts it once.
 */
const generalRateLimitCore = createRateLimiter(
  60 * 1_000,
  120,
  { error: 'Rate limit exceeded.' },
);
const CONTROL_ROOM_STATIC_READ_PATH = /^\/control-room\/(?:$|[^?#]*\.(?:css|html|js|mjs|svg|webmanifest))$/i;

export function shouldApplyGeneralRateLimit(
  req: Pick<Request, 'method' | 'path'>,
): boolean {
  const method = req.method.toUpperCase();
  const isRead = method === 'GET' || method === 'HEAD';
  const staticControlRoomRead = isRead && (
    req.path === '/control-room'
    || CONTROL_ROOM_STATIC_READ_PATH.test(req.path)
  );

  return !staticControlRoomRead;
}

const generalRateLimitedRequests = new WeakSet<Request>();

export const rateLimitGeneral: RequestHandler = (req, res, next): void => {
  if (!shouldApplyGeneralRateLimit(req)) {
    next();
    return;
  }
  if (generalRateLimitedRequests.has(req)) {
    next();
    return;
  }

  generalRateLimitedRequests.add(req);
  generalRateLimitCore(req, res, next);
};

/**
 * 60 founder-permission requests per minute per process/IP.
 *
 * This route-local limiter intentionally owns a store separate from the global
 * rateLimitGeneral middleware. It uses the repository's existing
 * express-rate-limit dependency so security analysis can recognize the
 * authorization routes as explicitly rate-limited without double-counting the
 * global limiter's in-memory bucket.
 */
export const rateLimitFounderPermissions = rateLimit({
  windowMs: 60 * 1_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded.' },
});

// ---------------------------------------------------------------------------
// Request audit log
// ---------------------------------------------------------------------------

export function requestAudit(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const start = Date.now();

  res.on('finish', () => {
    const founder = (req as FounderRequest).founder;
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - start,
        ip: req.ip,
        ...(founder ? { founder: founder.email } : {}),
      }),
    );
  });

  rateLimitGeneral(req, res, next);
}

// ---------------------------------------------------------------------------
// Centralized error handler - must be last in server.ts
// ---------------------------------------------------------------------------
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const message = err instanceof Error ? err.message : 'Internal server error';

  if (message.startsWith('CORS:')) {