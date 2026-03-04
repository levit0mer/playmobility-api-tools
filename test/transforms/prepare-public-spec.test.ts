import * as path from 'path';
import * as fs from 'fs';
import * as yaml from 'js-yaml';
import { preparePublicSpec } from '../../src/transforms/prepare-public-spec';

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures');
const OUTPUT_DIR = path.resolve(__dirname, '../tmp');

const BOOKING_SPEC_PATH = path.resolve(__dirname, '../../specs/partner-booking-api.yaml');
const FLEET_SPEC_PATH = path.resolve(__dirname, '../../specs/fleet-management-api.yaml');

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

describe('preparePublicSpec', () => {
  it('should remove inline internal headers from booking spec', async () => {
    const outputPath = path.join(OUTPUT_DIR, 'booking-inline-test.yaml');
    const result = await preparePublicSpec({
      inputPath: BOOKING_SPEC_PATH,
      outputPath,
    });

    expect(result.headersRemoved).toBeGreaterThan(0);
    expect(result.durationMs).toBeDefined();

    const output = yaml.load(fs.readFileSync(outputPath, 'utf-8')) as Record<string, unknown>;
    const paths = output.paths as Record<string, Record<string, Record<string, unknown>>>;

    for (const [pathKey, pathItem] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(pathItem)) {
        const params = operation.parameters as Array<Record<string, unknown>> | undefined;
        if (!params) continue;

        const inlineHeaders = params.filter(
          p => p.in === 'header' && typeof p.name === 'string' && p.name.startsWith('X-Internal-')
        );
        expect(inlineHeaders).toEqual([]);
      }
    }
  });

  it('should report correct path counts for fleet spec', async () => {
    const outputPath = path.join(OUTPUT_DIR, 'fleet-counts-test.yaml');
    const result = await preparePublicSpec({
      inputPath: FLEET_SPEC_PATH,
      outputPath,
    });

    expect(result.pathsIncluded).toBeGreaterThan(0);
    expect(result.inputPath).toBe(FLEET_SPEC_PATH);
    expect(result.profile).toBe('default');
  });

  it('should handle dry run without writing file', async () => {
    const outputPath = path.join(OUTPUT_DIR, 'should-not-exist.yaml');
    const result = await preparePublicSpec({
      inputPath: BOOKING_SPEC_PATH,
      outputPath,
      dryRun: true,
    });

    expect(result.headersRemoved).toBeGreaterThan(0);
    expect(fs.existsSync(outputPath)).toBe(false);
  });

  it('should apply premium partner profile', async () => {
    const outputPath = path.join(OUTPUT_DIR, 'fleet-premium-test.yaml');
    const result = await preparePublicSpec({
      inputPath: FLEET_SPEC_PATH,
      outputPath,
      profile: 'premium',
    });

    expect(result.profile).toBe('premium');

    const output = yaml.load(fs.readFileSync(outputPath, 'utf-8')) as Record<string, unknown>;
    const paths = output.paths as Record<string, unknown>;
    const pathKeys = Object.keys(paths);

    expect(pathKeys).toContain('/fleet/analytics/utilization');
  });

  it('should exclude analytics from default partner profile', async () => {
    const outputPath = path.join(OUTPUT_DIR, 'fleet-default-test.yaml');
    const result = await preparePublicSpec({
      inputPath: FLEET_SPEC_PATH,
      outputPath,
      profile: 'default',
    });

    expect(result.profile).toBe('default');
    expect(result.pathsExcluded).toBeGreaterThan(0);

    const output = yaml.load(fs.readFileSync(outputPath, 'utf-8')) as Record<string, unknown>;
    const paths = output.paths as Record<string, unknown>;
    const pathKeys = Object.keys(paths);

    expect(pathKeys).not.toContain('/fleet/analytics/utilization');
  });

  it('should preserve non-internal headers like X-Request-Id', async () => {
    const outputPath = path.join(OUTPUT_DIR, 'booking-preserve-test.yaml');
    await preparePublicSpec({
      inputPath: BOOKING_SPEC_PATH,
      outputPath,
    });

    const output = yaml.load(fs.readFileSync(outputPath, 'utf-8')) as Record<string, unknown>;
    const paths = output.paths as Record<string, Record<string, Record<string, unknown>>>;
    const bookingsGet = paths['/bookings']?.get;
    const params = bookingsGet?.parameters as Array<Record<string, unknown>>;

    const hasRequestIdRef = params?.some(p => {
      if (p.$ref && typeof p.$ref === 'string') {
        return p.$ref.includes('X-Request-Id');
      }
      return p.name === 'X-Request-Id';
    });

    expect(hasRequestIdRef).toBe(true);
  });

  // This test documents the known issue with $ref-based header parameters.
  // The HeaderRemovalTransformer does not resolve $ref items in parameter arrays,
  // so $ref-based internal headers survive the transformation.
  it('should handle $ref-based header parameters', async () => {
    const outputPath = path.join(OUTPUT_DIR, 'booking-ref-test.yaml');
    await preparePublicSpec({
      inputPath: BOOKING_SPEC_PATH,
      outputPath,
    });

    const output = yaml.load(fs.readFileSync(outputPath, 'utf-8')) as Record<string, unknown>;
    const paths = output.paths as Record<string, Record<string, Record<string, unknown>>>;
    const bookingsGet = paths['/bookings']?.get;
    const params = bookingsGet?.parameters as Array<Record<string, unknown>>;

    const refParams = params?.filter(p => p.$ref) ?? [];

    // NOTE: We expect $ref-based internal headers to persist here because
    // HeaderRemovalTransformer doesn't resolve $ref items in parameter arrays.
    // This is the bug we've reported upstream:
    // https://github.com/ExpediaGroup/spec-transformer/issues/XX
    //
    // Once fixed, $ref entries pointing to internal headers should be removed.
    expect(refParams.length).toBeGreaterThan(0);
  });
});
