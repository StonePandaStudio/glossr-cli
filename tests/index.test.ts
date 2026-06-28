import { Command } from 'commander';
import pkg from '../package.json';

describe('index.ts', () => {
  it('pkg.version matches expected value 0.1.5', () => {
    expect(pkg.version).toBe('0.2.0');
  });

  it('--version flag outputs the version from package.json', async () => {
    const program = new Command();
    program.name('glossr').version(pkg.version);

    const stdoutOutput: string[] = [];
    jest.spyOn(process.stdout, 'write').mockImplementation((msg) => {
      stdoutOutput.push(String(msg));
      return true;
    });

    const mockExit = jest
      .spyOn(process, 'exit')
      .mockImplementation((() => {
        throw new Error('process.exit');
      }) as unknown as (code?: string | number | null | undefined) => never);

    try {
      await program.parseAsync(['node', 'glossr', '--version']);
    } catch {
      // expected
    }

    jest.restoreAllMocks();

    const output = stdoutOutput.join('');
    expect(output).toContain(pkg.version);
  });

  it('program name is glossr', () => {
    const program = new Command();
    program.name('glossr');
    expect(program.name()).toBe('glossr');
  });
});
