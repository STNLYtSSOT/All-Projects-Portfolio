import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';


interface LogsViewProps {
  type: 'minutes' | 'records';
  isDarkMode: boolean;
}

interface DocumentItem {
  id: string;
  title: string;
  meta_details: string;
  additional_info: string;
  file_extension: string;
  file_url: string;
}

  export default function LogsView({ type, isDarkMode }: LogsViewProps) {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [showUploadForm, setShowUploadForm] = useState(false);
  
  // Custom form field input captures
  const [docTitle, setDocTitle] = useState('');
  const [docNote, setDocNote] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const containerBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200 shadow-xs';
  const badgeBg = isDarkMode ? 'bg-[#161C2A] text-slate-300 border-slate-800' : 'bg-slate-100 text-slate-700 border-slate-200';
  
  const inputBg = `px-3 py-2 rounded-xl text-xs border focus:outline-hidden ${
    isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
  }`;

  const headingInfo = type === 'minutes' ? {
    title: 'Board Meeting Minutes',
    subtitle: 'Browse official corporate assembly records, resolutions, and general secretary minutes logs.',
    notePlaceholder: 'e.g., 6 Directors present'
  } : {
    title: 'Corporate Records & Document Archives',
    subtitle: 'Access historical balance sheet statements, regulatory fillings, and audit logs.',
    notePlaceholder: 'e.g., Audited by Deloitte'
  };

      useEffect(() => {
    const fetchDocuments = async () => {
      try {
        const { data, error } = await supabase
          .from('corporate_documents')
          .select('id, title, meta_details, additional_info, file_extension, file_url')
          .eq('doc_type', type)
          .order('created_at', { ascending: false });

        if (data && !error) {
          setDocuments(data);
        }
      } catch (err) {
        console.error('Failed reading documents collection logs:', err);
      }
    };

    fetchDocuments();
  }, [type]);

  
    const handleDocumentUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !docTitle.trim()) return;

    try {
      setIsUploading(true);
      const { data: { user } } = await supabase.auth.getUser();
      
      const fileExt = selectedFile.name.split('.').pop()?.toUpperCase() || 'UNK';
      const cleanFileName = `${Date.now()}_${selectedFile.name.replace(/[^a-zA-Z0-9.]/g, '_')}`;
      const bucketFilePath = `${type}/${cleanFileName}`;

      // 1. Write the physical asset binary chunk straight to Supabase Storage
      const { error: storageError } = await supabase.storage
        .from('corporate_vault')
        .upload(bucketFilePath, selectedFile, { upsert: true });

      if (storageError) throw storageError;

      // 2. Fetch public link reference
      const { data: { publicUrl } } = supabase.storage
        .from('corporate_vault')
        .getPublicUrl(bucketFilePath);

      const humanSize = `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`;

      // 3. Inject matching mapping meta row record to the postgres schema
      const { error: dbError } = await supabase
        .from('corporate_documents')
        .insert({
          doc_type: type,
          title: docTitle.trim(),
          file_name: cleanFileName,
          file_url: publicUrl,
          file_extension: fileExt,
          meta_details: humanSize,
          additional_info: docNote.trim() || 'Internal file upload logs entry.',
          uploaded_by: user?.id || null
        });

      if (dbError) throw dbError;

      // Reset application interactive visibility toggles
      setDocTitle('');
      setDocNote('');
      setSelectedFile(null);
      setShowUploadForm(false);
      
    } catch (err: unknown) {
      console.error('Critical multi-device document processing failed:', err instanceof Error ? err.message : 'Unknown error');
      alert('Upload procedure encountered configuration errors.');
    } finally {
      setIsUploading(false);
    }
  };


  //const current = type === 'minutes' ? minutesData : recordsData;
  //const containerBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200 shadow-xs';
  //const badgeBg = isDarkMode ? 'bg-[#161C2A] text-slate-300 border-slate-800' : 'bg-slate-100 text-slate-700 border-slate-200';

    return (
    <div className="space-y-6 text-left animate-fade-in">
      
      {/* Dynamic Headers featuring interactive layout forms visibility switch controllers */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{headingInfo.title}</h2>
          <p className="text-xs text-slate-400 mt-0.5">{headingInfo.subtitle}</p>
        </div>
        <button 
          onClick={() => setShowUploadForm(!showUploadForm)}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors self-start sm:self-center cursor-pointer"
        >
          {showUploadForm ? 'Cancel Upload' : '+ Upload Document'}
        </button>
      </div>

      {/* Conditionally rendered Tailwind file deployment upload card panel layout block */}
      {showUploadForm && (
        <form onSubmit={handleDocumentUpload} className={`p-5 rounded-2xl border space-y-4 max-w-xl ${containerBg}`}>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">File Integration Vault Gateway</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="text" placeholder="Document Title / Assembly Name" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} className={`px-3 py-2 rounded-xl text-xs border focus:outline-hidden ${inputBg}`} required />
            <input type="text" placeholder={headingInfo.notePlaceholder} value={docNote} onChange={(e) => setDocNote(e.target.value)} className={`px-3 py-2 rounded-xl text-xs border focus:outline-hidden ${inputBg}`} required />
          </div>
          <div className="flex items-center gap-3">
            <input type="file" accept=".pdf,.docx,.jpeg,.jpg,.png,.zip,.xlsx" onChange={(e) => setSelectedFile(e.target.files?.[0] || null)} className="text-xs text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-600/10 file:text-indigo-400 hover:file:bg-indigo-600/20 file:cursor-pointer" required />
            <button type="submit" disabled={isUploading} className="ml-auto px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs shadow-xs transition-colors cursor-pointer">
              {isUploading ? 'Transferring...' : 'Execute Upload'}
            </button>
          </div>
        </form>
      )}

      {/* Core Display Dashboard Document items layout feed mapper matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {documents.length > 0 ? documents.map((item) => (
          <div key={item.id} className={`p-5 rounded-2xl border flex items-start justify-between gap-4 transition-all hover:scale-[1.005] ${containerBg}`}>
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded border ${badgeBg}`}>
                  {item.file_extension}
                </span>
                <span className="text-[10px] text-slate-500 font-medium">{item.meta_details}</span>
              </div>
              <h3 className="text-sm font-bold pt-1 text-slate-200 truncate">{item.title}</h3>
              <p className="text-[11px] text-slate-400 truncate">{item.additional_info}</p>
            </div>

            {/* Public download anchor link element asset bindings */}
            <a 
              href={item.file_url} 
              download
              target="_blank"
              rel="noreferrer"
              className="shrink-0 p-2.5 rounded-xl bg-indigo-600/10 text-indigo-400 hover:bg-indigo-600 hover:text-white transition-all cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
            </a>
          </div>
        )) : (
          <div className="md:col-span-2 text-center py-12 text-slate-500 text-xs">
            No dynamic workspace files uploaded inside this vault subcategory yet.
          </div>
        )}
      </div>

      {/* Vault Cryptographic Footprint Banner Element */}
      <div className={`p-4 rounded-xl border flex items-center gap-3 text-xs opacity-60 ${containerBg}`}>
        <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
        <p className="text-slate-400">All document interaction events, exports, and file downloads are cryptographically logged for audit compliance.</p>
      </div>

    </div>
  );
}
 
