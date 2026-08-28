import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config.js';
const pool = {query:async () => ({rows:[]})};
const app = createApp({pool,redis:{isReady:false},events:{ready:false},config:readConfig({}),logger:{error:() => {}}});
test('liveness is independent, readiness fails when infrastructure is down', async () => {
  await request(app).get('/actuator/health/liveness').expect(200);
  await request(app).get('/actuator/health/readiness').expect(503);
});
test('private API and me require valid authentication', async () => {
  for (const path of ['/api/v1/accounts','/api/v1/auth/me','/api/v1/admin/summary']) {
    const result = await request(app).get(path).expect(401);
    assert.equal(result.body.title,'UNAUTHORIZED');
    assert.match(result.headers['content-type'],/application\/problem\+json/);
  }
});
test('OpenAPI and Swagger remain available at the original paths', async () => {
  const result = await request(app).get('/v3/api-docs').expect(200);
  assert.ok(result.body.paths['/admin/dead-letters/{id}/retry']);
  assert.ok(result.body.paths['/transfers'].post);
  await request(app).get('/swagger-ui.html').expect(302);
  await request(app).get('/swagger-ui/').expect(200);
});
test('invalid JSON, bad credentials, missing refresh and body limits are sanitized', async () => {
  await request(app).post('/api/v1/auth/login').type('json').send('{broken').expect(400);
  await request(app).post('/api/v1/auth/register').send({email:'bad'}).expect(400);
  await request(app).post('/api/v1/auth/refresh').expect(401);
  await request(app).post('/api/v1/auth/login').type('json').send('x'.repeat(70000)).expect(413);
});
test('CORS only grants the configured origin and cookies remain strict', async () => {
  const result = await request(app).options('/api/v1/accounts').set('Origin','https://evil.example').expect(204);
  assert.equal(result.headers['access-control-allow-origin'],'http://localhost:5173');
  const logout = await request(app).post('/api/v1/auth/logout').expect(204);
  assert.match(logout.headers['set-cookie'][0],/HttpOnly/);
  assert.match(logout.headers['set-cookie'][0],/SameSite=Strict/);
});
