import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = process.env.DICE_RUSH_API_URL ?? 'http://127.0.0.1:3000';
const proxy = { '/api': api, '/socket.io': { target: api, ws: true } };

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy },
  preview: { proxy },
});
