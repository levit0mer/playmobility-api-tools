import { Command } from 'commander';
import * as path from 'path';
import chalk from 'chalk';
import { preparePublicSpec } from './transforms/prepare-public-spec';
import { buildPartnerSpecs } from './transforms/partner-spec-builder';
import { validateSpec } from './validators/spec-validator';
import { auditSpec } from './validators/header-audit';
import { findSpecFiles } from './utils/file-utils';
import { logger } from './utils/logger';

const SPECS_DIR = path.resolve(__dirname, '../specs');
const OUTPUT_DIR = path.resolve(__dirname, '../dist/specs');

const program = new Command();

program
  .name('playmobility-spec-tools')
  .description('Playmobility API spec transformation and validation tooling')
  .version('1.3.2');

program
  .command('transform')
  .description('Transform a spec by removing internal headers and filtering paths')
  .option('-s, --spec <path>', 'Path to the input OpenAPI spec')
  .option('-o, --output <path>', 'Output path for the transformed spec')
  .option('-p, --profile <name>', 'Partner profile to apply (default, premium)', 'default')
  .option('--all', 'Transform all specs in the specs directory')
  .option('--dry-run', 'Run without writing output files')
  .option('-v, --verbose', 'Enable verbose logging')
  .action(async (opts) => {
    if (opts.verbose) {
      logger.level = 'debug';
    }

    if (opts.all) {
      console.log(chalk.blue('\n  Transforming all specs...\n'));
      const result = await buildPartnerSpecs({
        specsDir: SPECS_DIR,
        outputDir: OUTPUT_DIR,
        dryRun: opts.dryRun,
        verbose: opts.verbose,
      });

      console.log(chalk.green(`  Completed: ${result.results.length} transforms`));
      console.log(chalk.dim(`  Specs: ${result.totalSpecs}, Profiles: ${result.totalProfiles}`));
      console.log(chalk.dim(`  Duration: ${result.totalDurationMs}ms`));

      if (result.errors.length > 0) {
        console.log(chalk.red(`\n  Errors: ${result.errors.length}`));
        result.errors.forEach(e => {
          console.log(chalk.red(`    - ${e.spec} (${e.profile}): ${e.error}`));
        });
        process.exit(1);
      }
    } else {
      if (!opts.spec) {
        console.error(chalk.red('  Error: --spec is required (or use --all)'));
        process.exit(1);
      }

      const output = opts.output || path.join(
        OUTPUT_DIR,
        opts.profile,
        path.basename(opts.spec)
      );

      console.log(chalk.blue(`\n  Transforming: ${opts.spec}`));
      console.log(chalk.dim(`  Profile: ${opts.profile}`));
      console.log(chalk.dim(`  Output: ${output}\n`));

      const result = await preparePublicSpec({
        inputPath: opts.spec,
        outputPath: output,
        profile: opts.profile,
        dryRun: opts.dryRun,
        verbose: opts.verbose,
      });

      console.log(chalk.green('  Transform complete'));
      console.log(chalk.dim(`  Headers removed: ${result.headersRemoved}`));
      console.log(chalk.dim(`  Paths included: ${result.pathsIncluded}`));
      console.log(chalk.dim(`  Paths excluded: ${result.pathsExcluded}`));
      console.log(chalk.dim(`  Duration: ${result.durationMs}ms`));

      if (result.warnings.length > 0) {
        console.log(chalk.yellow(`\n  Warnings:`));
        result.warnings.forEach(w => console.log(chalk.yellow(`    - ${w}`)));
      }
    }
  });

program
  .command('validate')
  .description('Validate OpenAPI spec structure and references')
  .option('-s, --spec <path>', 'Path to a specific spec to validate')
  .option('--all', 'Validate all specs in the specs directory')
  .action((opts) => {
    const specPaths = opts.all
      ? findSpecFiles(SPECS_DIR)
      : opts.spec
        ? [path.resolve(opts.spec)]
        : findSpecFiles(SPECS_DIR);

    console.log(chalk.blue(`\n  Validating ${specPaths.length} spec(s)...\n`));

    let allValid = true;
    for (const specPath of specPaths) {
      const result = validateSpec(specPath);

      const status = result.valid
        ? chalk.green('PASS')
        : chalk.red('FAIL');

      console.log(`  ${status}  ${path.basename(specPath)}`);

      if (!result.valid) {
        allValid = false;
        result.errors.forEach(e => {
          console.log(chalk.red(`         ${e.path}: ${e.message}`));
        });
      }

      result.warnings.forEach(w => {
        console.log(chalk.yellow(`         Warning: ${w}`));
      });
    }

    console.log('');
    if (!allValid) process.exit(1);
  });

program
  .command('audit')
  .description('Audit a spec for internal header leaks')
  .option('-s, --spec <path>', 'Path to a specific spec to audit')
  .option('--all', 'Audit all specs in the output directory')
  .option('-d, --dir <path>', 'Directory to scan for specs')
  .action((opts) => {
    const dir = opts.dir ? path.resolve(opts.dir) : OUTPUT_DIR;
    const specPaths = opts.spec
      ? [path.resolve(opts.spec)]
      : findSpecFiles(dir);

    console.log(chalk.blue(`\n  Auditing ${specPaths.length} spec(s) for internal headers...\n`));

    let allPassed = true;
    for (const specPath of specPaths) {
      const result = auditSpec(specPath);

      const status = result.passed
        ? chalk.green('PASS')
        : chalk.red('FAIL');

      console.log(`  ${status}  ${path.basename(specPath)}`);
      console.log(chalk.dim(`         Parameters scanned: ${result.totalParametersScanned}`));
      console.log(chalk.dim(`         Component params checked: ${result.componentsParametersChecked}`));

      if (!result.passed) {
        allPassed = false;
        result.internalHeadersFound.forEach(h => {
          console.log(chalk.red(`         ${h.headerName} at ${h.location} (${h.type})`));
        });
      }
    }

    console.log('');
    if (!allPassed) {
      console.log(chalk.red('  Audit FAILED — internal headers detected in output specs\n'));
      process.exit(1);
    } else {
      console.log(chalk.green('  Audit PASSED — no internal headers found\n'));
    }
  });

program.parse(process.argv);
