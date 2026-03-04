import * as path from 'path';
import * as fs from 'fs';
import { buildPartnerSpecs } from '../../src/transforms/partner-spec-builder';

const SPECS_DIR = path.resolve(__dirname, '../../specs');
const OUTPUT_DIR = path.resolve(__dirname, '../tmp/batch');

beforeAll(() => {
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }
});

afterAll(() => {
  if (fs.existsSync(OUTPUT_DIR)) {
    fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
  }
});

describe('buildPartnerSpecs', () => {
  it('should transform all specs for all profiles', async () => {
    const result = await buildPartnerSpecs({
      specsDir: SPECS_DIR,
      outputDir: OUTPUT_DIR,
    });

    expect(result.totalSpecs).toBeGreaterThanOrEqual(2);
    expect(result.totalProfiles).toBeGreaterThanOrEqual(2);
    expect(result.results.length).toBe(result.totalSpecs * result.totalProfiles);
    expect(result.errors).toHaveLength(0);
  });

  it('should create output directories per profile', async () => {
    await buildPartnerSpecs({
      specsDir: SPECS_DIR,
      outputDir: OUTPUT_DIR,
    });

    expect(fs.existsSync(path.join(OUTPUT_DIR, 'default'))).toBe(true);
    expect(fs.existsSync(path.join(OUTPUT_DIR, 'premium'))).toBe(true);
  });

  it('should support filtering to a single profile', async () => {
    const result = await buildPartnerSpecs({
      specsDir: SPECS_DIR,
      outputDir: OUTPUT_DIR,
      profiles: ['premium'],
    });

    expect(result.totalProfiles).toBe(1);
    expect(result.results.every(r => r.profile === 'premium')).toBe(true);
  });

  it('should handle dry run for batch', async () => {
    const dryRunOutput = path.join(OUTPUT_DIR, 'dry-run');
    const result = await buildPartnerSpecs({
      specsDir: SPECS_DIR,
      outputDir: dryRunOutput,
      dryRun: true,
    });

    expect(result.results.length).toBeGreaterThan(0);
    expect(fs.existsSync(dryRunOutput)).toBe(false);
  });
});
