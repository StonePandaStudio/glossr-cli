import { Command } from 'commander';
import { registerPullCommand } from './commands/pull';
import pkg from '../package.json';

const program = new Command();

program
  .name('glossr')
  .description('Glossr CLI — fetch translation files from Glossr CDN endpoints')
  .version(pkg.version);

registerPullCommand(program);

program.parseAsync(process.argv).catch((err: unknown) => {
  process.stderr.write(
    `error: ${err instanceof Error ? err.message : String(err)}\n`
  );
  process.exit(1);
});
