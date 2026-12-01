import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DeviceRegistry } from './devices';
import { IngestService } from './ingest.service';
import {
  GenealogyService,
  InvestigationService,
  ManualEventsService,
} from './operations.service';
import { PlatformController } from './platform.controller';
import { PlatformStore } from './platform.store';

@Module({
  imports: [AuthModule],
  controllers: [PlatformController],
  providers: [
    PlatformStore,
    DeviceRegistry,
    IngestService,
    ManualEventsService,
    GenealogyService,
    InvestigationService,
  ],
  exports: [DeviceRegistry],
})
export class PlatformModule {}
