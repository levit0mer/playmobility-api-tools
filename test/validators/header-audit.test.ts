import * as path from 'path';
import * as fs from 'fs';
import * as yaml from 'js-yaml';
import { auditSpec } from '../../src/validators/header-audit';

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures');
const BOOKING_SPEC_PATH = path.resolve(__dirname, '../../specs/partner-booking-api.yaml');

beforeAll(() => {
  if (!fs.existsSync(FIXTURES_DIR)) {
    fs.mkdirSync(FIXTURES_DIR, { recursive: true });
  }
});

describe('auditSpec', () => {
  it('should detect internal headers in source spec', () => {
    const result = auditSpec(BOOKING_SPEC_PATH);

    expect(result.passed).toBe(false);
    expect(result.internalHeadersFound.length).toBeGreaterThan(0);

    const headerNames = result.internalHeadersFound.map(h => h.headerName);
    expect(headerNames).toContain('X-Internal-Trace-Id');
    expect(headerNames).toContain('X-Internal-Auth');
  });

  it('should detect internal headers in component definitions', () => {
    const result = auditSpec(BOOKING_SPEC_PATH);

    const componentDefs = result.internalHeadersFound.filter(
      h => h.type === 'component_definition'
    );
    expect(componentDefs.length).toBeGreaterThan(0);
  });

  it('should detect $ref-based internal headers', () => {
    const result = auditSpec(BOOKING_SPEC_PATH);

    const refHeaders = result.internalHeadersFound.filter(h => h.type === '$ref');
    expect(refHeaders.length).toBeGreaterThan(0);
  });

  it('should pass for a clean spec', () => {
    const cleanSpec = {
      openapi: '3.0.3',
      info: { title: 'Clean API', version: '1.0.0' },
      paths: {
        '/health': {
          get: {
            summary: 'Health check',
            parameters: [
              { name: 'Accept', in: 'header', schema: { type: 'string' } },
            ],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
      components: {
        parameters: {
          AcceptHeader: {
            name: 'Accept',
            in: 'header',
            schema: { type: 'string' },
          },
        },
      },
    };

    const fixturePath = path.join(FIXTURES_DIR, 'clean-spec.yaml');
    fs.writeFileSync(fixturePath, yaml.dump(cleanSpec));

    const result = auditSpec(fixturePath);
    expect(result.passed).toBe(true);
    expect(result.internalHeadersFound).toHaveLength(0);

    fs.unlinkSync(fixturePath);
  });

  it('should support custom internal header patterns', () => {
    const customSpec = {
      openapi: '3.0.3',
      info: { title: 'Custom Headers API', version: '1.0.0' },
      paths: {
        '/data': {
          get: {
            summary: 'Get data',
            parameters: [
              { name: 'X-Playmobility-Debug', in: 'header', schema: { type: 'string' } },
            ],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    };

    const fixturePath = path.join(FIXTURES_DIR, 'custom-headers-spec.yaml');
    fs.writeFileSync(fixturePath, yaml.dump(customSpec));

    const result = auditSpec(fixturePath, [/^X-Playmobility-/i]);
    expect(result.passed).toBe(false);
    expect(result.internalHeadersFound[0].headerName).toBe('X-Playmobility-Debug');

    fs.unlinkSync(fixturePath);
  });

  it('should report correct scan counts', () => {
    const result = auditSpec(BOOKING_SPEC_PATH);

    expect(result.totalParametersScanned).toBeGreaterThan(10);
    expect(result.componentsParametersChecked).toBeGreaterThanOrEqual(2);
  });
});
