import {
  accounts,
  buildApp,
  clientFor,
  membershipOf,
  ORG,
  prismaMock,
  useUserDirectory,
} from "./support";
import { hashPassword } from "../services/password";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const app = buildApp();
const PASSWORD = "correct-horse-battery";
let owner: typeof accounts.superAdmin & { passwordHash: string };

beforeAll(async () => {
  owner = {
    ...accounts.superAdmin,
    passwordHash: await hashPassword(PASSWORD),
  };
});

/** Who else is in ORG besides the owner. */
let others: ReturnType<typeof membershipOf>[];

beforeEach(() => {
  useUserDirectory(owner);
  others = [];
  const own = prismaMock.membership.findMany.getMockImplementation();
  prismaMock.membership.findMany.mockImplementation(async (query) =>
    query.where.organizationId ? others : own?.(query),
  );
  prismaMock.project.findMany.mockResolvedValue([]);
});

const remove = (password = PASSWORD) =>
  clientFor(app, owner).delete("/api/auth/account").send({ password });

it("needs a session and the right password", async () => {
  await clientFor(app)
    .delete("/api/auth/account")
    .send({ password: PASSWORD })
    .expect(401);
  const res = await remove("wrong-password").expect(400);
  expect(res.body.error).toBe("Password is incorrect");
  expect(prismaMock.user.delete).not.toHaveBeenCalled();
});

it("deletes the account and the organisation only it was in, and signs out", async () => {
  const res = await remove().expect(200);
  expect(prismaMock.organization.deleteMany).toHaveBeenCalledWith({
    where: { id: { in: [ORG.id] } },
  });
  expect(prismaMock.user.delete).toHaveBeenCalledWith({
    where: { id: owner.id },
  });
  expect(String(res.headers["set-cookie"])).toMatch(/inframind_session=;/);
});

it("refuses while others would be left without an owner", async () => {
  others = [membershipOf(accounts.admin), membershipOf(accounts.member)];
  const res = await remove().expect(403);
  expect(res.body.error).toContain(ORG.name);
  expect(prismaMock.organization.deleteMany).not.toHaveBeenCalled();
  expect(prismaMock.user.delete).not.toHaveBeenCalled();
});

it("keeps an organisation with another owner, who gets the projects", async () => {
  others = [
    membershipOf(accounts.member),
    membershipOf(accounts.admin, "SUPER_ADMIN"),
  ];
  await remove().expect(200);
  expect(prismaMock.organization.deleteMany).toHaveBeenCalledWith({
    where: { id: { in: [] } },
  });
  expect(prismaMock.project.updateMany).toHaveBeenCalledWith({
    where: { organizationId: ORG.id, ownerId: owner.id },
    data: { ownerId: accounts.admin.id },
  });
  expect(prismaMock.user.delete).toHaveBeenCalled();
});
