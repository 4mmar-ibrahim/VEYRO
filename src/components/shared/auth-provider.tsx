"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { isApiMode } from "@/lib/data/repository-mode";
import {
  authService,
  type AuthenticatedContext,
  type ProviderOnboardingInput,
} from "@/lib/data/services";
import type { Locale, LocalizedText } from "@/types/veyro";

export type AuthSessionStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "session_expired"
  | "suspended";

const HAD_API_SESSION_KEY = "veyro:had_api_session";

function markHadApiSession(active: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (active) {
      window.sessionStorage.setItem(HAD_API_SESSION_KEY, "1");
    } else {
      window.sessionStorage.removeItem(HAD_API_SESSION_KEY);
    }
  } catch {
    // Ignore restricted storage contexts.
  }
}

function hadPriorApiSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(HAD_API_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

interface AuthContextValue {
  auth: AuthenticatedContext | null;
  apiMode: boolean;
  isHydrated: boolean;
  isSigningOut: boolean;
  sessionStatus: AuthSessionStatus;
  sessionNotice: LocalizedText | null;
  refreshAuth: () => Promise<AuthenticatedContext | null>;
  signInAsDemoUser: (userId: string) => Promise<AuthenticatedContext>;
  signInWithCredentials: (input: {
    identifier: string;
    password: string;
    portal?: "consumer" | "admin";
  }) => Promise<AuthenticatedContext>;
  registerPublicAccount: (input: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    role?: "driver" | "provider";
    acceptedTerms?: boolean;
  }) => Promise<AuthenticatedContext>;
  startProviderOnboarding: (
    input: ProviderOnboardingInput,
  ) => Promise<AuthenticatedContext>;
  registerProviderOnboardingWithCredentials: (
    input: ProviderOnboardingInput & { email: string; password: string },
  ) => Promise<AuthenticatedContext>;
  signOut: (locale: Locale) => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const apiMode = isApiMode();
  const [auth, setAuth] = React.useState<AuthenticatedContext | null>(null);
  const [isHydrated, setIsHydrated] = React.useState(false);
  const [isSigningOut, setIsSigningOut] = React.useState(false);
  const [sessionStatus, setSessionStatus] =
    React.useState<AuthSessionStatus>("loading");
  const [sessionNotice, setSessionNotice] =
    React.useState<LocalizedText | null>(null);

  const refreshAuth = React.useCallback(async () => {
    try {
      const result = await authService.getCurrentAuthState();
      setAuth(result.context);

      if (result.context) {
        markHadApiSession(apiMode);
        setSessionStatus("authenticated");
        setSessionNotice(null);
      } else if (result.status === "suspended") {
        markHadApiSession(false);
        setSessionStatus("suspended");
        setSessionNotice(
          result.error?.localizedMessage ?? {
            en: "This account is currently suspended.",
            ar: "هذا الحساب موقوف حالياً.",
          },
        );
      } else if (
        result.status === "session_expired" ||
        (apiMode && hadPriorApiSession())
      ) {
        markHadApiSession(false);
        setSessionStatus("session_expired");
        setSessionNotice(
          result.status === "session_expired" && result.error?.localizedMessage
            ? result.error.localizedMessage
            : {
                en: "Your session has expired or was revoked. Please sign in again.",
                ar: "انتهت صلاحية الجلسة أو تم إلغاؤها. يرجى تسجيل الدخول مجدداً.",
              },
        );
      } else {
        setSessionStatus("unauthenticated");
        setSessionNotice(null);
      }

      setIsHydrated(true);
      return result.context;
    } catch {
      setAuth(null);
      setSessionStatus("unauthenticated");
      setIsHydrated(true);
      return null;
    }
  }, [apiMode]);

  React.useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const applyAuthenticatedContext = React.useCallback(
    (nextAuth: AuthenticatedContext) => {
      markHadApiSession(apiMode);
      setIsSigningOut(false);
      setAuth(nextAuth);
      setSessionStatus("authenticated");
      setSessionNotice(null);
      setIsHydrated(true);
      return nextAuth;
    },
    [apiMode],
  );

  const signInAsDemoUser = React.useCallback(
    async (userId: string) => {
      const nextAuth = await authService.signInAsDemoUser(userId);
      return applyAuthenticatedContext(nextAuth);
    },
    [applyAuthenticatedContext],
  );

  const signInWithCredentials = React.useCallback(
    async (input: {
      identifier: string;
      password: string;
      portal?: "consumer" | "admin";
    }) => {
      const nextAuth = await authService.signInWithCredentials(input);
      return applyAuthenticatedContext(nextAuth);
    },
    [applyAuthenticatedContext],
  );

  const registerPublicAccount = React.useCallback(
    async (input: {
      fullName: string;
      email: string;
      phone?: string;
      password: string;
      role?: "driver" | "provider";
      acceptedTerms?: boolean;
    }) => {
      const nextAuth = await authService.registerPublicAccount(input);
      return applyAuthenticatedContext(nextAuth);
    },
    [applyAuthenticatedContext],
  );

  const startProviderOnboarding = React.useCallback(
    async (input: ProviderOnboardingInput) => {
      const nextAuth = await authService.startProviderOnboarding(input);
      return applyAuthenticatedContext(nextAuth);
    },
    [applyAuthenticatedContext],
  );

  const registerProviderOnboardingWithCredentials = React.useCallback(
    async (
      input: ProviderOnboardingInput & { email: string; password: string },
    ) => {
      const nextAuth =
        await authService.registerProviderOnboardingWithCredentials(input);
      return applyAuthenticatedContext(nextAuth);
    },
    [applyAuthenticatedContext],
  );

  const signOut = React.useCallback(
    async (locale: Locale) => {
      setIsSigningOut(true);
      markHadApiSession(false);
      const wasAdminPortal =
        auth?.user.role === "admin" || auth?.user.role === "owner";
      await authService.signOut();
      setAuth(null);
      setSessionStatus("unauthenticated");
      setSessionNotice(null);
      const target = wasAdminPortal
        ? `/${locale}/admin/login?signedOut=1`
        : `/${locale}/auth?signedOut=1`;
      if (typeof window !== "undefined") {
        window.location.assign(target);
      } else {
        router.replace(target);
      }
    },
    [auth?.user.role, router],
  );

  return (
    <AuthContext.Provider
      value={{
        auth,
        apiMode,
        isHydrated,
        isSigningOut,
        sessionStatus,
        sessionNotice,
        refreshAuth,
        signInAsDemoUser,
        signInWithCredentials,
        registerPublicAccount,
        startProviderOnboarding,
        registerProviderOnboardingWithCredentials,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider.");
  }
  return ctx;
}
