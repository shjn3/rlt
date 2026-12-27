import type { Issue } from '../check/validate';
import type { Selection } from '../edit/elements';

/** The problem list. Clicking a line selects what it is about. */
export function showIssues(root: HTMLElement, issues: Issue[], checked: boolean, select: (s: Selection) => void): void {
    const title = document.createElement('h3');
    title.textContent = issues.length ? `Problems (${issues.length})` : checked ? 'No problems found' : 'No problems';
    const lines = issues.map(issue => {
        const line = document.createElement('button');
        line.className = 'issue ' + issue.severity;
        line.textContent = issue.message;
        if (issue.selection) line.onclick = () => select(issue.selection!);
        return line;
    });
    root.replaceChildren(title, ...lines);
}
