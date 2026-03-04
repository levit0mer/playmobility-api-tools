import * as path from 'path';
import * as fs from 'fs';
import * as yaml from 'js-yaml';
import { validateSpec } from '../../src/validators/spec-validator';

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures');
const BOOKING_SPEC_PATH = path.resolve(__dirname, '../../specs/partner-booking-api.yaml');
const FLEET_SPEC_PATH = path.resolve(__dirname, '../../specs/fleet-management-api.yaml');

beforeAll(() => {
  if (!fs.existsSync(FIXTURES_DIR)) {
    fs.mkdirSync(FIXTURES_DIR, { recursive: true });
  }
});

describe('validateSpec', () => {
  it('should validate booking spec successfully', () => {
    const result = validateSpec(BOOKING_SPEC_PATH);
    expect(result.valid).toBe(true);
    expect(result.errors.filter(e => e.severity === 'error')).toHaveLength(0);
  });

  it('should validate fleet spec successfully', () => {
    const result = validateSpec(FLEET_SPEC_PATH);
    expect(result.valid).toBe(true);
  });

  it('should fail on missing required fields', () => {
    const badSpec = { paths: { '/foo': { get: { responses: { '200': { description: 'ok' } } } } } };
    const fixturePath = path.join(FIXTURES_DIR, 'bad-spec.yaml');
    fs.writeFileSync(fixturePath, yaml.dump(badSpec));

    const result = validateSpec(fixturePath);
    expect(result.valid).toBe(false);

    const errorPaths = result.errors.map(e => e.path);
    expect(errorPaths).toContain('openapi');
    expect(errorPaths).toContain('info');

    fs.unlinkSync(fixturePath);
  });

  it('should detect broken $ref links', () => {
    const brokenRefSpec = {
      openapi: '3.0.3',
      info: { title: 'Broken Refs', version: '1.0.0' },
      paths: {
        '/test': {
          get: {
            parameters: [
              { $ref: '#/components/parameters/DoesNotExist' },
            ],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };

    const fixturePath = path.join(FIXTURES_DIR, 'broken-ref-spec.yaml');
    fs.writeFileSync(fixturePath, yaml.dump(brokenRefSpec));

    const result = validateSpec(fixturePath);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.message.includes('Broken $ref'))).toBe(true);

    fs.unlinkSync(fixturePath);
  });

  it('should handle unreadable file', () => {
    const result = validateSpec('/nonexistent/path/spec.yaml');
    expect(result.valid).toBe(false);
    expect(result.errors[0].message).toContain('Cannot read file');
  });

  it('should detect missing security scheme definitions', () => {
    const missingSchemeSpec = {
      openapi: '3.0.3',
      info: { title: 'Missing Scheme', version: '1.0.0' },
      paths: {
        '/test': {
          get: { responses: { '200': { description: 'OK' } } },
        },
      },
      security: [{ OAuth2: [] }],
      components: {
        securitySchemes: {
          BearerAuth: { type: 'http', scheme: 'bearer' },
        },
      },
    };

    const fixturePath = path.join(FIXTURES_DIR, 'missing-scheme-spec.yaml');
    fs.writeFileSync(fixturePath, yaml.dump(missingSchemeSpec));

    const result = validateSpec(fixturePath);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.message.includes('OAuth2'))).toBe(true);

    fs.unlinkSync(fixturePath);
  });
});
