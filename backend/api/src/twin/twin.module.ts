import { Module } from '@nestjs/common';
import { PlatformModule } from '../platform/platform.module';
import { TwinController } from './twin.controller';
import { TwinRepository } from './twin.repository';
import { TwinService } from './twin.service';

@Module({
  imports: [PlatformModule],
  controllers: [TwinController],
  providers: [TwinRepository, TwinService],
})
export class TwinModule {}
