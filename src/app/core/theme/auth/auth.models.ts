export type Role = 'agent' | 'guide' | 'reviewer';

export interface User {
    username: string;
    password: string;
    /** For the screen: "mona.hassan" → "Mona Hassan". */
    name: string;
    role: Role;
    /** From GET /api/auth/me. null until it answers (then the routes fall back to the roles). */
    allowedScreens: string[] | null;
}

/** What GET /api/auth/me returns. */
export interface MeResponse {
    id: number;
    username: string;
    role: 'AGENT' | 'GUIDE_ADMIN' | 'REVIEWER';
    /** Screens this role may open, in menu order, e.g. HOME, CUSTOMER_SEARCH, MY_TICKETS, NOTIFICATIONS. */
    allowedScreens: string[];
}

export interface SignInRequest {
    username: string;
    password: string;
}

/** Body of every 4xx from POST /api/auth/login (see Swagger). */
export interface SignInErrorResponse {
    code: 'INVALID_CREDENTIALS' | 'ACCOUNT_LOCKED' | 'PASSWORD_NOT_HASHED' | 'VALIDATION_FAILED' | string;
    message: string;
    fieldErrors: Record<string, string>;
    path: string;
    timestamp: string;
    attemptsLeft?: number;
    retryAt?: string;
    retryAfterSeconds?: number;
}

export type SignInError =
    | { type: 'invalid'; message: string; attemptsLeft: number | null }
    | { type: 'locked'; message: string }
    | { type: 'expired'; message: string }
    | { type: 'unavailable'; message: string }
    | null;
