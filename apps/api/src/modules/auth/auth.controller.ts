import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import type { Response } from "express";
import {
  type AuthenticatedAccount,
  type AuthenticatedRequest,
  REFRESH_COOKIE_NAME,
} from "./auth.types";
import { AuthService } from "./auth.service";
import { CurrentUser } from "./decorators/current-user.decorator";
import { Public } from "./decorators/public.decorator";
import {
  CompletePasswordResetDto,
  ForgotPasswordDto,
  LoginDto,
  ProviderOnboardingRegisterDto,
  RefreshTokenDto,
  RegisterAccountDto,
  UpdateCurrentProfileDto,
} from "./dto/auth.dto";
import { AuthThrottlerGuard } from "./guards/auth-throttler.guard";

function extractClientMeta(req: AuthenticatedRequest) {
  const userAgentHeader = req.headers["user-agent"];
  return {
    userAgent:
      typeof userAgentHeader === "string"
        ? userAgentHeader.slice(0, 240)
        : undefined,
    ipAddress: req.ip || req.socket?.remoteAddress || undefined,
  };
}

@ApiTags("auth")
@Controller("auth")
@UseGuards(AuthThrottlerGuard)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get("google/start")
  googleStart(@Query("locale") locale: string, @Query("intent") intent: string, @Query("accepted") accepted: string, @Res() res: Response) {
    return this.authService.startGoogle(locale, intent === "register" && accepted !== "1" ? "login" : intent, res);
  }

  @Public()
  @Get("google/callback")
  googleCallback(
    @Query("state") state: string, @Query("code") code: string,
    @Req() req: AuthenticatedRequest, @Res() res: Response,
  ) {
    return this.authService.finishGoogle(state, code, req, extractClientMeta(req), res);
  }

  @Public()
  @SkipThrottle()
  @Get("capabilities")
  @ApiOperation({
    summary:
      "Read public registration roles and password recovery channel availability",
  })
  getCapabilities() {
    return this.authService.getCapabilities();
  }

  @Public()
  @Post("register")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      "Register a Driver or Provider account (Admin and Owner registration are strictly forbidden)",
  })
  @ApiResponse({ status: 201, description: "Account created with active session" })
  @ApiResponse({ status: 403, description: "Privileged role registration denied" })
  @ApiResponse({ status: 409, description: "Email already registered" })
  @ApiResponse({ status: 429, description: "Rate limit exceeded" })
  register(
    @Body() dto: RegisterAccountDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.registerPublicAccount(
      dto,
      extractClientMeta(req),
      res,
    );
  }

  @Public()
  @Post("provider-onboarding")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      "Create a Provider account together with initial workshop profile and onboarding application",
  })
  providerOnboarding(
    @Body() dto: ProviderOnboardingRegisterDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.registerProviderOnboarding(
      dto,
      extractClientMeta(req),
      res,
    );
  }

  @Public()
  @Post("login")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Sign in with email or @handle and password; issues JWT access and rotating HttpOnly refresh session",
  })
  @ApiResponse({ status: 200, description: "Authenticated session created" })
  @ApiResponse({ status: 401, description: "Invalid credentials" })
  @ApiResponse({ status: 403, description: "Suspended account or portal mismatch" })
  @ApiResponse({ status: 429, description: "Rate limit exceeded" })
  login(
    @Body() dto: LoginDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.login(dto, extractClientMeta(req), res);
  }

  @Public()
  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Rotate active refresh session and issue a new JWT access token",
  })
  refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawRefreshToken =
      dto.refreshToken?.trim() ||
      req.cookies?.[REFRESH_COOKIE_NAME]?.trim() ||
      undefined;

    return this.authService.refreshSession(
      rawRefreshToken,
      extractClientMeta(req),
      res,
    );
  }

  @Public()
  @SkipThrottle()
  @Post("logout")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Revoke current UserSession record and clear auth cookies",
  })
  logout(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.logout(req, res);
  }

  @SkipThrottle()
  @Get("me")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Return the authenticated account, role permissions, and session state",
  })
  getMe(@CurrentUser() user: AuthenticatedAccount) {
    return this.authService.getCurrentAccountPayload(user);
  }

  @SkipThrottle()
  @Patch("me")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Update current user editable profile details and preferences",
  })
  updateMe(
    @CurrentUser() user: AuthenticatedAccount,
    @Body() dto: UpdateCurrentProfileDto,
  ) {
    return this.authService.updateCurrentProfile(user, dto);
  }

  @Public()
  @Post("forgot-password")
  @HttpCode(HttpStatus.ACCEPTED)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.requestPasswordReset(dto);
  }

  @Public()
  @Post("reset-password")
  @HttpCode(HttpStatus.OK)
  completePasswordReset(@Body() dto: CompletePasswordResetDto, @Res({ passthrough: true }) res: Response) {
    return this.authService.completePasswordReset(dto, res);
  }
}
