export async function downloadResume(format: 'docx' | 'pdf', title: string, text: string, signal: AbortSignal) {
  const expected = format === 'pdf' ? 'application/pdf'
    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const response = await fetch('/api/mvp/export', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, signal,
    body: JSON.stringify({format, title, text}),
  });
  if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== expected) throw Error();
  const blob = await response.blob();
  if (signal.aborted) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `jobhelp-resume.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
