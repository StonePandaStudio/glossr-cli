import { mkdtempSync, rmSync, readFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { validateOutputPath, writeOutput } from '../../src/utils/fs';

describe('fs utilities', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'glossr-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('validateOutputPath', () => {
    it('validateOutputPath: returns void without creating directories when ancestor is writable', () => {
      const outputPath = join(tmpDir, 'new-subdir', 'file.json');
      expect(() => validateOutputPath(outputPath)).not.toThrow();
      expect(existsSync(join(tmpDir, 'new-subdir'))).toBe(false);
    });

    it('validateOutputPath: throws "cannot write to output directory" when directory is not writable', () => {
      const outputPath = join(tmpDir, 'test.json');
      const fs = require('fs');
      const originalAccessSync = fs.accessSync;

      fs.accessSync = jest.fn(() => {
        throw new Error('EACCES: permission denied');
      });

      try {
        const thrown = expect(() => validateOutputPath(outputPath));
        thrown.toThrow(/cannot write to output directory/);
        thrown.toThrow(/EACCES/);
      } finally {
        fs.accessSync = originalAccessSync;
      }
    });
  });

  describe('writeOutput', () => {
    it('writeOutput: writes file content to the given path', () => {
      const outputPath = join(tmpDir, 'out.json');
      writeOutput(outputPath, '{"a":1}', tmpDir);
      expect(readFileSync(outputPath, 'utf-8')).toBe('{"a":1}');
    });

    it('writeOutput: creates parent directories when they do not exist', () => {
      const outputPath = join(tmpDir, 'deep', 'nested', 'file.json');
      writeOutput(outputPath, 'x', tmpDir);
      expect(existsSync(outputPath)).toBe(true);
      expect(readFileSync(outputPath, 'utf-8')).toBe('x');
    });

    it('writeOutput: throws on path traversal outside basePath', () => {
      const outputPath = join(tmpDir, '..', 'escape.json');
      expect(() => writeOutput(outputPath, 'x', tmpDir)).toThrow(
        /output path cannot traverse outside base directory/
      );
    });

    it('writeOutput: allows path at the root of basePath', () => {
      const outputPath = join(tmpDir, 'file.json');
      expect(() => writeOutput(outputPath, 'x', tmpDir)).not.toThrow();
      expect(existsSync(outputPath)).toBe(true);
    });

    it('writeOutput: allows deeply nested path within basePath', () => {
      const outputPath = join(tmpDir, 'a', 'b', 'c.json');
      expect(() => writeOutput(outputPath, 'x', tmpDir)).not.toThrow();
      expect(existsSync(outputPath)).toBe(true);
    });
  });
});
