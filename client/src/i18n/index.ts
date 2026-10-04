import i18next from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./en.json";

/**
 * Single source of user-facing copy. EN-only for now — adding a language
 * means adding one JSON file and one resources entry, nothing else.
 */
i18next.use(initReactI18next).init({
  resources: {
    en: { translation: en },
  },

  lng: "en",
  fallbackLng: "en",

  // React already escapes interpolated values.
  interpolation: { escapeValue: false },
});

// Typed keys: t('landing.titlee') fails typecheck instead of rendering
// a missing string at runtime.
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: {
      translation: typeof en;
    };
  }
}
