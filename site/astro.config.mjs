// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import preact from '@astrojs/preact';

// https://astro.build/config
export default defineConfig({
  site: 'https://mmmaxwwwell.github.io',
  base: '/kanix/',
  // compat: true aliases react/react-dom to preact/compat so React-only
  // libraries (e.g. @dnd-kit/core, used by the belt editor) work in Preact
  // islands. Without this, @dnd-kit's DndContext resolves to an object that
  // Preact's diff throws on ("Invalid type passed to createElement()").
  integrations: [preact({ compat: true })],
  server: {
    port: 4321,
    // strictPort: bail out instead of silently picking another port. Combined
    // with the idempotent sync-env script, this keeps the dev server pinned
    // to one URL so a long-lived browser tab never has to chase a new port.
    // @ts-expect-error — strictPort is supported at runtime but missing from the published ServerConfig type
    strictPort: true,
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Group core editor lib into a single named chunk so size-limit
            // can track it independently of the collision worker.
            if (id.includes('/lib/editor/')) {
              return 'editor-core';
            }
          },
        },
      },
    },
    worker: {
      rollupOptions: {
        output: {
          // Name collision worker chunk so size-limit can track it.
          entryFileNames: 'collision-lib.[hash].js',
        },
      },
    },
  },
});
