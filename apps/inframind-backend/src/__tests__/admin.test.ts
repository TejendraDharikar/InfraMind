import supertest from 'supertest';
import { buildApp, fixtures, ISO, prismaError, prismaMock } from './support';

jest.mock('../db', () => ({
  __esModule: true,
  default: jest.requireActual('./support').prismaMock,
}));

const api = supertest(buildApp());
const { user, project, subscription } = fixtures;

describe('users', () => {
  it('lists users in the envelope with ISO dates', async () => {
    prismaMock.user.findMany.mockResolvedValue([user]);
    const res = await api.get('/api/users').expect(200);
    expect(res.body).toMatchObject({
      success: true,
      data: [{ ...user, createdAt: ISO }],
    });
  });

  it('returns 404 for an unknown user', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await api.get('/api/users/nope').expect(404);
    expect(res.body).toEqual({ success: false, error: 'User not found' });
  });

  it('creates a user, defaulting role to MEMBER', async () => {
    prismaMock.user.create.mockResolvedValue({ ...user, role: 'MEMBER' });
    await api
      .post('/api/users')
      .send({ email: 'new@inframind.io' })
      .expect(201);
    expect(prismaMock.user.create).toHaveBeenCalledWith({
      data: { email: 'new@inframind.io', role: 'MEMBER' },
    });
  });

  it('rejects an invalid email with 400 and details', async () => {
    const res = await api
      .post('/api/users')
      .send({ email: 'not-an-email' })
      .expect(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toBe('Validation failed');
    expect(res.body.details.body[0].path).toEqual(['email']);
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it('maps a duplicate email to 409', async () => {
    prismaMock.user.create.mockRejectedValue(
      prismaError('P2002', { target: ['email'] }),
    );
    const res = await api
      .post('/api/users')
      .send({ email: 'admin@inframind.io' })
      .expect(409);
    expect(res.body.details).toEqual(['email']);
  });

  it('updates a user', async () => {
    prismaMock.user.update.mockResolvedValue({ ...user, name: 'Root' });
    const res = await api
      .put('/api/users/u1')
      .send({ name: 'Root' })
      .expect(200);
    expect(res.body.data.name).toBe('Root');
  });

  it('maps updating a missing user to 404', async () => {
    prismaMock.user.update.mockRejectedValue(prismaError('P2025'));
    await api.put('/api/users/nope').send({ name: 'x' }).expect(404);
  });

  it('deletes a user', async () => {
    prismaMock.user.delete.mockResolvedValue(user);
    await api.delete('/api/users/u1').expect(200);
    expect(prismaMock.user.delete).toHaveBeenCalledWith({
      where: { id: 'u1' },
    });
  });
});

describe('projects', () => {
  it('lists projects with their owner', async () => {
    prismaMock.project.findMany.mockResolvedValue([
      { ...project, owner: user },
    ]);
    const res = await api.get('/api/projects').expect(200);
    expect(res.body.data[0].owner.email).toBe(user.email);
  });

  it('returns 404 for an unknown project', async () => {
    prismaMock.project.findUnique.mockResolvedValue(null);
    await api.get('/api/projects/nope').expect(404);
  });

  it('creates a project', async () => {
    prismaMock.project.create.mockResolvedValue(project);
    await api
      .post('/api/projects')
      .send({ name: 'Core', ownerId: 'u1' })
      .expect(201);
  });

  it('maps an unknown owner to 400', async () => {
    prismaMock.project.create.mockRejectedValue(prismaError('P2003'));
    const res = await api
      .post('/api/projects')
      .send({ name: 'Core', ownerId: 'ghost' })
      .expect(400);
    expect(res.body.error).toBe('Referenced record does not exist');
  });

  it('updates and deletes a project', async () => {
    prismaMock.project.update.mockResolvedValue({ ...project, name: 'Edge' });
    prismaMock.project.delete.mockResolvedValue(project);
    await api.put('/api/projects/p1').send({ name: 'Edge' }).expect(200);
    await api.delete('/api/projects/p1').expect(200);
  });
});

describe('subscriptions', () => {
  it('lists subscriptions', async () => {
    prismaMock.subscription.findMany.mockResolvedValue([subscription]);
    const res = await api.get('/api/subscriptions').expect(200);
    expect(res.body.data[0]).toMatchObject({ plan: 'PRO', endsAt: null });
  });

  it('starts a subscription as ACTIVE', async () => {
    prismaMock.subscription.create.mockResolvedValue(subscription);
    await api
      .post('/api/subscriptions')
      .send({ userId: 'u1', plan: 'PRO', endsAt: ISO })
      .expect(201);
    expect(prismaMock.subscription.create).toHaveBeenCalledWith({
      data: {
        userId: 'u1',
        plan: 'PRO',
        status: 'ACTIVE',
        endsAt: new Date(ISO),
      },
    });
  });

  it('rejects an unknown plan', async () => {
    await api
      .post('/api/subscriptions')
      .send({ userId: 'u1', plan: 'PLATINUM' })
      .expect(400);
  });

  it('cancels a subscription', async () => {
    prismaMock.subscription.update.mockResolvedValue({
      ...subscription,
      status: 'CANCELLED',
      endsAt: new Date(),
    });
    const res = await api.delete('/api/subscriptions/sub1').expect(200);
    expect(res.body.data.status).toBe('CANCELLED');
    expect(prismaMock.subscription.update.mock.calls[0][0].data.status).toBe(
      'CANCELLED',
    );
  });
});
