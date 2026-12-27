import { useEffect } from "react";
import Home from "./Home";
import Room from "./Room";
import { ErrorBoundary } from "./components";
import { HOME_TITLE, useRoute } from "./lib";

export default function App() {
  const route = useRoute();
  const routeKey = route.name === "room" ? `room:${route.code}` : "home";

  useEffect(() => {
    window.scrollTo(0, 0);
    if (route.name === "home") {
      document.title = HOME_TITLE;
    }
  }, [route]);

  return (
    <div className="relative min-h-dvh overflow-x-hidden">
      <div className="app-backdrop" aria-hidden="true" />
      <div className="relative z-10">
        <ErrorBoundary resetKey={routeKey}>
          {route.name === "home" ? (
            <Home />
          ) : (
            <Room key={route.code} code={route.code} />
          )}
        </ErrorBoundary>
      </div>
    </div>
  );
}
