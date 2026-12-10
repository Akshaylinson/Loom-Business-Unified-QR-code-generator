import { DEFAULT_PUBLIC_ORIGIN } from '../../src/shared/constants';
import { createLoomApp, type AppRuntimeEnv } from './app';
import type { D1DatabaseLike } from './analyticsDb';
import { GitHubStorageAdapter } from './githubAdapter';

export interface WorkerBindings {
  ANALYTICS_DB: D1DatabaseLike;
  ADMIN_USERNAME: string;
  ADMIN_PASSWORD_HASH: string;
  SESSION_SECRET: string;
  GITHUB_ACCESS_TOKEN: string;
  GITHUB_OWNER: string;
  GITHUB_REPOSITORY: string;
  PRODUCTION_BRANCH?: string;
  DRAFT_BRANCH?: string;
  PUBLIC_ORIGIN?: string;
  CF_ACCOUNT_ID?: string;
  CF_PAGES_PROJECT?: string;
  CF_API_TOKEN?: string;
  ANALYTICS_ENABLED?: string;
  PAGES_REPO?: string;
}

export default {
  async fetch(request: Request, env: WorkerBindings): Promise<Response> {
    const storage = new GitHubStorageAdapter({
      token: env.GITHUB_ACCESS_TOKEN,
      owner: env.GITHUB_OWNER,
      repo: env.GITHUB_REPOSITORY,
      productionBranch: env.PRODUCTION_BRANCH || 'main',
      draftBranch: env.DRAFT_BRANCH || 'loom-drafts',
      publicOrigin: env.PUBLIC_ORIGIN || DEFAULT_PUBLIC_ORIGIN,
      pagesRepo: env.PAGES_REPO,
      cfAccountId: env.CF_ACCOUNT_ID,
      cfPagesProject: env.CF_PAGES_PROJECT,
      cfApiToken: env.CF_API_TOKEN,
    });

    const runtimeEnv: AppRuntimeEnv = {
      storage,
      analyticsDb: env.ANALYTICS_DB ?? null,
      sessionSecret: env.SESSION_SECRET,
      adminUsername: env.ADMIN_USERNAME || 'admin',
      adminPasswordHash: env.ADMIN_PASSWORD_HASH || null,
      publicOrigin: env.PUBLIC_ORIGIN || DEFAULT_PUBLIC_ORIGIN,
      productionBranch: env.PRODUCTION_BRANCH || 'main',
      draftBranch: env.DRAFT_BRANCH || 'loom-drafts',
      analyticsEnabled: env.ANALYTICS_ENABLED !== 'false',
      githubConfigured: Boolean(env.GITHUB_ACCESS_TOKEN && env.GITHUB_OWNER && env.GITHUB_REPOSITORY),
      cloudflarePagesConfigured: Boolean(env.CF_ACCOUNT_ID && env.CF_PAGES_PROJECT && env.CF_API_TOKEN),
    };

    const app = createLoomApp(() => runtimeEnv);
    return app.fetch(request);
  },
};
