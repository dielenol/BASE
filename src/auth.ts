import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

import { getServerEnv } from "@/lib/env";
import {
  reportAuthJsError,
  runAuthCallbackSideEffect,
} from "@/modules/auth/callback";
import { isAllowedGoogleEmail } from "@/modules/auth/policy";
import { ensureUser, saveGoogleConnection } from "@/modules/auth/repository";
import { restoreGoogleCalendarAuthorization } from "@/modules/calendar/repository";

const calendarScopes = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.app.created",
].join(" ");

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/sign-in", error: "/sign-in" },
  logger: { error: reportAuthJsError },
  providers: [
    Google({
      authorization: {
        params: {
          access_type: "offline",
          prompt: "consent",
          include_granted_scopes: "true",
          scope: calendarScopes,
        },
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider !== "google" || !user.email) {
        return false;
      }

      return isAllowedGoogleEmail(user.email, getServerEnv().ALLOWED_GOOGLE_EMAIL);
    },
    async jwt({ token, account, user }) {
      if (!account || account.provider !== "google" || !user?.email || !account.access_token) {
        return token;
      }

      const lifeOsUser = await ensureUser({
        email: user.email,
        displayName: user.name,
        avatarUrl: user.image,
      });

      token.sub = lifeOsUser.id;
      token.email = user.email.toLowerCase();

      await saveGoogleConnection(lifeOsUser.id, {
        accessToken: account.access_token,
        refreshToken: account.refresh_token,
        expiresAt: new Date(
          (account.expires_at ?? Math.floor(Date.now() / 1000) + 3600) * 1000,
        ),
        scope: account.scope ?? calendarScopes,
        tokenType: account.token_type,
      });
      await runAuthCallbackSideEffect(
        "restore_calendar_authorization",
        () => restoreGoogleCalendarAuthorization(lifeOsUser.id),
      );

      return token;
    },
    session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }

      return session;
    },
  },
});
