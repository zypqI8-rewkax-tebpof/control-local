import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => ({
  plugins: [react()],
  // En desarrollo usa '/' para abrir en http://localhost:5173/
  // En build (GitHub Pages) usa el nombre exacto de tu repositorio
  base: command === 'build' ? '/control-local/' : '/',
}));