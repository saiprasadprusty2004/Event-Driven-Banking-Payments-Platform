import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import { parse, stringify } from 'lossless-json';
import { createAuth, credentials, userView } from './auth.js';
import { createBanking } from './banking.js';
import { createTransfers, transferCommand } from './transfers.js';
import { createRateLimiter } from './rate-limiter.js';
import { ruleView, updateRule } from './fraud.js';
import { retryDeadLetter } from './events.js';
import { ApiError, badRequest, notFound, forbidden, text, uuid, pagination, page, camelRow } from './shared.js';
import { openApi } from './openapi.js';

export function createApp({ pool, redis, events, config, limiter = createRateLimiter(redis), logger = console }) {
  const app = express();
  const auth = createAuth(pool,config), banking = createBanking(pool), transfers = createTransfers(pool,config);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: config.secureCookie ? [] : null } } }));
  app.use(cors({ origin:config.corsOrigin,credentials:true,methods:['GET','POST','PUT','PATCH','DELETE','OPTIONS'],allowedHeaders:['Authorization','Content-Type','Idempotency-Key'] }));
  app.use(cookieParser());
  // Preserve numeric JSON tokens exactly on input/output, while keeping the original numeric API contract.
  app.use((req,res,next) => {
    res.json = function(body) { return this.type('application/json').send(stringify(body)); };
    next();
  });
  app.use(express.text({ type:'application/json',limit:'64kb' }));
  app.use((req,_res,next) => {
    if (typeof req.body === 'string') {
      try { req.body = parse(req.body); }
      catch { throw badRequest('VALIDATION_FAILED','Invalid JSON request body'); }
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) throw badRequest('VALIDATION_FAILED','JSON body must be an object');
    }
    req.body ??= {};
    next();
  });
  app.get(['/actuator/health/liveness','/health/live'],(_req,res) => res.json({status:'UP'}));
  app.get(['/actuator/health','/actuator/health/readiness','/health/ready'],async (_req,res) => {
    let database = false;
    try { await pool.query('SELECT 1'); database = true; } catch { /* reported as DOWN */ }
    const ready = database && redis.isReady && events.ready;
    res.status(ready ? 200 : 503).json({status:ready ? 'UP' : 'DOWN',components:{db:{status:database?'UP':'DOWN'},redis:{status:redis.isReady?'UP':'DOWN'},kafka:{status:events.ready?'UP':'DOWN'}}});
  });
  app.get('/actuator/info',(_req,res) => res.json({name:'banking-platform',version:'1.0.0',runtime:'Node.js / Express'}));
  app.get('/v3/api-docs',(_req,res) => res.json(openApi));
  app.get('/swagger-ui.html',(_req,res) => res.redirect('/swagger-ui/'));
  app.use('/swagger-ui',swaggerUi.serve,swaggerUi.setup(openApi));
  const cookieOptions = { httpOnly:true,secure:config.secureCookie,sameSite:'strict',path:'/api/v1/auth' };
  const respondAuth = (res,pair) => {
    res.cookie('banking_refresh',pair.refreshToken,{...cookieOptions,maxAge:config.refreshDays*86400000});
    return res.json({accessToken:pair.accessToken,user:pair.user});
  };
  app.post('/api/v1/auth/register',async (req,res) => {
    const command = credentials(req.body,true);
    await limiter('register',req.ip,5,3600,true);
    respondAuth(res,await auth.register(command));
  });
  app.post('/api/v1/auth/login',async (req,res) => {
    const command = credentials(req.body);
    await limiter('login',`${req.ip}:${command.email}`,10,900,true);
    respondAuth(res,await auth.login(command));
  });
  app.post('/api/v1/auth/refresh',async (req,res) => respondAuth(res,await auth.refresh(req.cookies.banking_refresh)));
  app.post('/api/v1/auth/logout',async (req,res) => {
    await auth.logout(req.cookies.banking_refresh);
    res.clearCookie('banking_refresh',cookieOptions).status(204).end();
  });
  app.use('/api/v1',auth.authenticate);
  app.get('/api/v1/auth/me',(req,res) => res.json(userView(req.user)));
  app.get('/api/v1/accounts',async (req,res) => res.json(await banking.accounts(req.user.id)));
  app.get('/api/v1/beneficiaries',async (req,res) => res.json(await banking.beneficiaries(req.user.id)));
  app.post('/api/v1/beneficiaries',async (req,res) => {
    const accountNumber = text(req.body.accountNumber,'accountNumber',20), nickname = text(req.body.nickname,'nickname',80);
    await limiter('beneficiary',req.user.id,20,3600,false);
    res.json(await banking.createBeneficiary(req.user.id,accountNumber,nickname));
  });
  app.put('/api/v1/beneficiaries/:id',async (req,res) => res.json(await banking.renameBeneficiary(req.user.id,uuid(req.params.id),text(req.body.nickname,'nickname',80))));
  app.delete('/api/v1/beneficiaries/:id',async (req,res) => { await banking.deleteBeneficiary(req.user.id,uuid(req.params.id)); res.status(204).end(); });
  app.post('/api/v1/transfers',async (req,res) => {
    const key = text(req.get('Idempotency-Key'),'Idempotency-Key',120,8);
    const command = transferCommand(req.body);
    await limiter('transfer',req.user.id,60,60,true);
    res.json(await transfers.execute(req.user.id,key,command));
  });
  app.get('/api/v1/transfers',async (req,res) => res.json(await transfers.list(req.user.id,pagination(req.query))));
  app.get('/api/v1/transfers/:id',async (req,res) => res.json(await transfers.one(req.user.id,uuid(req.params.id))));
  app.get('/api/v1/notifications',async (req,res) => res.json(await banking.notifications(req.user.id)));
  app.patch('/api/v1/notifications/:id/read',async (req,res) => { await banking.readNotification(req.user.id,uuid(req.params.id)); res.status(204).end(); });
  app.use('/api/v1/admin',(req,_res,next) => { if (req.user.role !== 'ADMIN') throw forbidden('You are not allowed to perform this action'); next(); });
  app.get('/api/v1/admin/fraud-rules',async (_req,res) => res.json((await pool.query('SELECT * FROM fraud_rules ORDER BY rule_type')).rows.map(ruleView)));
  app.put('/api/v1/admin/fraud-rules/:type',async (req,res) => res.json(await updateRule(pool,req.params.type,req.body)));
  for (const [route,table,order] of [['fraud-decisions','fraud_decisions','created_at'],['audit-events','audit_events','created_at'],['outbox','outbox_events','created_at'],['dead-letters','dead_letter_events','received_at']]) {
    app.get(`/api/v1/admin/${route}`,async (req,res) => res.json(await page(pool,table,pagination(req.query),'',[],camelRow,order)));
  }
  app.post('/api/v1/admin/outbox/:id/retry',async (req,res) => {
    const id = uuid(req.params.id);
    const row = (await pool.query('SELECT status FROM outbox_events WHERE id=$1',[id])).rows[0];
    if (!row) throw notFound('Outbox event not found');
    await pool.query("UPDATE outbox_events SET status='PENDING',attempts=0,last_error=NULL WHERE id=$1 AND status='FAILED'",[id]);
    res.status(204).end();
  });
  app.post('/api/v1/admin/dead-letters/:id/retry',async (req,res) => { await retryDeadLetter(pool,events.producer,config,uuid(req.params.id)); res.status(204).end(); });
  app.get('/api/v1/admin/summary',async (_req,res) => {
    const row = (await pool.query(`SELECT (SELECT count(*) FROM outbox_events WHERE status='FAILED') AS failed,
      (SELECT count(*) FROM dead_letter_events WHERE status='RECEIVED') AS dead`)).rows[0];
    res.json({failedOutboxEvents:Number(row.failed),deadLetterEvents:Number(row.dead)});
  });
  app.use((_req,_res,next) => next(notFound('Route not found')));
  app.use((error,req,res,_next) => {
    let problem = error;
    if (error.type === 'entity.too.large') problem = new ApiError(413,'PAYLOAD_TOO_LARGE','Request body is too large');
    if (!(problem instanceof ApiError)) {
      logger.error('Request failed', {method:req.method,path:req.path,code:error.code,message:error.message});
      problem = new ApiError(500,'INTERNAL_ERROR','The request could not be completed');
    }
    res.status(problem.status).type('application/problem+json').send(stringify({type:'about:blank',title:problem.code,status:problem.status,detail:problem.message,instance:req.path}));
  });
  return app;
}
