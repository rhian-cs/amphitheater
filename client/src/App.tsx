import { Link, Route, Routes } from "react-router";
import { useTranslation } from "react-i18next";
import { Navbar } from "./components/Navbar";
import { SettingsPage } from "./pages/SettingsPage";
import { AboutPage } from "./pages/AboutPage";
import { Landing } from "./pages/Landing";
import { AdminPage } from "./pages/admin/AdminPage";
import { LoginPage } from "./pages/login/LoginPage";
import { RoomPage } from "./pages/RoomPage";

export default function App() {
  const { t } = useTranslation();

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <Navbar />
      {/* pt-10 keeps pages where they were: the navbar is h-14
          (56px), so content starts 96px down — the old pt-24 spot.
          h-dvh + the scrollable column below is the old app's 100dvh
          lesson (per the D5 plan): a growable min-h-dvh shell leaves
          percentage heights in the room-stage chain indefinite, the
          video falls back to aspect-ratio sizing, and the column
          overflows the viewport into page scroll. Exact shell height,
          column scrolls. */}
      <div className="flex flex-1 flex-col items-center overflow-y-auto px-6 pb-6 pt-10">
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/r/:id" element={<RoomPage />} />
          <Route
            path="*"
            element={
              <main className="text-center">
                <h1 className="text-xl font-semibold">
                  {t("app.notFound.title")}
                </h1>
                <p className="mt-2 text-neutral-400">
                  <Link to="/" className="text-primary-strong underline">
                    {t("app.notFound.back")}
                  </Link>
                </p>
              </main>
            }
          />
        </Routes>
      </div>
    </div>
  );
}
