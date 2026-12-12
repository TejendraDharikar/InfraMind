import { buildApp, clientFor, useUserDirectory } from './support';

jest.mock('../db', () => ({
  __esModule: true,
  default: jest.requireActual('./support').prismaMock,
}));

// Read when the router module loads, inside buildApp().
process.env.AUTH_RATE_LIMIT = '3';
const app = buildApp();

beforeEach(() => useUserDirectory());

it('throttles repeated login attempts with 429', async () => {
  const attempt = () =>
    clientFor(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@inframind.io', password: 'guess-guess' });

  for (let i = 0; i < 3; i++) await attempt().expect(401);

  const res = await attempt().expect(429);
  expect(res.body).toEqual({
    success: false,
    error: 'Too many attempts, please try again later',
  });
});
