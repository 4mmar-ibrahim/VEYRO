import { Module } from "@nestjs/common";
import { PublicDirectoryModule } from "../public-directory/public-directory.module";
import { BookingsController, DriverAccountController } from "./bookings.controller";
import { BookingsService } from "./bookings.service";

@Module({
  imports: [PublicDirectoryModule],
  controllers: [BookingsController, DriverAccountController],
  providers: [BookingsService],
})
export class BookingsModule {}
