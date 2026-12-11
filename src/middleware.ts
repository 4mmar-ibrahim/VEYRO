import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LOCALE, isValidLocale } from "@/i18n/config";

const PUBLIC_FILE_PATTERN = /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|txt|xml|webmanifest|html|json)$/i;
const DEMO_SESSION_COOKIE_NAME = "veyro_demo_session";
const API_ACCESS_COOKIE_NAME = "veyro_access_token";
const API_REFRESH_COOKIE_NAME = "veyro_refresh_token";
const LOCALE_COOKIE_NAME = "veyro_locale";

function isApiModeEnv(): boolean {
  return (
    process.env.NEXT_PUBLIC_VEYRO_DATA_SOURCE?.trim().toLowerCase() === "api"
  );
}

function isProtectedSubpath(subpath: string): boolean {
  return (
    subpath === "driver" ||
    subpath === "provider" ||
    subpath === "admin"
  );
}

function redirectWithinOrigin(request: NextRequest, path: string) {
  const host = request.headers.get("host");
  // NextURL normalizes loopback host names. Keep the host the browser requested.
  const validHost = host && /^[a-z0-9.-]+(?::[0-9]+)?$/i.test(host);
  const origin = validHost ? request.nextUrl.protocol + "//" + host : request.nextUrl.origin;
  return NextResponse.redirect(new URL(path, origin));
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    PUBLIC_FILE_PATTERN.test(pathname)
  ) {
    return NextResponse.next();
  }

  const segments = pathname.split("/");
  const maybeLocale = segments[1] ?? "";

  if (isValidLocale(maybeLocale)) {
    const section = segments[2] ?? "";
    const subsection = segments[3] ?? "";
    const isAdminLogin = section === "admin" && subsection === "login";
    const hasSessionCookie = isApiModeEnv()
      ? Boolean(
          request.cookies.get(API_ACCESS_COOKIE_NAME)?.value ||
            request.cookies.get(API_REFRESH_COOKIE_NAME)?.value,
        )
      : Boolean(request.cookies.get(DEMO_SESSION_COOKIE_NAME)?.value);

    // Missing session on a protected shell redirects to its dedicated login portal (Admin vs Consumer).
    if (isProtectedSubpath(section) && !isAdminLogin && !hasSessionCookie) {
      const path = section === "admin"
        ? "/" + maybeLocale + "/admin/login"
        : "/" + maybeLocale + "/auth";
      const next = new URLSearchParams({ next: pathname + search });
      return redirectWithinOrigin(request, path + "?" + next.toString());
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-veyro-locale", maybeLocale);
    requestHeaders.set("x-veyro-pathname", pathname);
    return NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
  }

  const persistedLocale = request.cookies.get(LOCALE_COOKIE_NAME)?.value;
  const fallbackLocale =
    persistedLocale && isValidLocale(persistedLocale)
      ? persistedLocale
      : DEFAULT_LOCALE;

  const targetPath = "/" + fallbackLocale + (pathname === "/" ? "" : pathname);
  return redirectWithinOrigin(request, targetPath + search);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
