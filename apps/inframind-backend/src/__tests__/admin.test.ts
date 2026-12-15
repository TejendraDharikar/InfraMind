import {
  accounts,
  buildApp,
  clientFor,
  fixtures,
  implementationOf,
  ISO,
  membershipOf,
  prismaMock,
  useUserDirectory,
} from "./support";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const app = buildApp();
const asSuper = clientFor(app, accounts.superAdmin);
const asAdmin = clientFor(app, accounts.admin);
const asMember = clientFor(app, accounts.member);
const { project, subscription } = fixtures;

beforeEach(() => useUserDirectory());

describe("users (members of the current organisation)", () => {
  it("lists the organisation's members with their roles", async () => {
    prismaMock.membership.findMany.mockResolvedValue([
      membershipOf(accounts.admin),
    ]);
    const res = await asAdmin.get("/api/users").expect(200);
    expect(res.body).toMatchObject({
      success: true,
      data: [
        {
          id: accounts.admin.id,
          email: accounts.admin.email,
          name: accounts.admin.name,
          role: accounts.admin.role,
          createdAt: "2026-11-01T00:00:00.000Z",
        },
      ],
    });
    expect(res.body.data[0]).not.toHaveProperty("sessionVersion");
    expect(prismaMock.membership.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: "org1" } }),
    );
  });

  it("is closed to MEMBER and to anonymous callers", async () => {
    await asMember.get("/api/users").expect(403);
    await clientFor(app).get("/api/users").expect(401);
  });

  it("returns 404 for someone who is not a member", async () => {
    const res = await asAdmin.get("/api/users/nope").expect(404);
    expect(res.body).toEqual({ success: false, error: "User not found" });
  });

  it("creates a new account as a member, with a hashed password, defaulting role to MEMBER", async () => {
    prismaMock.user.create.mockResolvedValue({
      ...accounts.member,
      email: "new@inframind.io",
    });
    const res = await asAdmin
      .post("/api/users")
      .send({ email: "New@Inframind.io", password: "correct-horse" })
      .expect(201);
    const { data } = prismaMock.user.create.mock.calls[0][0];
    expect(data).toMatchObject({
      email: "new@inframind.io",
      memberships: { create: { organizationId: "org1", role: "MEMBER" } },
    });
    expect(data.passwordHash).toMatch(/^scrypt\$/);
    expect(data).not.toHaveProperty("password");
    expect(res.body.data.role).toBe("MEMBER");
  });

  it("needs a password to create a new account", async () => {
    const res = await asAdmin
      .post("/api/users")
      .send({ email: "new@inframind.io" })
      .expect(400);
    expect(res.body.error).toBe(
      "A password is required to create a new account",
    );
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it("adds an existing account by email without touching its password", async () => {
    const outsider = {
      id: "outsider",
      email: "outsider@inframind.io",
      name: "Out",
      createdAt: new Date("2026-11-01T00:00:00.000Z"),
      sessionVersion: 0,
    };
    // An account that exists but is not a member of this organisation.
    const directory = implementationOf(prismaMock.user.findUnique);
    prismaMock.user.findUnique.mockImplementation(async (args) =>
      args.where.email === outsider.email ? outsider : directory(args),
    );
    prismaMock.membership.create.mockResolvedValue({
      ...membershipOf({ ...outsider, role: "VIEWER" }),
      user: outsider,
    });
    const res = await asAdmin
      .post("/api/users")
      .send({
        email: "outsider@inframind.io",
        password: "ignored-password",
        role: "VIEWER",
      })
      .expect(201);
    expect(prismaMock.membership.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { userId: "outsider", organizationId: "org1", role: "VIEWER" },
      }),
    );
    expect(prismaMock.user.create).not.toHaveBeenCalled();
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(res.body.data).toMatchObject({ id: "outsider", role: "VIEWER" });
  });

  it("refuses to add someone who is already a member", async () => {
    const res = await asAdmin
      .post("/api/users")
      .send({ email: "member@inframind.io", password: "correct-horse" })
      .expect(409);
    expect(res.body.error).toBe(
      "This person is already a member of the organisation",
    );
  });

  it("rejects an invalid email with 400 and details", async () => {
    const res = await asAdmin
      .post("/api/users")
      .send({ email: "not-an-email", password: "correct-horse" })
      .expect(400);
    expect(res.body.error).toBe("Validation failed");
    expect(res.body.details.body[0].path).toEqual(["email"]);
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });

  it("stops an ADMIN from adding or promoting to ADMIN", async () => {
    await asAdmin
      .post("/api/users")
      .send({
        email: "x@inframind.io",
        password: "correct-horse",
        role: "ADMIN",
      })
      .expect(403);
    await asAdmin.put("/api/users/member").send({ role: "ADMIN" }).expect(403);
    expect(prismaMock.user.create).not.toHaveBeenCalled();
    expect(prismaMock.membership.update).not.toHaveBeenCalled();
  });

  it("lets a SUPER_ADMIN promote a MEMBER to ADMIN, on the membership", async () => {
    prismaMock.membership.update.mockResolvedValue(
      membershipOf(accounts.member, "ADMIN"),
    );
    const res = await asSuper
      .put("/api/users/member")
      .send({ role: "ADMIN" })
      .expect(200);
    expect(res.body.data.role).toBe("ADMIN");
    expect(prismaMock.membership.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "mbr_member" },
        data: { role: "ADMIN" },
      }),
    );
  });

  it("stops admins from changing another member's name or email", async () => {
    const res = await asSuper
      .put("/api/users/member")
      .send({ email: "taken-over@evil.example" })
      .expect(403);
    expect(res.body.error).toBe("You can only change another member's role");
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("stops an ADMIN from managing a SUPER_ADMIN", async () => {
    await asAdmin.put("/api/users/super").send({ role: "VIEWER" }).expect(403);
    await asAdmin.delete("/api/users/super").expect(403);
  });

  it("lets members rename themselves but not change their own role", async () => {
    prismaMock.user.update.mockResolvedValue({
      ...accounts.admin,
      name: "Ada",
    });
    const res = await asAdmin
      .put("/api/users/admin")
      .send({ name: "Ada" })
      .expect(200);
    expect(res.body.data).toMatchObject({ name: "Ada", role: "ADMIN" });
    await asAdmin.put("/api/users/admin").send({ role: "VIEWER" }).expect(403);
  });

  it("refuses to remove yourself", async () => {
    const res = await asSuper.delete("/api/users/super").expect(403);
    expect(res.body.error).toBe(
      "You cannot remove yourself from the organisation",
    );
  });

  it("removes a member ranked below you, keeping their account", async () => {
    prismaMock.membership.delete.mockResolvedValue(
      membershipOf(accounts.viewer),
    );
    await asAdmin.delete("/api/users/viewer").expect(200);
    expect(prismaMock.membership.delete).toHaveBeenCalledWith({
      where: { id: "mbr_viewer" },
    });
    expect(prismaMock.user.delete).not.toHaveBeenCalled();
  });
});

describe("projects", () => {
  it("lists projects with their owner", async () => {
    prismaMock.project.findMany.mockResolvedValue([
      { ...project, owner: accounts.member },
    ]);
    const res = await asMember.get("/api/projects").expect(200);
    expect(res.body.data[0].owner.email).toBe(accounts.member.email);
  });

  it("returns 404 for an unknown project", async () => {
    prismaMock.project.findFirst.mockResolvedValue(null);
    await asMember.get("/api/projects/nope").expect(404);
  });

  it("creates a project owned by the signed-in user", async () => {
    prismaMock.project.create.mockResolvedValue(project);
    await asMember
      .post("/api/projects")
      .send({ name: "Core", ownerId: "someone-else" })
      .expect(201);
    expect(prismaMock.project.create).toHaveBeenCalledWith({
      data: { name: "Core", ownerId: "member", organizationId: "org1" },
    });
  });

  it("is read-only for VIEWER", async () => {
    await clientFor(app, accounts.viewer)
      .post("/api/projects")
      .send({ name: "Core" })
      .expect(403);
  });

  it("lets the owner rename and delete their project", async () => {
    prismaMock.project.findFirst.mockResolvedValue({
      ...project,
      ownerId: "member",
    });
    prismaMock.project.update.mockResolvedValue({ ...project, name: "Edge" });
    prismaMock.project.delete.mockResolvedValue(project);
    await asMember.put("/api/projects/p1").send({ name: "Edge" }).expect(200);
    await asMember.delete("/api/projects/p1").expect(200);
  });

  it("stops a MEMBER from touching someone else's project", async () => {
    prismaMock.project.findFirst.mockResolvedValue({
      ...project,
      ownerId: "admin",
    });
    await asMember.delete("/api/projects/p1").expect(403);
    expect(prismaMock.project.delete).not.toHaveBeenCalled();
  });

  it("lets an ADMIN manage anyone's project", async () => {
    prismaMock.project.findFirst.mockResolvedValue({
      ...project,
      ownerId: "member",
    });
    prismaMock.project.delete.mockResolvedValue(project);
    await asAdmin.delete("/api/projects/p1").expect(200);
  });
});

describe("subscriptions", () => {
  it("lists subscriptions for admins only", async () => {
    prismaMock.subscription.findMany.mockResolvedValue([subscription]);
    const res = await asAdmin.get("/api/subscriptions").expect(200);
    expect(res.body.data[0]).toMatchObject({ plan: "PRO", endsAt: null });
    await asMember.get("/api/subscriptions").expect(403);
  });

  it("starts a subscription for the organisation as ACTIVE", async () => {
    prismaMock.subscription.create.mockResolvedValue(subscription);
    await asAdmin
      .post("/api/subscriptions")
      .send({ plan: "PRO", endsAt: ISO })
      .expect(201);
    expect(prismaMock.subscription.create).toHaveBeenCalledWith({
      data: {
        organizationId: "org1",
        plan: "PRO",
        status: "ACTIVE",
        endsAt: new Date(ISO),
      },
    });
  });

  it("rejects an unknown plan", async () => {
    await asAdmin
      .post("/api/subscriptions")
      .send({ plan: "PLATINUM" })
      .expect(400);
  });

  it("cancels a subscription", async () => {
    prismaMock.subscription.count.mockResolvedValue(1);
    prismaMock.subscription.update.mockResolvedValue({
      ...subscription,
      status: "CANCELLED",
      endsAt: new Date(),
    });
    const res = await asAdmin.delete("/api/subscriptions/sub1").expect(200);
    expect(res.body.data.status).toBe("CANCELLED");
  });
});
