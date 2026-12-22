import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { rememberAndroidLaunch } from "./lib/android-app";

rememberAndroidLaunch();

createRoot(document.getElementById("root")!).render(<App />);
