import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { JobService } from './jobs.service';
import { PrismaService } from './prisma.service';
import { ScoreService } from './score.service';
import { UsageService } from './usage.service';

@Global()
@Module({
  providers: [PrismaService, AuditService, UsageService, JobService, ScoreService],
  exports: [PrismaService, AuditService, UsageService, JobService, ScoreService],
})
export class CommonModule {}
