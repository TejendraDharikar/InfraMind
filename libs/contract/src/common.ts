import z from "zod";
import type { TRole } from "./enums";

/** Every error response: `{ success: false, error, details? }`. */
export const ErrorSchema = z.object({
  success: z.literal(false),
  error: z.string(),
  details: z.unknown().optional(),
});

export type ErrorSchema = z.infer<typeof ErrorSchema>;

export const SuccessSchema = z.object({
  message: z.string(),
});

export type SuccessSchema = z.infer<typeof SuccessSchema>;

/** Responses every route may return. Pass as `commonResponses` to `c.router`. */
export const commonErrorResponses = {
  400: ErrorSchema,
  401: ErrorSchema,
  403: ErrorSchema,
  404: ErrorSchema,
  409: ErrorSchema,
  429: ErrorSchema,
  500: ErrorSchema,
} as const;

/**
 * Who may call a route, set as ts-rest `metadata` on a route or a whole router.
 * Routes without metadata require a signed-in member of an organisation, of
 * any role; their data is scoped to that member's current organisation.
 *   { public: true }      no session needed
 *   { signedIn: true }    a session, even with no organisation yet (the
 *                         routes that list, create and switch organisations)
 *   { minRole: "ADMIN" }  a member with at least this role in the current
 *                         organisation
 *   { agent: true }       a server's agent key (`Authorization: Bearer imk_…`)
 *                         instead of a session
 */
export type RouteAccess = {
  public?: true;
  signedIn?: true;
  minRole?: TRole;
  agent?: true;
};

export const access = <T extends RouteAccess>(rule: T) => rule;

export const MessageResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
});

/** Timestamps travel as ISO-8601 strings. */
export const DateTimeSchema = z.string();

/** Wraps a payload in the `{ success, data }` envelope. */
export const envelope = <T extends z.ZodType>(data: T) =>
  z.object({
    success: z.literal(true),
    data,
    message: z.string().optional(),
  });

export const OffsetPaginationSchema = z.object({
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});

export type TOffsetPaginationSchema = z.infer<typeof OffsetPaginationSchema>;

/** Wraps a list payload in `{ success, data: [], pagination?, timestamp? }`. */
export const listEnvelope = <T extends z.ZodType>(item: T) =>
  z.object({
    success: z.literal(true),
    data: z.array(item),
    pagination: OffsetPaginationSchema.optional(),
    timestamp: z.string().optional(),
  });

export const PaginationInputSchema = z.object({
  page: z.number(),
  perPage: z.number(),
  search: z.string().nullable(),
});

export type TPaginationInputSchema = z.infer<typeof PaginationInputSchema>;

export const PaginationResponseSchema = z.object({
  total: z.number(),
  page: z.number(),
  perPage: z.number(),
  totalPages: z.number(),
});

export type TPaginationResponseSchema<T> = z.infer<
  typeof PaginationResponseSchema
>;

export const userTypeSchema = z.enum(["superadmin", "user"]);
export type TUserTypeSchema = z.infer<typeof userTypeSchema>;
