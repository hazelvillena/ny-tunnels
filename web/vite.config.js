export default {
  base: './',
  build: {
    outDir: 'dist', target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000,
    rollupOptions: { input: { main: 'index.html', specimens: 'specimens.html', device: 'device.html' } },
  },
};
