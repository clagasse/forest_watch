"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Trees } from "lucide-react";

export default function SiteHeader() {
  const pathname = usePathname();
  const isExplorer = pathname === "/";
  const isMetrics = pathname === "/forest-metrics";
  const isAbout = pathname === "/about";

  return (
    <header className="sticky top-0 z-50 h-14 bg-[#102A20] text-[#F5F3EE] border-b border-[#203E31]">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-full flex items-center justify-between gap-2 sm:gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2 hover:opacity-90 transition-opacity min-w-0"
        >
          <Trees className="w-4 h-4 text-[#A7DFBF]/85 shrink-0" />
          <span className="font-serif font-semibold tracking-tight text-sm sm:text-[17px] text-[#F5F3EE] whitespace-nowrap truncate">
            BC Forestry Watch
          </span>
        </Link>

        <nav className="flex items-center gap-3 sm:gap-7 h-full text-xs sm:text-sm whitespace-nowrap shrink-0">
          <Link
            href="/"
            className={`h-full inline-flex items-center border-b-2 transition-colors ${
              isExplorer
                ? "text-white font-semibold border-[#E6DFCE]"
                : "text-[#CBE0D4] hover:text-white border-transparent"
            }`}
          >
            Explorer
          </Link>
          <Link
            href="/forest-metrics"
            className={`h-full inline-flex items-center border-b-2 transition-colors ${
              isMetrics
                ? "text-white font-semibold border-[#E6DFCE]"
                : "text-[#CBE0D4] hover:text-white border-transparent"
            }`}
          >
            <span className="sm:hidden">Metrics</span>
            <span className="hidden sm:inline">Old Growth &amp; Metrics</span>
          </Link>
          <Link
            href="/about"
            className={`h-full inline-flex items-center border-b-2 transition-colors ${
              isAbout
                ? "text-white font-semibold border-[#E6DFCE]"
                : "text-[#CBE0D4] hover:text-white border-transparent"
            }`}
          >
            <span className="sm:hidden">About</span>
            <span className="hidden sm:inline">About &amp; Help</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
