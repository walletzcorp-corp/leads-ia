import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard } from './common/auth';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/filters';
import { AdminModule } from './modules/admin/admin.module';
import { AiModule } from './modules/ai/ai.module';
import { AuthModule } from './modules/auth/auth.module';
import { LeadsModule } from './modules/leads/leads.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SalesModule } from './modules/sales/sales.module';
import { SearchModule } from './modules/search/search.module';
import { TenantModule } from './modules/tenant/tenant.module';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60000, limit: Number(process.env.RATE_LIMIT ?? 600) }]),
    CommonModule, AuthModule, TenantModule, SearchModule, LeadsModule, AiModule, SalesModule, ReportsModule, AdminModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
