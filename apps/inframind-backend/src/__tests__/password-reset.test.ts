import { createHash } from "crypto";
import {
  accounts,
  buildApp,
  clientFor,
  membershipOf,
  ORG,
  prismaMock,
  useUserDirectory,
} from "./support";
import { createResetLink } from "../services/password-reset";
import { hashPassword, verifyPassword } from "../services/password";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const app = buildApp();
const { superAdmin, admin, member, viewer } = accounts;
const NEW_PASSWORD = "a-brand-new-password";
const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/** The PasswordReset table: at most one row per user. */
interface Row {
  userId: string;
  tokenHash: string;
  createdById: string | null;
  organizationId: string | null;
  expiresAt: Date;
}
let links: Row[];

beforeEach(() => {
  useUserDirectory();
  links = [];
  prismaMock.passwordReset.upsert.mockImplementation(
    async ({ where, create }) => {
      links = [...links.filter((l) => l.userId !== where.userId), create];
      return create;
    },
  );
  prismaMock.passwordReset.findUnique.mockImplementation(
    async ({ where }) =>
      links.find((l) => l.tokenHash === where.tokenHash) ?? null,
  );
  prismaMock.passwordReset.deleteMany.mockImplementation(async ({ where }) => {
    const before = links.length;
    links = links.filter((l) =>
      where.tokenHash
        ? l.tokenHash !== where.tokenHash
        : l.userId !== where.userId,
    );
    return { count: before - links.length };
  });
  prismaMock.user.update.mockImplementation(async ({ where }) => ({
    ...member,
    id: where.id,
  }));
});

const ask = (actor: { id: string }, targetId: string) =>
  clientFor(app, actor).post(`/api/users/${targetId}/password-reset`);
const tokenIn = (url: string) => url.split("#")[1];
const redeem = (token: string, newPassword = NEW_PASSWORD) =>
  clientFor(app).post("/api/auth/password-reset").send({ token, newPassword });
/** Makes a person belong to a second organisation as well. */
const alsoInAnother = (account: typeof member) =>
  prismaMock.membership.findMany.mockResolvedValue([
    membershipOf(account),
    { ...membershipOf(account), id: "m2", organizationId: "org2" },
  ]);

describe("making a reset link", () => {
  it("gives an admin a link, and stores only its hash", async () => {
    const res = await ask(admin, "member").expect(201);
    const { url, expiresAt } = res.body.data;
    expect(url).toMatch(/^http:\/\/[^/]+\/reset-password#[A-Za-z0-9_-]{43}$/);
    const hours = (Date.parse(expiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
    expect(links).toEqual([
      expect.objectContaining({
        userId: "member",
        tokenHash: sha256(tokenIn(url)),
        createdById: "admin",
        organizationId: ORG.id,
      }),
    ]);
    expect(JSON.stringify(links)).not.toContain(tokenIn(url));
  });

  it("is for admins, and only for members they manage", async () => {
    await ask(viewer, "member").expect(403);
    await ask(member, "viewer").expect(403);
    await ask(admin, "super").expect(403);
    await ask(admin, "admin").expect(403); // yourself
    await clientFor(app).post("/api/users/member/password-reset").expect(401);
    expect(links).toEqual([]);
  });

  it("answers 404 for someone outside the organisation", async () => {
    prismaMock.membership.findMany.mockResolvedValue([
      { ...membershipOf(member), organizationId: "org2" },
    ]);
    await ask(admin, "member").expect(404);
  });

  it("refuses someone who also belongs to another organisation", async () => {
    alsoInAnother(member);
    for (const actor of [admin, superAdmin]) {
      const res = await ask(actor, "member").expect(403);
      expect(res.body.error).toContain("another organisation");
    }
    expect(links).toEqual([]);
  });
});

describe("using a reset link", () => {
  const linkFrom = async (actor = admin) =>
    tokenIn((await ask(actor, "member").expect(201)).body.data.url);

  it("sets the password, ends every session and works once", async () => {
    const token = await linkFrom();
    const res = await redeem(token).expect(200);
    expect(res.headers["set-cookie"]).toBeUndefined(); // doesn't sign in

    const [{ where, data }] = prismaMock.user.update.mock.calls[0];
    expect(where).toEqual({ id: "member" });
    expect(await verifyPassword(NEW_PASSWORD, data.passwordHash)).toBe(true);
    expect(data.sessionVersion).toEqual({ increment: 1 });

    await redeem(token).expect(400);
    expect(prismaMock.user.update).toHaveBeenCalledTimes(1);
  });

  it("lets only one of two requests at the same moment through", async () => {
    const token = await linkFrom();
    const statuses = (await Promise.all([redeem(token), redeem(token)])).map(
      (r) => r.status,
    );
    expect(statuses.sort()).toEqual([200, 400]);
    expect(prismaMock.user.update).toHaveBeenCalledTimes(1);
  });

  it("refuses an unknown, expired or replaced link, all in the same way", async () => {
    const replaced = await linkFrom();
    const expired = await linkFrom();
    links[0].expiresAt = new Date(Date.now() - 1);
    const answers = await Promise.all(
      ["nonsense", replaced, expired].map((t) => redeem(t).expect(400)),
    );
    expect(new Set(answers.map((r) => r.body.error)).size).toBe(1);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("refuses a password that is too short, and keeps the link", async () => {
    const token = await linkFrom();
    await redeem(token, "short").expect(400);
    await redeem(token).expect(200);
  });

  it("stops working if the person has since joined another organisation", async () => {
    const token = await linkFrom();
    alsoInAnother(member);
    await redeem(token).expect(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("stops working if its author is no longer an admin there", async () => {
    const token = await linkFrom();
    prismaMock.membership.findUnique.mockResolvedValue(
      membershipOf(admin, "VIEWER"),
    );
    await redeem(token).expect(400);
    prismaMock.membership.findUnique.mockResolvedValue(null);
    await redeem(token).expect(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("stops working once the person changes their password themselves", async () => {
    const passwordHash = await hashPassword("the-old-password");
    useUserDirectory({ ...member, passwordHash });
    const token = await linkFrom();
    await clientFor(app, member)
      .put("/api/auth/password")
      .send({ currentPassword: "the-old-password", newPassword: NEW_PASSWORD })
      .expect(200);
    await redeem(token, "someone-elses-choice").expect(400);
  });

  it("made by the site's owner, works for someone in several organisations", async () => {
    alsoInAnother(member);
    const { url } = await createResetLink(
      "member",
      null,
      "https://site.example",
    );
    expect(url).toContain("https://site.example/reset-password#");
    await redeem(tokenIn(url)).expect(200);
  });
});
