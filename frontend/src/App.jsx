import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import '@fontsource/boldonse/400.css';
import '@fontsource-variable/mona-sans/wdth.css';
import '@fontsource/monaspace-neon/400.css';
import '@fontsource/monaspace-neon/500.css';
import '@fontsource/monaspace-neon/600.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/home.css';
import './styles/workspace.css';
import './styles/about.css';
import './styles/schedule.css';
import './styles/mobile.css';
import Navbar, { routes } from './components/layout/Navbar';
import SiteFooter from './components/layout/SiteFooter';
import { Button } from './components/ui/Controls';
import { ease } from './components/motion';
import { scrollToTop, useLenis } from './hooks/useLenis';
import { useApiData } from './hooks/useApiData';
import { getTerms, historicalTerm } from './lib/api';
import Home from './pages/Home';
import Faculty from './pages/Faculty';
import Timetable from './pages/Timetable';
import Generate from './pages/Generate';
import Workspace from './pages/Workspace';
import About from './pages/About';

function Page({ children }) {
  return <motion.div className="page"
    initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }}
    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
    exit={{ opacity: 0, y: -8, filter: 'blur(6px)' }}
    transition={{ duration: 0.55, ease }}>
    {children}
  </motion.div>;
}

function NotFound() {
  return <section className="shell workspace not-found">
    <p className="eyebrow">404</p>
    <h1 className="display section-title">This page is <em>off the grid.</em></h1>
    <Button to="/">Return to overview</Button>
  </section>;
}

function Portal() {
  const location = useLocation();
  const main = useRef(null);
  const previous = useRef(location.pathname);
  const [result, setResult] = useState(null);
  const { data, error } = useApiData(getTerms);
  useLenis();

  useEffect(() => {
    const title = routes.find(([path]) => path === location.pathname)?.[1];
    document.title = !title ? 'Page not found · UniSlot' : title === 'Overview' ? 'UniSlot · Clash-free university timetables' : title + ' · UniSlot';
    if (previous.current !== location.pathname) {
      scrollToTop();
      main.current?.focus({ preventScroll: true });
    }
    previous.current = location.pathname;
  }, [location.pathname]);

  const terms = data?.data;
  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <Navbar />
    <main id="main-content" tabIndex={-1} ref={main}>
      <AnimatePresence mode="wait" initial={false}>
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<Page><Home /></Page>} />
          <Route path="/faculty" element={<Page><Faculty /></Page>} />
          <Route path="/timetable" element={<Page><Timetable terms={terms} termsError={error} result={result} /></Page>} />
          <Route path="/generate" element={<Page><Generate terms={terms?.filter(term => term !== historicalTerm)} termsError={error} onResult={setResult} /></Page>} />
          <Route path="/workspace" element={<Page><Workspace terms={terms} /></Page>} />
          <Route path="/about" element={<Page><About /></Page>} />
          <Route path="*" element={<Page><NotFound /></Page>} />
        </Routes>
      </AnimatePresence>
    </main>
    <SiteFooter />
  </>;
}

export default function App() {
  return <MotionConfig reducedMotion="user">
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Portal /></BrowserRouter>
  </MotionConfig>;
}
