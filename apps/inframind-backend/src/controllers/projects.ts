import type { AppRouteImplementation } from '@ts-rest/express';
import { hasRole, type projectsContract } from '@inframind/contract';
import prisma from '../db';
import { currentUser, type SessionUser } from '../middleware/auth';
import { created, forbidden, list, notFound, ok } from './helpers';

type C = typeof projectsContract;

/** Owners manage their projects; ADMIN and above manage all of them. */
const findManageable = async (actor: SessionUser, id: string) => {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) return notFound('Project');
  if (project.ownerId !== actor.id && !hasRole(actor.role, 'ADMIN')) {
    return forbidden('Only the project owner or an admin can do that');
  }
  return null;
};

export const getProjects: AppRouteImplementation<C['getProjects']> = async () =>
  list(
    await prisma.project.findMany({
      include: { owner: true },
      orderBy: { createdAt: 'asc' },
    }),
  );

export const getProjectById: AppRouteImplementation<
  C['getProjectById']
> = async ({ params }) => {
  const project = await prisma.project.findUnique({
    where: { id: params.id },
    include: { owner: true },
  });
  return project ? ok(project) : notFound('Project');
};

export const createProject: AppRouteImplementation<
  C['createProject']
> = async ({ req, body }) =>
  created(
    await prisma.project.create({
      data: { name: body.name, ownerId: currentUser(req).id },
    }),
  );

export const updateProject: AppRouteImplementation<
  C['updateProject']
> = async ({ req, params, body }) => {
  const denied = await findManageable(currentUser(req), params.id);
  if (denied) return denied;
  return ok(
    await prisma.project.update({ where: { id: params.id }, data: body }),
  );
};

export const deleteProject: AppRouteImplementation<
  C['deleteProject']
> = async ({ req, params }) => {
  const denied = await findManageable(currentUser(req), params.id);
  if (denied) return denied;
  return ok(await prisma.project.delete({ where: { id: params.id } }));
};
