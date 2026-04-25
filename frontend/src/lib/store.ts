import i18next from "i18next";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { TokenResponse, UserPublic } from "@/types/api";

type Theme = "light" | "dark";
type Language = "ru" | "en";

interface AppState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;

  accessToken: string | null;
  refreshToken: string | null;
  user: UserPublic | null;
  setTokens: (tokens: TokenResponse) => void;
  setUser: (user: UserPublic | null) => void;
  logout: () => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      theme: "dark",
      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set({ theme: get().theme === "dark" ? "light" : "dark" }),
      language: "ru",
      setLanguage: (language) => {
        void i18next.changeLanguage(language);
        set({ language });
      },
      sidebarOpen: true,
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      mobileMenuOpen: false,
      setMobileMenuOpen: (mobileMenuOpen) => set({ mobileMenuOpen }),

      accessToken: null,
      refreshToken: null,
      user: null,
      setTokens: (tokens) =>
        set({ accessToken: tokens.access_token, refreshToken: tokens.refresh_token }),
      setUser: (user) => set({ user }),
      logout: () => {
        set({ accessToken: null, refreshToken: null, user: null });
      },
    }),
    {
      name: "traektoria.app",
      partialize: (state) => ({
        theme: state.theme,
        language: state.language,
        sidebarOpen: state.sidebarOpen,
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
      }),
      onRehydrateStorage: () => (state) => {
        if (state?.language) void i18next.changeLanguage(state.language);
      },
    },
  ),
);

