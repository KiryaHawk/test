import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const stop = (message) => {
  console.error(message);
  process.exit(1);
};
try {
  if (!existsSync('.git')) stop('This is not a Git clone. See docs/WFM-SETUP.md.');
  const branch = git('branch', '--show-current');
  if (
    ![
      'codex/hk-020-reviewer-start',
      'codex/hk-019-edit-shift',
      'codex/hk-018-auto-forecast',
      'codex/hk-017-file-first',
      'codex/hk-014-acceptance',
      'codex/hk-013-offline-ui',
      'main',
    ].includes(branch)
  )
    stop('Unexpected branch. Update stopped.');
  if (
    ![
      'https://github.com/KiryaHawk/test.git',
      'https://github.com/KiryaHawk/test',
      'git@github.com:KiryaHawk/test.git',
    ].includes(git('remote', 'get-url', 'origin'))
  )
    stop('Unexpected Git remote.');
  if (git('status', '--porcelain')) stop('Save your local changes first. Update stopped.');
  console.log(git('pull', '--ff-only', 'origin', branch));
  console.log(git('log', '-1', '--oneline'));
} catch (e) {
  stop(e.message);
}
