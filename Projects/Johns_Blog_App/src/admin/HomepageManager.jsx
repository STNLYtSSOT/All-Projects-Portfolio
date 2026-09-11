import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSiteSettings } from '../hooks/useSiteSettings';

export default function HomepageManager() {
  const { settings, loading, error, refetch } = useSiteSettings();

  if (loading) return <div className="text-lg font-bold text-slate-800">Loading…</div>;
  if (error) return <div className="p-6 bg-red-50 border-2 border-red-300 text-red-700 font-bold">Could not load homepage settings.</div>;

  return <HomepageForm key={settings.id} settings={settings} refetch={refetch} />;
}

function HomepageForm({ settings, refetch }) {
  const [headline, setHeadline] = useState(() => settings.home_headline || '');
  const [subtitle, setSubtitle] = useState(() => settings.home_subtitle || '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    const { error } = await supabase
      .from('site_settings')
      .update({ home_headline: headline, home_subtitle: subtitle })
      .eq('id', settings.id);
    if (error) {
      alert('Could not save. Please try again.');
    } else {
      setSaved(true);
      refetch();
      setTimeout(() => setSaved(false), 3000);
    }
    setSaving(false);
  }

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-3xl sm:text-4xl font-black text-slate-900 mb-2 tracking-tight">Homepage</h1>
      <p className="text-slate-500 font-medium mb-8">Edits the big hero headline and subtitle at the top of the homepage.</p>

      <form onSubmit={handleSave} className="space-y-6">
        <div>
          <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">
            Headline — press Enter for each line break
          </label>
          <textarea
            rows="4"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            className="w-full px-4 py-3 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528] font-black text-lg"
          />
          <p className="text-xs text-slate-500 mt-2">Each line becomes its own animated line on the homepage — keep lines short.</p>
        </div>

        <div>
          <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">Subtitle</label>
          <textarea
            rows="2"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            className="w-full px-4 py-3 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528]"
          />
        </div>

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={saving}
            className="bg-[#EAF528] text-black border-2 border-black px-8 py-3 font-black hover:bg-black hover:text-[#EAF528] transition-colors disabled:opacity-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]"
          >
            {saving ? 'Saving…' : 'Save Homepage'}
          </button>
          {saved && <span className="text-green-700 font-bold text-sm">Saved!</span>}
        </div>
      </form>
    </div>
  );
}
