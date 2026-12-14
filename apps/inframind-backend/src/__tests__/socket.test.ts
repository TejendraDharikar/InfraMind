import http from "http";
import type { AddressInfo } from "net";
import { io as connect, type Socket } from "socket.io-client";
import { initSocket } from "../socket";
import { signSession, signSocketToken } from "../services/auth";
import { accounts, sessionCookie, useUserDirectory } from "./support";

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
      await tryConnect(undefined, signSocketToken(accounts.viewer.id)),
    ).toBe("connected");
  });

  it("refuses a session token passed as the socket token", async () => {
    expect(await tryConnect(undefined, signSession(accounts.viewer.id))).toBe(
      "Authentication required",
    );
  });

  it("refuses a forged socket token", async () => {
    const forged = signSocketToken(accounts.viewer.id).replace(
      /\.[^.]+$/,
      ".x",
    );
    expect(await tryConnect(undefined, forged)).toBe("Authentication required");
  });

  it("refuses a socket token whose user no longer exists", async () => {
    expect(await tryConnect(undefined, signSocketToken("deleted-user"))).toBe(
      "Authentication required",
    );
  });
});
