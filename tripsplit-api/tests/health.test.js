process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/tripsplit_test';

const { default: request } = await import('supertest');
const { default: app } = await import('../src/app.js');

describe('GET /api/health', () => {
  it('returns status ok with uptime and time', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.uptime).toBe('number');
    expect(typeof res.body.time).toBe('string');
  });
});
