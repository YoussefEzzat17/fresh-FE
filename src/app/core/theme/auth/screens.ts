/**
 * Screens the server lets a role open (GET /api/auth/me → allowedScreens), and the route of each.
 * Only the agent's screen names are in the Swagger so far; the Guide Admin and Reviewer pages have none yet,
 * so they stay guarded by their roles alone.
 */
export type Screen = 'HOME' | 'CUSTOMER_SEARCH' | 'MY_TICKETS' | 'NOTIFICATIONS';

/** First path segment → the screen it belongs to. Sub-pages (/tickets/2001, /customer-search/CIF-1/…) share it. */
export const SCREEN_OF_ROUTE: Record<string, Screen> = {
  home: 'HOME',
  'customer-search': 'CUSTOMER_SEARCH',
  tickets: 'MY_TICKETS',
  alerts: 'NOTIFICATIONS',
};

/**
 * May this user open the page at `routeId` (its first path segment)?
 * - The server's list is not loaded yet (null) → undefined: the caller falls back to the roles.
 * - The page has no known screen → undefined as well.
 */
export function screenAllowed(routeId: string, allowedScreens: string[] | null): boolean | undefined {
  const screen = SCREEN_OF_ROUTE[routeId];
  if (!screen || !allowedScreens) return undefined;
  return allowedScreens.includes(screen);
}
