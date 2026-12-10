// Validates Adventure and achievement content without a database.
import { adventureContent, formatContentIssue } from '../packages/game-config/src/adventure';
import { achievementDefinitions, validateAchievementDefinitions } from '../packages/game-config/src/achievements';
import { checkAdventureContent } from '../packages/game-rules/src/adventure-content-check';

const issues = checkAdventureContent(adventureContent);
const stages = adventureContent.flatMap(({ stages }) => stages);
const achievementIssues = validateAchievementDefinitions(achievementDefinitions, adventureContent.map(({ id }) => id));
if (issues.length || achievementIssues.length) {
  for (const issue of issues) console.error(formatContentIssue(issue));
  for (const { id, code, message } of achievementIssues) console.error(`${id} [${code}]: ${message}`);
  console.error(`Content check failed: ${issues.length + achievementIssues.length} issue(s).`);
  process.exitCode = 1;
} else {
  console.log(`Adventure content OK: ${adventureContent.length} worlds, ${stages.length} stages `
    + `(${stages.filter(({ enabled }) => enabled).length} enabled).`);
  console.log(`Achievement content OK: ${achievementDefinitions.filter(({ enabled }) => enabled).length} enabled definitions.`);
}
