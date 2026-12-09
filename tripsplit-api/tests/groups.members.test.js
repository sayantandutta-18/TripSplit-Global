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

describe('Group members, leave, ownership transfer, and soft delete', () => {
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

  async function setupGroupWithMember() {
    const owner = await createUserWithToken(`owner.${Date.now()}.${Math.random()}@example.com`, 'Owner');
    const member = await createUserWithToken(`member.${Date.now()}.${Math.random()}@example.com`, 'Member');

    const groupRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Trip' });
    const group = groupRes.body.group;

    await request(app)
      .post('/api/groups/join')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ inviteCode: group.inviteCode, displayName: 'Member Nick' });

    return { owner, member, group };
  }

  it('owner lists members without inviteCode or email', async () => {
    const { owner, group } = await setupGroupWithMember();

    const res = await request(app)
      .get(`/api/groups/${group._id}/members`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.nextCursor).toBeNull();
    expect(JSON.stringify(res.body)).not.toContain(group.inviteCode);
    expect(res.body.items[0].email).toBeUndefined();
  });

  it('non-member listing members returns 404 NOT_FOUND', async () => {
    const { group } = await setupGroupWithMember();
    const outsider = await createUserWithToken('outsider@example.com');

    const res = await request(app)
      .get(`/api/groups/${group._id}/members`)
      .set('Authorization', `Bearer ${outsider.token}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('owner removes a member and writes AuditLog member_remove', async () => {
    const { owner, member, group } = await setupGroupWithMember();

    const res = await request(app)
      .delete(`/api/groups/${group._id}/members/${member.user._id}`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(res.status).toBe(200);
    const exists = await Membership.exists({ group: group._id, user: member.user._id });
    expect(exists).toBeNull();

    const log = await AuditLog.findOne({ group: group._id, action: 'member_remove' }).lean();
    expect(log).not.toBeNull();
    expect(log.before.userId).toBe(String(member.user._id));
    expect(log.after).toBeNull();
  });

  it('owner trying to remove themselves returns 409 OWNER_CANNOT_BE_REMOVED', async () => {
    const { owner, group } = await setupGroupWithMember();

    const res = await request(app)
      .delete(`/api/groups/${group._id}/members/${owner.user._id}`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('OWNER_CANNOT_BE_REMOVED');
  });

  it('member trying to remove another member returns 403 FORBIDDEN', async () => {
    const { owner, member, group } = await setupGroupWithMember();

    const res = await request(app)
      .delete(`/api/groups/${group._id}/members/${owner.user._id}`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('member leaves group and membership is deleted', async () => {
    const { member, group } = await setupGroupWithMember();

    const res = await request(app)
      .post(`/api/groups/${group._id}/leave`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(200);
    const exists = await Membership.exists({ group: group._id, user: member.user._id });
    expect(exists).toBeNull();
  });

  it('owner trying to leave returns 409 OWNER_MUST_TRANSFER', async () => {
    const { owner, group } = await setupGroupWithMember();

    const res = await request(app)
      .post(`/api/groups/${group._id}/leave`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('OWNER_MUST_TRANSFER');
  });

  it('owner transfers ownership, swaps roles, writes AuditLog, and old owner gets 403 on owner actions', async () => {
    const { owner, member, group } = await setupGroupWithMember();

    const res = await request(app)
      .post(`/api/groups/${group._id}/transfer-ownership`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: member.user._id });

    expect(res.status).toBe(200);

    const [oldOwnerMem, newOwnerMem] = await Promise.all([
      Membership.findOne({ group: group._id, user: owner.user._id }),
      Membership.findOne({ group: group._id, user: member.user._id }),
    ]);
    expect(oldOwnerMem.role).toBe('member');
    expect(newOwnerMem.role).toBe('owner');

    const log = await AuditLog.findOne({ group: group._id, action: 'role_change' }).lean();
    expect(log).not.toBeNull();
    expect(log.before.actor.role).toBe('owner');
    expect(log.after.target.role).toBe('owner');

    const forbiddenRes = await request(app)
      .delete(`/api/groups/${group._id}/members/${member.user._id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.error.code).toBe('FORBIDDEN');
  });

  it('transferring ownership to a non-member returns 404 NOT_FOUND', async () => {
    const { owner, group } = await setupGroupWithMember();
    const outsider = await createUserWithToken('outsider2@example.com');

    const res = await request(app)
      .post(`/api/groups/${group._id}/transfer-ownership`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: outsider.user._id });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('transferring ownership to self returns 400 VALIDATION_ERROR', async () => {
    const { owner, group } = await setupGroupWithMember();

    const res = await request(app)
      .post(`/api/groups/${group._id}/transfer-ownership`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: owner.user._id });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('owner soft-deletes group (204), preserves memberships, and hides group from GET / and GET /:groupId', async () => {
    const { owner, member, group } = await setupGroupWithMember();

    const delRes = await request(app)
      .delete(`/api/groups/${group._id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delRes.status).toBe(204);

    const dbGroup = await Group.findById(group._id);
    expect(dbGroup.deletedAt).toBeInstanceOf(Date);
    expect(dbGroup.isArchived).toBe(true);

    const memCount = await Membership.countDocuments({ group: group._id });
    expect(memCount).toBe(2);

    const getRes = await request(app)
      .get(`/api/groups/${group._id}`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(getRes.status).toBe(404);
    expect(getRes.body.error.code).toBe('NOT_FOUND');

    const listRes = await request(app)
      .get('/api/groups')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(0);
  });

  it('DELETE /api/groups/:groupId/members/:userId with invalid userId ObjectId returns 404 NOT_FOUND', async () => {
    const { owner, group } = await setupGroupWithMember();

    const res = await request(app)
      .delete(`/api/groups/${group._id}/members/invalid-object-id`)
      .set('Authorization', `Bearer ${owner.token}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
