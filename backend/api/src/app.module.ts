import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { PlatformModule } from './platform/platform.module';
import { TwinModule } from './twin/twin.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TwinModule,
    AuthModule,
    PlatformModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
