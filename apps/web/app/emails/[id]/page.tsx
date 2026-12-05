'use client';
import { useEffect, useState } from 'react';
import axios from 'axios';
import Link from 'next/link';
import { API } from '../../../lib/api';

export default function EmailPage({ params }: any) {
  const [email, setEmail] = useState<any>(null);
  useEffect(() => {
    axios.get(`${API}/emails/${params.id}`, { withCredentials: true }).then(r => setEmail(r.data.email));
  }, [params.id]);

  if (!email) return <div className="grid min-h-screen place-items-center text-sm text-zinc-500">Loading…</div>;
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-6">
      <Link href="/dashboard" className="text-sm text-zinc-500 hover:text-zinc-900">← Back to inbox</Link>
      <div className="text-xl font-semibold">{email.subject || '(no subject)'}</div>
      <div className="text-sm text-gray-500">From: {email.fromAddress} | To: {email.toAddress}</div>
      <div className="text-sm text-gray-600">
        <span>Received: {new Date(email.receivedAt).toLocaleString()}</span>
        {email.archived && <span className="ml-3 text-gray-500">[Archived]</span>}
        {email.deleted && <span className="ml-3 text-red-600">[Deleted]</span>}
        {email.unsubscribeStatus && (
          <span className={`ml-3 ${email.unsubscribeStatus === 'success' ? 'text-green-600' : 'text-yellow-600'}`}>
            [Unsubscribe: {email.unsubscribeStatus}]
          </span>
        )}
      </div>
      {email.aiSummary && (
        <div className="p-2 bg-blue-50 rounded text-sm">
          <strong>AI Summary:</strong> {email.aiSummary}
        </div>
      )}
      {email.unsubscribeUrls && email.unsubscribeUrls.length > 0 && (
        <div className="p-2 bg-gray-50 rounded text-sm">
          <strong>Unsubscribe URLs:</strong>
          <ul className="list-disc ml-5 mt-1">
            {email.unsubscribeUrls.map((url: string, i: number) => (
              <li key={i}><a href={url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">{url}</a></li>
            ))}
          </ul>
        </div>
      )}
      <div className="prose max-w-none">
        {email.htmlBody ? (
          // Email HTML comes from the sender. Render it in a sandboxed frame with no
          // scripts and no access to this page, so it can't use the user's session.
          <iframe
            title="Email content"
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            srcDoc={`<base target="_blank">${email.htmlBody}`}
            referrerPolicy="no-referrer"
            className="w-full min-h-[60vh] border rounded bg-white"
          />
        ) : (
          <pre className="whitespace-pre-wrap">{email.rawBody}</pre>
        )}
      </div>
    </div>
  );
}
