import { presetSoybeanAdmin } from '@skyroc/uno-config';
import { defineConfig, presetWind3, transformerDirectives, transformerVariantGroup } from 'unocss';

export default defineConfig({
  content: {
    pipeline: {
      include: [/\.tsx($|\?)/],
      exclude: ['node_modules', 'dist']
    },
    filesystem: ['./node_modules/@skyroc/web-ui/dist/**/*.{js,mjs,cjs}']
  },
  presets: [
    presetWind3({ dark: 'class', variablePrefix: '', important: '.root', preflight: 'on-demand' }),
    presetSoybeanAdmin()
  ],

  transformers: [transformerDirectives(), transformerVariantGroup()]
});
