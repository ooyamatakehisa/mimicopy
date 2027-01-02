import { UsageCollector } from "./features/usage/usage";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useMatch,
  useNavigate,
  useParams
} from "react-router";
import { LibraryPage } from "./features/library/LibraryPage";
import { TrackEditorPage } from "./features/track/TrackEditorPage";
import { usePlaybackSequence } from "./features/track/usePlaybackSequence";
import { cn } from "./lib/cn";

export function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          mutations: {
            retry: false
          },
          queries: {
            retry: false
          }
        }
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <UsageCollector />
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

function AppRoutes() {
  const isTrackRoute = Boolean(useMatch("/tracks/:trackId"));

  return (
    <main
      className={cn(
        "mx-auto min-h-dvh max-w-[1800px] gap-3 p-4 max-sm:p-2.5",
        isTrackRoute
          ? "flex flex-col"
          : "grid grid-rows-[auto_1fr]"
      )}
    >
      <Routes>
        <Route path="/" element={<LibraryRoute />} />
        <Route path="/tracks/:trackId" element={<TrackRoute />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </main>
  );
}

type LibraryLocationState = {
  activeTrackId?: unknown;
};

function readActiveTrackId(state: unknown) {
  if (!state || typeof state !== "object") {
    return null;
  }

  const { activeTrackId } = state as LibraryLocationState;

  return typeof activeTrackId === "string" ? activeTrackId : null;
}

function LibraryRoute() {
  const location = useLocation();
  const navigate = useNavigate();
  const activeTrackId = readActiveTrackId(location.state);

  return (
    <LibraryPage
      activeTrackId={activeTrackId}
      navigateToLibrary={() => navigate("/")}
      navigateToTrack={(trackId, playbackQueue) =>
        navigate(`/tracks/${encodeURIComponent(trackId)}`, {
          state: { activeTrackId: trackId, librarySearch: location.search, playbackQueue }
        })
      }
    />
  );
}

function TrackRoute() {
  const location = useLocation();
  const librarySearch = readLibrarySearch(location.state);
  const navigate = useNavigate();
  const { trackId } = useParams<"trackId">();
  const sequence = usePlaybackSequence(trackId);

  if (!trackId) {
    return <Navigate to="/" replace />;
  }

  return (
    <TrackEditorPage
      key={trackId}
      sequence={sequence}
      navigateToLibrary={() =>
        navigate(
          { pathname: "/", search: librarySearch },
          { state: { activeTrackId: trackId } }
        )
      }
      trackId={trackId}
    />
  );
}

function readLibrarySearch(state: unknown): string {
  if (
    state &&
    typeof state === "object" &&
    "librarySearch" in state &&
    typeof state.librarySearch === "string"
  ) {
    return state.librarySearch;
  }
  return "";
}
