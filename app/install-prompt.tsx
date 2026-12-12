'use client';

import {useEffect, useId, useState, useSyncExternalStore} from 'react';
import {JobIcon} from './jobmatch-icons';

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
};

function subscribe(callback: () => void) {
  const standalone = window.matchMedia('(display-mode: standalone)');
  window.addEventListener('resize', callback);
  standalone.addEventListener('change', callback);
  return () => {
    window.removeEventListener('resize', callback);
    standalone.removeEventListener('change', callback);
  };
}

function platform() {
  if (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & {standalone?: boolean}).standalone) return 'installed';
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(navigator.userAgent)) return 'android';
  return window.matchMedia('(max-width: 700px)').matches ? 'mobile' : 'desktop';
}

export default function InstallPrompt({home = false}: {home?: boolean}) {
  const instructionsId = useId();
  const device = useSyncExternalStore(subscribe, platform, () => 'desktop');
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [details, setDetails] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    function available(event: Event) {
      const current = platform();
      if (current !== 'android' && current !== 'mobile') return;
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
    }
    function complete() {setInstalled(true); setInstallEvent(null);}
    window.addEventListener('beforeinstallprompt', available);
    window.addEventListener('appinstalled', complete);
    return () => {
      window.removeEventListener('beforeinstallprompt', available);
      window.removeEventListener('appinstalled', complete);
    };
  }, []);

  async function install() {
    if (!installEvent || device === 'ios') {setDetails(true); return;}
    setPending(true);
    try {
      await installEvent.prompt();
      const {outcome} = await installEvent.userChoice;
      setDetails(outcome === 'dismissed');
    } catch {
      setDetails(true);
    } finally {
      setInstallEvent(null);
      setPending(false);
    }
  }

  if (device === 'desktop' || device === 'installed' || dismissed || installed) return null;
  return <aside className={home ? 'job-install' : 'install-notice'} aria-label="Установка JobMatch">
    {!home && <div className="install-summary">
      <div><strong>JobMatch на главном экране</strong><p>Запускайте приложение одним нажатием на значок.</p></div>
      <button type="button" className="install-close" aria-label="Скрыть подсказку об установке" onClick={() => setDismissed(true)}>×</button>
    </div>}
    <button type="button" className={home ? 'job-outline job-install-button' : 'button secondary install-action'}
      disabled={pending} onClick={() => void install()} aria-describedby={details ? instructionsId : undefined}>
      {home && <JobIcon name="download"/>}
      {pending ? 'Открываем установку…' : 'Скачать приложение'}
    </button>
    {details && <p id={instructionsId} className={home ? 'job-install-instructions' : 'install-instructions'} role="status">{device === 'ios'
      ? <>В Safari нажмите <strong>Поделиться → На экран Домой → Добавить</strong>. Если Safari предложит «Открывать как веб-приложение», оставьте переключатель включённым.</>
      : <>Если системное окно не появилось, откройте меню браузера <strong>⋮ → Установить приложение</strong> или <strong>Добавить на главный экран</strong>. Во встроенном браузере сначала выберите «Открыть в Chrome».</>} Затем запускайте JobMatch с главного экрана одним нажатием.</p>}
  </aside>;
}
