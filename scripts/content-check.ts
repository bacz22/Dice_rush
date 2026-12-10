// Validates Adventure content without a database: static checks (ADV-LB-01/02) and the three-star simulation.
import { adventureContent, formatContentIssue } from '../packages/game-config/src/adventure';
import { checkAdventureContent } from '../packages/game-rules/src/adventure-content-check';

const issues = checkAdventureContent(adventureContent);
const stages = adventureContent.flatMap(({ stages }) => stages);
if (issues.length) {
  for (const issue of issues) console.error(formatContentIssue(issue));
  console.error(`Adventure content check failed: ${issues.length} issue(s).`);
  process.exitCode = 1;
} else {
  console.log(`Adventure content OK: ${adventureContent.length} worlds, ${stages.length} stages `
    + `(${stages.filter(({ enabled }) => enabled).length} enabled).`);
}
