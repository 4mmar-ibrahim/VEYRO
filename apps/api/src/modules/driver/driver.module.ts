import { Module } from "@nestjs/common";
import { AssistantService } from "./assistant.service";
import { DriverController } from "./driver.controller";
import { DriverExpensesController, DriverExpensesService } from "./driver-expenses";
import { DriverService } from "./driver.service";

@Module({
  controllers: [DriverController, DriverExpensesController],
  providers: [DriverService, AssistantService, DriverExpensesService],
  exports: [DriverService, AssistantService],
})
export class DriverModule {}
