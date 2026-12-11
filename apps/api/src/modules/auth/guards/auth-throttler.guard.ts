import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { ThrottlerGuard, type ThrottlerLimitDetail } from "@nestjs/throttler";

@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  protected override async throwThrottlingException(
    _context: Parameters<ThrottlerGuard["throwThrottlingException"]>[0],
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    throw new HttpException(
      {
        error: "RATE_LIMIT_EXCEEDED",
        message: `Too many authentication attempts. Retry after ${throttlerLimitDetail.timeToExpire}s.`,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
