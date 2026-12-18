import * as path from 'path';
import { type Configuration, CopyRspackPlugin, NormalModuleReplacementPlugin, type RuleSetRule } from '@rspack/core';
import { merge } from 'rspack-merge';

import { copyFilePatterns } from './.config/bundler/copyFiles.ts';
import RspackLiveReloadPlugin from './.config/rspack/LiveReloadRspackPlugin.ts';
import grafanaConfig, { type Env } from './.config/rspack/rspack.config.ts';

const config = async (env: Env): Promise<Configuration> => {
  const baseConfig = (await grafanaConfig(env)) as any;

  /* MODULES */

  // Customize swc-loader
  const swcLoader = baseConfig.module.rules.find((rule: { use?: { loader?: string } }) => {
    return rule.use?.loader === 'builtin:swc-loader';
  }) as RuleSetRule;

  const swcLoaderJsc = (swcLoader?.use as any).options.jsc;

  // Decorators are only used in src/shared/components/FlameGraph/components/infrastructure/PprofRequest.ts
  swcLoaderJsc.parser.decorators = true;

  /* PLUGINS */

  // Disable Live reload
  baseConfig.plugins = baseConfig.plugins.filter((p: unknown) => !(p instanceof RspackLiveReloadPlugin));

  // Customize CopyRspackPlugin to prevent JSON files used in tests to appear in the build artefacts.
  // Among them, there might be (e.g.) some "plugin.json" files used that the platform would try to load.
  // CopyRspackPlugin does not expose its patterns, so it is replaced with one built from the same base patterns.
  if (!copyFilePatterns.some(({ from }) => from === '**/*.json')) {
    throw 'Cannot find a JSON entry in copyFilePatterns! Please check .config/bundler/copyFiles.ts and adjust this configuration.';
  }

  baseConfig.plugins = baseConfig.plugins.map((p: unknown) =>
    p instanceof CopyRspackPlugin
      ? new CopyRspackPlugin({
          patterns: copyFilePatterns.map((pattern) =>
            pattern.from === '**/*.json' ? { ...pattern, globOptions: { ignore: ['**/__tests__/**'] } } : pattern
          ),
        })
      : p
  );

  /* FINAL CONFIG */

  const finalConfig = merge(baseConfig, {
    stats: { preset: 'errors-warnings', assets: true },
    externals: ['i18next'],
    resolve: {
      extensions: ['.ts', '.tsx', '.js', '.json'],
      alias: {
        src: path.resolve(import.meta.dirname, './src'),
        '@shared': path.resolve(import.meta.dirname, './src/shared'),
        '@img': path.resolve(import.meta.dirname, './src/img'),
        // Ensure single instances of these packages when using pnpm
        // This prevents module duplication issues with i18n state
        '@grafana/i18n': path.resolve(process.cwd(), 'node_modules/@grafana/i18n'),
      },
    },
    module: {
      rules: [
        {
          test: /\.(png|jpe?g|gif)$/,
          type: 'asset/resource',
          generator: {
            publicPath: `public/plugins/grafana-pyroscope-app/img/`,
            outputPath: 'img/',
            filename: Boolean(env.production) ? '[hash][ext]' : '[name][ext]',
          },
        },
      ],
    },
    // TODO: https://github.com/grafana/explore-profiles/issues/488
    // A temporary workaround for https://github.com/grafana/grafana/issues/104040 Should be removed when it's fixed and new version of grafana/flamegraph is released
    plugins: [
      new NormalModuleReplacementPlugin(
        /react-use\/lib\/usePrevious/,
        path.resolve(import.meta.dirname, 'src/shims/react-use-usePrevious-default.js')
      ),
      new NormalModuleReplacementPlugin(
        /react-use\/lib\/useDebounce/,
        path.resolve(import.meta.dirname, 'src/shims/react-use-useDebounce-default.js')
      ),
    ],
  });

  return finalConfig;
};

export default config;
