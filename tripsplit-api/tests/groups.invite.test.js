import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Group } from '../src/models/Group.js';
import { Membership } from '../src/models/Membership.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { registerUser } from '../src/modules/auth/service.js';
import { signAccessToken } from '../src/modules/auth/tokens.js';
import app from '../src/app.js';

describe('Group invites (join and regenerate)', () => {
  let replSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await connectDb(replSet.getUri());
    await Promise.all([User.init(), Group.init(), Membership.init(), AuditLog.init()]);
  }, 60000);

  afterEach(async () => {
    await Promise.all([
      AuditLog.deleteMany({}),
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

  async function createTestGroup(token, name = 'Trip') {
    const res = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${token}`)
      .send({ name });
    return res.body.group;
  }

  it('POST /api/groups/join adds user as member and returns 201', async () => {
    const owner = await createUserWithToken('owner@example.com', 'Owner');
    const joiner = await createUserWithToken('joiner@example.com', 'Joiner');
    const group = await createTestGroup(owner.token);

    const res = await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${joiner.token}`)
      .send({ inviteCode: group.inviteCode, displayName: 'Joiner Nick' });

    expect(res.status).toBe(201);
    expect(res.body.group._id).toBe(group._id);
    expect(res.body.membership.role).toBe('member');
    expect(res.body.membership.displayName).toBe('Joiner Nick');
  });

  it('POST /api/groups/join twice is idempotent (returns 200 and preserves displayName)', async () => {
    const owner = await createUserWithToken('owner2@example.com', 'Owner');
    const joiner = await createUserWithToken('joiner2@example.com', 'Joiner');
    const group = await createTestGroup(owner.token);

    const first = await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${joiner.token}`)
      .send({ inviteCode: group.inviteCode, displayName: 'First Name' });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${joiner.token}`)
      .send({ inviteCode: group.inviteCode, displayName: 'Changed Name' });

    expect(second.status).toBe(200);
    expect(second.body.membership.displayName).toBe('First Name');

    const count = await Membership.countDocuments({ group: group._id, user: joiner.user._id });
    expect(count).toBe(1);
  });

  it('handles concurrent POST /api/groups/join requests without duplicate membership', async () => {
    const owner = await createUserWithToken('owner3@example.com', 'Owner');
    const joiner = await createUserWithToken('joiner3@example.com', 'Joiner');
    const group = await createTestGroup(owner.token);

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/groups/join')
        .set('Authorization', `Bearer ${joiner.token}`)
        .send({ inviteCode: group.inviteCode, displayName: 'Concurrent' }),
      request(app)
        .post('/api/groups/join')
        .set('Authorization', `Bearer ${joiner.token}`)
        .send({ inviteCode: group.inviteCode, displayName: 'Concurrent' }),
    ]);

    expect([r1.status, r2.status].sort()).toEqual([200, 201]);
    const count = await Membership.countDocuments({ group: group._id, user: joiner.user._id });
    expect(count).toBe(1);
  });

  it('returns 404 NOT_FOUND for unknown or archived invite codes with the same message', async () => {
    const owner = await createUserWithToken('owner4@example.com', 'Owner');
    const joiner = await createUserWithToken('joiner4@example.com', 'Joiner');
    const archivedGroup = await createTestGroup(owner.token, 'Archived Trip');
    await Group.updateOne({ _id: archivedGroup._id }, { $set: { isArchived: true } });

    const unknownRes = await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${joiner.token}`)
      .send({ inviteCode: 'AbCdEf1234', displayName: 'Joiner' });

    const archivedRes = await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${joiner.token}`)
      .send({ inviteCode: archivedGroup.inviteCode, displayName: 'Joiner' });

    expect(unknownRes.status).toBe(404);
    expect(archivedRes.status).toBe(404);
    expect(unknownRes.body.error.code).toBe('NOT_FOUND');
    expect(archivedRes.body.error.code).toBe('NOT_FOUND');
    expect(unknownRes.body.error.message).toBe(archivedRes.body.error.message);
  });

  it('returns 400 VALIDATION_ERROR for malformed inviteCode or empty displayName', async () => {
    const joiner = await createUserWithToken('joiner5@example.com', 'Joiner');

    const res = await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${joiner.token}`)
      .send({ inviteCode: 'short', displayName: '' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/groups/:groupId/invites/regenerate is forbidden for non-owner members', async () => {
    const owner = await createUserWithToken('owner6@example.com', 'Owner');
    const member = await createUserWithToken('member6@example.com', 'Member');
    const group = await createTestGroup(owner.token);

    await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ inviteCode: group.inviteCode, displayName: 'Member' });

    const res = await request(app)
      .post(`/api/groups/${group._id}/invites/regenerate`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('POST /api/groups/:groupId/invites/regenerate updates code, invalidates old code, and writes masked AuditLog', async () => {
    const owner = await createUserWithToken('owner7@example.com', 'Owner');
    const joiner = await createUserWithToken('joiner7@example.com', 'Joiner');
    const group = await createTestGroup(owner.token);
    const oldCode = group.inviteCode;

    const regenRes = await request(app)
      .post(`/api/groups/${group._id}/invites/regenerate`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(regenRes.status).toBe(200);
    expect(regenRes.body.inviteCode).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(regenRes.body.inviteCode).not.toBe(oldCode);

    const oldJoin = await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${joiner.token}`)
      .send({ inviteCode: oldCode, displayName: 'Late Joiner' });
    expect(oldJoin.status).toBe(404);

    const log = await AuditLog.findOne({ group: group._id, action: 'invite_regenerate' }).lean();
    expect(log).not.toBeNull();
    expect(log.before.inviteCode).toBe(`****${oldCode.slice(-4)}`);
    expect(log.after.inviteCode).toBe(`****${regenRes.body.inviteCode.slice(-4)}`);
    expect(JSON.stringify(log)).not.toContain(regenRes.body.inviteCode);
  });
});
