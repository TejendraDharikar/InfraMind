import type { AppRouteImplementation } from '@ts-rest/express';
import type { inframindContract } from '@inframind/contract';
import prisma from '../db';
import { currentUser } from '../middleware/auth';
import { emit } from '../socket';
import { created, list, notFound, ok, serialize } from './helpers';

type C = typeof inframindContract;

export const getAlerts: AppRouteImplementation<C['getAlerts']> = async ({
  query,
}) => {
  const { serverId, severity, status, limit, offset } = query;
  const where = {
    ...(serverId && { serverId }),
    ...(severity && { severity }),
    ...(status && { status }),
  };
  const [alerts, total] = await Promise.all([
    prisma.alert.findMany({
      where,
      include: { server: true },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.alert.count({ where }),
  ]);
  return list(alerts, { total, limit, offset });
};

export const getAlertById: AppRouteImplementation<C['getAlertById']> = async ({
  params,
}) => {
  const alert = await prisma.alert.findUnique({
    where: { id: params.id },
    include: { server: true },
  });
  return alert ? ok(alert) : notFound('Alert');
};

export const createAlert: AppRouteImplementation<C['createAlert']> = async ({
  body,
}) => {
  const server = await prisma.server.findUnique({
    where: { id: body.serverId },
  });
  if (!server) return notFound('Server');

  const alert = await prisma.alert.create({
    data: body,
    include: { server: true },
  });
  emit('new_alert', serialize(alert));
  return created(alert);
};

export const updateAlert: AppRouteImplementation<C['updateAlert']> = async ({
  req,
  params,
  body,
}) => {
  const resolvedAt =
    body.status === undefined
      ? undefined
      : body.status === 'RESOLVED'
        ? new Date()
        : null;
  const alert = await prisma.alert.update({
    where: { id: params.id },
    // userId records who last handled the alert
    data: { ...body, resolvedAt, userId: currentUser(req).id },
    include: { server: true },
  });
  emit('alert_updated', serialize(alert));
  return ok(alert);
};

export const deleteAlert: AppRouteImplementation<C['deleteAlert']> = async ({
  params,
}) => {
  const alert = await prisma.alert.delete({ where: { id: params.id } });
  emit('alert_deleted', params.id);
  return ok(alert);
};
