export class GithubUnavailable extends Error {}
export function githubSnapshot(options: { repository: string, branch: string, config: Record<string, any>, token?: string | null, fetchImpl?: typeof fetch, timeoutMs?: number }): Promise<Record<string, any>>
