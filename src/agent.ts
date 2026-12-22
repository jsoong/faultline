/**
 * Read-only actions for the Faultline Analyst agent. Rovo calls these functions
 * directly with the action's inputs, and the scan runs as the person chatting.
 */
import { counterpartyReport, portfolioReport } from './core/report';
import { UserFacingError } from './jira';
import { scanJira } from './scan';

async function answer<T>(work: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await work();
  } catch (error) {
    // Other errors must reach Forge. That includes the one that asks the user for access.
    if (error instanceof UserFacingError) return { error: error.message };
    throw error;
  }
}

export const getPortfolioExposure = () => answer(async () => portfolioReport(await scanJira()));

export const getCounterpartyExposure = (payload: { name?: unknown }) =>
  answer(async () => {
    // The input comes from a language model, so it is checked like any other outside data.
    const name = typeof payload?.name === 'string' ? payload.name.trim().slice(0, 200) : '';
    if (!name) throw new UserFacingError('A company name is required.');
    return counterpartyReport(await scanJira(), name);
  });
