import Link from 'next/link';

const agency = 'https://acr-digital.ru';

export function JobHelpHeader({compact = false}: {compact?: boolean}) {
  return <header className={compact ? "job-header" : "job-header job-header-home"}>
    <Link href="/" className="job-brand" aria-label="JobHelp"><i aria-hidden="true"/>Job<span>Help</span></Link>
    <a className="agency-badge" href={agency} target="_blank" rel="noopener noreferrer"
      aria-label="Агентство Цифровых Решений — acr-digital.ru">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={compact ? '/brand/ar-mono.webp' : '/brand/ar-lockup.webp'}
        width={compact ? 240 : 320} height={compact ? 125 : 210} alt=""/>
    </a>
  </header>;
}

export function JobHelpFooter() {
  return <footer className="job-footer">
    <span>Разработано <a href={agency} target="_blank" rel="noopener noreferrer">Агентством Цифровых Решений</a></span>
    <span><a href="/rewrite-demo" target="_blank" rel="noopener noreferrer">проверка ИИ</a></span>
    <span><Link href="/versions">Мои версии</Link></span>
  </footer>;
}
