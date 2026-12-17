import { NotificationsModule } from '../modules/notifications/notifications.module';
import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { SlaMonitorProcessor, SLA_QUEUE } from './sla-monitor.processor';
import { JobsScheduler } from './jobs.scheduler';

@Module({
  imports: [NotificationsModule,
    BullModule.registerQueueAsync({
      name: SLA_QUEUE,
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
        },
        defaultJobOptions: {
          removeOnComplete: { count: 100, age: 86_400 },
          removeOnFail: { count: 100, age: 7 * 86_400 },
        },
      }),
      inject: [ConfigService],
    }),
  ],
  providers: [SlaMonitorProcessor, JobsScheduler],
  exports: [BullModule],
})
export class JobsModule {}
