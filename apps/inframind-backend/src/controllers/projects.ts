import type { AppRouteImplementation } from "@ts-rest/express";
import { hasRole, type projectsContract } from "@inframind/contract";
import prisma from "../db";
import { currentMember, type Member } from "../middleware/auth";
import { created, forbidden, list, notFound, ok } from "./helpers";

type C = typeof projectsContract;

/**
 * Owners manage their projects; ADMIN and above manage all of the
 * organisation's projects. Another organisation's project is not found.
 */
const findManageable = async (actor: Member, id: string) => {
  const project = await prisma.project.findFirst({
    where: { id, organizationId: actor.organizationId },
  });
  if (!project) return notFound("Project");
  if (project.ownerId !== actor.user.id && !hasRole(actor.role, "ADMIN")) {
    return forbidden("Only the project owner or an admin can do that");
  }
  return null;
};

export const getProjects: AppRouteImplementation<C["getProjects"]> = async ({
  req,
}) =>
  list(
    await prisma.project.findMany({
      where: { organizationId: currentMember(req).organizationId },
      include: { owner: true },
      orderBy: { createdAt: "asc" },
    }),
  );

export const getProjectById: AppRouteImplementation<
  C["getProjectById"]
> = async ({ req, params }) => {
  const project = await prisma.project.findFirst({
    where: { id: params.id, organizationId: currentMember(req).organizationId },
    include: { owner: true },
  });
  return project ? ok(project) : notFound("Project");
};

export const createProject: AppRouteImplementation<
  C["createProject"]
> = async ({ req, body }) => {
  const { user, organizationId } = currentMember(req);
  return created(
    await prisma.project.create({
      data: { name: body.name, ownerId: user.id, organizationId },
    }),
  );
};

export const updateProject: AppRouteImplementation<
  C["updateProject"]
> = async ({ req, params, body }) => {
  const denied = await findManageable(currentMember(req), params.id);
  if (denied) return denied;
  return ok(
    await prisma.project.update({ where: { id: params.id }, data: body }),
  );
};

export const deleteProject: AppRouteImplementation<
  C["deleteProject"]
> = async ({ req, params }) => {
  const denied = await findManageable(currentMember(req), params.id);
  if (denied) return denied;
  return ok(await prisma.project.delete({ where: { id: params.id } }));
};
