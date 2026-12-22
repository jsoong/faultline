/** Turns an Atlassian Document Format description into plain text. */

interface AdfNode {
  type?: string;
  text?: string;
  attrs?: { text?: unknown };
  content?: AdfNode[];
}

/** These nodes hold a line of text, so a line break belongs after each of them. */
const LINE_NODES = new Set(['paragraph', 'heading', 'codeBlock', 'hardBreak', 'rule']);

export function adfToText(document: unknown): string {
  let text = '';
  const visit = (node: AdfNode | null | undefined) => {
    if (!node || typeof node !== 'object') return;
    if (typeof node.text === 'string') text += node.text;
    // Mentions, statuses and emoji keep their visible text in attrs.
    else if (typeof node.attrs?.text === 'string') text += node.attrs.text;
    if (Array.isArray(node.content)) node.content.forEach(visit);
    if (node.type && LINE_NODES.has(node.type)) text += '\n';
  };
  visit(document as AdfNode);
  return text.trim();
}
