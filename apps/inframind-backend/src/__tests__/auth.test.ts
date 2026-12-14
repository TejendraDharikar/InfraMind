import {
  accounts,
  buildApp,
  clientFor,
  prismaMock,
  sessionCookie,
  useUserDirectory,
} from "./support";
import { hashPassword } from "../services/password";
import {
  SESSION_COOKIE,
  verifySession,
  verifySocketToken,
} from "../services/auth";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const app = buildApp();
const PASSWORD = "correct-horse-battery";

let memberWithPassword: typeof accounts.member & { passwordHash: string };

beforeAll(async () => {
  memberWithPassword = {
    ...accounts.member,
    passwordHash: await hashPassword(PASSWORD),
  };
});

beforeEach(() => useUserDirectory(memberWithPassword));

/** The Set-Cookie header for the session cookie, if any. */
const sessionSetCookie = (headers: Record<string, unknown>) =>
  ([] as string[])
    .concat((headers["set-cookie"] as string[]) ?? [])
    .find((c) => c.startsWith("inframind_session="));

describe("register", () => {
  it("creates a MEMBER with a hashed password and starts a session", async () => {
    const created = {
      ...accounts.member,
      id: "new",
      email: "new@inframind.io",
    };
    prismaMock.user.create.mockResolvedValue(created);

    const res = await clientFor(app)
      .post("/api/auth/register")
      .send({
        email: " New@Inframind.io ",
        password: PASSWORD,
        role: "SUPER_ADMIN",
      })
      .expect(201);

    const { data } = prismaMock.user.create.mock.calls[0][0];
    expect(data.email).toBe("new@inframind.io");
    expect(data.role).toBe("MEMBER"); // a role in the body is ignored
    expect(data.passwordHash).toMatch(/^scrypt\$/);
    expect(res.body.data).not.toHaveProperty("passwordHash");

    const cookie = sessionSetCookie(res.headers);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  it("refuses an email that is already registered", async () => {
    const res = await clientFor(app)
      .post("/api/auth/register")
      .send({ email: accounts.member.email, password: PASSWORD })
      .expect(409);
    expect(res.body.error).toBe("An account with this email already exists");
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it("refuses a short password", async () => {
    const res = await clientFor(app)
      .post("/api/auth/register")
      .send({ email: "x@inframind.io", password: "short" })
      .expect(400);
    expect(res.body.details.body[0].message).toBe(
      "Password must be at least 8 characters",
    );
  });
});

describe("login", () => {
  it("starts a session with the right password", async () => {
    const res = await clientFor(app)
      .post("/api/auth/login")
      .send({ email: "MEMBER@inframind.io", password: PASSWORD })
      .expect(200);
    expect(res.body.data).toMatchObject({ id: "member", role: "MEMBER" });
    expect(res.body.data).not.toHaveProperty("passwordHash");
    expect(sessionSetCookie(res.headers)).toBeDefined();
    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { email: "member@inframind.io" },
      omit: { passwordHash: false },
    });
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = await clientFor(app)
      .post("/api/auth/login")
      .send({ email: accounts.member.email, password: "wrong-password" })
      .expect(401);
    const unknown = await clientFor(app)
      .post("/api/auth/login")
      .send({ email: "nobody@inframind.io", password: "wrong-password" })
      .expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error).toBe("Invalid email or password");
    expect(sessionSetCookie(wrong.headers)).toBeUndefined();
  });

  it("refuses accounts without a password", async () => {
    // accounts.admin has no passwordHash (e.g. created before auth existed)
    await clientFor(app)
      .post("/api/auth/login")
      .send({ email: accounts.admin.email, password: PASSWORD })
      .expect(401);
  });
});

describe("a full session", () => {
  it("logs in, reads /me with the cookie, logs out", async () => {
    const agent = clientFor(app);
    await agent
      .post("/api/auth/login")
      .send({ email: accounts.member.email, password: PASSWORD })
      .expect(200);

    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body.data.email).toBe(accounts.member.email);

    const out = await agent.post("/api/auth/logout").expect(200);
    expect(sessionSetCookie(out.headers)).toMatch(/Expires=Thu, 01 Jan 1970/);
    await agent.get("/api/auth/me").expect(401);
  });
});

describe("me", () => {
  it("needs a session", async () => {
    await clientFor(app).get("/api/auth/me").expect(401);
  });

  it("rejects a token signed with another secret", async () => {
    const forged = sessionCookie("member").replace(/\.[^.]+$/, ".forged");
    await clientFor(app).get("/api/auth/me").set("Cookie", forged).expect(401);
  });
});

describe("socket token", () => {
  it("needs a session", async () => {
    await clientFor(app).post("/api/auth/socket-token").expect(401);
  });

  it("issues a short-lived token that is not a session", async () => {
    const res = await clientFor(app, accounts.viewer)
      .post("/api/auth/socket-token")
      .expect(200);
    expect(res.body.data.expiresIn).toBe(60);
    const { token } = res.body.data;
    expect(verifySocketToken(token)).toBe(accounts.viewer.id);

    // Usable for the socket handshake only, never as the session cookie.
    expect(verifySession(token)).toBeNull();
    await clientFor(app)
      .get("/api/auth/me")
      .set("Cookie", `${SESSION_COOKIE}=${token}`)
      .expect(401);
  });
});
