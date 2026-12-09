import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Group } from '../src/models/Group.js';
import { Membership } from '../src/models/Membership.js';
import { Expense } from '../src/models/Expense.js';
import { registerUser } from '../src/modules/auth/service.js';
import { signAccessToken } from '../src/modules/auth/tokens.js';
import app from '../src/app.js';

describe('Groups routes (create, list, get, update)', () => {
  let replSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await connectDb(replSet.getUri());
    await Promise.all([User.init(), Group.init(), Membership.init(), Expense.init()]);
  }, 60000);

  afterEach(async () => {
    await Promise.all([
      Expense.deleteMany({}),
      Membership.deleteMany({}),
      Group.deleteMany({}),
      User.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectDb();
    if (replSet) {
      await replSet.stop();
    }
  });

  async function createUserWithToken(email, name = 'User') {
    const user = await registerUser({ name, email, password: 'Password1' });
    const token = signAccessToken(user);
    return { user, token };
  }

  it('POST /api/groups without token returns 401 UNAUTHORIZED', async () => {
    const res = await request(app).post('/api/groups').send({ name: 'Paris' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('POST /api/groups creates a group and owner Membership, returning inviteCode without __v', async () => {
    const { user, token } = await createUserWithToken('owner@example.com', 'Alice');

    const res = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Tokyo Trip', baseCurrency: 'JPY' });

    expect(res.status).toBe(201);
    expect(res.body.group.name).toBe('Tokyo Trip');
    expect(res.body.group.baseCurrency).toBe('JPY');
    expect(res.body.group.inviteCode).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(res.body.group.__v).toBeUndefined();

    const membership = await Membership.findOne({
      group: res.body.group._id,
      user: user._id,
    });
    expect(membership).not.toBeNull();
    expect(membership.role).toBe('owner');
  });

  it('POST /api/groups with endDate before startDate returns 400 VALIDATION_ERROR', async () => {
    const { token } = await createUserWithToken('dates@example.com');

    const res = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Bad Dates',
        startDate: '2026-06-10',
        endDate: '2026-06-01',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /api/groups returns only groups the current user belongs to', async () => {
    const userA = await createUserWithToken('a@example.com', 'User A');
    const userB = await createUserWithToken('b@example.com', 'User B');

    await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'User A Trip' });

    const resB = await request(app)
      .get('/api/groups')
      .set('Authorization', `Bearer ${userB.token}`);

    expect(resB.status).toBe(200);
    expect(resB.body.items).toHaveLength(0);
    expect(resB.body.nextCursor).toBeNull();
  });

  it('GET /api/groups paginates with limit=2 and cursor', async () => {
    const { token } = await createUserWithToken('page@example.com');

    for (const name of ['Trip 1', 'Trip 2', 'Trip 3']) {
      await request(app)
        .post('/api/groups')
        .set('Authorization', `Bearer ${token}`)
        .send({ name });
    }

    const page1 = await request(app)
      .get('/api/groups?limit=2')
      .set('Authorization', `Bearer ${token}`);

    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(2);
    expect(typeof page1.body.nextCursor).toBe('string');

    const page2 = await request(app)
      .get(`/api/groups?limit=2&cursor=${page1.body.nextCursor}`)
      .set('Authorization', `Bearer ${token}`);

    expect(page2.status).toBe(200);
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.nextCursor).toBeNull();
  });

  it('GET /api/groups/:groupId for non-member returns 404 NOT_FOUND', async () => {
    const userA = await createUserWithToken('ga@example.com');
    const userB = await createUserWithToken('gb@example.com');

    const created = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Private Trip' });

    const res = await request(app)
      .get(`/api/groups/${created.body.group._id}`)
      .set('Authorization', `Bearer ${userB.token}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('GET /api/groups/:groupId with invalid ObjectId returns 404 NOT_FOUND', async () => {
    const { token } = await createUserWithToken('badid@example.com');

    const res = await request(app)
      .get('/api/groups/not-an-object-id')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('PATCH /api/groups/:groupId by member (not owner) returns 403 FORBIDDEN', async () => {
    const owner = await createUserWithToken('own@example.com', 'Owner');
    const member = await createUserWithToken('mem@example.com', 'Member');

    const created = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Shared Trip' });

    await Membership.create({
      group: created.body.group._id,
      user: member.user._id,
      role: 'member',
      displayName: 'Member',
    });

    const res = await request(app)
      .patch(`/api/groups/${created.body.group._id}`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ name: 'Hacked Name' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('PATCH /api/groups/:groupId by owner updates the group name', async () => {
    const { token } = await createUserWithToken('up@example.com', 'Owner');

    const created = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Old Name' });

    const res = await request(app)
      .patch(`/api/groups/${created.body.group._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'New Name' });

    expect(res.status).toBe(200);
    expect(res.body.group.name).toBe('New Name');
  });

  it('PATCH baseCurrency when an Expense exists returns 409 CURRENCY_LOCKED', async () => {
    const { user, token } = await createUserWithToken('lock@example.com', 'Owner');

    const created = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Euro Trip', baseCurrency: 'EUR' });

    await Expense.create({
      group: created.body.group._id,
      description: 'Train ticket',
      amountMinor: 5000,
      currency: 'EUR',
      exchangeRate: '1',
      rateDate: new Date('2026-01-15T00:00:00.000Z'),
      rateProvider: 'frankfurter',
      amountBaseMinor: 5000,
      paidBy: user._id,
      splitType: 'equal',
      spentOn: new Date('2026-01-15'),
      createdBy: user._id,
    });

    const res = await request(app)
      .patch(`/api/groups/${created.body.group._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ baseCurrency: 'USD' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CURRENCY_LOCKED');
  });
});
