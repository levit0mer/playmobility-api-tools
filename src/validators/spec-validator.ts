import * as yaml from 'js-yaml';
import * as fs from 'fs';
import Ajv from 'ajv';
import { logger } from '../utils/logger';

export interface ValidationResult {
  specPath: string;
  valid: boolean;
  errors: ValidationError[];
  warnings: string[];
}

export interface ValidationError {
  path: string;
  message: string;
  severity: 'error' | 'warning';
}

function checkRequiredFields(spec: Record<string, unknown>): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!spec.openapi) {
    errors.push({ path: 'openapi', message: 'Missing openapi version field', severity: 'error' });
  }

  if (!spec.info) {
    errors.push({ path: 'info', message: 'Missing info object', severity: 'error' });
  } else {
    const info = spec.info as Record<string, unknown>;
    if (!info.title) errors.push({ path: 'info.title', message: 'Missing API title', severity: 'error' });
    if (!info.version) errors.push({ path: 'info.version', message: 'Missing API version', severity: 'error' });
  }

  if (!spec.paths || Object.keys(spec.paths as object).length === 0) {
    errors.push({ path: 'paths', message: 'No paths defined', severity: 'error' });
  }

  return errors;
}

function checkBrokenRefs(spec: Record<string, unknown>): ValidationError[] {
  const errors: ValidationError[] = [];
  const components = spec.components as Record<string, Record<string, unknown>> | undefined;

  function resolveLocalRef(ref: string): boolean {
    if (!ref.startsWith('#/')) return true;

    const parts = ref.substring(2).split('/');
    let current: unknown = spec;

    for (const part of parts) {
      if (typeof current !== 'object' || current === null) return false;
      current = (current as Record<string, unknown>)[part];
    }

    return current !== undefined;
  }

  function scanForRefs(obj: unknown, currentPath: string): void {
    if (typeof obj !== 'object' || obj === null) return;

    if (Array.isArray(obj)) {
      obj.forEach((item, index) => scanForRefs(item, `${currentPath}[${index}]`));
      return;
    }

    const record = obj as Record<string, unknown>;
    if (record.$ref && typeof record.$ref === 'string') {
      if (!resolveLocalRef(record.$ref)) {
        errors.push({
          path: currentPath,
          message: `Broken $ref: ${record.$ref}`,
          severity: 'error',
        });
      }
    }

    for (const [key, value] of Object.entries(record)) {
      if (key !== '$ref') {
        scanForRefs(value, `${currentPath}.${key}`);
      }
    }
  }

  scanForRefs(spec, '');
  return errors;
}

function checkSecurityDefinitions(spec: Record<string, unknown>): ValidationError[] {
  const errors: ValidationError[] = [];
  const security = spec.security as Array<Record<string, unknown>> | undefined;
  const components = spec.components as Record<string, unknown> | undefined;
  const securitySchemes = components?.securitySchemes as Record<string, unknown> | undefined;

  if (security && !securitySchemes) {
    errors.push({
      path: 'security',
      message: 'Security requirements defined but no securitySchemes in components',
      severity: 'error',
    });
  }

  if (security && securitySchemes) {
    for (const requirement of security) {
      for (const schemeName of Object.keys(requirement)) {
        if (!securitySchemes[schemeName]) {
          errors.push({
            path: `security.${schemeName}`,
            message: `Security scheme '${schemeName}' not defined in components.securitySchemes`,
            severity: 'error',
          });
        }
      }
    }
  }

  return errors;
}

export function validateSpec(specPath: string): ValidationResult {
  const warnings: string[] = [];

  let content: string;
  try {
    content = fs.readFileSync(specPath, 'utf-8');
  } catch (err) {
    return {
      specPath,
      valid: false,
      errors: [{ path: '', message: `Cannot read file: ${err}`, severity: 'error' }],
      warnings: [],
    };
  }

  let spec: Record<string, unknown>;
  try {
    spec = yaml.load(content) as Record<string, unknown>;
  } catch (err) {
    return {
      specPath,
      valid: false,
      errors: [{ path: '', message: `Invalid YAML: ${err}`, severity: 'error' }],
      warnings: [],
    };
  }

  const errors: ValidationError[] = [
    ...checkRequiredFields(spec),
    ...checkBrokenRefs(spec),
    ...checkSecurityDefinitions(spec),
  ];

  const version = spec.openapi as string | undefined;
  if (version && !version.startsWith('3.')) {
    warnings.push(`OpenAPI version ${version} detected — only 3.x is fully supported`);
  }

  const paths = spec.paths as Record<string, unknown> | undefined;
  if (paths) {
    const pathCount = Object.keys(paths).length;
    if (pathCount > 100) {
      warnings.push(`Large spec with ${pathCount} paths — consider splitting`);
    }
  }

  const valid = errors.filter(e => e.severity === 'error').length === 0;

  if (valid) {
    logger.info(`Validation PASSED for ${specPath}`);
  } else {
    logger.error(`Validation FAILED for ${specPath} with ${errors.length} error(s)`);
  }

  return { specPath, valid, errors, warnings };
}
