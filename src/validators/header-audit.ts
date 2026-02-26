import * as yaml from 'js-yaml';
import * as fs from 'fs';
import { logger } from '../utils/logger';

export interface HeaderAuditResult {
  specPath: string;
  passed: boolean;
  internalHeadersFound: HeaderOccurrence[];
  totalParametersScanned: number;
  componentsParametersChecked: number;
}

export interface HeaderOccurrence {
  headerName: string;
  location: string;
  type: 'inline' | '$ref' | 'component_definition';
}

const INTERNAL_HEADER_PATTERNS = [
  /^X-Internal-/i,
  /^X-Service-Mesh-/i,
  /^X-Debug-/i,
];

function isInternalHeader(name: string): boolean {
  return INTERNAL_HEADER_PATTERNS.some(pattern => pattern.test(name));
}

function extractRefName(ref: string): string {
  const parts = ref.split('/');
  return parts[parts.length - 1];
}

export function auditSpec(specPath: string, additionalPatterns?: RegExp[]): HeaderAuditResult {
  const content = fs.readFileSync(specPath, 'utf-8');
  const spec = yaml.load(content) as Record<string, unknown>;

  const patterns = [...INTERNAL_HEADER_PATTERNS, ...(additionalPatterns ?? [])];
  const occurrences: HeaderOccurrence[] = [];
  let totalParametersScanned = 0;
  let componentsParametersChecked = 0;

  const isInternal = (name: string): boolean =>
    patterns.some(pattern => pattern.test(name));

  const components = spec.components as Record<string, unknown> | undefined;
  const componentParams = components?.parameters as Record<string, Record<string, unknown>> | undefined;

  if (componentParams) {
    for (const [paramName, paramDef] of Object.entries(componentParams)) {
      componentsParametersChecked++;
      if (paramDef.in === 'header' && isInternal(paramDef.name as string || paramName)) {
        occurrences.push({
          headerName: (paramDef.name as string) || paramName,
          location: `components.parameters.${paramName}`,
          type: 'component_definition',
        });
      }
    }
  }

  const paths = spec.paths as Record<string, Record<string, unknown>> | undefined;
  if (paths) {
    for (const [pathKey, pathItem] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(pathItem)) {
        const op = operation as Record<string, unknown>;
        const parameters = op.parameters as Array<Record<string, unknown>> | undefined;

        if (!parameters || !Array.isArray(parameters)) continue;

        for (const param of parameters) {
          totalParametersScanned++;

          if (param.$ref) {
            const refName = extractRefName(param.$ref as string);
            if (componentParams && componentParams[refName]) {
              const resolved = componentParams[refName];
              if (resolved.in === 'header' && isInternal(resolved.name as string || refName)) {
                occurrences.push({
                  headerName: (resolved.name as string) || refName,
                  location: `paths.${pathKey}.${method}.parameters (via $ref)`,
                  type: '$ref',
                });
              }
            }
          } else if (param.in === 'header' && isInternal(param.name as string)) {
            occurrences.push({
              headerName: param.name as string,
              location: `paths.${pathKey}.${method}.parameters`,
              type: 'inline',
            });
          }
        }
      }
    }
  }

  const passed = occurrences.length === 0;

  if (!passed) {
    logger.warn(`Audit FAILED for ${specPath}: found ${occurrences.length} internal header(s)`);
    for (const occ of occurrences) {
      logger.warn(`  - ${occ.headerName} at ${occ.location} (${occ.type})`);
    }
  } else {
    logger.info(`Audit PASSED for ${specPath}`);
  }

  return {
    specPath,
    passed,
    internalHeadersFound: occurrences,
    totalParametersScanned,
    componentsParametersChecked,
  };
}
