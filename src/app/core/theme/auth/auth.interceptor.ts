import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, shareReplay, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';


let refreshing$: Observable<string> | null = null;

/**
 * Set on requests a timer sends by itself (the badge, the queue refresh).
 * A 401 on them does not refresh the session, so an idle agent is signed out when the refresh token ends.
 */
export const BACKGROUND = new HttpContextToken<boolean>(() => false);

const isAuthEndpoint = (url: string) =>
  url.includes('/api/auth/login') || url.includes('/api/auth/refresh');

const withToken = (req: HttpRequest<unknown>, token: string) =>
  req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });


export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.includes('/api/') || isAuthEndpoint(req.url)) return next(req);

  const auth = inject(AuthService);
  const router = inject(Router);

  const token = auth.accessToken();
  return next(token ? withToken(req, token) : req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401) return throwError(() => err);
      // The agent did nothing: don't keep the session alive for a timer.
      if (req.context.get(BACKGROUND)) return throwError(() => err);

      refreshing$ ??= auth.refresh().pipe(
        finalize(() => { refreshing$ = null; }),
        shareReplay(1),
      );

      return refreshing$.pipe(
        switchMap(newToken => next(withToken(req, newToken))),
        catchError(refreshErr => {
          auth.signOut();
          router.navigateByUrl('/signin');
          return throwError(() => refreshErr);
        }),
      );
    }),
  );
};
