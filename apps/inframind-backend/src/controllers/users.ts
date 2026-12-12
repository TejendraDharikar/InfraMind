import type { AppRouteImplementation } from '@ts-rest/express';
import type { usersContract } from '@inframind/contract';
import prisma from '../db';
import { created, list, notFound, ok } from './helpers';

type C = typeof usersContract;

export const getUsers: AppRouteImplementation<C['getUsers']> = async () =>
  list(await prisma.user.findMany({ orderBy: { createdAt: 'asc' } }));

export const getUserById: AppRouteImplementation<C['getUserById']> = async ({
  params,
}) => {
  const user = await prisma.user.findUnique({ where: { id: params.id } });
  return user ? ok(user) : notFound('User');
};

export const createUser: AppRouteImplementation<C['createUser']> = async ({
  body,
}) => created(await prisma.user.create({ data: body }));

export const updateUser: AppRouteImplementation<C['updateUser']> = async ({
  params,
  body,
}) => ok(await prisma.user.update({ where: { id: params.id }, data: body }));

export const deleteUser: AppRouteImplementation<C['deleteUser']> = async ({
  params,
}) => ok(await prisma.user.delete({ where: { id: params.id } }));
