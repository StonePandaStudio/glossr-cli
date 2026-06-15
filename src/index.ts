import { Command } from 'commander';
import { registerPullCommand } from './commands/pull';

const program = new Command();

program
  .name('glossr')
  .description('Glossr CLI — fetch translation files from CDN endpoints')
  .version('0.1.0');

registerPullCommand(program);

program.parseAsync(process.argv).catch((err: unknown) => {
  process.stderr.write(
    `error: ${err instanceof Error ? err.message : String(err)}\n`
  );
  process.exit(1);
});
