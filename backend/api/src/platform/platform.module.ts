import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DeviceRegistry } from './devices';
import { Esp32HttpWatcher } from './esp32-http.watcher';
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
    Esp32HttpWatcher,
  ],
  exports: [DeviceRegistry],
})
export class PlatformModule {}
