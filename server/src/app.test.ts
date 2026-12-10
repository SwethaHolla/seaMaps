import request from 'supertest';
import { app } from './app';
import { config } from './config';

describe('GET /api/health', () => {
  it('returns ok', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});

describe('CORS', () => {
  it('reflects only the configured client origin with credentials', async () => {
    const res = await request(app).get('/api/health').set('Origin', config.CLIENT_URL);

    expect(res.headers['access-control-allow-origin']).toBe(config.CLIENT_URL);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('sets no CORS headers for other or missing origins', async () => {
    const other = await request(app).get('/api/health').set('Origin', 'http://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();

    const none = await request(app).get('/api/health');
    expect(none.headers['access-control-allow-origin']).toBeUndefined();
  });
});
