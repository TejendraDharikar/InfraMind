import {
  accounts,
  buildApp,
  clientFor,
  fixtures,
  prismaMock,
  useUserDirectory,
} from "./support";
import {
  dispatchAlertWebhooks,
  dispatchRecoveryWebhooks,
  isDeliverableUrl,
  webhookBody,
  webhookFlavor,
} from "../services/webhooks";

jest.mock("../db", () => ({
  __esModule: true,
  default: jest.requireActual("./support").prismaMock,
}));

const app = buildApp();
const asAdmin = clientFor(app, accounts.admin);
const asMember = clientFor(app, accounts.member);
const { webhook } = fixtures;

const SLACK = "https://hooks.slack.com/services/T000/B000/XXXX";
const DISCORD = "https://discord.com/api/webhooks/123/abc";

const fetchMock = jest.fn();
beforeAll(() => {
  global.fetch = fetchMock as unknown as typeof fetch;
});
beforeEach(() => {
  useUserDirectory();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200 });
});

/** The JSON body of the n-th fetch call. */
const sentBody = (n = 0) => JSON.parse(fetchMock.mock.calls[n][1].body);

const critical = {
  severity: "CRITICAL",
  type: "cpu",
  message: "CPU at 93% on web-1",
};

describe("message format", () => {
  it.each([
    [SLACK, "slack"],
    [DISCORD, "discord"],
    ["https://discordapp.com/api/webhooks/1/x", "discord"],
    ["https://discord.com/channels/1/2", "json"],
    ["https://example.com/hook", "json"],
  ])("treats %s as %s", (url, flavor) => {
    expect(webhookFlavor(url)).toBe(flavor);
  });

  it("sends Slack a text message", () => {
    const body = webhookBody(SLACK, "web-1", [critical]) as { text: string };
    expect(Object.keys(body)).toEqual(["text"]);
    expect(body.text).toContain("1 new alert on web-1");
    expect(body.text).toContain("🔴 CRITICAL: CPU at 93% on web-1");
    expect(body.text).toContain("/alerts");
  });

  it("sends Discord content under its 2000-character limit", () => {
    const many = Array.from({ length: 40 }, () => ({
      ...critical,
      message: "x".repeat(300),
    }));
    const body = webhookBody(DISCORD, "web-1", many) as { content: string };
    expect(body.content.length).toBeLessThanOrEqual(2000);
    expect(body.content).toContain("40 new alerts");
  });

  it("sends other endpoints the alerts as JSON, plus a text line", () => {
    expect(
      webhookBody("https://example.com/hook", "web-1", [critical]),
    ).toMatchObject({ server: "web-1", alerts: [critical] });
  });
});

describe("which URLs can receive webhooks", () => {
  it.each([SLACK, DISCORD, "http://example.com/hook", "https://8.8.8.8/x"])(
    "accepts %s",
    (url) => expect(isDeliverableUrl(url)).toBe(true),
  );

  it.each([
    "ftp://example.com/x",
    "http://localhost:5000/api/health",
    "http://127.0.0.1/x",
    "http://10.0.0.5/x",
    "http://172.20.1.1/x",
    "http://192.168.1.10/x",
    "http://169.254.169.254/latest/meta-data",
    "http://[::1]/x",
    "http://service.internal/x",
    "not a url",
  ])("refuses %s", (url) => expect(isDeliverableUrl(url)).toBe(false));

  it("refuses creating a webhook for a private address", async () => {
    const res = await asAdmin
      .post("/api/webhooks")
      .send({ name: "Inside", url: "http://10.0.0.5/hook", events: "all" })
      .expect(400);
    expect(res.body.error).toMatch(/public http\(s\) URL/);
    expect(prismaMock.webhook.create).not.toHaveBeenCalled();
  });

  it("refuses changing a webhook to a private address", async () => {
    prismaMock.webhook.findFirst.mockResolvedValue(webhook);
    await asAdmin
      .put("/api/webhooks/w1")
      .send({ url: "http://localhost/hook" })
      .expect(400);
    expect(prismaMock.webhook.update).not.toHaveBeenCalled();
  });
});

describe("dispatch", () => {
  it("formats each webhook for its own endpoint", async () => {
    prismaMock.webhook.findMany.mockResolvedValue([
      { ...webhook, url: SLACK },
      { ...webhook, id: "w2", url: DISCORD },
    ]);
    await dispatchAlertWebhooks({ name: "web-1", organizationId: "org1" }, [
      critical,
    ]);
    await new Promise((resolve) => setImmediate(resolve));
    expect(prismaMock.webhook.findMany).toHaveBeenCalledWith({
      where: { isActive: true, organizationId: "org1" },
    });
    expect(sentBody(0)).toHaveProperty("text");
    expect(sentBody(1)).toHaveProperty("content");
  });

  it("skips webhooks for critical alerts only when nothing is critical", async () => {
    prismaMock.webhook.findMany.mockResolvedValue([
      { ...webhook, events: "critical" },
    ]);
    await dispatchAlertWebhooks({ name: "web-1", organizationId: "org1" }, [
      { ...critical, severity: "WARNING" },
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  const WARNING = { severity: "WARNING", type: "disk", message: "Disk" };
  const UNUSUAL = { severity: "WARNING", type: "unusual", message: "Unusual" };
  const OFFLINE = { severity: "CRITICAL", type: "offline", message: "Offline" };
  const every = [critical, WARNING, UNUSUAL, OFFLINE];
  const server = { name: "web-1", organizationId: "org1" };

  /** The alert types a webhook with these events is told about. */
  const toldAbout = async (events: string, ended = false) => {
    fetchMock.mockClear();
    prismaMock.webhook.findMany.mockResolvedValue([{ ...webhook, events }]);
    if (ended) {
      const startedAt = new Date("2026-12-01T10:00:00.000Z");
      await dispatchRecoveryWebhooks(
        server,
        every.map((alert) => ({ ...alert, createdAt: startedAt })),
        new Date("2026-12-01T10:30:00.000Z"),
      );
    } else {
      await dispatchAlertWebhooks(server, every);
    }
    if (fetchMock.mock.calls.length === 0) return [];
    const { alerts, resolved } = sentBody();
    return (ended ? resolved : alerts).map((a: { type: string }) => a.type);
  };

  it.each([
    ["all", ["cpu", "disk", "unusual", "offline"]],
    ["critical", ["cpu"]],
    ["warning", ["disk"]],
    ["unusual", ["unusual"]],
    ["offline", ["offline"]],
    ["critical, offline", ["cpu", "offline"]],
    ["critical_alert", ["cpu", "offline"]],
    ["recovered", []],
  ])("tells a webhook for %s only about %j", async (events, types) => {
    expect(await toldAbout(events)).toEqual(types);
  });

  it.each([
    ["all", ["cpu", "disk", "unusual", "offline"]],
    ["critical_alert", ["cpu", "offline"]],
    ["critical,recovered", ["cpu"]],
    ["critical", []],
  ])("tells a webhook for %s that %j ended", async (events, types) => {
    expect(await toldAbout(events, true)).toEqual(types);
  });
});

describe("choosing events", () => {
  const create = (events: string) =>
    asAdmin
      .post("/api/webhooks")
      .send({ name: "Ops", url: "https://example.com/hook", events });

  it.each(["all", "critical_alert", "critical,offline,recovered"])(
    "accepts %s",
    async (events) => {
      prismaMock.webhook.create.mockResolvedValue({ ...webhook, events });
      await create(events).expect(201);
    },
  );

  it.each(["", "everything", "critical,nonsense"])(
    "refuses %j",
    async (events) => {
      await create(events).expect(400);
      expect(prismaMock.webhook.create).not.toHaveBeenCalled();
    },
  );

  it("changes a webhook, leaving out what isn't sent", async () => {
    prismaMock.webhook.findFirst.mockResolvedValue(webhook);
    prismaMock.webhook.update.mockResolvedValue({
      ...webhook,
      events: "warning",
    });
    await asAdmin
      .put("/api/webhooks/w1")
      .send({ events: "warning" })
      .expect(200);
    expect(prismaMock.webhook.update).toHaveBeenCalledWith({
      where: { id: "w1" },
      data: { events: "warning" },
    });
  });
});

describe("test message", () => {
  it("delivers a sample alert", async () => {
    prismaMock.webhook.findFirst.mockResolvedValue({ ...webhook, url: SLACK });
    const res = await asAdmin.post("/api/webhooks/w1/test").expect(200);
    expect(res.body.message).toBe("Test message delivered");
    expect(fetchMock.mock.calls[0][0]).toBe(SLACK);
    expect(sentBody().text).toContain("Test message from Inframind");
    expect(prismaMock.webhook.findFirst).toHaveBeenCalledWith({
      where: { id: "w1", organizationId: "org1" },
    });
  });

  it("explains a refusal from the endpoint", async () => {
    prismaMock.webhook.findFirst.mockResolvedValue(webhook);
    fetchMock.mockResolvedValue({ ok: false, status: 404 });
    const res = await asAdmin.post("/api/webhooks/w1/test").expect(400);
    expect(res.body.error).toBe("The endpoint answered 404");
  });

  it("explains an endpoint that can't be reached", async () => {
    prismaMock.webhook.findFirst.mockResolvedValue(webhook);
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const res = await asAdmin.post("/api/webhooks/w1/test").expect(400);
    expect(res.body.error).toBe("The endpoint couldn't be reached");
  });

  it("is 404 for another organisation's webhook", async () => {
    prismaMock.webhook.findFirst.mockResolvedValue(null);
    await asAdmin.post("/api/webhooks/w9/test").expect(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is limited to admins", async () => {
    await asMember.post("/api/webhooks/w1/test").expect(403);
  });
});
