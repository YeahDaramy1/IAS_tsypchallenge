import { Module } from '@nestjs/common';
import { TwinController } from './twin.controller';
import { TwinRepository } from './twin.repository';
import { TwinService } from './twin.service';

@Module({
  controllers: [TwinController],
  providers: [TwinRepository, TwinService],
})
export class TwinModule {}
