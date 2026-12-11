import React from "react";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import ForestryMapExplorer from "@/components/ForestryMapExplorer";
import BroaderPerspectiveSection from "@/components/BroaderPerspectiveSection";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F5F3EE] text-[#1A201D]">
      <SiteHeader />

      {/* Page Header */}
      <div className="topo-banner border-b border-[#DCD5C5]">
        <div className="max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-3 sm:py-4 flex flex-col lg:flex-row lg:items-end justify-between gap-2 sm:gap-3">
          <div>
            <h1 className="font-serif text-xl sm:text-[1.75rem] font-normal text-[#11241C] tracking-[-0.015em] leading-tight">
              BC Logging &amp; Standing Forest Explorer
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 mt-1 max-w-3xl leading-relaxed">
              Explore proposed, pending, active, and past logging across British
              Columbia alongside standing forest age, tree height, and protected
              areas. Click anywhere on the map or pick an open proposal to
              review.
            </p>
          </div>
          <div className="hidden sm:block text-xs text-stone-500 shrink-0">
            Live BC Government records · 8 forestry regions
          </div>
        </div>
      </div>

      {/* Main 3-Pane Explorer + Provincial Context */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 pt-3.5 sm:pt-5 pb-8 sm:pb-10">
        <ForestryMapExplorer />
        <BroaderPerspectiveSection />
      </main>

      {/* Archival Footer */}
      <footer className="border-t border-[#DCD5C5] bg-[#ECE8DE] py-5 text-xs text-stone-600">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 space-y-2">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <span className="font-serif font-semibold text-[#11241C]">
                BC Forestry Watch
              </span>
              <span className="text-stone-400">·</span>
              <span>
                Contains information licensed under the{" "}
                <a
                  href="https://www2.gov.bc.ca/gov/content/data/open-data/open-government-licence-bc"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#143929] hover:underline font-medium"
                >
                  Open Government Licence – British Columbia
                </a>
              </span>
            </div>
            <div className="flex items-center gap-5 shrink-0">
              <Link
                href="/forest-metrics"
                className="text-[#143929] hover:text-[#1D523B] font-medium transition-colors"
              >
                Old Growth &amp; Metrics
              </Link>
              <Link
                href="/about#feedback"
                className="text-[#143929] hover:text-[#1D523B] font-medium transition-colors"
              >
                Report / Contact
              </Link>
              <Link
                href="/about#take-action"
                className="text-[#143929] hover:text-[#1D523B] font-medium transition-colors"
              >
                Take Action &amp; Help &rarr;
              </Link>
            </div>
          </div>
          <div className="text-[11px] text-stone-500 text-center sm:text-left">
            Independent public-interest tool — not affiliated with the Government
            of BC. Verify legal boundaries and comment deadlines on official
            provincial portals.
          </div>
        </div>
      </footer>
    </div>
  );
}
