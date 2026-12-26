import {
  AlertLimitsSchema,
  DEFAULT_ALERT_LIMITS,
  type TAlertLimits,
} from "@inframind/contract";

/**
 * The limits in a server's `alertLimits` column, or the defaults when it has
 * none. Anything unreadable also means the defaults: a server must never go
 * unwatched because of a bad value.
 */
export const alertLimitsOf = (stored: unknown): TAlertLimits => {
  const parsed = AlertLimitsSchema.safeParse(stored);
  return parsed.success ? parsed.data : DEFAULT_ALERT_LIMITS;
};
