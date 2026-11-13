import { env } from '../config/env';

type Level = 'debug' | 'info' | 'warn' | 'error';
type Fields = Record<string, unknown>;

function serializeError(err: unknown): unknown {
  if (err instanceof Error) {
    return { name: err.name, message: err.message, stack: err.stack };
  }
  return err;
}

function write(level: Level, msg: string, fields: Fields = {}): void {
  if (env.NODE_ENV === 'test') return;
  const { err, ...rest } = fields;
  const line = JSON.stringify({
    level,
    time: new Date().toISOString(),
    msg,
    ...rest,
    ...(err !== undefined ? { err: serializeError(err) } : {}),
  });
  (level === 'error' ? process.stderr : process.stdout).write(`${line}\n`);
}

export const logger = {
  debug: (msg: string, fields?: Fields) => write('debug', msg, fields),
  info: (msg: string, fields?: Fields) => write('info', msg, fields),
  warn: (msg: string, fields?: Fields) => write('warn', msg, fields),
  error: (msg: string, fields?: Fields) => write('error', msg, fields),
};
