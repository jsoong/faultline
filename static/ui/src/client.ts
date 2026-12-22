/** The page's only way to reach the outside: Jira through Forge, or sample data in `npm run dev`. */
import type { Api, Reply } from '../../../src/core/api';

export type Call = <Name extends keyof Api>(name: Name, input: Api[Name]['input']) => Promise<Api[Name]['output']>;

/**
 * True in `npm run dev` and false in `vite build`, so the mock never ships to Jira.
 * The bridge is imported on demand because it throws when loaded outside Jira.
 */
const MOCK = import.meta.env.DEV;
const loadBridge = () => import('@forge/bridge');

const callForge: Call = async (name, input) => {
  const { invoke } = await loadBridge();
  const reply = (await invoke(name, input)) as Reply<Api[typeof name]['output']>;
  if (!reply.ok) throw new Error(reply.error);
  return reply.value;
};

export const call: Call = MOCK
  ? async (name, input) => (await import('./mock')).callMock(name, input)
  : callForge;

/** Makes Jira's light and dark design tokens available as CSS variables. */
export async function enableTheme() {
  if (MOCK) return;
  const { view } = await loadBridge();
  // Without the theme the page still works, using the fallback colors.
  await view.theme.enable().catch(() => undefined);
}

/**
 * The Jira site's address, for example https://example.atlassian.net.
 * The page itself is served from Atlassian's CDN, so a relative link would point there instead.
 */
let siteUrl = MOCK ? 'https://example.atlassian.net' : '';

export async function loadSiteUrl() {
  if (MOCK) return;
  const { view } = await loadBridge();
  // If this fails, links have no address to copy, but clicking them still works.
  siteUrl = await view.getContext().then((context) => context.siteUrl.replace(/\/+$/, '')).catch(() => '');
}

export const issueUrl = (key: string) => (siteUrl ? `${siteUrl}/browse/${key}` : undefined);

/** Opens the issue in a new tab. The iframe is not allowed to open tabs itself, so Jira does it. */
export async function openIssue(key: string) {
  if (MOCK) return;
  const { router } = await loadBridge();
  await router.open(issueUrl(key) ?? `/browse/${key}`);
}

/**
 * Jira search can lag a few seconds behind a change. The IDs of issues changed in
 * the last ten minutes are kept for this tab, so a rescan or a reload can ask Jira
 * to double-check exactly those issues.
 */
const RECENT_KEY = 'faultline-recent';
const RECENT_MS = 10 * 60 * 1000;
let recent: { id: string; at: number }[] = [];
try {
  recent = JSON.parse(sessionStorage.getItem(RECENT_KEY) ?? '[]');
} catch {
  // Storage can be blocked inside an iframe. The list then lasts until the page reloads.
}

export function rememberIssues(ids: string[]) {
  const now = Date.now();
  recent = [...ids.map((id) => ({ id, at: now })), ...recent.filter((r) => !ids.includes(r.id))].slice(0, 50);
  try {
    sessionStorage.setItem(RECENT_KEY, JSON.stringify(recent));
  } catch {
    // See above.
  }
}

export function recentIssueIds(): string[] {
  return recent.filter((r) => Date.now() - r.at < RECENT_MS).map((r) => r.id);
}
