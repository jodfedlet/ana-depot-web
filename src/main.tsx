import "@fontsource-variable/geist";
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/fraunces/opsz-italic.css";
import "./styles/globals.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { ConfigError } from "./app/config-error";
import { appEnv } from "./core/config/env";
import { startErrorReporting } from "./lib/observability/sentry";

const env = appEnv();
startErrorReporting(env);
const root = createRoot(document.getElementById("root") as HTMLElement);

if (env.apiProblem) {
  console.error(`[config] ${env.apiProblem.message} (${env.apiProblem.code})`);
  root.render(<ConfigError problem={env.apiProblem} />);
} else {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
