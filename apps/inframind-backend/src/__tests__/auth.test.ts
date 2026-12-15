import {
  accounts,
  buildApp,
  clientFor,
  membershipOf,
  ORG,
  prismaMock,
  sessionCookie,
  useUserDirectory,
} from "./support";
import { hashPassword, verifyPassword } from "../services/password";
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
  it("creates an account that owns a new organisation, and starts a session in it", async () => {
    const account = {
      ...accounts.member,
      id: "new",
      email: "new@inframind.io",
      name: "Ada",
    };
    const ownership = membershipOf(account, "SUPER_ADMIN");
    prismaMock.user.create.mockResolvedValue({
      ...ownership.user,
      memberships: [ownership],
    });
    prismaMock.membership.findMany.mockResolvedValue([ownership]);

    const res = await clientFor(app)
      .post("/api/auth/register")
      .send({
        email: " New@Inframind.io ",
        password: PASSWORD,
        name: "Ada",
        role: "VIEWER",
      })
      .expect(201);

    const { data } = prismaMock.user.create.mock.calls[0][0];
    expect(data.email).toBe("new@inframind.io");
    expect(data).not.toHaveProperty("role"); // a role in the body is ignored
    expect(data.memberships).toEqual({
      create: {
        role: "SUPER_ADMIN",
        organization: { create: { name: "Ada's organisation" } },
      },
    });
    expect(data.passwordHash).toMatch(/^scrypt\$/);
    expect(res.body.data).not.toHaveProperty("passwordHash");
    expect(res.body.data).toMatchObject({
      role: "SUPER_ADMIN",
      organization: { id: ORG.id, name: ORG.name },
      organizations: [{ id: ORG.id, role: "SUPER_ADMIN" }],
    });

    const cookie = sessionSetCookie(res.headers);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const token = decodeURIComponent(
      (cookie ?? "").split(";")[0].split("=")[1] ?? "",
    );
    expect(verifySession(token)).toEqual({
      userId: "new",
      organizationId: ORG.id,
      sessionVersion: 0,
    });
  });

  it("names the organisation as asked", async () => {
    const ownership = membershipOf(accounts.member, "SUPER_ADMIN");
    prismaMock.user.create.mockResolvedValue({
      ...ownership.user,
      email: "new@inframind.io",
      memberships: [ownership],
    });
    await clientFor(app)
      .post("/api/auth/register")
      .send({
        email: "new@inframind.io",
        password: PASSWORD,
        organizationName: "Acme Ops",
      })
      .expect(201);
    expect(
      prismaMock.user.create.mock.calls[0][0].data.memberships.create
        .organization,
    ).toEqual({ create: { name: "Acme Ops" } });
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
    expect(res.body.data).toMatchObject({
      id: "member",
      role: "MEMBER",
      organization: { id: ORG.id },
    });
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

  it("refuses a session signed before the last password change", async () => {
    // The member changed their password once: sessionVersion is now 1.
    useUserDirectory({ ...memberWithPassword, sessionVersion: 1 });
    await clientFor(app)
      .get("/api/auth/me")
      .set("Cookie", sessionCookie("member", ORG.id, 0))
      .expect(401);
    await clientFor(app)
      .get("/api/auth/me")
      .set("Cookie", sessionCookie("member", ORG.id, 1))
      .expect(200);
  });

  it("rejects a token signed with another secret", async () => {
    const forged = sessionCookie("member").replace(/\.[^.]+$/, ".forged");
    await clientFor(app).get("/api/auth/me").set("Cookie", forged).expect(401);
  });
});

describe("change password", () => {
  const NEW_PASSWORD = "a-brand-new-password";
  // The update bumps the session version; the mock answers as the database would.
  beforeEach(() =>
    prismaMock.user.update.mockImplementation(async ({ where }) => ({
      ...memberWithPassword,
      id: where.id,
      sessionVersion: 1,
    })),
  );
  const change = (body: object, cookie?: string) => {
    const req = clientFor(app).put("/api/auth/password");
    return (cookie ? req.set("Cookie", cookie) : req).send(body);
  };

  it("needs a session", async () => {
    await change({
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    }).expect(401);
  });

  it("stores a new hash when the current password is right", async () => {
    const res = await change(
      { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
      sessionCookie("member"),
    ).expect(200);
    expect(res.body).toEqual({
      success: true,
      message: "Password changed. You've been signed out everywhere else.",
    });

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { id: "member" },
      omit: { passwordHash: false },
    });
    const [{ where, data }] = prismaMock.user.update.mock.calls[0];
    expect(where).toEqual({ id: "member" });
    expect(await verifyPassword(NEW_PASSWORD, data.passwordHash)).toBe(true);
    expect(await verifyPassword(PASSWORD, data.passwordHash)).toBe(false);
    // Ends every other session...
    expect(data.sessionVersion).toEqual({ increment: 1 });
    // ...but keeps this one: a fresh cookie at the new version, same organisation.
    const token = (sessionSetCookie(res.headers) ?? "")
      .split(";")[0]
      .split("=")[1];
    expect(verifySession(token ?? "")).toEqual({
      userId: "member",
      organizationId: ORG.id,
      sessionVersion: 1,
    });
  });

  it("refuses a wrong current password without signing the user out", async () => {
    const res = await change(
      { currentPassword: "wrong-password", newPassword: NEW_PASSWORD },
      sessionCookie("member"),
    ).expect(400);
    expect(res.body.error).toBe("Current password is incorrect");
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("refuses an account that has no password", async () => {
    await change(
      { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
      sessionCookie("admin"),
    ).expect(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it.each([
    ["is too short", "short"],
    ["is the same as the current one", PASSWORD],
  ])("refuses a new password that %s", async (_why, newPassword) => {
    await change(
      { currentPassword: PASSWORD, newPassword },
      sessionCookie("member"),
    ).expect(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("works for a user who belongs to no organisation", async () => {
    prismaMock.membership.findUnique.mockResolvedValue(null);
    prismaMock.membership.findFirst.mockResolvedValue(null);
    await change(
      { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
      sessionCookie("member", null),
    ).expect(200);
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
    expect(verifySocketToken(token)).toEqual({
      userId: accounts.viewer.id,
      organizationId: ORG.id,
      sessionVersion: 0,
    });

    // Usable for the socket handshake only, never as the session cookie.
    expect(verifySession(token)).toBeNull();
    await clientFor(app)
      .get("/api/auth/me")
      .set("Cookie", `${SESSION_COOKIE}=${token}`)
      .expect(401);
  });
});
