import splashGif from "./assets/splash.gif";
import appIcon from "./assets/app-icon.png";

export default function Splash() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return (
    <div className="splash" aria-label="Orynth">
      {reduced
        ? <img className="splash-static" src={appIcon} alt="Orynth" />
        : <img src={splashGif} alt="Orynth" />}
    </div>
  );
}
