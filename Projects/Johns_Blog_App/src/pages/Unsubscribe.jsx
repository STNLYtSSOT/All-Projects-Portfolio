import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function Unsubscribe() {
  const { token } = useParams();
  const [status, setStatus] = useState('working'); // working | done | already | error

  useEffect(() => {
    async function run() {
      const { data, error } = await supabase.rpc('unsubscribe_by_token', { p_token: token });
      if (error) {
        setStatus('error');
      } else if (data === true) {
        setStatus('done');
      } else {
        setStatus('already');
      }
    }
    run();
  }, [token]);

  const messages = {
    working: { title: 'One moment…', body: 'Processing your request.' },
    done: {
      title: "You're unsubscribed",
      body: "You won't receive any more newsletter emails from John Newman's Blog. You can always resubscribe from the site.",
    },
    already: { title: 'Already unsubscribed', body: 'This email is no longer on the mailing list.' },
    error: {
      title: 'Something went wrong',
      body: "We couldn't process that link. Please try again, or contact acquahnewman21@gmail.com.",
    },
  };

  const m = messages[status];

  return (
    <div
      className="min-h-screen flex items-center justify-center px-4 pt-24 bg-cover bg-center"
      style={{ backgroundImage: "url('/Gradient background.png')" }}
    >
      <div className="w-full max-w-md bg-white/95 backdrop-blur-sm p-8 rounded-2xl border border-white/50 shadow-lg text-center">
        <h1 className="text-2xl font-black text-slate-900 mb-3">{m.title}</h1>
        <p className="text-slate-600 leading-relaxed mb-8">{m.body}</p>
        <Link to="/" className="inline-block bg-black text-[#EAF528] px-6 py-3 font-bold hover:bg-slate-800 transition-colors">
          Back to the blog
        </Link>
      </div>
    </div>
  );
}
