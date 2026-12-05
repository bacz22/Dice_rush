import { startServer } from './bootstrap';

void startServer().catch((error: unknown) => {
  console.error('Cannot start Dice Rush server', error);
  process.exitCode = 1;
});
