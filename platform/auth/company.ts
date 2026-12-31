import type { GenericOAuthConfig } from 'better-auth/plugins/generic-oauth';
import { decodeJwt } from 'jose';

/** A subject belongs to one issuer, including when the company changes its identity service. */
export function subjectKey(issuer: string, subject: string) {
  return JSON.stringify([issuer, subject]);
}

export function companyIdentity() {
  const issuer = process.env.PIPPIN_OIDC_ISSUER;
  const clientId = process.env.PIPPIN_OIDC_CLIENT_ID;
  const clientSecret = process.env.PIPPIN_OIDC_CLIENT_SECRET;
  if (!issuer && !clientId && !clientSecret && !process.env.PIPPIN_DIRECTORY_TOKEN) return null;
  const url = issuer && URL.canParse(issuer) ? new URL(issuer) : null;
  if (!issuer || !url || url.protocol !== 'https:' || url.search || url.hash || url.username || url.password || !clientId || !clientSecret) {
    throw new Error('Company sign-in needs an HTTPS PIPPIN_OIDC_ISSUER, PIPPIN_OIDC_CLIENT_ID and PIPPIN_OIDC_CLIENT_SECRET.');
  }
  if (process.env.PIPPIN_DIRECTORY_TOKEN && process.env.PIPPIN_DIRECTORY_TOKEN.length < 32) {
    throw new Error('PIPPIN_DIRECTORY_TOKEN must have at least 32 characters.');
  }
  const provider: GenericOAuthConfig<'company'> = {
    providerId: 'company',
    clientId,
    clientSecret,
    discoveryUrl: issuer.replace(/\/$/, '') + '/.well-known/openid-configuration',
    requireIdTokenVerification: true,
    scopes: ['openid', 'profile', 'email'],
    pkce: true,
    disableSignUp: true,
    accountSubject({ profile, tokens }) {
      // Better Auth verifies the ID token before account resolution. UserInfo may omit iss.
      const claims = tokens.idToken ? decodeJwt(tokens.idToken) : null;
      if (claims?.iss !== issuer || !claims.sub || claims.sub !== profile.sub) {
        throw new Error('The identity service must supply the configured issuer and a subject.');
      }
      return subjectKey(issuer, claims.sub);
    },
  };
  return { issuer, provider };
}
