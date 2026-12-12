import prisma from '../db';

interface AlertLike {
  severity: string;
}

/**
 * Notify active webhooks about newly raised alerts. Webhooks subscribed to
 * "all" receive every batch; the rest only batches containing a CRITICAL alert.
 * Delivery is fire-and-forget: failures are logged, never thrown.
 */
export const dispatchAlertWebhooks = async (
  serverName: string,
  alerts: AlertLike[],
) => {
  if (alerts.length === 0) return;

  const hasCritical = alerts.some((a) => a.severity === 'CRITICAL');
  const webhooks = await prisma.webhook.findMany({ where: { isActive: true } });

  for (const webhook of webhooks) {
    const events = webhook.events.split(',').map((e) => e.trim());
    if (!hasCritical && !events.includes('all')) continue;

    fetch(webhook.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ server: serverName, alerts }),
    }).catch((e: Error) =>
      console.error(`Webhook ${webhook.name} failed:`, e.message),
    );
  }
};
