import http from "http";
import type { AddressInfo } from "net";
import { io as connect, type Socket } from "socket.io-client";
import { disconnectUser, emit, initSocket } from "../socket";
import { signSession, signSocketToken } from "../services/auth";
import {
  accounts,
  implementationOf,
  membershipOf,
  prismaMock,
  sessionCookie,
  useUserDirectory,
  subject,
} from "./support";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

let server: http.Server;
let url: string;
const sockets: Socket[] = [];

beforeAll((done) => {
  server = http.createServer();
  initSocket(server, "http://localhost:3000");
  server.listen(0, () => {
    url = `http://localhost:${(server.address() as AddressInfo).port}`;
    done();
  });
});

afterAll((done) => {
  sockets.forEach((s) => s.close());
  server.close(() => done());
});

beforeEach(() => useUserDirectory());

/** Resolves 'connected' or the connect_error message. */
const tryConnect = (cookie?: string, token?: string) =>
  new Promise<string>((resolve) => {
    const socket = connect(url, {
      transports: ["websocket"],
      reconnection: false,
      extraHeaders: cookie ? { cookie } : undefined,
      auth: token ? { token } : undefined,
    });
    sockets.push(socket);
    socket.on("connect", () => resolve("connected"));
    socket.on("connect_error", (err) => resolve(err.message));
  });

it("accepts a connection carrying a valid session cookie", async () => {
  expect(await tryConnect(sessionCookie(accounts.viewer.id))).toBe("connected");
});

it("refuses a connection without a session", async () => {
  expect(await tryConnect()).toBe("Authentication required");
});

it("refuses a connection whose user no longer exists", async () => {
  expect(await tryConnect(sessionCookie("deleted-user"))).toBe(
    "Authentication required",
  );
});

describe("socket token (frontend and backend on different sites)", () => {
  it("accepts a connection carrying a valid socket token and no cookie", async () => {
    expect(
      await tryConnect(
        undefined,
        signSocketToken(subject(accounts.viewer.id), "org1"),
      ),
    ).toBe("connected");
  });

  it("refuses a session token passed as the socket token", async () => {
    expect(
      await tryConnect(
        undefined,
        signSession(subject(accounts.viewer.id), "org1"),
      ),
    ).toBe("Authentication required");
  });

  it("refuses a forged socket token", async () => {
    const forged = signSocketToken(subject(accounts.viewer.id), "org1").replace(
      /\.[^.]+$/,
      ".x",
    );
    expect(await tryConnect(undefined, forged)).toBe("Authentication required");
  });

  it("refuses a socket token whose user no longer exists", async () => {
    expect(
      await tryConnect(
        undefined,
        signSocketToken(subject("deleted-user"), "org1"),
      ),
    ).toBe("Authentication required");
  });
});

describe("organisation rooms", () => {
  /** Connects with a socket token and resolves with the open socket. */
  const open = (token: string) =>
    new Promise<Socket>((resolve, reject) => {
      const socket = connect(url, {
        transports: ["websocket"],
        reconnection: false,
        auth: { token },
      });
      sockets.push(socket);
      socket.on("connect", () => resolve(socket));
      socket.on("connect_error", reject);
    });

  it("delivers an event only to the organisation it belongs to", async () => {
    // "member" belongs to org1 (the default directory); "outsider" only to org2.
    const outsider = {
      ...accounts.member,
      id: "outsider",
      email: "outsider@inframind.io",
    };
    const findUser = implementationOf(prismaMock.user.findUnique);
    const findFirst = implementationOf(prismaMock.membership.findFirst);
    prismaMock.user.findUnique.mockImplementation(async (args) =>
      args.where.id === outsider.id ? outsider : findUser(args),
    );
    prismaMock.membership.findFirst.mockImplementation(async (args) =>
      args.where.userId === outsider.id
        ? {
            ...membershipOf(outsider),
            organizationId: "org2",
            organization: { id: "org2", name: "Other", createdAt: new Date() },
          }
        : findFirst(args),
    );

    const inOrg1 = await open(signSocketToken(subject("member"), "org1"));
    const inOrg2 = await open(signSocketToken(subject(outsider.id), "org2"));
    const seenByOrg2: unknown[] = [];
    inOrg2.on("new_alert", (payload) => seenByOrg2.push(payload));

    const received = new Promise((resolve) => inOrg1.on("new_alert", resolve));
    emit("org1", "new_alert", { id: "a1" });
    expect(await received).toEqual({ id: "a1" });

    // Give a stray delivery to org2 time to arrive before checking.
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(seenByOrg2).toEqual([]);
  });

  it("refuses a token signed before the last password change", async () => {
    useUserDirectory({ ...accounts.viewer, sessionVersion: 1 });
    expect(
      await tryConnect(
        undefined,
        signSocketToken(subject(accounts.viewer.id, 0), "org1"),
      ),
    ).toBe("Authentication required");
  });

  it("closes a user's live connections, and only theirs", async () => {
    const viewer = await open(signSocketToken(subject("viewer"), "org1"));
    const member = await open(signSocketToken(subject("member"), "org1"));
    const closed = new Promise((resolve) => viewer.on("disconnect", resolve));
    let memberClosed = false;
    member.on("disconnect", () => (memberClosed = true));

    disconnectUser("viewer");
    expect(await closed).toBe("io server disconnect");
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(memberClosed).toBe(false);
  });

  it("refuses a user who belongs to no organisation", async () => {
    prismaMock.membership.findUnique.mockResolvedValue(null);
    prismaMock.membership.findFirst.mockResolvedValue(null);
    expect(
      await tryConnect(
        undefined,
        signSocketToken(subject(accounts.viewer.id), "org1"),
      ),
    ).toBe("Authentication required");
  });
});
