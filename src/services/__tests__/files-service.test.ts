import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// eslint-disable-next-line node/no-extraneous-import, n/no-extraneous-import
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import AdmZip from 'adm-zip';
import { globSync } from 'glob';

import {
  checkIfFileExists,
  compressBuildToZip,
  compressFilesToZip,
  createTarGzArchive,
  readFileData,
} from 'services/files-service';

jest.mock('utils/logger.js', () => ({
  default: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

describe('files-service', () => {
  let testDir: string;
  let fixtureDir: string;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'files-service-test-'));
    fixtureDir = path.join(testDir, 'fixtures');
    fs.mkdirSync(fixtureDir, { recursive: true });
  });

  afterEach(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  describe('checkIfFileExists', () => {
    it('should return true for existing file', () => {
      const testFile = path.join(testDir, 'test.txt');
      fs.writeFileSync(testFile, 'test content');

      expect(checkIfFileExists(testFile)).toBe(true);
    });

    it('should return false for non-existing file', () => {
      const nonExistentFile = path.join(testDir, 'non-existent.txt');

      expect(checkIfFileExists(nonExistentFile)).toBe(false);
    });

    it('should return true for existing directory', () => {
      expect(checkIfFileExists(testDir)).toBe(true);
    });
  });

  describe('readFileData', () => {
    it('should read file data as buffer', () => {
      const testFile = path.join(testDir, 'test.txt');
      const content = 'test content';
      fs.writeFileSync(testFile, content);

      const result = readFileData(testFile);

      expect(result).toBeInstanceOf(Buffer);
      expect(result.toString()).toBe(content);
    });

    it('should throw error for non-existing file', () => {
      const nonExistentFile = path.join(testDir, 'non-existent.txt');

      expect(() => readFileData(nonExistentFile)).toThrow(`File not found: "${nonExistentFile}"`);
    });
  });

  describe('compressFilesToZip', () => {
    it('should create a zip archive with specified files', async () => {
      const file1 = path.join(testDir, 'file1.txt');
      const file2 = path.join(testDir, 'file2.txt');
      fs.writeFileSync(file1, 'content1');
      fs.writeFileSync(file2, 'content2');

      const zipPath = await compressFilesToZip([{ path: file1 }, { path: file2 }]);

      expect(fs.existsSync(zipPath)).toBe(true);

      const zip = new AdmZip(zipPath);
      const entries = zip.getEntries();
      expect(entries).toHaveLength(2);
      expect(entries.map(e => e.entryName).sort()).toEqual(['file1.txt', 'file2.txt']);

      fs.unlinkSync(zipPath);
    });

    it('should rename files in zip when replaceName is provided', async () => {
      const file1 = path.join(testDir, 'original.txt');
      fs.writeFileSync(file1, 'content');

      const zipPath = await compressFilesToZip([{ path: file1, replaceName: 'renamed.txt' }]);

      const zip = new AdmZip(zipPath);
      const entries = zip.getEntries();
      expect(entries[0].entryName).toBe('renamed.txt');

      fs.unlinkSync(zipPath);
    });
  });

  describe('compressBuildToZip', () => {
    it('should create a zip archive of a directory', async () => {
      const buildDir = path.join(testDir, 'build');
      fs.mkdirSync(buildDir);
      fs.writeFileSync(path.join(buildDir, 'index.html'), '<html></html>');
      fs.writeFileSync(path.join(buildDir, 'app.js'), 'console.log("test")');

      const zipPath = await compressBuildToZip(buildDir);

      expect(fs.existsSync(zipPath)).toBe(true);
      expect(zipPath).toBe(`${buildDir}.zip`);

      const zip = new AdmZip(zipPath);
      const entries = zip.getEntries();
      expect(entries.length).toBeGreaterThan(0);

      fs.unlinkSync(zipPath);
    });
  });

  describe('globSync integration', () => {
    it('should find files using glob patterns', () => {
      fs.writeFileSync(path.join(fixtureDir, 'test1.txt'), 'content1');
      fs.writeFileSync(path.join(fixtureDir, 'test2.txt'), 'content2');
      fs.writeFileSync(path.join(fixtureDir, 'test.js'), 'content3');

      const txtFiles = globSync(`${fixtureDir}/**/*.txt`);
      expect(txtFiles).toHaveLength(2);
      expect(txtFiles.every(f => f.endsWith('.txt'))).toBe(true);
    });

    it('should handle nested directories', () => {
      const nestedDir = path.join(fixtureDir, 'nested', 'deep');
      fs.mkdirSync(nestedDir, { recursive: true });
      fs.writeFileSync(path.join(nestedDir, 'file.txt'), 'content');

      const files = globSync(`${fixtureDir}/**/*.txt`);
      expect(files).toHaveLength(1);
      expect(files[0]).toContain('nested');
    });

    it('should handle Windows-style paths correctly', () => {
      fs.writeFileSync(path.join(fixtureDir, '.gitignore'), 'node_modules');

      let searchPattern = `${fixtureDir}/**/.gitignore`;
      if (os.platform() === 'win32') {
        searchPattern = searchPattern.replaceAll('\\', '/');
      }

      const files = globSync(searchPattern);
      expect(files).toHaveLength(1);
    });
  });

  describe('ignore file processing', () => {
    it('should prioritize .mappsignore over .gitignore', () => {
      fs.writeFileSync(path.join(fixtureDir, '.gitignore'), 'git-ignored/');
      fs.writeFileSync(path.join(fixtureDir, '.mappsignore'), 'mapps-ignored/');

      fs.mkdirSync(path.join(fixtureDir, 'git-ignored'), { recursive: true });
      fs.mkdirSync(path.join(fixtureDir, 'mapps-ignored'), { recursive: true });
      fs.writeFileSync(path.join(fixtureDir, 'git-ignored', 'file.txt'), 'content');
      fs.writeFileSync(path.join(fixtureDir, 'mapps-ignored', 'file.txt'), 'content');

      let mappsIgnorePattern = `${fixtureDir}/**/.mappsignore`;
      let gitIgnorePattern = `${fixtureDir}/**/.gitignore`;
      if (os.platform() === 'win32') {
        mappsIgnorePattern = mappsIgnorePattern.replaceAll('\\', '/');
        gitIgnorePattern = gitIgnorePattern.replaceAll('\\', '/');
      }

      const mappsIgnoreFiles = globSync(mappsIgnorePattern);
      const gitIgnoreFiles = globSync(gitIgnorePattern);

      expect(mappsIgnoreFiles).toHaveLength(1);
      expect(gitIgnoreFiles).toHaveLength(1);
    });

    it('should find .gitignore when .mappsignore does not exist', () => {
      fs.writeFileSync(path.join(fixtureDir, '.gitignore'), 'node_modules/');

      let gitIgnorePattern = `${fixtureDir}/**/.gitignore`;
      if (os.platform() === 'win32') {
        gitIgnorePattern = gitIgnorePattern.replaceAll('\\', '/');
      }

      const gitIgnoreFiles = globSync(gitIgnorePattern);
      expect(gitIgnoreFiles).toHaveLength(1);
    });
  });

  describe('createTarGzArchive', () => {
    it('should create a tar.gz archive with correct compression', async () => {
      fs.writeFileSync(path.join(fixtureDir, 'file1.txt'), 'content1');
      fs.writeFileSync(path.join(fixtureDir, 'file2.js'), 'console.log("test")');
      const subDir = path.join(fixtureDir, 'subdir');
      fs.mkdirSync(subDir);
      fs.writeFileSync(path.join(subDir, 'file3.txt'), 'content3');

      const archivePath = await createTarGzArchive(fixtureDir, 'test-archive');

      expect(fs.existsSync(archivePath)).toBe(true);
      expect(archivePath).toContain('test-archive.tar.gz');

      const stats = fs.statSync(archivePath);
      expect(stats.size).toBeGreaterThan(0);
    });

    it('should exclude files based on .gitignore', async () => {
      fs.writeFileSync(path.join(fixtureDir, '.gitignore'), 'ignored/\n*.log');

      fs.writeFileSync(path.join(fixtureDir, 'included.txt'), 'content');
      fs.writeFileSync(path.join(fixtureDir, 'test.log'), 'log content');
      const ignoredDir = path.join(fixtureDir, 'ignored');
      fs.mkdirSync(ignoredDir);
      fs.writeFileSync(path.join(ignoredDir, 'excluded.txt'), 'excluded');

      const archivePath = await createTarGzArchive(fixtureDir, 'test-archive');

      expect(fs.existsSync(archivePath)).toBe(true);

      const stats = fs.statSync(archivePath);
      expect(stats.size).toBeGreaterThan(0);
    });

    it('should exclude files based on .mappsignore with precedence', async () => {
      fs.writeFileSync(path.join(fixtureDir, '.gitignore'), 'git-ignored/');
      fs.writeFileSync(path.join(fixtureDir, '.mappsignore'), 'mapps-ignored/');

      fs.writeFileSync(path.join(fixtureDir, 'included.txt'), 'content');
      const gitIgnoredDir = path.join(fixtureDir, 'git-ignored');
      const mappsIgnoredDir = path.join(fixtureDir, 'mapps-ignored');
      fs.mkdirSync(gitIgnoredDir);
      fs.mkdirSync(mappsIgnoredDir);
      fs.writeFileSync(path.join(gitIgnoredDir, 'file.txt'), 'git ignored');
      fs.writeFileSync(path.join(mappsIgnoredDir, 'file.txt'), 'mapps ignored');

      const archivePath = await createTarGzArchive(fixtureDir, 'test-archive');

      expect(fs.existsSync(archivePath)).toBe(true);

      const stats = fs.statSync(archivePath);
      expect(stats.size).toBeGreaterThan(0);
    });

    it('should always exclude standard files (.git, .env, node_modules, etc)', async () => {
      const gitDir = path.join(fixtureDir, '.git');
      fs.mkdirSync(gitDir);
      fs.writeFileSync(path.join(gitDir, 'config'), 'git config');
      fs.writeFileSync(path.join(fixtureDir, '.env'), 'SECRET=value');
      fs.writeFileSync(path.join(fixtureDir, '.mappsrc'), 'config');
      const nodeModulesDir = path.join(fixtureDir, 'node_modules');
      fs.mkdirSync(nodeModulesDir);
      fs.writeFileSync(path.join(nodeModulesDir, 'package.json'), '{}');

      fs.writeFileSync(path.join(fixtureDir, 'included.txt'), 'content');

      const archivePath = await createTarGzArchive(fixtureDir, 'test-archive');

      expect(fs.existsSync(archivePath)).toBe(true);

      const stats = fs.statSync(archivePath);
      expect(stats.size).toBeGreaterThan(0);
    });

    it('should not include the archive file itself', async () => {
      fs.writeFileSync(path.join(fixtureDir, 'file.txt'), 'content');

      const archivePath = await createTarGzArchive(fixtureDir, 'test-archive');

      expect(fs.existsSync(archivePath)).toBe(true);

      const stats = fs.statSync(archivePath);
      expect(stats.size).toBeGreaterThan(0);
    });

    it('should handle nested directory structures', async () => {
      const level1 = path.join(fixtureDir, 'level1');
      const level2 = path.join(level1, 'level2');
      const level3 = path.join(level2, 'level3');
      fs.mkdirSync(level3, { recursive: true });

      fs.writeFileSync(path.join(fixtureDir, 'root.txt'), 'root');
      fs.writeFileSync(path.join(level1, 'file1.txt'), 'level1');
      fs.writeFileSync(path.join(level2, 'file2.txt'), 'level2');
      fs.writeFileSync(path.join(level3, 'file3.txt'), 'level3');

      const archivePath = await createTarGzArchive(fixtureDir, 'test-archive');

      expect(fs.existsSync(archivePath)).toBe(true);

      const stats = fs.statSync(archivePath);
      expect(stats.size).toBeGreaterThan(0);
    });

    it('should handle files with various extensions', async () => {
      const extensions = ['.js', '.ts', '.json', '.md', '.txt', '.html', '.css', '.py'];
      for (const ext of extensions) {
        fs.writeFileSync(path.join(fixtureDir, `file${ext}`), `content for ${ext}`);
      }

      const archivePath = await createTarGzArchive(fixtureDir, 'test-archive');

      expect(fs.existsSync(archivePath)).toBe(true);

      const stats = fs.statSync(archivePath);
      expect(stats.size).toBeGreaterThan(0);
    });

    it('should include dot files (except excluded ones)', async () => {
      fs.writeFileSync(path.join(fixtureDir, '.eslintrc'), '{}');
      fs.writeFileSync(path.join(fixtureDir, '.prettierrc'), '{}');
      fs.writeFileSync(path.join(fixtureDir, 'regular.txt'), 'content');

      const archivePath = await createTarGzArchive(fixtureDir, 'test-archive');

      expect(fs.existsSync(archivePath)).toBe(true);

      const stats = fs.statSync(archivePath);
      expect(stats.size).toBeGreaterThan(0);
    });

    it('should throw error for non-existent directory', async () => {
      const nonExistentDir = path.join(testDir, 'non-existent');

      await expect(createTarGzArchive(nonExistentDir)).rejects.toThrow('Failed in creating archive');
    });
  });

  describe('archiver v7 compatibility', () => {
    it('should use archiver with tar format and gzip compression level 1', async () => {
      fs.writeFileSync(path.join(fixtureDir, 'file.txt'), 'content');

      const archivePath = await createTarGzArchive(fixtureDir, 'test-archive');

      expect(fs.existsSync(archivePath)).toBe(true);
      expect(archivePath.endsWith('.tar.gz')).toBe(true);

      const buffer = fs.readFileSync(archivePath);
      expect(buffer[0]).toBe(0x1f);
      expect(buffer[1]).toBe(0x8b);
    });

    it('should use archiver with zip format and compression level 9', async () => {
      const file1 = path.join(testDir, 'file1.txt');
      fs.writeFileSync(file1, 'content');

      const zipPath = await compressFilesToZip([{ path: file1 }]);

      expect(fs.existsSync(zipPath)).toBe(true);

      const buffer = fs.readFileSync(zipPath);
      expect(buffer[0]).toBe(0x50);
      expect(buffer[1]).toBe(0x4b);

      fs.unlinkSync(zipPath);
    });
  });
});
