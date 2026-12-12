import type { AppRouteImplementation } from '@ts-rest/express';
import type { projectsContract } from '@inframind/contract';
import prisma from '../db';
import { created, list, notFound, ok } from './helpers';

type C = typeof projectsContract;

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
> = async ({ body }) => created(await prisma.project.create({ data: body }));

export const updateProject: AppRouteImplementation<
  C['updateProject']
> = async ({ params, body }) =>
  ok(await prisma.project.update({ where: { id: params.id }, data: body }));

export const deleteProject: AppRouteImplementation<
  C['deleteProject']
> = async ({ params }) =>
  ok(await prisma.project.delete({ where: { id: params.id } }));
