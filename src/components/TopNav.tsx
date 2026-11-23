import { Link, useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import { BrandMark } from './BrandMark';
import { CountdownBanner } from './CountdownBanner';

export function TopNav() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');

  return (
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-neutral-200"
    >
      <CountdownBanner />
      <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
        <Link
          to="/"
          className="group flex items-center gap-2 sm:gap-3 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FC8019] rounded-md"
        >
          <motion.div
            whileHover={{ rotate: -6, scale: 1.06 }}
            whileTap={{ scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
          >
            <BrandMark className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
          </motion.div>
          <span className="font-display text-[13px] sm:text-lg font-extrabold tracking-tight text-[#111111] whitespace-nowrap">
            SWIGGY CAMPUS SOLUTION
          </span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-neutral-600"
        >
          {!isAdminRoute ? (
            <>
              <a
                href="#idea"
                className="hover:text-[#111111] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Our Idea
              </a>
              <a
                href="#problems"
                className="hover:text-[#111111] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Campus Problems
              </a>
              <Link
                to="/admin"
                className="hover:text-[#111111] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Admin Portal
              </Link>
            </>
          ) : (
            <>
              <Link
                to="/"
                className="hover:text-[#111111] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Public Voting Page
              </Link>
              <Link
                to="/admin"
                className="text-[#111111] font-semibold underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Admin Console
              </Link>
            </>
          )}
        </nav>

        <div className="flex items-center shrink-0">
          {!isAdminRoute ? (
            <motion.a
              href="#vote-box"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={{ duration: 0.15 }}
              className="px-3 py-1.5 sm:px-4 sm:py-2 bg-[#FC8019] hover:bg-[#E06808] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
            >
              Vote Now
            </motion.a>
          ) : (
            <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.96 }}>
              <Link
                to="/"
                className="inline-block px-3 py-1.5 sm:px-4 sm:py-2 bg-[#111111] hover:bg-neutral-800 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FC8019]"
              >
                Student View
              </Link>
            </motion.div>
          )}
        </div>
      </div>
    </motion.header>
  );
}
