import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of, switchMap } from 'rxjs';
import { AuthService } from './auth.service';

/**
 * Every signed-in page goes through here, on every navigation (canActivate + canActivateChild).
 * - No session → /signin.
 * - Access token still valid (15 minutes) → open the page.
 * - Access token expired → ask the server for a new one first. If it refuses
 *   (logged out, or 30 minutes without a refresh), sign out → /signin.
 * - Then, once per app load, GET /api/auth/me, so roleGuard sees the server's role and screens.
 */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const toSignIn = inject(Router).createUrlTree(['/signin']);

  if (!auth.isSignIn()) return toSignIn;
  if (auth.hasValidAccessToken()) return auth.ensureMe().pipe(map(() => (auth.isSignIn() ? true : toSignIn)));

  return auth.refresh().pipe(
    switchMap(() => auth.ensureMe()),
    map(() => (auth.isSignIn() ? true : toSignIn)),
    catchError(() => {
      auth.signOut();
      return of(toSignIn);
    }),
  );
};
