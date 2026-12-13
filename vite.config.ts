import { defineConfig, type Plugin } from 'vite';

// Preloads what the first screen needs: the interface font, the date stamp font
// and the sample photo. Without it they are only discovered after the CSS and JS run.
function preloadFirstScreen(): Plugin {
  return {
    name: 'preload-first-screen',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const files = Object.keys(ctx.bundle ?? {});
        const pick = (re: RegExp) => files.find((f) => re.test(f));
        const tags = [];
        for (const re of [/vt323-[\w-]+\.woff2$/, /dseg7-[\w-]+\.woff2$/]) {
          const f = pick(re);
          if (f) tags.push({ tag: 'link', attrs: { rel: 'preload', href: `./${f}`, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head' as const });
        }
        const sample = pick(/sample-[\w-]+\.webp$/);
        if (sample) tags.push({ tag: 'link', attrs: { rel: 'preload', href: `./${sample}`, as: 'fetch', crossorigin: '' }, injectTo: 'head' as const });
        return tags;
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [preloadFirstScreen()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
  },
} as any);
