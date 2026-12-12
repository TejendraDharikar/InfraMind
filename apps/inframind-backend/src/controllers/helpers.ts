/** The JSON shape of a value: every Date becomes an ISO string. */
export type Serialized<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Serialized<U>[]
    : T extends object
      ? { [K in keyof T]: Serialized<T[K]> }
      : T;

/** Converts Prisma results (with Date fields) into their wire format. */
export const serialize = <T>(value: T): Serialized<T> =>
  JSON.parse(JSON.stringify(value));

export const ok = <T>(data: T) => ({
  status: 200 as const,
  body: { success: true as const, data: serialize(data) },
});

export const created = <T>(data: T) => ({
  status: 201 as const,
  body: { success: true as const, data: serialize(data) },
});

export const list = <T>(
  data: T[],
  pagination?: { total: number; limit: number; offset: number },
) => ({
  status: 200 as const,
  body: {
    success: true as const,
    data: serialize(data),
    pagination,
    timestamp: new Date().toISOString(),
  },
});

export const forbidden = (error: string) => ({
  status: 403 as const,
  body: { success: false as const, error },
});

export const notFound = (what: string) => ({
  status: 404 as const,
  body: { success: false as const, error: `${what} not found` },
});
