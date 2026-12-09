import { lazy, type ComponentType } from 'react';
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ScrollToTop } from "./components/ScrollToTop";
import Index from "./pages/Index";

/**
 * Wrap React.lazy for secondary routes so a stale-deploy chunk 404 triggers
 * a one-time cache-busted reload via /boot-guard.js instead of a blank screen.
 */
function lazyWithRetry<T extends ComponentType<Record<string, never>>>(
  importer: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch (error) {
      if (typeof window !== 'undefined' && window.__CITADEL_RECOVER_BOOT__?.('lazy-route-chunk', false)) {
        // Reload initiated — keep Suspense pending briefly while browser navigates.
        return new Promise<{ default: T }>(() => {});
      }
      throw error;
    }
  });
}

const PostPage = lazyWithRetry(() => import("./pages/PostPage"));
const DonatePage = lazyWithRetry(() => import("./pages/DonatePage"));
const AboutPage = lazyWithRetry(() => import("./pages/AboutPage"));
const SimplexPage = lazyWithRetry(() => import("./pages/SimplexPage"));
const NIP19Page = lazyWithRetry(() => import("./pages/NIP19Page").then((module) => ({ default: module.NIP19Page })));
const NotFound = lazyWithRetry(() => import("./pages/NotFound"));

export function AppRouter() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Index />} />
        <Route path="/briefings" element={<Index editionSlug="briefings" />} />
        <Route path="/morning" element={<Index editionSlug="morning" />} />
        <Route path="/daily" element={<Index editionSlug="daily" />} />
        <Route path="/weekly" element={<Index editionSlug="weekly" />} />
        <Route path="/forward" element={<Index editionSlug="forward" />} />
        <Route path="/editor" element={<Index editionSlug="editor" />} />
        <Route path="/code" element={<Index editionSlug="code" />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/simplex" element={<SimplexPage />} />
        <Route path="/posts" element={<PostPage />} />
        <Route path="/posts/:identifier/*" element={<PostPage />} />
        <Route path="/donate" element={<DonatePage />} />
        {/* NIP-19 route for npub1, note1, naddr1, nevent1, nprofile1 */}
        <Route path="/:nip19" element={<NIP19Page />} />
        {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
export default AppRouter;