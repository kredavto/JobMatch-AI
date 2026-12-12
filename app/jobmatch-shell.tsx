import Link from 'next/link';

const agency = 'https://acr-digital.ru';

export function JobMatchHeader({compact = false}: {compact?: boolean}) {
  return <header className="job-header">
    <Link href="/" className="job-brand"><i aria-hidden="true"/>Job<span>Match</span></Link>
    <a className="agency-badge" href={agency} target="_blank" rel="noopener noreferrer"
      aria-label="Агентство Цифровых Решений — acr-digital.ru">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/ar-mono.webp" width="186" height="96" alt=""/>
      {!compact && <span className="agency-caption" aria-hidden="true">Агентство <small>Цифровых решений</small></span>}
    </a>
  </header>;
}

export function JobMatchFooter() {
  return <footer className="job-footer">
    <span>Разработано <a href={agency} target="_blank" rel="noopener noreferrer">Агентством Цифровых Решений</a></span>
    <span><a href="/rewrite-demo" target="_blank" rel="noopener noreferrer">проверка ИИ</a></span>
    <span><Link href="/versions">Мои версии</Link></span>
  </footer>;
}
