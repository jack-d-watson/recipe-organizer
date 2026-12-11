import request from 'supertest';
import { makeTestApp } from './helpers';

test('GET /health returns ok', async () => {
  const { app } = await makeTestApp();
  await request(app).get('/health').expect(200, { status: 'ok' });
});
