import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router-dom';

export const HERO_PAUSE_DURATION_MS = 3000;

interface CountdownDockContextValue {
  isDocked: boolean;
  dockNow: () => void;
}

const CountdownDockContext = createContext<CountdownDockContextValue>({
  isDocked: true,
  dockNow: () => undefined,
});

function shouldStartDocked(pathname: string, search: string): boolean {
  if (pathname.startsWith('/admin')) return true;
  if (typeof window === 'undefined') return false;
  if (window.scrollY > 8) return true;
  const params = new URLSearchParams(search);
  if (params.get('autostart') === '1') return true;
  return false;
}

export function CountdownDockProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [isDocked, setIsDocked] = useState<boolean>(() =>
    shouldStartDocked(location.pathname, location.search)
  );

  const dockNow = useCallback(() => {
    setIsDocked(true);
  }, []);

  useEffect(() => {
    if (shouldStartDocked(location.pathname, location.search)) {
      setIsDocked(true);
      return;
    }

    if (isDocked) return;

    const timer = window.setTimeout(() => {
      setIsDocked(true);
    }, HERO_PAUSE_DURATION_MS);

    const handleScroll = () => {
      if (window.scrollY > 4) {
        setIsDocked(true);
      }
    };

    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY > 2) {
        setIsDocked(true);
      }
    };

    const handleTouchMove = () => {
      setIsDocked(true);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'PageDown' ||
        event.key === ' ' ||
        event.key === 'Escape'
      ) {
        setIsDocked(true);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDocked, location.pathname, location.search]);

  return (
    <CountdownDockContext.Provider value={{ isDocked, dockNow }}>
      {children}
    </CountdownDockContext.Provider>
  );
}

export function useCountdownDock(): CountdownDockContextValue {
  return useContext(CountdownDockContext);
}
