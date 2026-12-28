import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Keep focused form fields visible above the virtual keyboard on mobile devices
if (typeof window !== 'undefined') {
  const prefersReducedMotion = () =>
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  document.addEventListener('focusin', (event) => {
    if (window.innerWidth >= 768) return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const tag = target.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return;
    window.setTimeout(() => {
      target.scrollIntoView({
        block: 'center',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
    }, 220);
  });
}

createRoot(document.getElementById('root')!).render(<App />);
