import { Link, Route, Routes } from "react-router";
import { useTranslation } from "react-i18next";
import { Landing } from "./pages/Landing";
import { AdminPage } from "./pages/admin/AdminPage";
import { LoginPage } from "./pages/login/LoginPage";
import { RoomPage } from "./pages/RoomPage";

export default function App() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-dvh flex-col items-center px-6 pt-24">
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<LoginPage />} />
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
                <Link to="/" className="text-amber-300 underline">
                  {t("app.notFound.back")}
                </Link>
              </p>
            </main>
          }
        />
      </Routes>
    </div>
  );
}
