import {notFound} from 'next/navigation';
import LegacyWorkspace from '../../legacy-workspace';
import {tabIds, type TabId} from '../../../lib/i18n';
import '../workspace.css';

export default async function WorkspacePage({params}: {
  params: Promise<{section?: string[]}>;
}) {
  const {section = []} = await params;
  if (section.length > 1) notFound();
  const requested = section[0] ?? 'overview';
  const tab = requested === 'calendar' ? 'applications' : requested === 'ai' ? 'editor' : requested;
  if (!tabIds.some(id => id === tab)) notFound();
  return <div className="legacy-workspace"><LegacyWorkspace initialTab={tab as TabId}/></div>;
}
