import {
  accounts,
  buildApp,
  clientFor,
  fixtures,
  membershipOf,
  ORG,
  prismaMock,
  sessionCookie,
  useUserDirectory,
} from "./support";
import { verifySession } from "../services/auth";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const app = buildApp();
const asMember = clientFor(app, accounts.member);
const asAdmin = clientFor(app, accounts.admin);

beforeEach(() => useUserDirectory());

/** The organisation recorded in a response's session cookie, if it set one. */
const cookieOrganization = (headers: Record<string, unknown>) => {
  const cookie = ([] as string[])
    .concat((headers["set-cookie"] as string[]) ?? [])
    .find((c) => c.startsWith("inframind_session="));
  if (!cookie) return undefined;
  const token = decodeURIComponent(cookie.split(";")[0].split("=")[1]);
  return verifySession(token)?.organizationId;
};

/** A second organisation the member also belongs to. */
const OTHER = { id: "org2", name: "Globex", createdAt: ORG.createdAt };
const memberInOther = {
  ...membershipOf(accounts.member, "VIEWER"),
  id: "mbr_member_org2",
  organizationId: OTHER.id,
  organization: OTHER,
};

describe("isolation between organisations", () => {
  it("scopes every lookup to the current organisation", async () => {
    prismaMock.server.findFirst.mockResolvedValue(null);
    await asMember.get("/api/servers/s-in-org2").expect(404);
    expect(prismaMock.server.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "s-in-org2", organizationId: ORG.id },
      }),
    );
  });

  it("never writes to another organisation's records", async () => {
    prismaMock.server.count.mockResolvedValue(0);
    prismaMock.alert.count.mockResolvedValue(0);
    prismaMock.webhook.findFirst.mockResolvedValue(null);

    await asMember
      .put("/api/servers/s-in-org2")
      .send({ name: "x" })
      .expect(404);
    await asMember.delete("/api/servers/s-in-org2").expect(404);
    await asMember
      .put("/api/alerts/a-in-org2")
      .send({ status: "RESOLVED" })
      .expect(404);
    await asAdmin.delete("/api/webhooks/w-in-org2").expect(404);

    expect(prismaMock.server.update).not.toHaveBeenCalled();
    expect(prismaMock.server.delete).not.toHaveBeenCalled();
    expect(prismaMock.alert.update).not.toHaveBeenCalled();
    expect(prismaMock.webhook.delete).not.toHaveBeenCalled();
  });

  it("creates records in the current organisation", async () => {
    prismaMock.webhook.create.mockResolvedValue(fixtures.webhook);
    await asAdmin
      .post("/api/webhooks")
      .send({ name: "Slack", url: fixtures.webhook.url, events: "all" })
      .expect(201);
    expect(prismaMock.webhook.create.mock.calls[0][0].data.organizationId).toBe(
      ORG.id,
    );
  });

  it("uses the role from the current organisation's membership", async () => {
    // A VIEWER in org2 cannot write there, whatever their role in org1.
    prismaMock.membership.findUnique.mockResolvedValue(memberInOther);
    await clientFor(app)
      .post("/api/servers")
      .set("Cookie", sessionCookie(accounts.member.id, OTHER.id))
      .send({ name: "x", hostName: "y" })
      .expect(403);
  });

  it("falls back to another organisation when the session's one is gone", async () => {
    // The cookie names org-gone, which the member no longer belongs to.
    const res = await clientFor(app)
      .get("/api/auth/me")
      .set("Cookie", sessionCookie(accounts.member.id, "org-gone"))
      .expect(200);
    expect(res.body.data.organization.id).toBe(ORG.id);
  });
});

describe("a user with no organisation", () => {
  beforeEach(() => {
    prismaMock.membership.findUnique.mockResolvedValue(null);
    prismaMock.membership.findFirst.mockResolvedValue(null);
    prismaMock.membership.findMany.mockResolvedValue([]);
  });

  it("can read their session, with no organisation", async () => {
    const res = await asMember.get("/api/auth/me").expect(200);
    expect(res.body.data).toMatchObject({
      id: accounts.member.id,
      role: null,
      organization: null,
      organizations: [],
    });
  });

  it("is refused everything that needs an organisation", async () => {
    const res = await asMember.get("/api/servers").expect(403);
    expect(res.body.error).toBe("Create or join an organisation first");
    await asMember.post("/api/auth/socket-token").expect(403);
  });

  it("can create an organisation, becoming its owner", async () => {
    const created = {
      ...membershipOf(accounts.member, "SUPER_ADMIN"),
      organizationId: "org-new",
      organization: {
        id: "org-new",
        name: "Initech",
        createdAt: ORG.createdAt,
      },
    };
    prismaMock.membership.create.mockResolvedValue(created);
    prismaMock.membership.findMany.mockResolvedValue([created]);

    const res = await asMember
      .post("/api/organizations")
      .send({ name: " Initech " })
      .expect(201);

    expect(prismaMock.membership.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          user: { connect: { id: accounts.member.id } },
          role: "SUPER_ADMIN",
          organization: { create: { name: "Initech" } },
        },
      }),
    );
    expect(res.body.data).toMatchObject({
      role: "SUPER_ADMIN",
      organization: { id: "org-new", name: "Initech" },
    });
    expect(cookieOrganization(res.headers)).toBe("org-new");
  });
});

describe("switching organisation", () => {
  it("switches to an organisation the user belongs to", async () => {
    prismaMock.membership.findUnique.mockImplementation(async ({ where }) =>
      where.userId_organizationId.organizationId === OTHER.id
        ? memberInOther
        : membershipOf(accounts.member),
    );
    prismaMock.membership.findMany.mockResolvedValue([
      membershipOf(accounts.member),
      memberInOther,
    ]);

    const res = await asMember
      .post(`/api/organizations/${OTHER.id}/switch`)
      .expect(200);

    expect(res.body.data).toMatchObject({
      role: "VIEWER",
      organization: { id: OTHER.id, name: OTHER.name },
      organizations: [
        { id: ORG.id, role: "MEMBER" },
        { id: OTHER.id, role: "VIEWER" },
      ],
    });
    expect(cookieOrganization(res.headers)).toBe(OTHER.id);
  });

  it("refuses an organisation the user does not belong to", async () => {
    const res = await asMember
      .post("/api/organizations/org-not-mine/switch")
      .expect(404);
    expect(res.body.error).toBe("Organisation not found");
    expect(cookieOrganization(res.headers)).toBeUndefined();
  });

  it("needs a session", async () => {
    await clientFor(app)
      .post(`/api/organizations/${ORG.id}/switch`)
      .expect(401);
  });
});

describe("renaming the current organisation", () => {
  it("is for admins", async () => {
    prismaMock.organization.update.mockResolvedValue({
      ...ORG,
      name: "Acme 2",
    });
    const res = await asAdmin
      .put("/api/organizations/current")
      .send({ name: "Acme 2" })
      .expect(200);
    expect(res.body.data.name).toBe("Acme 2");
    expect(prismaMock.organization.update).toHaveBeenCalledWith({
      where: { id: ORG.id },
      data: { name: "Acme 2" },
    });

    await asMember
      .put("/api/organizations/current")
      .send({ name: "Mine now" })
      .expect(403);
  });
});

describe("leaving the current organisation", () => {
  // A new client each time: leaving changes the session cookie.
  const leave = (user: { id: string }) =>
    clientFor(app, user).post("/api/organizations/current/leave");

  it("ends the membership and moves the session to another organisation", async () => {
    prismaMock.membership.count.mockResolvedValue(1); // another owner remains
    prismaMock.membership.findFirst.mockResolvedValue(memberInOther);
    prismaMock.membership.findMany.mockResolvedValue([memberInOther]);

    const res = await leave(accounts.member).expect(200);

    expect(prismaMock.membership.deleteMany).toHaveBeenCalledWith({
      where: { organizationId: ORG.id, userId: accounts.member.id },
    });
    expect(res.body.data.organization.id).toBe(OTHER.id);
    expect(cookieOrganization(res.headers)).toBe(OTHER.id);
  });

  it("refuses the only super admin", async () => {
    prismaMock.membership.count.mockImplementation(async ({ where }) =>
      typeof where.userId === "string" ? 1 : 0,
    );
    const res = await leave(accounts.superAdmin).expect(403);
    expect(res.body.error).toMatch(/only super admin/);
    expect(prismaMock.membership.deleteMany).not.toHaveBeenCalled();
  });

  it("leaves someone with no other organisation without one", async () => {
    prismaMock.membership.count.mockResolvedValue(1);
    prismaMock.membership.findFirst.mockResolvedValue(null);
    prismaMock.membership.findMany.mockResolvedValue([]);
    const res = await leave(accounts.member).expect(200);
    expect(res.body.data).toMatchObject({ role: null, organization: null });
  });
});

describe("deleting the current organisation", () => {
  let asSuper: ReturnType<typeof clientFor>;
  beforeEach(() => {
    asSuper = clientFor(app, accounts.superAdmin);
  });

  it("deletes it once its name is typed out", async () => {
    prismaMock.membership.findFirst.mockResolvedValue(null);
    prismaMock.membership.findMany.mockResolvedValue([]);
    const res = await asSuper
      .delete("/api/organizations/current")
      .send({ confirmName: ORG.name })
      .expect(200);
    expect(prismaMock.organization.delete).toHaveBeenCalledWith({
      where: { id: ORG.id },
    });
    expect(res.body.data.organization).toBeNull();
  });

  it("refuses a wrong name", async () => {
    await asSuper
      .delete("/api/organizations/current")
      .send({ confirmName: "acme" })
      .expect(400);
    expect(prismaMock.organization.delete).not.toHaveBeenCalled();
  });

  it("is for super admins", async () => {
    await asAdmin
      .delete("/api/organizations/current")
      .send({ confirmName: ORG.name })
      .expect(403);
    expect(prismaMock.organization.delete).not.toHaveBeenCalled();
  });
});
