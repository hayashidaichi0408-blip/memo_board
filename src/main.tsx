import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

try {
  const savedTheme = localStorage.getItem("vorthink-theme-v1");
  document.documentElement.dataset.theme = savedTheme === "dark" ? "dark" : "light";
  const savedHomeBg = localStorage.getItem("vorthink-home-bg-v1");
  const allowed = ["aurora", "paper", "dots", "plain"];
  document.documentElement.dataset.homeBg = allowed.includes(savedHomeBg || "") ? savedHomeBg! : "plain";
} catch {
  document.documentElement.dataset.theme = "light";
  document.documentElement.dataset.homeBg = "plain";
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
