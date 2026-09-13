import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSiteSettings } from '../hooks/useSiteSettings';

export default function SiteSettingsManager() {
  const { settings, loading, error, refetch } = useSiteSettings();
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const formValues = settings ? {
    footer_blog_text: settings.footer_blog_text || '',
    contact_location: settings.contact_location || '',
    contact_email: settings.contact_email || '',
    contact_phone: settings.contact_phone || '',
    social_whatsapp_url: settings.social_whatsapp_url || '',
    social_tiktok_url: settings.social_tiktok_url || '',
    social_linkedin_url: settings.social_linkedin_url || '',
    social_x_url: settings.social_x_url || '',
    social_instagram_url: settings.social_instagram_url || '',
    ...form,
  } : null;

  const update = (key, value) => setForm(f => ({ ...f, [key]: value }));

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    const { error } = await supabase.from('site_settings').update(formValues).eq('id', settings.id);
    if (error) {
      alert('Could not save. Please try again.');
    } else {
      setSaved(true);
      refetch();
      setTimeout(() => setSaved(false), 3000);
    }
    setSaving(false);
  }

  if (loading || !formValues) return <div className="text-lg font-bold text-slate-800">Loading…</div>;
  if (error) return <div className="p-6 bg-red-50 border-2 border-red-300 text-red-700 font-bold">Could not load site settings.</div>;

  const inputClass = "w-full px-4 py-3 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528]";
  const labelClass = "block text-sm font-bold text-black mb-2 uppercase tracking-wide";

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-3xl sm:text-4xl font-black text-slate-900 mb-8 tracking-tight">Site Settings</h1>

      <form onSubmit={handleSave} className="space-y-10">

        <section>
          <h2 className="text-lg font-black text-slate-900 mb-4 border-b-2 border-black pb-2">Footer blurb</h2>
          <label className={labelClass}>Blog description</label>
          <textarea rows="3" value={formValues.footer_blog_text} onChange={(e) => update('footer_blog_text', e.target.value)} className={inputClass} />
        </section>

        <section>
          <h2 className="text-lg font-black text-slate-900 mb-4 border-b-2 border-black pb-2">Contact</h2>
          <div className="space-y-4">
            <div>
              <label className={labelClass}>Location</label>
              <input type="text" value={formValues.contact_location} onChange={(e) => update('contact_location', e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Email</label>
              <input type="email" value={formValues.contact_email} onChange={(e) => update('contact_email', e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Phone</label>
              <input type="text" value={formValues.contact_phone} onChange={(e) => update('contact_phone', e.target.value)} className={inputClass} />
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-lg font-black text-slate-900 mb-4 border-b-2 border-black pb-2">Socials</h2>
          <p className="text-sm text-slate-500 mb-4">Leave any of these blank to hide that icon in the footer.</p>
          <div className="space-y-4">
            <div>
              <label className={labelClass}>WhatsApp link</label>
              <input type="url" placeholder="https://wa.me/..." value={formValues.social_whatsapp_url} onChange={(e) => update('social_whatsapp_url', e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>TikTok URL</label>
              <input type="url" placeholder="https://tiktok.com/@..." value={formValues.social_tiktok_url} onChange={(e) => update('social_tiktok_url', e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>LinkedIn URL</label>
              <input type="url" placeholder="https://linkedin.com/in/..." value={formValues.social_linkedin_url} onChange={(e) => update('social_linkedin_url', e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>X (Twitter) URL</label>
              <input type="url" placeholder="https://x.com/..." value={formValues.social_x_url} onChange={(e) => update('social_x_url', e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Instagram URL</label>
              <input type="url" placeholder="https://instagram.com/..." value={formValues.social_instagram_url} onChange={(e) => update('social_instagram_url', e.target.value)} className={inputClass} />
            </div>
          </div>
        </section>

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={saving}
            className="bg-[#EAF528] text-black border-2 border-black px-8 py-3 font-black hover:bg-black hover:text-[#EAF528] transition-colors disabled:opacity-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]"
          >
            {saving ? 'Saving…' : 'Save Settings'}
          </button>
          {saved && <span className="text-green-700 font-bold text-sm">Saved!</span>}
        </div>
      </form>
    </div>
  );
}
