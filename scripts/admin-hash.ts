// Prints an ADMIN_PASSWORD_HASH value (same scrypt format as player passwords).
// Usage: pnpm admin:hash            (prompts; input is not echoed)
//        echo "secret" | pnpm admin:hash
import { createInterface } from 'node:readline';
import { hashPassword } from '../apps/server/src/account/credentials';

async function readPassword(): Promise<string> {
  if (process.argv[2]) {
    console.error('Warning: passing the password as an argument stores it in shell history. Prefer the prompt or stdin.');
    return process.argv[2];
  }
  if (!process.stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
  }
  const input = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const mutable = input as unknown as { _writeToOutput: (text: string) => void; output: NodeJS.WritableStream };
  process.stdout.write('Admin password: ');
  mutable._writeToOutput = () => undefined;
  const password = await new Promise<string>((resolve) => input.question('', resolve));
  input.close();
  process.stdout.write('\n');
  return password;
}

async function main() {
  const password = await readPassword();
  if (password.length < 12 || password.length > 128) {
    console.error('The admin password must have 12 to 128 characters.');
    process.exitCode = 1;
    return;
  }
  console.log(await hashPassword(password));
}

void main();
