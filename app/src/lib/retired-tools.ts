/**
 * Tools Brain no longer uses. One shared list for node cleanup and old chat labels.
 * Keep 'cerebras' / 'Cerebras (free)' until Owner says to drop the compatibility.
 */

/** Exact entity titles (matched case-insensitively) archived on sign-in and sync. */
export const RETIRED_TOOL_TITLES = [
  'freebuff',
  'archil',
  'comet',
  'cerebras',
  'perplexity',
  'active tool: perplexity',
] as const;

/** Old provider labels that must still parse when loading saved chat sessions. */
export const RETIRED_CHAT_LABELS = ['Freebuff (free)', 'Cerebras (free)', 'Perplexity'] as const;

/** Live tag label for Brain search (not a provider seat). */
export const BRAIN_SEARCH_LABEL = 'Brain search';

/** Team seats removed from the live roster; historic chat lines still use these speaker ids. */
export const RETIRED_AGENT_IDS = ['perplexity'] as const;
export type RetiredAgentId = (typeof RETIRED_AGENT_IDS)[number];

const RETIRED_AGENT_NAMES: Record<RetiredAgentId, string> = { perplexity: 'Perplexity' };

export function isRetiredAgent(id: string): id is RetiredAgentId {
  return (RETIRED_AGENT_IDS as readonly string[]).includes(id);
}

/** Display name for a chat speaker, including retired seats. */
export function retiredAgentName(id: string): string | null {
  return isRetiredAgent(id) ? RETIRED_AGENT_NAMES[id] : null;
}
