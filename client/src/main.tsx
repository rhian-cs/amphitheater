import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { desktopBridge } from "./desktop";
import "./i18n";
import "./index.css";
import App from "./App.tsx";

// An event that isn't logged didn't happen — the shell boot is one.
const shell = desktopBridge();
if (shell) {
  console.info(
    `amphi: desktop shell v${shell.appVersion} on ${shell.platform}`,
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
