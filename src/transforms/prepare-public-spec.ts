import { TransformerChain, HeaderRemovalTransformer, YamlReader, YamlWriter } from '@expediagroup/spec-transformer';
import * as fs from 'fs';
import * as path from 'path';
import {
  TransformConfig,
  PartnerProfile,
  SpecTransformOptions,
  TransformResult,
  DEFAULT_INTERNAL_HEADERS,
  loadTransformConfig,
  loadPartnerProfile,
} from './config';
import { logger } from '../utils/logger';
import { ensureDir } from '../utils/file-utils';

const DEFAULT_CONFIG_PATH = path.resolve(__dirname, '../../config/transform-config.json');
const DEFAULT_PROFILE_DIR = path.resolve(__dirname, '../../config/partners');

function resolveHeadersToRemove(config: TransformConfig, profile?: PartnerProfile): string[] {
  const headers = [...config.internalHeaders];

  if (profile?.additionalHeadersToStrip) {
    headers.push(...profile.additionalHeadersToStrip);
  }

  if (config.preserveXRequestId) {
    const idx = headers.indexOf('X-Request-Id');
    if (idx !== -1) headers.splice(idx, 1);
  }

  return [...new Set(headers)];
}

function filterPathsByTags(
  spec: Record<string, unknown>,
  profile: PartnerProfile
): Record<string, unknown> {
  const paths = spec.paths as Record<string, Record<string, unknown>> | undefined;
  if (!paths) return spec;

  const filteredPaths: Record<string, Record<string, unknown>> = {};
  const httpMethods = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'trace'];

  for (const [pathKey, pathItem] of Object.entries(paths)) {
    const filteredOperations: Record<string, unknown> = {};
    let hasIncludedOperation = false;

    for (const [method, operation] of Object.entries(pathItem)) {
      if (!httpMethods.includes(method)) {
        filteredOperations[method] = operation;
        continue;
      }

      const op = operation as Record<string, unknown>;
      const tags = (op.tags as string[]) || [];

      if (!profile.includeDeprecated && op.deprecated) {
        continue;
      }

      const excluded = profile.excludeTags.length > 0 &&
        tags.some(tag => profile.excludeTags.includes(tag));

      const included = profile.includeTags.length === 0 ||
        tags.some(tag => profile.includeTags.includes(tag));

      if (!excluded && included) {
        filteredOperations[method] = operation;
        hasIncludedOperation = true;
      }
    }

    if (hasIncludedOperation) {
      filteredPaths[pathKey] = filteredOperations;
    }
  }

  return { ...spec, paths: filteredPaths };
}

function stripInternalPaths(
  spec: Record<string, unknown>,
  prefixes: string[]
): { spec: Record<string, unknown>; removedCount: number } {
  const paths = spec.paths as Record<string, unknown> | undefined;
  if (!paths) return { spec, removedCount: 0 };

  let removedCount = 0;
  const filteredPaths: Record<string, unknown> = {};

  for (const [pathKey, pathItem] of Object.entries(paths)) {
    const isInternal = prefixes.some(prefix => pathKey.startsWith(prefix));
    if (isInternal) {
      removedCount++;
      logger.debug(`Stripping internal path: ${pathKey}`);
    } else {
      filteredPaths[pathKey] = pathItem;
    }
  }

  return { spec: { ...spec, paths: filteredPaths }, removedCount };
}

export async function preparePublicSpec(options: SpecTransformOptions): Promise<TransformResult> {
  const startTime = Date.now();
  const warnings: string[] = [];

  const configPath = options.configPath
    ? path.resolve(options.configPath)
    : DEFAULT_CONFIG_PATH;

  let config: TransformConfig;
  try {
    config = loadTransformConfig(configPath);
  } catch {
    logger.warn(`Config not found at ${configPath}, using defaults`);
    config = {
      internalHeaders: DEFAULT_INTERNAL_HEADERS,
      internalPathPrefixes: ['/internal/', '/admin/'],
      stripInternalSchemaFields: false,
      preserveXRequestId: true,
    };
  }

  let profile: PartnerProfile | undefined;
  if (options.profile) {
    const profilePath = path.resolve(DEFAULT_PROFILE_DIR, `${options.profile}.json`);
    try {
      profile = loadPartnerProfile(profilePath);
      logger.info(`Using partner profile: ${profile.name}`);
    } catch {
      warnings.push(`Partner profile '${options.profile}' not found, using default behavior`);
      logger.warn(warnings[warnings.length - 1]);
    }
  }

  const headersToRemove = resolveHeadersToRemove(config, profile);
  logger.info(`Headers to remove: ${headersToRemove.join(', ')}`);

  const inputFullPath = path.resolve(options.inputPath);
  logger.info(`Reading spec from: ${inputFullPath}`);

  const rawYaml = fs.readFileSync(inputFullPath, 'utf-8');

  const reader = new YamlReader();
  const writer = new YamlWriter();

  const headerTransformer = new HeaderRemovalTransformer(headersToRemove);
  const chain = new TransformerChain([headerTransformer]);

  logger.info('Applying header removal transformer...');
  const transformedYaml = chain.transform(rawYaml, reader, writer);

  let resultSpec = reader.read(transformedYaml) as Record<string, unknown>;
  let pathsExcluded = 0;

  const { spec: noInternalPaths, removedCount } = stripInternalPaths(
    resultSpec,
    config.internalPathPrefixes
  );
  resultSpec = noInternalPaths;
  pathsExcluded += removedCount;

  if (profile) {
    const beforePaths = Object.keys((resultSpec.paths as Record<string, unknown>) || {}).length;
    resultSpec = filterPathsByTags(resultSpec, profile);
    const afterPaths = Object.keys((resultSpec.paths as Record<string, unknown>) || {}).length;
    pathsExcluded += beforePaths - afterPaths;
  }

  const pathsIncluded = Object.keys((resultSpec.paths as Record<string, unknown>) || {}).length;

  if (!options.dryRun) {
    const outputFullPath = path.resolve(options.outputPath);
    ensureDir(path.dirname(outputFullPath));
    const outputYaml = writer.write(resultSpec);
    fs.writeFileSync(outputFullPath, outputYaml, 'utf-8');
    logger.info(`Wrote public spec to: ${outputFullPath}`);
  } else {
    logger.info('Dry run — skipping write');
  }

  return {
    inputPath: options.inputPath,
    outputPath: options.outputPath,
    profile: profile?.slug ?? 'default',
    headersRemoved: headersToRemove.length,
    pathsIncluded,
    pathsExcluded,
    durationMs: Date.now() - startTime,
    warnings,
  };
}
