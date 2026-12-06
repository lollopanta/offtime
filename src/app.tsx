import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import { RouteTitle } from "@/app/route-title";
import { StorefrontShell } from "@/components/offtime/storefront-shell";
import { CartProvider } from "@/features/cart/cart-context";
import { NotFoundPage } from "@/pages/not-found-page";
import { StorefrontPage } from "@/pages/storefront";

// Home stays in the main bundle; every other page is its own chunk.
const pageLoaders = {
  cart: () => import("@/pages/cart-page"),
  catalog: () => import("@/pages/catalog-page"),
  community: () => import("@/pages/community-page"),
  designSystem: () => import("@/pages/design-system"),
  eventDetail: () => import("@/pages/event-detail-page"),
  events: () => import("@/pages/destination-pages"),
  product: () => import("@/pages/product-page"),
  sell: () => import("@/pages/sell-cards-page"),
};

const CartPage = lazy(() =>
  pageLoaders.cart().then((m) => ({ default: m.CartPage }))
);
const CatalogPage = lazy(() =>
  pageLoaders.catalog().then((m) => ({ default: m.CatalogPage }))
);
const CommunityPage = lazy(() =>
  pageLoaders.community().then((m) => ({ default: m.CommunityPage }))
);
const DesignSystemPage = lazy(() =>
  pageLoaders.designSystem().then((m) => ({ default: m.DesignSystemPage }))
);
const EventDetailPage = lazy(() =>
  pageLoaders.eventDetail().then((m) => ({ default: m.EventDetailPage }))
);
const EventsPage = lazy(() =>
  pageLoaders.events().then((m) => ({ default: m.EventsPage }))
);
const ProductPage = lazy(() =>
  pageLoaders.product().then((m) => ({ default: m.ProductPage }))
);
const SellCardsPage = lazy(() =>
  pageLoaders.sell().then((m) => ({ default: m.SellCardsPage }))
);

const PREFETCH_DELAY_MS = 1500;

/** Warm every page chunk once the current page is idle, so navigation stays instant */
function usePrefetchPages() {
  useEffect(() => {
    const prefetch = () => {
      for (const load of Object.values(pageLoaders)) {
        load().catch(() => undefined);
      }
    };
    if ("requestIdleCallback" in globalThis) {
      const id = requestIdleCallback(prefetch, { timeout: PREFETCH_DELAY_MS });
      return () => cancelIdleCallback(id);
    }
    const timer = setTimeout(prefetch, PREFETCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
}

export function App() {
  usePrefetchPages();

  return (
    <CartProvider>
      <BrowserRouter>
        <RouteTitle />
        <Routes>
          <Route element={<StorefrontShell />}>
            <Route element={<StorefrontPage />} index />
            <Route element={<CatalogPage />} path="shop" />
            <Route element={<CatalogPage />} path="shop/:game" />
            <Route element={<ProductPage />} path="prodotto/:slug" />
            <Route element={<CatalogPage preorderOnly />} path="preordini" />
            <Route element={<EventsPage />} path="eventi" />
            <Route element={<EventDetailPage />} path="eventi/:eventSlug" />
            <Route element={<SellCardsPage />} path="vendi" />
            <Route element={<CommunityPage />} path="community" />
            <Route element={<CartPage />} path="carrello" />
            <Route element={<NotFoundPage />} path="*" />
          </Route>
          <Route
            element={
              <Suspense>
                <DesignSystemPage />
              </Suspense>
            }
            path="design-system"
          />
        </Routes>
      </BrowserRouter>
    </CartProvider>
  );
}
