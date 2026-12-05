import { API } from '../lib/api';

const features = [
  { title: 'Sorted for you', text: 'Gemini puts every new email into one of your own categories, using the description you give each one.' },
  { title: 'Read the summary first', text: 'Each email gets a one-line summary, so you know what it is about before opening it.' },
  { title: 'Unsubscribe in bulk', text: 'Pick the senders you no longer want and unsubscribe from all of them in one go.' },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-zinc-50">
      <div className="mx-auto flex max-w-6xl flex-col gap-12 px-6 py-16 lg:flex-row lg:items-center lg:py-24">
        <div className="max-w-xl">
          <p className="text-sm font-medium text-indigo-600">Gmail AI Sorter</p>
          <h1 className="mt-3 text-4xl font-semibold leading-tight tracking-tight text-zinc-900 sm:text-5xl">
            Your inbox, sorted and summarized.
          </h1>
          <p className="mt-4 text-lg text-zinc-600">
            Connect your Gmail accounts. New email is sorted into your categories, summarized and archived, and newsletters you
            don&apos;t read are one click from gone.
          </p>
          <a
            href={`${API}/auth/google`}
            className="mt-8 inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-5 py-3 font-medium text-white hover:bg-zinc-700"
          >
            Sign in with Google
          </a>
          <p className="mt-3 text-xs text-zinc-500">Each sync reads up to 50 emails from the last 30 days.</p>
        </div>

        {/* Small preview of the dashboard */}
        <div aria-hidden className="w-full flex-1 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
          <div className="flex h-7 items-center gap-1.5 border-b border-zinc-200 bg-zinc-100 px-3">
            <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            <span className="h-2.5 w-2.5 rounded-full bg-green-400" />
          </div>
          <div className="grid grid-cols-[120px_1fr] text-[13px] sm:grid-cols-[140px_1fr_1fr]">
            <div className="space-y-1 border-r border-zinc-200 bg-zinc-100/60 p-3">
              {[['Newsletters', 24], ['Promotions', 31], ['Receipts', 9], ['Work', 6]].map(([n, c], i) => (
                <div key={n} className={`flex justify-between rounded px-2 py-1 ${i === 0 ? 'bg-zinc-200 font-semibold' : 'text-zinc-600'}`}>
                  <span>{n}</span>
                  <span className="text-zinc-400">{c}</span>
                </div>
              ))}
            </div>
            <div className="border-r border-zinc-200">
              {[
                ['The Batch', 'Three new open models and a hiring report.'],
                ['Product Hunt', 'A notes app and a Postgres CLI led the day.'],
                ['Morning Brew', 'Stocks flat, oil up, a retail earnings miss.'],
              ].map(([from, sum], i) => (
                <div key={from} className={`border-b border-zinc-100 px-3 py-2.5 ${i === 0 ? 'bg-indigo-50/70' : ''}`}>
                  <div className="font-semibold">{from}</div>
                  <div className="truncate text-xs text-zinc-500">{sum}</div>
                </div>
              ))}
            </div>
            <div className="hidden p-3 sm:block">
              <div className="font-semibold">This week in AI</div>
              <div className="mt-2 rounded-lg bg-indigo-50 p-2.5 text-xs text-indigo-950">
                <div className="mb-0.5 text-[10px] font-semibold text-indigo-600">AI summary</div>
                Three open-weight models were released and AI hiring slowed in Q4.
              </div>
              <div className="mt-2 flex gap-1.5 text-xs">
                <span className="rounded border border-zinc-300 px-2 py-1">Unsubscribe</span>
                <span className="rounded border border-zinc-300 px-2 py-1 text-red-700">Delete</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-6xl gap-4 px-6 pb-20 sm:grid-cols-3">
        {features.map((f) => (
          <div key={f.title} className="rounded-xl border border-zinc-200 bg-white p-5">
            <h2 className="font-semibold text-zinc-900">{f.title}</h2>
            <p className="mt-1.5 text-sm text-zinc-600">{f.text}</p>
          </div>
        ))}
      </div>
    </main>
  );
}
