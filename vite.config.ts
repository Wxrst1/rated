import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const allowedHosts: string[] = ['.trycloudflare.com'];
  try {
    if (process.env.APP_URL) {
      const host = new URL(process.env.APP_URL).hostname;
      if (host && !allowedHosts.includes(host)) allowedHosts.push(host);
    }
  } catch {
    // Ignore malformed APP_URL
  }

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('react-dom') || id.includes('react-router') || id.includes('/react/')) return 'vendor-react';
            if (id.includes('@astryxdesign') || id.includes('@stylexjs')) return 'vendor-astryx';
            if (id.includes('framer-motion') || id.includes('/motion/')) return 'vendor-motion';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('animejs')) return 'vendor-anime';
            return 'vendor-misc';
          },
        },
      },
    },
    server: {
      allowedHosts,
      fs: {
        deny: ['.env', '.env.*', '*.{crt,pem,db,log}', '**/.git/**', '**/.steam-bot-data/**', '**/temp-demos/**'],
      },
      watch: {
        ignored: [
          '**/temp-demos/**',
          '**/data/**',
          '**/debug_gc_match.json',
          '**/*.log',
          '**/match_*.json'
        ],
      },
      proxy: {
        '/api': 'http://localhost:3000',
      },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
