// The environment variables the code reads. Declaring them keeps `process.env.NAME` (the form Next
// documents as inlined for NEXT_PUBLIC_*) legal under noPropertyAccessFromIndexSignature.
declare namespace NodeJS {
  interface ProcessEnv {
    readonly NEXT_PUBLIC_AUTH_ENABLED?: string;
    readonly NEXT_PUBLIC_GIT_SHA?: string;
    readonly NEXT_PUBLIC_APP_VERSION?: string;
    // next.config.ts sets it for the build's own workers.
    NEXT_PUBLIC_BUILD_ID?: string;
    readonly NEXT_RUNTIME?: 'nodejs' | 'edge';
    readonly PIPPIN_DB?: string;
    readonly PIPPIN_DB_TOKEN?: string;
    readonly PIPPIN_SITE_URL?: string;
    readonly PIPPIN_OIDC_ISSUER?: string;
    readonly PIPPIN_OIDC_CLIENT_ID?: string;
    readonly PIPPIN_OIDC_CLIENT_SECRET?: string;
    readonly PIPPIN_DIRECTORY_TOKEN?: string;
    // Netlify's, of a site it hosts.
    readonly SITE_ID?: string;
    readonly URL?: string;
    readonly PIPPIN_OWNER_EMAIL?: string;
    readonly PIPPIN_TRUSTED_IP_HEADER?: string;
    readonly PIPPIN_HSTS?: string;
    readonly BETTER_AUTH_SECRET?: string;
    readonly BETTER_AUTH_URL?: string;
    readonly GIT_SHA?: string;
    readonly VERCEL_GIT_COMMIT_SHA?: string;
    readonly CI?: string;
    readonly PLAYWRIGHT_BASE_URL?: string;
    readonly PLAYWRIGHT_CHROMIUM_PATH?: string;
    // Local connector runner. These stay out of browser bundles.
    readonly PIPPIN_API_TOKEN?: string;
    readonly JIRA_SITE_URL?: string;
    readonly JIRA_ACCOUNT_EMAIL?: string;
    readonly JIRA_API_TOKEN?: string;
    readonly TEAMS_WORKFLOW_URL?: string;
    readonly SAP_SITE_URL?: string;
    readonly SAP_ACCESS_TOKEN?: string;
  }
}
