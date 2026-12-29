import { createRoot } from "react-dom/client";
import "@fontsource/figtree/400.css";
import "@fontsource/figtree/500.css";
import "@fontsource/figtree/600.css";
import "@fontsource/figtree/700.css";
import "@fontsource/barlow-semi-condensed/500.css";
import "@fontsource/barlow-semi-condensed/600.css";
import "@fontsource/barlow-semi-condensed/700.css";
import App from "./App.jsx";
import RadialOverlay from "./RadialOverlay.jsx";
import "./styles.css";

const params = new URLSearchParams(window.location.search);
const isRadial = params.get("view") === "radial";
if (isRadial) {
  document.documentElement.classList.add("is-radial");
  document.documentElement.style.background = "transparent";
  document.body.style.background = "transparent";
}

createRoot(document.getElementById("root")).render(
  isRadial ? <RadialOverlay /> : <App />
);
