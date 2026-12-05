import { Global, Injectable, Logger, Module } from '@nestjs/common';
import pino, { Logger as PinoLogger } from 'pino';

@Injectable()
export class AppLoggerService {
  private readonly logger: PinoLogger;

  constructor() {
    this.logger = pino({
      level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
      redact: {
        paths: [
          'password',
          'passwordHash',
          'accessToken',
          'refreshToken',
          'secretKey',
          'encryptedSecretKey',
          'encryptedDek',
          'masterKey',
          'recoveryCode',
          'recoveryCodes',
          'reauthToken',
          'authorization',
          'req.headers.authorization',
          '*.password',
          '*.accessToken',
          '*.refreshToken',
          '*.recoveryCode',
          '*.secretKey',
        ],
        censor: '[REDACTED]',
      },
    });
  }

  info(event: string, payload: Record<string, unknown> = {}) {
    this.logger.info({ event, ...payload });
  }

  warn(event: string, payload: Record<string, unknown> = {}) {
    this.logger.warn({ event, ...payload });
  }

  error(event: string, payload: Record<string, unknown> = {}) {
    this.logger.error({ event, ...payload });
  }

  // Fallback helper for Nest bootstrap
  static bootstrapLog(message: string) {
    Logger.log(message, 'Bootstrap');
  }
}

@Global()
@Module({
  providers: [AppLoggerService],
  exports: [AppLoggerService],
})
export class LoggerModule {}
