import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { CanaisModule } from './canais/canais.module.js';
import { ChatModule } from './chat/chat.module.js';
import { rootEnvPath } from './config/env-path.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { LgpdModule } from './lgpd/lgpd.module.js';
import { PagamentosModule } from './pagamentos/pagamentos.module.js';
import { PainelModule } from './painel/painel.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: rootEnvPath() }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    ChatModule,
    CanaisModule,
    HealthModule,
    LgpdModule,
    PagamentosModule,
    PainelModule,
  ],
  providers: [
    // Global: vale para toda rota, inclusive nos testes e2e.
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule {}
