import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __hannaDeferredPrompt?: Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
    };
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__hannaDeferredPrompt = e as Window['__hannaDeferredPrompt'];
  window.dispatchEvent(new Event('hanna-pwa-prompt-ready'));
});

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
