// The details used in /privacy and /terms. Change them here only.
// {{KEY}} in privacy.md and terms.md is replaced with the value below.
export const LEGAL_DETAILS = {
  OPERATOR: 'Real Social (operated by an individual based in Indore, India)',
  CITY: 'Indore',                              // "courts in Indore, India"
  UPDATED: '23 November 2026',                 // "Last updated" date on both pages
};

export function fillDetails(markdown) {
  return markdown.replace(/\{\{(\w+)\}\}/g, (m, key) => LEGAL_DETAILS[key] ?? m);
}
